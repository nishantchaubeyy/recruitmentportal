const prisma = require('./prisma');

const ACTIVE = ['SCHEDULED', 'RESCHEDULED'];

/** "10:00 AM", "2:30 pm" or "14:30" -> { h, m } (24h) or null. */
function parseClock(text) {
  const m = String(text || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'pm';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  return h < 24 && min < 60 ? { h, m: min } : null;
}

const IST = 'Asia/Kolkata';

/** A calendar date (Date / "YYYY-MM-DD") plus a clock string -> the instant, reading the clock as IST whatever the server's zone. */
function combineDateAndTime(dateInput, timeText) {
  const base = new Date(dateInput);
  if (Number.isNaN(base.getTime())) return null;
  const clock = parseClock(timeText);
  if (!clock) return base;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(dateInput))
    ? String(dateInput)
    : base.toLocaleDateString('en-CA', { timeZone: IST });
  const hh = String(clock.h).padStart(2, '0');
  const mm = String(clock.m).padStart(2, '0');
  return new Date(`${day}T${hh}:${mm}:00+05:30`);
}

/** "4:30 PM" for an instant, in IST. */
function formatIstTime(date) {
  const parts = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(date));
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
}

function startOfInterview(iv) {
  if (iv.scheduledAt) return new Date(iv.scheduledAt);
  return combineDateAndTime(iv.date, iv.startTime || iv.time) || new Date(iv.date);
}

const endOfInterview = (iv) => new Date(startOfInterview(iv).getTime() + (Number(iv.durationMinutes) || 30) * 60000);

/**
 * Who is double-booked? Looks at interviews overlapping [start, start + duration).
 * memberIds are PanelMember ids; candidateIds are Applicant ids.
 */
async function findConflicts({ start, durationMinutes = 30, memberIds = [], candidateIds = [], excludeInterviewId = null }) {
  const from = new Date(start);
  if (Number.isNaN(from.getTime())) return [];
  const to = new Date(from.getTime() + (Number(durationMinutes) || 30) * 60000);

  const near = await prisma.interview.findMany({
    where: {
      status: { in: ACTIVE },
      ...(excludeInterviewId ? { id: { not: excludeInterviewId } } : {}),
      date: { gte: new Date(from.getTime() - 36 * 3600000), lte: new Date(to.getTime() + 36 * 3600000) }
    },
    include: {
      selectedMembers: { include: { member: { select: { id: true, name: true } } } },
      candidates: { include: { candidate: { select: { id: true, name: true } } } },
      candidate: { select: { id: true, name: true } },
      job: { select: { position: true } }
    }
  });

  const conflicts = [];
  for (const iv of near) {
    const s = startOfInterview(iv);
    const e = endOfInterview(iv);
    if (!(s < to && e > from)) continue;
    const when = s.toISOString();
    for (const sm of iv.selectedMembers || []) {
      if (memberIds.includes(sm.memberId)) conflicts.push({ type: 'PANELIST', name: sm.member?.name || 'Panelist', interviewId: iv.id, position: iv.job?.position, at: when });
    }
    const booked = new Map();
    if (iv.candidate) booked.set(iv.candidate.id, iv.candidate.name);
    for (const c of iv.candidates || []) booked.set(c.candidateId, c.candidate?.name);
    for (const id of candidateIds) {
      if (booked.has(id)) conflicts.push({ type: 'CANDIDATE', name: booked.get(id) || 'Candidate', interviewId: iv.id, position: iv.job?.position, at: when });
    }
  }
  return conflicts;
}

function conflictMessage(conflicts) {
  const lines = conflicts.slice(0, 4).map((c) => `${c.name} (${c.type === 'PANELIST' ? 'panelist' : 'candidate'}) is already booked at ${new Date(c.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
  return `Scheduling clash: ${lines.join('; ')}${conflicts.length > 4 ? ` and ${conflicts.length - 4} more` : ''}.`;
}

const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold long lines at 75 octets as RFC 5545 requires. */
function fold(line) {
  const out = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

/** An .ics invitation for one interview. */
function buildIcs({ id, title, start, durationMinutes = 30, location, description, url, organizerEmail, attendees = [], cancelled = false, sequence = 0 }) {
  const end = new Date(new Date(start).getTime() + (Number(durationMinutes) || 30) * 60000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DYPIU Recruitment//Interviews//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${cancelled ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:interview-${id}@dypiu-recruitment`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SEQUENCE:${sequence}`,
    `SUMMARY:${icsText(title)}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`
  ];
  if (location) lines.push(`LOCATION:${icsText(location)}`);
  if (description) lines.push(`DESCRIPTION:${icsText(description)}`);
  if (url) lines.push(`URL:${url}`);
  if (organizerEmail) lines.push(`ORGANIZER:mailto:${organizerEmail}`);
  for (const a of attendees) if (a.email) lines.push(`ATTENDEE;CN=${icsText(a.name || a.email)};RSVP=TRUE:mailto:${a.email}`);
  lines.push('BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Interview in 30 minutes', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** ICS as a mail attachment (shape used by emailService). */
function icsAttachment(ics, name = 'interview.ics') {
  return { filename: name, content: Buffer.from(ics, 'utf8'), contentType: 'text/calendar; method=REQUEST; charset=utf-8' };
}

module.exports = { parseClock, combineDateAndTime, formatIstTime, startOfInterview, endOfInterview, findConflicts, conflictMessage, buildIcs, icsAttachment };
