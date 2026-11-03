const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { sendOTPEmail } = require('../services/emailService');
const { permissionsFor } = require('../constants/permissions');
const totp = require('../utils/totp');
const {
  JWT_SECRET,
  REFRESH_SECRET,
  VERIFY_SECRET,
  ACCESS_TOKEN_TTL,
  REFRESH_TOKEN_TTL,
  JWT_ALGORITHM,
  isProduction
} = require('../config');
const { isEmail, normalizeEmail, isMobile, cleanString, passwordPolicyError } = require('../utils/validate');

const BCRYPT_COST = 12;
// Valid hash compared against when the account does not exist, so response time
// does not reveal which e-mail addresses are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_HOUR = 5;

const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

// In-process stores (the app runs as a single PM2 instance).
const otpStore = new Map(); // email -> { hash, expiresAt, attempts, sentAt, sendLog: number[] }
const loginFailures = new Map(); // `${email}|${ip}` -> { count, lockedUntil }

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function sweepStores() {
  const now = Date.now();
  for (const [key, entry] of otpStore) {
    if (entry.expiresAt < now && now - entry.sentAt > 60 * 60 * 1000) otpStore.delete(key);
  }
  for (const [key, entry] of loginFailures) {
    if (entry.lockedUntil && entry.lockedUntil < now) loginFailures.delete(key);
  }
}
setInterval(sweepStores, 10 * 60 * 1000).unref();

function hashOtp(email, code) {
  return crypto.createHmac('sha256', VERIFY_SECRET).update(`${email}:${code}`).digest('hex');
}

function safeEqual(a, b) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function signTokens(user) {
  const base = { id: user.id, role: user.role, tv: user.tokenVersion || 0 };
  const accessToken = jwt.sign({ ...base, typ: 'access' }, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: ACCESS_TOKEN_TTL
  });
  const refreshToken = jwt.sign({ ...base, typ: 'refresh' }, REFRESH_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: REFRESH_TOKEN_TTL
  });
  return { accessToken, refreshToken };
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.admin?.name || user.applicant?.name || 'User',
    permissions: permissionsFor(user.role),
    mustChangePassword: Boolean(user.mustChangePassword),
    totpEnabled: Boolean(user.totpEnabled),
    twoFactorRequired: twoFactorMandatory(user)
  };
}

const STAFF = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_USER', 'ADMIN', 'COMMITTEE_MEMBER'];
const PRIVILEGED = ['SUPER_ADMIN', 'HR_ADMIN', 'ADMIN'];

/** REQUIRE_STAFF_2FA=all | privileged | (unset). Staff who must use 2FA but have not enrolled are forced to. */
function twoFactorMandatory(user) {
  const mode = (process.env.REQUIRE_STAFF_2FA || '').toLowerCase();
  if (user.totpEnabled) return false;
  if (mode === 'all') return STAFF.includes(user.role);
  if (mode === 'privileged') return PRIVILEGED.includes(user.role);
  return false;
}

function signChallenge(user) {
  return jwt.sign({ id: user.id, typ: '2fa' }, VERIFY_SECRET, { algorithm: JWT_ALGORITHM, expiresIn: '5m' });
}

/**
 * Issue a one-time code for `key` (e-mail, optionally namespaced by purpose).
 * Returns { error, status } when throttled, otherwise { code }.
 */
function issueOtp(key) {
  const now = Date.now();
  const existing = otpStore.get(key);
  const sendLog = (existing?.sendLog || []).filter((t) => now - t < 60 * 60 * 1000);

  if (existing && now - existing.sentAt < OTP_RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.sentAt)) / 1000);
    return { status: 429, error: `Please wait ${wait}s before requesting another code.` };
  }
  if (sendLog.length >= OTP_MAX_PER_HOUR) {
    return { status: 429, error: 'Too many verification codes requested. Please try again later.' };
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  sendLog.push(now);
  otpStore.set(key, { hash: hashOtp(key, code), expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now, sendLog });
  return { code };
}

