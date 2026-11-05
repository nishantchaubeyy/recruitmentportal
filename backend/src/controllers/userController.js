const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { sendStaffCredentialsEmail } = require('../services/emailService');
const {
  isEmail,
  normalizeEmail,
  cleanString,
  passwordPolicyError,
  searchTerm
} = require('../utils/validate');

const { ROLES, PERMISSIONS, ASSIGNABLE_ROLES } = require('../constants/permissions');

// ADMIN is legacy: existing accounts keep it, but it can no longer be assigned.
const STAFF_ROLES = [...ASSIGNABLE_ROLES, 'ADMIN'];
const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
const SUPER_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const BCRYPT_COST = 12;

// The password hash must never leave the server.
const safeUserSelect = {
  id: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  totpEnabled: true,
  mustChangePassword: true,
  admin: { select: { name: true, tag: true } },
  applicant: { select: { name: true, mobile: true } }
};

async function activeSuperAdminCount(excludeUserId) {
  return prisma.user.count({
    where: { role: { in: SUPER_ROLES }, status: 'ACTIVE', id: { not: excludeUserId } }
  });
}

function generatePassword() {
  const pick = (chars) => chars[crypto.randomInt(chars.length)];
  const all = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*';
  let value = pick('ABCDEFGHJKLMNPQRSTUVWXYZ') + pick('abcdefghijkmnpqrstuvwxyz') + pick('23456789') + pick('!@#$%&*');
  while (value.length < 14) value += pick(all);
  return value.split('').sort(() => crypto.randomInt(3) - 1).join('');
}

/**
 * GET /admin/users
 */
async function getAllUsers(req, res) {
  const { role, status } = req.query;
  const term = searchTerm(req.query.search);

  const where = { role: { not: 'APPLICANT' } };
  if (STAFF_ROLES.includes(role)) where.role = role;
  if (USER_STATUSES.includes(status)) where.status = status;
  if (term) {
    where.OR = [
      { email: { contains: term, mode: 'insensitive' } },
      { admin: { name: { contains: term, mode: 'insensitive' } } }
    ];
  }

  try {
    const users = await prisma.user.findMany({
      where,
      select: safeUserSelect,
      orderBy: { createdAt: 'desc' },
      take: 500
    });
    return res.json(users);
  } catch (error) {
    console.error('Fetch users error:', error);
    return res.status(500).json({ error: 'Failed to retrieve users.' });
  }
}

/**
 * POST /admin/users - create an administrative or committee account.
 */
async function createUser(req, res) {
  const email = normalizeEmail(req.body?.email);
  const name = cleanString(req.body?.name, 120);
  const { password, role } = req.body || {};

  if (!isEmail(email) || !name || !password || !role) {
    return res.status(400).json({ error: 'A valid email, password, name, and role are required.' });
  }
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res.status(400).json({ error: `Role must be one of: ${ASSIGNABLE_ROLES.join(', ')}` });
  }
  const policy = passwordPolicyError(password, email);
  if (policy) return res.status(400).json({ error: policy });

  try {
    const user = await prisma.user.create({
      data: {
        email,
        password: await bcrypt.hash(password, BCRYPT_COST),
        role,
        status: 'ACTIVE',
        mustChangePassword: true,
        admin: { create: { name } }
      },
      select: safeUserSelect
    });

    await logAuditAction({
      action: 'USER_CREATED_BY_ADMIN',
      summary: `Created staff account ${email} (${ROLES[role]?.label || role})`,
      userId: req.user.id,
      targetType: 'User',
      targetId: user.id,
      details: { email, role, name },
      req
    });

    let emailSent = false;
    try {
      const sent = await sendStaffCredentialsEmail({
        to: email,
        name,
        password,
        roleLabel: ROLES[role]?.label || role,
        loginUrl: `${(process.env.PUBLIC_SITE_URL || 'https://intranet.dypiu.ac.in').replace(/\/+$/, '')}/recruitment/admin/login`
      });
      emailSent = Boolean(sent && sent.success);
    } catch (mailError) {
      console.error('Staff credentials email error:', mailError.message);
    }

    return res.status(201).json({
      message: emailSent ? 'User created and login details emailed.' : 'User created, but the credentials email could not be sent. Share the password manually.',
      emailSent,
      user
    });
  } catch (error) {
    if (error.code === 'P2002') {
      const clash = await prisma.user.findUnique({ where: { email }, select: { role: true } }).catch(() => null);
      return res.status(409).json({
        error: clash?.role === 'APPLICANT'
          ? 'This email is registered as a job applicant account (applicants are not listed here). Use a different email, or remove that applicant account first.'
          : 'A user with this email already exists.'
      });
    }
    console.error('Create user error:', error);
    return res.status(500).json({ error: 'Failed to create user.' });
  }
}

