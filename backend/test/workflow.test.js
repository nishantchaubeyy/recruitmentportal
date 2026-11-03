/**
 * Pure logic behind the recruitment-workflow features: 2FA codes, rubric scoring, calendar files,
 * clash detection, e-mail templates, report scheduling and the permission matrix.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789-0123456789-abcdef';

const test = require('node:test');
const assert = require('node:assert/strict');

// A small in-memory stand-in for the database, set before any module that imports the real one.
const interviews = [];
const prismaPath = require.resolve('../src/services/prisma');
require.cache[prismaPath] = {
  id: prismaPath, filename: prismaPath, loaded: true,
  exports: {
    auditLog: {}, emailTemplate: { findUnique: async () => null },
    interview: { findMany: async () => interviews }
  }
};

const totp = require('../src/utils/totp');
const { weightedScore } = require('../src/controllers/rubricController');
const sched = require('../src/services/interviewScheduling');
const templates = require('../src/services/emailTemplates');
const { isDue } = require('../src/services/scheduler');
const { PERMISSIONS, ROLES, hasPermission } = require('../src/constants/permissions');

test('TOTP matches the RFC 6238 test vector and tolerates one step of clock drift', () => {
  // RFC 6238 appendix B, SHA-1, secret "12345678901234567890", T = 59s -> 94287082 (last 6 digits 287082)
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(totp.codeAt(secret, Math.floor(59 / 30)), '287082');
  const now = 1_700_000_000_000;
  const code = totp.codeAt(secret, Math.floor(now / 1000 / 30));
  assert.equal(totp.verifyTotp(secret, code, now), true);
  assert.equal(totp.verifyTotp(secret, code, now + 30_000), true);
  assert.equal(totp.verifyTotp(secret, code, now + 120_000), false);
  assert.equal(totp.verifyTotp(secret, '12345', now), false);
});

test('recovery codes are hashed and case-insensitive', () => {
  const [code] = totp.generateRecoveryCodes(1);
  assert.match(code, /^[0-9A-F]{5}-[0-9A-F]{5}$/);
  assert.equal(totp.hashRecovery(code), totp.hashRecovery(code.toLowerCase()));
});

test('rubric scores are weighted and expressed out of 100', () => {
  const criteria = [{ key: 'a', max: 10, weight: 2 }, { key: 'b', max: 10, weight: 1 }];
  assert.equal(weightedScore(criteria, { a: 10, b: 10 }), 100);
  assert.equal(weightedScore(criteria, { a: 0, b: 0 }), 0);
  assert.equal(weightedScore(criteria, { a: 10, b: 0 }), 66.67);
  assert.equal(weightedScore([{ key: 'x', max: 5, weight: 1 }], { x: 4 }), 80);
});

test('clock strings and date + time combine into the right moment', () => {
  assert.deepEqual(sched.parseClock('2:30 PM'), { h: 14, m: 30 });
  assert.deepEqual(sched.parseClock('12:15 AM'), { h: 0, m: 15 });
  assert.deepEqual(sched.parseClock('12:00 pm'), { h: 12, m: 0 });
  assert.deepEqual(sched.parseClock('09:05'), { h: 9, m: 5 });
  assert.equal(sched.parseClock('noon'), null);
  const d = sched.combineDateAndTime('2026-12-05', '10:30 AM');
  // The clock is read as IST (+05:30) whatever zone the server runs in.
  assert.equal(d.toISOString(), '2026-12-05T05:00:00.000Z');
  assert.equal(sched.formatIstTime(d), '10:30 AM');
  assert.equal(sched.combineDateAndTime('2026-12-05', '4:30 PM').toISOString(), '2026-12-05T11:00:00.000Z');
});

test('calendar invitations are valid iCalendar and escape user text', () => {
  const ics = sched.buildIcs({ id: 'abc', title: 'Panel; A, B', start: '2026-12-05T05:00:00Z', durationMinutes: 45, description: 'Line1\nLine2', location: 'Zoom' });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.match(ics, /DTSTART:20261205T050000Z/);
  assert.match(ics, /DTEND:20261205T054500Z/);
  assert.match(ics, /SUMMARY:Panel\\; A\\, B/);
  assert.match(ics, /DESCRIPTION:Line1\\nLine2/);
  assert.match(sched.buildIcs({ id: 'abc', title: 't', start: new Date(), cancelled: true }), /METHOD:CANCEL/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'lines are folded at 75 octets');
});

test('double-booking: overlapping panelists and candidates are found, back-to-back slots are not', async () => {
  interviews.length = 0;
  interviews.push({
    id: 'i1', status: 'SCHEDULED', scheduledAt: new Date('2026-12-05T10:00:00Z'), date: new Date('2026-12-05T10:00:00Z'), durationMinutes: 30,
    job: { position: 'Professor' }, candidate: { id: 'c1', name: 'Asha' }, candidates: [],
    selectedMembers: [{ memberId: 'm1', member: { id: 'm1', name: 'Dr. Rao' } }]
  });
  const at = (iso, extra = {}) => sched.findConflicts({ start: new Date(iso), durationMinutes: 30, memberIds: ['m1'], candidateIds: ['c1'], ...extra });

  const clash = await at('2026-12-05T10:15:00Z');
  assert.deepEqual(clash.map((c) => c.type).sort(), ['CANDIDATE', 'PANELIST']);
  assert.match(sched.conflictMessage(clash), /already booked/);
  assert.equal((await at('2026-12-05T10:30:00Z')).length, 0, 'starts exactly when the other ends');
  assert.equal((await at('2026-12-05T09:30:00Z')).length, 0, 'ends exactly when the other starts');
  assert.equal((await at('2026-12-05T10:00:00Z', { memberIds: ['m2'], candidateIds: ['c2'] })).length, 0, 'different people');
});

test('e-mail templates fill placeholders, escape HTML and never leak unknown ones', async () => {
  assert.equal(templates.fill('Hi {{name}} {{ missing }}!', { name: 'A' }), 'Hi A !');
  assert.equal(templates.fill('{{x}}', { x: '<b>' }, { html: true }), '&lt;b&gt;');
  const mail = await templates.renderTemplate('TALENT_INVITE', { name: '<script>', position: 'Dean', department: 'Law', deadline: 'soon', link: 'https://example.com/x' });
  assert.ok(!mail.html.includes('<script>'));
  assert.match(mail.html, /<a href="https:\/\/example.com\/x"/);
  assert.match(mail.subject, /Dean/);
  assert.equal(mail.customised, false);
  assert.equal(await templates.renderOverride('TALENT_INVITE', {}), null);
});

test('scheduled reports run once per period, at or after their hour', () => {
  const base = { active: true, frequency: 'WEEKLY', dayOfWeek: 1, dayOfMonth: 1, hour: 8, lastRunAt: null };
  const monday9 = new Date(2026, 10, 2, 9, 0); // Monday 2 Nov 2026
  assert.equal(isDue(base, monday9), true);
  assert.equal(isDue(base, new Date(2026, 10, 2, 7, 0)), false, 'before its hour');
  assert.equal(isDue(base, new Date(2026, 10, 3, 9, 0)), false, 'wrong weekday');
  assert.equal(isDue({ ...base, lastRunAt: new Date(2026, 10, 2, 8, 5) }, monday9), false, 'already sent today');
  assert.equal(isDue({ ...base, active: false }, monday9), false);
  assert.equal(isDue({ ...base, frequency: 'MONTHLY', dayOfMonth: 2 }, monday9), true);
});

test('permission matrix: every role grants only known permissions, and only approvers can approve', () => {
  for (const [role, r] of Object.entries(ROLES)) {
    for (const p of r.permissions) assert.ok(PERMISSIONS[p], `${role} grants unknown permission ${p}`);
  }
  assert.equal(hasPermission('SUPER_ADMIN', 'vacancies.approve'), true);
  assert.equal(hasPermission('ADMIN', 'vacancies.approve'), true, 'legacy admin behaves as a super admin');
  assert.equal(hasPermission('HR_ADMIN', 'vacancies.approve'), false);
  assert.equal(hasPermission('HR_USER', 'applications.decide'), false);
  assert.equal(hasPermission('HR_USER', 'offers.manage'), false);
  assert.equal(hasPermission('COMMITTEE_MEMBER', 'applications.view'), false);
  assert.equal(hasPermission('COMMITTEE_MEMBER', 'evaluations.submit'), true);
});
