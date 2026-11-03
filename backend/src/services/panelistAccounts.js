const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('./prisma');
const { logAuditAction } = require('./auditService');
const { sendStaffCredentialsEmail } = require('./emailService');

const BCRYPT_COST = 12;

function temporaryPassword() {
  const pick = (chars) => chars[crypto.randomInt(chars.length)];
  const all = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*';
  let value = pick('ABCDEFGHJKLMNPQRSTUVWXYZ') + pick('abcdefghijkmnpqrstuvwxyz') + pick('23456789') + pick('!@#$%&*');
  while (value.length < 14) value += pick(all);
  return value.split('').sort(() => crypto.randomInt(3) - 1).join('');
}

const siteBase = () => (process.env.PUBLIC_SITE_URL || 'https://intranet.dypiu.ac.in').replace(/\/+$/, '');

/**
 * A panelist has to sign in to score, so anyone assigned to an interview without a login gets one: a selection
 * committee account (interviews and scoring only) with a temporary password, e-mailed to them. Someone who already
 * has an account is left alone. Never throws: a failure here must not stop the interview being scheduled.
 * Returns [{ email, status: 'CREATED' | 'EXISTS' | 'SKIPPED' | 'FAILED' }].
 */
async function ensurePanelistAccounts(members, actor) {
  const results = [];
  const seen = new Set();
  for (const member of members || []) {
    const email = String(member?.email || '').trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    try {
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
      if (existing) {
        results.push({ email, status: existing.role === 'APPLICANT' ? 'SKIPPED' : 'EXISTS' });
        if (existing.role === 'APPLICANT') console.warn(`[Panelist] ${email} already has an applicant account; no committee login was created.`);
        continue;
      }
      const password = temporaryPassword();
      const user = await prisma.user.create({
        data: {
          email,
          password: await bcrypt.hash(password, BCRYPT_COST),
          role: 'COMMITTEE_MEMBER',
          status: 'ACTIVE',
          mustChangePassword: true,
          admin: { create: { name: member.name || email } }
        }
      });
      await sendStaffCredentialsEmail({
        to: email,
        name: member.name || email,
        password,
        roleLabel: 'Interview Panelist (Selection Committee)',
        loginUrl: `${siteBase()}/recruitment/admin/login`
      });
      if (actor?.id) {
        await logAuditAction({ action: 'PANELIST_ACCOUNT_CREATED', userId: actor.id, targetType: 'User', targetId: user.id, details: { email, name: member.name } });
      }
      results.push({ email, status: 'CREATED' });
    } catch (err) {
      console.error(`[Panelist] Could not create a login for ${email}:`, err.message);
      results.push({ email, status: 'FAILED' });
    }
  }
  return results;
}

module.exports = { ensurePanelistAccounts };