/**
 * PUT /admin/users/:id - name / email.
 */
async function updateUser(req, res) {
  const { id } = req.params;
  const name = cleanString(req.body?.name, 120);
  const email = req.body?.email ? normalizeEmail(req.body.email) : '';

  if (email && !isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

  try {
    const user = await prisma.user.findUnique({ where: { id }, include: { admin: true } });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    await prisma.$transaction(async (tx) => {
      if (email && email !== user.email) {
        await tx.user.update({ where: { id }, data: { email } });
      }
      if (name && user.admin) {
        await tx.admin.update({ where: { userId: id }, data: { name } });
      }
    });

    await logAuditAction({
      action: 'USER_UPDATED',
      summary: `Updated account details of ${user.email}`,
      userId: req.user.id,
      targetType: 'User',
      targetId: id,
      oldValue: { email: user.email, name: user.admin?.name },
      details: { email: email || undefined, name: name || undefined },
      req
    });

    return res.json({ message: 'User details updated successfully.' });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'A user with this email already exists.' });
    console.error('Update user error:', error);
    return res.status(500).json({ error: 'Failed to update user.' });
  }
}

/**
 * PATCH /admin/users/:id/status
 */
async function updateUserStatus(req, res) {
  const { id } = req.params;
  const { status } = req.body || {};

  if (!USER_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Status must be ACTIVE, INACTIVE, or SUSPENDED.' });
  }
  if (id === req.user.id && status !== 'ACTIVE') {
    return res.status(400).json({ error: 'You cannot disable your own account.' });
  }

  try {
    const target = await prisma.user.findUnique({ where: { id }, select: { email: true, role: true, status: true } });
    if (!target) return res.status(404).json({ error: 'User not found.' });

    if (status !== 'ACTIVE' && SUPER_ROLES.includes(target.role) && (await activeSuperAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active super administrator is required.' });
    }

    const updated = await prisma.user.update({ where: { id }, data: { status }, select: safeUserSelect });

    await logAuditAction({
      action: 'USER_STATUS_UPDATED',
      summary: `Set ${target.email || id} to ${status}`,
      userId: req.user.id,
      targetType: 'User',
      targetId: id,
      oldValue: { status: target.status },
      details: { newStatus: status },
      req
    });

    return res.json({ message: `User status changed to ${status}.`, user: updated });
  } catch (error) {
    console.error('Update user status error:', error);
    return res.status(500).json({ error: 'Failed to update user status.' });
  }
}

/**
 * PATCH /admin/users/:id/role
 */
async function updateUserRole(req, res) {
  const { id } = req.params;
  const { role } = req.body || {};

  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res.status(400).json({ error: `Role must be one of: ${ASSIGNABLE_ROLES.join(', ')}` });
  }
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot change your own role.' });
  }

  try {
    const target = await prisma.user.findUnique({ where: { id }, select: { email: true, role: true } });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.role === 'APPLICANT') {
      return res.status(400).json({ error: 'Applicant accounts cannot be converted to staff accounts.' });
    }
    if (SUPER_ROLES.includes(target.role) && !SUPER_ROLES.includes(role) && (await activeSuperAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active super administrator is required.' });
    }

    const updated = await prisma.user.update({ where: { id }, data: { role }, select: safeUserSelect });

    await logAuditAction({
      action: 'USER_ROLE_UPDATED',
      summary: `Changed role of ${target.email || id} from ${target.role} to ${role}`,
      userId: req.user.id,
      targetType: 'User',
      targetId: id,
      oldValue: { role: target.role },
      details: { newRole: role },
      req
    });

    return res.json({ message: `User role updated to ${role}.`, user: updated });
  } catch (error) {
    console.error('Update user role error:', error);
    return res.status(500).json({ error: 'Failed to update user role.' });
  }
}

/**
 * POST /admin/users/:id/reset-password - sets a new password (generated when none is supplied).
 */
