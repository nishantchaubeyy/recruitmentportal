const prisma = require('./prisma');
const { ROLES } = require('../constants/permissions');

/** Roles whose members hold at least one of the permissions. */
function rolesWith(...permissions) {
  return Object.entries(ROLES)
    .filter(([, r]) => permissions.some((p) => r.permissions.includes(p)))
    .map(([key]) => key);
}

/**
 * In-app notification for every active staff member who holds one of the permissions.
 * Never throws: a failed notification must not fail the action that caused it.
 */
async function notifyStaff({ permissions, content, type = null, link = null, exceptUserId = null }) {
  try {
    const roles = rolesWith(...[].concat(permissions));
    if (roles.length === 0) return 0;
    const users = await prisma.user.findMany({
      where: { role: { in: roles }, status: 'ACTIVE', ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
      select: { id: true }
    });
    if (users.length === 0) return 0;
    await prisma.notification.createMany({ data: users.map((u) => ({ userId: u.id, content, type, link })) });
    return users.length;
  } catch (error) {
    console.warn('[notifyStaff] failed:', error.message);
    return 0;
  }
}

/** In-app notification for one user (never throws). */
async function notifyUser({ userId, content, type = null, link = null }) {
  try {
    if (!userId) return;
    await prisma.notification.create({ data: { userId, content, type, link } });
  } catch (error) {
    console.warn('[notifyUser] failed:', error.message);
  }
}

module.exports = { notifyStaff, notifyUser, rolesWith };