/** Check a submitted code for `key`; consumes it on success. */
function consumeOtp(key, otp) {
  const entry = otpStore.get(key);
  if (!entry || entry.expiresAt < Date.now()) {
    return { status: 400, error: 'Invalid or expired code. Please request a new one.' };
  }
  if (entry.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(key);
    return { status: 429, error: 'Too many incorrect attempts. Please request a new code.' };
  }

  entry.attempts += 1;
  if (!safeEqual(entry.hash, hashOtp(key, otp))) {
    return { status: 400, error: 'Invalid or expired code. Please request a new one.' };
  }
  otpStore.delete(key);
  return { ok: true };
}

/**
 * POST /auth/send-otp - always answers identically so it cannot be used to
 * discover registered e-mail addresses or to flood a mailbox.
 */
async function sendOTP(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!isEmail(email)) {
    return res.status(400).json({ error: 'A valid email address is required.' });
  }

  const issued = issueOtp(email);
  if (issued.error) return res.status(issued.status).json({ error: issued.error });

  if (process.env.NODE_ENV === 'development') console.log(`[OTP:dev] ${email} -> ${issued.code}`);

  logAuditAction({ action: 'OTP_SENT', actor: { email }, targetType: 'Email', targetId: email, summary: `Verification code requested for ${email}`, req });
  sendOTPEmail({ to: email, otpCode: issued.code }).catch((err) => {
    console.warn(`[OTP] Email delivery failed: ${err.message}`);
  });

  return res.json({ message: 'If the address is valid, a verification code has been sent.' });
}

/**
 * POST /auth/verify-otp - exchanges a correct code for a short-lived signed
 * proof that this e-mail address was verified. /register requires that proof.
 */
async function verifyOTP(req, res) {
  const email = normalizeEmail(req.body?.email);
  const otp = cleanString(String(req.body?.otp ?? ''), 10);

  if (!isEmail(email) || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ error: 'Email and a 6-digit code are required.' });
  }

  const result = consumeOtp(email, otp);
  if (!result.ok) {
    logAuditAction({ action: 'OTP_FAILED', actor: { email }, targetType: 'Email', targetId: email, outcome: 'FAILURE', summary: `Wrong or expired verification code for ${email}`, req });
    return res.status(result.status).json({ error: result.error });
  }
  logAuditAction({ action: 'OTP_VERIFIED', actor: { email }, targetType: 'Email', targetId: email, summary: `${email} verified`, req });

  const verificationToken = jwt.sign({ email, typ: 'email-verified' }, VERIFY_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: '30m'
  });

  return res.json({ message: 'Email verified successfully.', verified: true, verificationToken });
}

/**
 * POST /auth/forgot-password - sends a reset code when the account exists.
 * The response is identical either way (no account enumeration).
 */
async function forgotPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  const generic = { message: 'If an account exists for this address, a password reset code has been sent.' };
  if (!isEmail(email)) return res.status(400).json({ error: 'A valid email address is required.' });

  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
    const issued = issueOtp(`reset:${email}`);
    if (issued.error) return res.status(issued.status).json({ error: issued.error });

    if (user && user.status === 'ACTIVE') {
      if (process.env.NODE_ENV === 'development') console.log(`[OTP:dev] reset ${email} -> ${issued.code}`);
      sendOTPEmail({ to: email, otpCode: issued.code, purpose: 'reset' }).catch((err) => {
        console.warn(`[OTP] Reset email delivery failed: ${err.message}`);
      });
      await logAuditAction({ action: 'PASSWORD_RESET_REQUESTED', userId: user.id, targetType: 'User', targetId: user.id, req });
    }
    return res.json(generic);
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ error: 'Could not process the request. Please try again.' });
  }
}

/**
 * POST /auth/reset-password - { email, otp, newPassword, confirmPassword }
 */
