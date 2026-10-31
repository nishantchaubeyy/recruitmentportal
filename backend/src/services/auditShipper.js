const fs = require('fs');
const path = require('path');
const prisma = require('./prisma');

/**
 * Off-box copy of the audit log, so wiping the database cannot erase the trail.
 *   AUDIT_SHIP_DIR=/mnt/backup/audit   append NDJSON files (one per day) to this folder (a mounted share, for example)
 *   AUDIT_SHIP_URL=https://...         POST batches of records as JSON to this endpoint
 *   AUDIT_SHIP_TOKEN=...               sent as "Authorization: Bearer ..." with AUDIT_SHIP_URL
 * The position reached is kept in <AUDIT_SHIP_DIR or UPLOAD_DIR>/.audit-shipped. Nothing happens when neither is set.
 */
const enabled = () => Boolean(process.env.AUDIT_SHIP_DIR || process.env.AUDIT_SHIP_URL);
const stateFile = () => path.join(process.env.AUDIT_SHIP_DIR || process.env.UPLOAD_DIR || process.cwd(), '.audit-shipped');

function readState() {
  try { return Number(fs.readFileSync(stateFile(), 'utf8')) || 0; } catch { return 0; }
}

async function shipNewRecords() {
  if (!enabled()) return { shipped: 0, enabled: false };
  let last = readState();
  let shipped = 0;
  for (;;) {
    const rows = await prisma.auditLog.findMany({ where: { seq: { gt: last } }, orderBy: { seq: 'asc' }, take: 500 });
    if (rows.length === 0) break;

    if (process.env.AUDIT_SHIP_DIR) {
      fs.mkdirSync(process.env.AUDIT_SHIP_DIR, { recursive: true });
      const byDay = new Map();
      for (const r of rows) {
        const day = new Date(r.createdAt).toISOString().slice(0, 10);
        byDay.set(day, (byDay.get(day) || '') + JSON.stringify(r) + '\n');
      }
      for (const [day, text] of byDay) fs.appendFileSync(path.join(process.env.AUDIT_SHIP_DIR, `audit-${day}.ndjson`), text);
    }
    if (process.env.AUDIT_SHIP_URL) {
      const res = await fetch(process.env.AUDIT_SHIP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(process.env.AUDIT_SHIP_TOKEN ? { Authorization: `Bearer ${process.env.AUDIT_SHIP_TOKEN}` } : {}) },
        body: JSON.stringify({ records: rows })
      });
      if (!res.ok) throw new Error(`Audit shipping endpoint answered ${res.status}`);
    }

    last = rows[rows.length - 1].seq;
    shipped += rows.length;
    fs.writeFileSync(stateFile(), String(last));
  }
  return { shipped, enabled: true, lastSeq: last };
}

function status() {
  return { enabled: enabled(), target: process.env.AUDIT_SHIP_DIR ? 'folder' : (process.env.AUDIT_SHIP_URL ? 'endpoint' : null), shippedUpToSeq: enabled() ? readState() : null };
}

module.exports = { shipNewRecords, status, enabled };
