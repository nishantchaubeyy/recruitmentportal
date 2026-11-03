const jwt = require('jsonwebtoken');
const prisma = require('../services/prisma');
const { JWT_SECRET, JWT_ALGORITHM, ADMIN_ROLES } = require('../config');
const { logAuditAction } = require('../services/auditService');
const { hasPermission } = require('../constants/permissions');

function extractBearer(req) {
  const header = req.headers['authorization'];
  if (header && typeof header === 'string') {
    const [scheme, token] = header.split(' ');
    if (/^Bearer$/i.test(scheme) && token) return token;
  }
  // Tokens are only accepted in the Authorization header (a ?token= URL ends up in logs and referrers).
  return null;
}

function verifyAccessToken(token) {
  const decoded = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
  // Allow legacy tokens issued before the typ claim was added (backward compat).
  if (decoded.typ && decoded.typ !== 'access') {
    throw new jwt.JsonWebTokenError('Wrong token type');
  }
  return decoded;
}

async function loadUser(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      status: true,
      tokenVersion: true,
      mustChangePassword: true,
      totpEnabled: true,
      applicant: { select: { id: true, name: true } },
      admin: { select: { id: true, name: true } }
    }
  });
}

function toRequestUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.admin?.name || user.applicant?.name || null,
    applicantId: user.applicant ? user.applicant.id : null,
    adminId: user.admin ? user.admin.id : null
  };
}

/**
 * Primary authentication middleware. Validates `Authorization: Bearer <token>`
 * and re-checks the account state on every request so that disabling a user
 * takes effect immediately.
 */
async function authenticate(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Access token required. Please log in.' });
  }

  try {
    const decoded = verifyAccessToken(token);
    const user = await loadUser(decoded.id);

    if (!user) {
      return res.status(401).json({ error: 'User account no longer exists.' });
    }
    if (user.status !== 'ACTIVE') {
      logAuditAction({
        action: 'ACCESS_DENIED', actor: { id: user.id, email: user.email, role: user.role }, targetType: 'User', targetId: user.id,
        outcome: 'DENIED', summary: 'A disabled account tried to use the portal', req
      });
      return res.status(403).json({ error: 'Account disabled. Please contact the system administrator.' });
    }

    // Passwords changed or reset since this token was issued: it is no longer valid.
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Your password was changed. Please sign in again.' });
    }

    req.user = toRequestUser(user);

    // Anyone who must change a temporary password (applicants included), or staff who must enrol in two-factor,
    // can only use the auth endpoints until they do.
    const inAuthArea = (req.baseUrl || '').endsWith('/auth');
    if (!inAuthArea) {
      const mustEnrol = user.role !== 'APPLICANT' && require('../controllers/authController').twoFactorMandatory(user);
      if (user.mustChangePassword || mustEnrol) {
        return res.status(403).json({
          error: user.mustChangePassword ? 'You must change your temporary password before continuing.' : 'You must set up two-factor authentication before continuing.',
          code: user.mustChangePassword ? 'PASSWORD_CHANGE_REQUIRED' : 'TWO_FACTOR_SETUP_REQUIRED'
        });
      }
    }
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return res.status(401).json({ error: 'Invalid access token.' });
    }
    console.error('[Auth] Unexpected authentication failure:', error.message);
    return res.status(500).json({ error: 'Authentication could not be verified.' });
  }
}

/**
 * Optional Authentication Middleware.
 * Attaches req.user if token is valid; continues without error if missing.
 */
async function optionalAuthenticate(req, res, next) {
  const token = extractBearer(req);
  if (!token) return next();

  try {
    const decoded = verifyAccessToken(token);
    const user = await loadUser(decoded.id);

    if (user && user.status === 'ACTIVE') {
      req.user = toRequestUser(user);
    }
  } catch {
    // Ignore invalid tokens for optional authentication
  }
  return next();
}

/**
 * Role-Based Access Control. Usage: authorize('SUPER_ADMIN', 'HR_ADMIN').
 * The legacy `ADMIN` role is treated as a super administrator.
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const role = req.user.role;
    const allowed =
      allowedRoles.includes(role) ||
      (role === 'ADMIN' && (allowedRoles.includes('SUPER_ADMIN') || allowedRoles.includes('HR_ADMIN')));

    if (!allowed) {
      // Fire-and-forget: the denial is recorded without slowing or failing the response.
      logAuditAction({
        action: 'ACCESS_DENIED', targetType: 'Route', targetId: `${req.method} ${(req.baseUrl || '') + (req.route?.path || '')}`.slice(0, 120),
        outcome: 'DENIED', summary: `${role} tried to use an endpoint reserved for ${allowedRoles.join(' / ')}`, details: { required: allowedRoles }, req
      });
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

/**
 * Permission-based guard. Usage: requirePermission('users.manage').
 * Passes when the user's role holds ANY of the listed permissions.
 */
function requirePermission(...permissions) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!permissions.some((p) => hasPermission(req.user.role, p))) {
      logAuditAction({
        action: 'ACCESS_DENIED', targetType: 'Route', targetId: `${req.method} ${(req.baseUrl || '') + (req.route?.path || '')}`.slice(0, 120),
        outcome: 'DENIED', summary: `${req.user.role} lacks permission ${permissions.join(' / ')}`, details: { required: permissions }, req
      });
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

const requireRole = authorize;
const requireAdmin = authorize('SUPER_ADMIN', 'HR_ADMIN', 'HR_USER', 'ADMIN');
const requireApplicant = authorize('APPLICANT');
const requireCommitteeMember = authorize('COMMITTEE_MEMBER', 'SUPER_ADMIN', 'HR_ADMIN', 'ADMIN');
const requireSuperAdmin = authorize('SUPER_ADMIN', 'ADMIN');

module.exports = {
  authenticate,
  authenticateToken: authenticate, // Backwards compatibility alias
  optionalAuthenticate,
  optionalAuthenticateToken: optionalAuthenticate, // Backwards compatibility alias
  authorize,
  requirePermission,
  requireRole,
  requireAdmin,
  requireApplicant,
  requireCommitteeMember,
  requireSuperAdmin
};