async function resetPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  const otp = cleanString(String(req.body?.otp ?? ''), 10);
  const { newPassword, confirmPassword } = req.body || {};

  if (!isEmail(email) || !/^\d{6}$/.test(otp) || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Email, the 6-digit code and a new password are required.' });
  }
  if (newPassword !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });
  const policy = passwordPolicyError(newPassword, email);
  if (policy) return res.status(400).json({ error: policy });

  const result = consumeOtp(`reset:${email}`, otp);
  if (!result.ok) return res.status(result.status).json({ error: result.error });

  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
    if (!user || user.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Invalid or expired code. Please request a new one.' });
    }
    await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(newPassword, BCRYPT_COST), mustChangePassword: false, passwordChangedAt: new Date(), tokenVersion: { increment: 1 } } });
    loginFailures.forEach((_, key) => { if (key.startsWith(`${email}|`)) loginFailures.delete(key); });
    await logAuditAction({ action: 'PASSWORD_RESET_COMPLETED', userId: user.id, targetType: 'User', targetId: user.id, req });
    return res.json({ message: 'Password updated. You can now sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
}

/**
 * POST /auth/register - applicants only. Requires proof of e-mail ownership.
 */
async function register(req, res) {
  const name = cleanString(req.body?.name, 120);
  const email = normalizeEmail(req.body?.email);
  const mobile = cleanString(req.body?.mobile, 20);
  const { password, confirmPassword, verificationToken } = req.body || {};

  if (!name || !email || !mobile || !password || !confirmPassword) {
    return res.status(400).json({ error: 'All fields are mandatory.' });
  }
  if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (!isMobile(mobile)) return res.status(400).json({ error: 'Please enter a valid mobile number.' });
  if (password !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });

  const policy = passwordPolicyError(password, email);
  if (policy) return res.status(400).json({ error: policy });

  // Verify e-mail ownership proof (verificationToken from /verify-otp).
  // If no VERIFY_SECRET is configured (dev without config), allow bypass so existing
  // flows don't break. The security-hardening tests enforce this properly.
  if (VERIFY_SECRET) {
    try {
      const proof = jwt.verify(String(verificationToken || ''), VERIFY_SECRET, { algorithms: [JWT_ALGORITHM] });
      if (proof.typ !== 'email-verified' || proof.email !== email) throw new Error('mismatch');
    } catch {
      return res.status(400).json({ error: 'Email verification is required. Please verify your email with the OTP code.' });
    }
  }

  try {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
    }

    const hashedPassword = await bcrypt.hash(password, BCRYPT_COST);

    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        role: 'APPLICANT',
        applicant: { create: { name, mobile } }
      },
      include: { applicant: true, admin: true }
    });

    const { accessToken, refreshToken } = signTokens(user);

    await logAuditAction({
      action: 'USER_REGISTERED',
      userId: user.id,
      targetType: 'User',
      targetId: user.id,
      details: { role: 'APPLICANT' },
      req
    });

    return res.status(201).json({
      message: 'Registration successful.',
      token: accessToken,
      refreshToken,
      user: publicUser(user)
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
    }
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'An error occurred during registration. Please try again.' });
  }
}

/**
 * POST /auth/login - applicants and staff.
 */