async function resetUserPassword(req, res) {
  const { id } = req.params;

  try {
    const target = await prisma.user.findUnique({ where: { id }, select: { email: true, role: true } });
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const supplied = req.body?.password;
    const password = supplied || generatePassword();
    if (supplied) {
      const policy = passwordPolicyError(supplied, target.email);
      if (policy) return res.status(400).json({ error: policy });
    }

    await prisma.user.update({ where: { id }, data: { password: await bcrypt.hash(password, BCRYPT_COST), mustChangePassword: true, tokenVersion: { increment: 1 } } });

    await logAuditAction({
      action: 'USER_PASSWORD_RESET_BY_ADMIN',
      summary: `Reset password of ${target.email}`,
      userId: req.user.id,
      targetType: 'User',
      targetId: id,
      req
    });

    return res.json({
      message: 'Password reset. Share the new password securely; the user should change it after signing in.',
      ...(supplied ? {} : { temporaryPassword: password })
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
}

/**
 * GET /admin/rbac/roles - the role catalogue and permission matrix, with how many staff hold each role.
 */
async function getRoleCatalog(req, res) {
  try {
    const counts = await prisma.user.groupBy({
      by: ['role'],
      where: { role: { not: 'APPLICANT' }, status: 'ACTIVE' },
      _count: { _all: true }
    });
    const countOf = Object.fromEntries(counts.map((c) => [c.role, c._count._all]));
    const roles = Object.entries(ROLES).map(([key, r]) => ({
      key,
      label: r.label,
      description: r.description,
      legacy: Boolean(r.legacy),
      assignable: ASSIGNABLE_ROLES.includes(key),
      permissions: r.permissions,
      activeUsers: countOf[key] || 0
    }));
    return res.json({
      roles,
      permissions: Object.entries(PERMISSIONS).map(([key, p]) => ({ key, ...p }))
    });
  } catch (error) {
    console.error('Role catalog error:', error);
    return res.status(500).json({ error: 'Failed to load roles.' });
  }
}

/**
 * GET /admin/users/:id/activity - last sign-ins and recent actions by this account.
 */
async function getUserActivity(req, res) {
  try {
    const rows = await prisma.auditLog.findMany({
      where: { userId: req.params.id },
      orderBy: { seq: 'desc' },
      take: 15,
      select: { id: true, action: true, summary: true, outcome: true, ipAddress: true, createdAt: true }
    });
    const lastLogin = rows.find((r) => r.action === 'USER_LOGIN') || (await prisma.auditLog.findFirst({
      where: { userId: req.params.id, action: 'USER_LOGIN' },
      orderBy: { seq: 'desc' },
      select: { createdAt: true, ipAddress: true }
    }));
    return res.json({ lastLogin: lastLogin ? { at: lastLogin.createdAt, ip: lastLogin.ipAddress } : null, recent: rows });
  } catch (error) {
    console.error('User activity error:', error);
    return res.status(500).json({ error: 'Failed to load activity.' });
  }
}

/**
 * POST /admin/users/:id/reset-2fa - lost phone: clears the user's authenticator so they can enrol again.
 */
async function resetUserTwoFactor(req, res) {
  try {
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, email: true } });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    await prisma.user.update({ where: { id: target.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: null, tokenVersion: { increment: 1 } } });
    await logAuditAction({ action: 'USER_2FA_RESET_BY_ADMIN', summary: `Reset two-factor authentication of ${target.email}`, userId: req.user.id, targetType: 'User', targetId: target.id, severity: 'WARNING', req });
    return res.json({ message: 'Two-factor authentication was reset. The user must set it up again.' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to reset two-factor authentication.' });
  }
}

/**
 * DELETE /admin/users/:id - permanently removes a staff account. The audit entry is written first and keeps
 * the details (audit rows are not tied to the account by a foreign key, so history survives).
 */
async function deleteUser(req, res) {
  const { id } = req.params;
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });

  try {
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, status: true, admin: { select: { name: true } }, _count: { select: { evaluations: true } } }
    });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.role === 'APPLICANT') {
      return res.status(400).json({ error: 'Applicant accounts are removed from the Candidates page, not here.' });
    }
    if (String(req.body?.confirmEmail || '').trim().toLowerCase() !== target.email) {
      return res.status(400).json({ error: 'Type the account email exactly to confirm deletion.' });
    }
    if (SUPER_ROLES.includes(target.role) && (await activeSuperAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active super administrator is required.' });
    }
    if (target._count.evaluations > 0) {
      return res.status(409).json({ error: `This account has submitted ${target._count.evaluations} interview evaluation(s). Deleting it would erase those scores, so deactivate it instead.` });
    }

    await logAuditAction({
      action: 'USER_DELETED_BY_ADMIN',
      summary: `Permanently deleted account ${target.email} (${target.role})`,
      userId: req.user.id,
      targetType: 'User',
      targetId: id,
      severity: 'WARNING',
      oldValue: { email: target.email, role: target.role, status: target.status, name: target.admin?.name },
      details: { email: target.email, role: target.role, name: target.admin?.name },
      req
    });

    // Admin profile and notifications cascade; vacancies, interviews and document records they created keep existing.
    await prisma.user.delete({ where: { id } });

    return res.json({ message: `Account ${target.email} was permanently deleted.` });
  } catch (error) {
    console.error('Delete user error:', error);
    return res.status(500).json({ error: 'Failed to delete user.' });
  }
}

module.exports = {
  deleteUser,
  resetUserTwoFactor,
  getRoleCatalog,
  getUserActivity,
  getAllUsers,
  createUser,
  updateUser,
  updateUserStatus,
  updateUserRole,
  resetUserPassword
};