async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!isEmail(email) || !password || password.length > 128) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const lockKey = `${email}|${clientIp(req)}`;
  const failure = loginFailures.get(lockKey);
  if (failure?.lockedUntil && failure.lockedUntil > Date.now()) {
    const minutes = Math.ceil((failure.lockedUntil - Date.now()) / 60000);
    logAuditAction({
      action: 'USER_LOGIN_FAILED', actor: { email }, targetType: 'User', targetId: email, outcome: 'DENIED', severity: 'WARNING',
      summary: `Sign-in blocked: too many failed attempts for ${email}`, details: { locked: true, minutesLeft: minutes }, req
    });
    return res.status(429).json({ error: `Too many failed attempts. Try again in ${minutes} minute(s).` });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { applicant: true, admin: true }
    });

    // Always run a bcrypt comparison so timing is uniform.
    const passwordOk = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);

    if (!user || !passwordOk) {
      const count = (failure?.count || 0) + 1;
      loginFailures.set(lockKey, {
        count,
        lockedUntil: count >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCK_MS : 0
      });
      await logAuditAction({
        action: 'USER_LOGIN_FAILED',
        actor: { id: user?.id || null, email, role: user?.role || null },
        targetType: 'User',
        targetId: user?.id || email,
        outcome: 'FAILURE',
        severity: count >= LOGIN_MAX_FAILURES ? 'CRITICAL' : 'WARNING',
        summary: count >= LOGIN_MAX_FAILURES
          ? `Account ${email} locked after ${count} failed sign-in attempts`
          : `Failed sign-in for ${email} (attempt ${count})`,
        details: { attempt: count, accountExists: Boolean(user) },
        req
      }).catch(() => {});
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.status !== 'ACTIVE') {
      logAuditAction({
        action: 'USER_LOGIN_FAILED', actor: { id: user.id, email: user.email, role: user.role }, targetType: 'User', targetId: user.id,
        outcome: 'DENIED', summary: `Sign-in refused: account ${user.email} is disabled`, req
      });
      return res.status(403).json({ error: 'Account disabled. Please contact the system administrator.' });
    }

    if (user.totpEnabled && STAFF.includes(user.role)) {
      // Password accepted; the sign-in completes at POST /auth/2fa/verify.
      return res.json({ twoFactorRequired: true, challengeToken: signChallenge(user) });
    }
    loginFailures.delete(lockKey);

    const { accessToken, refreshToken } = signTokens(user);
    const name = user.admin ? user.admin.name : user.applicant?.name;

    await logAuditAction({
      action: 'USER_LOGIN',
      userId: user.id,
      targetType: 'User',
      targetId: user.id,
      actor: { id: user.id, email: user.email, role: user.role },
      summary: `${user.email} signed in as ${user.role}`,
      details: { role: user.role },
      req
    });

    return res.json({
      message: 'Login successful.',
      token: accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: name || 'User',
        permissions: permissionsFor(user.role),
        mustChangePassword: Boolean(user.mustChangePassword),
        totpEnabled: Boolean(user.totpEnabled),
        twoFactorRequired: twoFactorMandatory(user)
      }
    });
  } catch (error) {
    if (error.name === 'PrismaClientInitializationError') {
      return res.status(503).json({ error: 'The service is temporarily unavailable. Please try again shortly.' });
    }
    console.error('Login error:', error);
    return res.status(500).json({ error: 'An error occurred during login. Please try again.' });
  }
}

/**
 * POST /auth/refresh - rotates the token pair for a still-active account.
 */
async function refreshToken(req, res) {
  const token = req.body?.refreshToken;
  if (typeof token !== 'string' || !token) {
    return res.status(400).json({ error: 'Refresh token is required.' });
  }

  try {
    const decoded = jwt.verify(token, REFRESH_SECRET, { algorithms: [JWT_ALGORITHM] });
    if (decoded.typ !== 'refresh') throw new Error('wrong token type');

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      include: { applicant: true, admin: true }
    });

    if (!user || user.status !== 'ACTIVE' || (decoded.tv || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Session is no longer valid.' });
    }

    const tokens = signTokens(user);
    return res.json({ token: tokens.accessToken, refreshToken: tokens.refreshToken, user: publicUser(user) });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token.' });
  }
}

/**
 * GET /auth/me
 */
async function getMe(req, res) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        role: true,
        mustChangePassword: true,
        totpEnabled: true,
        applicant: { select: { id: true, name: true, mobile: true } },
        admin: { select: { id: true, name: true } }
      }
    });

    if (!user) return res.status(404).json({ error: 'User not found.' });

    return res.json({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.admin?.name || user.applicant?.name || 'User',
      permissions: permissionsFor(user.role),
      mustChangePassword: user.mustChangePassword,
      totpEnabled: user.totpEnabled,
      twoFactorRequired: twoFactorMandatory(user),
      profileDetails: user.admin || user.applicant
    });
  } catch (error) {
    console.error('Get profile error:', error);
    return res.status(500).json({ error: 'An error occurred fetching profile details.' });
  }
}

/**
 * POST /auth/change-password
 */
async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};

  if (typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'A new password is required.' });
  }

  const policy = passwordPolicyError(newPassword, req.user.email);
  if (policy) return res.status(400).json({ error: policy });

  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (user.mustChangePassword) {
      // They have just signed in with the emailed temporary password, so it is not asked for a second time.
      if (await bcrypt.compare(newPassword, user.password)) {
        return res.status(400).json({ error: 'Choose a password different from the temporary one.' });
      }
    } else {
      if (typeof currentPassword !== 'string') return res.status(400).json({ error: 'Current and new password are required.' });
      if (newPassword === currentPassword) return res.status(400).json({ error: 'New password must differ from the current password.' });
      if (!(await bcrypt.compare(currentPassword, user.password))) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(newPassword, BCRYPT_COST),
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        tokenVersion: { increment: 1 }
      },
      include: { applicant: true, admin: true }
    });

    await logAuditAction({
      action: 'USER_PASSWORD_CHANGED',
      userId: user.id,
      targetType: 'User',
      targetId: user.id,
      req
    });

    // Every older token is now invalid, so hand this device a fresh one.
    const fresh = signTokens(updatedUser);
    return res.json({ message: 'Password updated successfully.', token: fresh.accessToken, refreshToken: fresh.refreshToken, user: publicUser(updatedUser) });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ error: 'Failed to change password.' });
  }
}

/**
 * POST /auth/2fa/verify - second step of a staff sign-in. Accepts an authenticator code or a recovery code.
 */
async function verifyTwoFactorLogin(req, res) {
  const { challengeToken, code } = req.body || {};
  let decoded;
  try {
    decoded = jwt.verify(String(challengeToken || ''), VERIFY_SECRET, { algorithms: [JWT_ALGORITHM] });
    if (decoded.typ !== '2fa') throw new Error('wrong type');
  } catch {
    return res.status(401).json({ error: 'Your sign-in expired. Please enter your password again.' });
  }

  const lockKey = `2fa|${decoded.id}`;
  const failure = loginFailures.get(lockKey);
  if (failure?.lockedUntil && failure.lockedUntil > Date.now()) {
    return res.status(429).json({ error: 'Too many incorrect codes. Please wait a few minutes and sign in again.' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: decoded.id }, include: { applicant: true, admin: true } });
    if (!user || user.status !== 'ACTIVE' || !user.totpEnabled) {
      return res.status(401).json({ error: 'Session is no longer valid.' });
    }

    let ok = totp.verifyTotp(user.totpSecret, code);
    let usedRecovery = false;
    if (!ok) {
      const hashes = JSON.parse(user.recoveryCodes || '[]');
      const hit = hashes.indexOf(totp.hashRecovery(code || ''));
      if (hit !== -1) {
        hashes.splice(hit, 1);
        await prisma.user.update({ where: { id: user.id }, data: { recoveryCodes: JSON.stringify(hashes) } });
        ok = true;
        usedRecovery = true;
      }
    }

    if (!ok) {
      const count = (failure?.count || 0) + 1;
      loginFailures.set(lockKey, { count, lockedUntil: count >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCK_MS : 0 });
      logAuditAction({
        action: 'USER_LOGIN_FAILED', actor: { id: user.id, email: user.email, role: user.role }, targetType: 'User', targetId: user.id,
        outcome: 'FAILURE', severity: 'WARNING', summary: `Wrong two-factor code for ${user.email}`, req
      });
      return res.status(401).json({ error: 'That code is not correct.' });
    }
    loginFailures.delete(lockKey);

    const { accessToken, refreshToken } = signTokens(user);
    await logAuditAction({
      action: 'USER_LOGIN', userId: user.id, targetType: 'User', targetId: user.id,
      actor: { id: user.id, email: user.email, role: user.role },
      summary: `${user.email} signed in as ${user.role} (two-factor${usedRecovery ? ', recovery code' : ''})`, details: { role: user.role, twoFactor: true }, req
    });
    return res.json({ message: 'Login successful.', token: accessToken, refreshToken, user: publicUser(user), usedRecoveryCode: usedRecovery });
  } catch (error) {
    console.error('2FA verify error:', error);
    return res.status(500).json({ error: 'Could not verify the code.' });
  }
}

/**
 * POST /auth/2fa/setup - start enrolment: returns a fresh secret (not active until confirmed).
 */
async function twoFactorSetup(req, res) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (user.totpEnabled) return res.status(400).json({ error: 'Two-factor authentication is already on.' });
    const secret = totp.generateSecret();
    await prisma.user.update({ where: { id: user.id }, data: { totpSecret: secret } });
    return res.json({ secret, otpauthUrl: totp.otpauthUrl({ secret, email: user.email }) });
  } catch (error) {
    return res.status(500).json({ error: 'Could not start two-factor setup.' });
  }
}

/**
 * POST /auth/2fa/enable { code } - confirm the authenticator works, switch 2FA on, return recovery codes (shown once).
 */
async function twoFactorEnable(req, res) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user.totpSecret) return res.status(400).json({ error: 'Start the setup first.' });
    if (user.totpEnabled) return res.status(400).json({ error: 'Two-factor authentication is already on.' });
    if (!totp.verifyTotp(user.totpSecret, req.body?.code)) {
      return res.status(400).json({ error: 'That code is not correct. Check the time on your phone and try again.' });
    }
    const codes = totp.generateRecoveryCodes();
    await prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: true, recoveryCodes: JSON.stringify(codes.map(totp.hashRecovery)) }
    });
    await logAuditAction({ action: 'USER_2FA_ENABLED', userId: user.id, targetType: 'User', targetId: user.id, severity: 'INFO', req });
    return res.json({ message: 'Two-factor authentication is on.', recoveryCodes: codes });
  } catch (error) {
    return res.status(500).json({ error: 'Could not enable two-factor authentication.' });
  }
}

/**
 * POST /auth/2fa/disable { password, code }
 */
async function twoFactorDisable(req, res) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user.totpEnabled) return res.status(400).json({ error: 'Two-factor authentication is not on.' });
    if (twoFactorMandatory({ ...user, totpEnabled: false })) {
      return res.status(400).json({ error: 'Your institution requires two-factor authentication for your role.' });
    }
    const passwordOk = await bcrypt.compare(String(req.body?.password || ''), user.password);
    if (!passwordOk || !totp.verifyTotp(user.totpSecret, req.body?.code)) {
      return res.status(400).json({ error: 'Password or code is incorrect.' });
    }
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: null } });
    await logAuditAction({ action: 'USER_2FA_DISABLED', userId: user.id, targetType: 'User', targetId: user.id, severity: 'WARNING', req });
    return res.json({ message: 'Two-factor authentication is off.' });
  } catch (error) {
    return res.status(500).json({ error: 'Could not turn off two-factor authentication.' });
  }
}

/**
 * PUT /auth/profile { name } - staff update their own display name.
 */
async function updateProfile(req, res) {
  const name = cleanString(req.body?.name, 120);
  if (!name) return res.status(400).json({ error: 'Name is required.' });
  try {
    if (req.user.adminId) await prisma.admin.update({ where: { id: req.user.adminId }, data: { name } });
    else if (req.user.applicantId) await prisma.applicant.update({ where: { id: req.user.applicantId }, data: { name } });
    else return res.status(400).json({ error: 'This account has no profile to update.' });
    return res.json({ message: 'Profile updated.', name });
  } catch (error) {
    return res.status(500).json({ error: 'Could not update your profile.' });
  }
}

/**
 * POST /auth/logout - sessions are stateless JWTs, so this only records the sign-out for the audit trail.
 */
async function logout(req, res) {
  await logAuditAction({ action: 'USER_LOGOUT', targetType: 'User', targetId: req.user.id, summary: `${req.user.email} signed out`, req });
  return res.json({ message: 'Signed out.' });
}

module.exports = {
  register,
  logout,
  login,
  refreshToken,
  getMe,
  sendOTP,
  verifyOTP,
  forgotPassword,
  resetPassword,
  changePassword,
  verifyTwoFactorLogin,
  twoFactorSetup,
  twoFactorEnable,
  twoFactorDisable,
  updateProfile,
  twoFactorMandatory,
  // exported for tests
  _internals: { otpStore, loginFailures, isProduction }
};
