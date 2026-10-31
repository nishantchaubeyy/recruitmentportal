import React, { useState, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';

const STATUS_CHOICES = [
  ['UNDER_REVIEW', 'Under review'],
  ['SHORTLISTED', 'Shortlisted'],
  ['WAITLISTED', 'Waitlisted'],
  ['REJECTED', 'Not selected'],
  ['SELECTED', 'Selected (final decision)']
];

/** Action bar for the applications table: move many candidates to a stage, or e-mail them, in one go. */
function BulkBar({ ids, onClear, onDone }) {
  const { can } = useContext(AuthContext);
  const [status, setStatus] = useState('');
  const [comment, setComment] = useState('');
  const [mail, setMail] = useState(null); // { subject, message } when the e-mail dialog is open
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!can('applications.bulk')) return null;
  const choices = STATUS_CHOICES.filter(([k]) => k !== 'SELECTED' || can('applications.decide'));

  const run = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest(`/applications/bulk/${path}`, { method: 'POST', body: JSON.stringify({ ids, ...body }) });
      setResult(res);
      setConfirm(false);
      setMail(null);
      onDone?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const failures = result ? result.results.filter((r) => !r.ok) : [];

  return (
    <>
      {ids.length > 0 && (
        <div className="no-print" style={{ position: 'sticky', top: 70, zIndex: 50, background: '#1e1b4b', color: '#fff', borderRadius: 14, padding: '10px 16px', margin: '0 0 14px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', boxShadow: '0 8px 24px rgba(30,27,75,.3)' }}>
          <strong style={{ fontSize: '.88rem' }}>{ids.length} selected</strong>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ padding: '7px 10px', borderRadius: 9, border: 0, fontSize: '.84rem' }} aria-label="Move to stage">
            <option value="">Move to…</option>
            {choices.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <button className="ap-btn sm" style={{ background: '#fff' }} disabled={!status} onClick={() => setConfirm(true)}>Apply</button>
          <button className="ap-btn sm" style={{ background: '#fff' }} onClick={() => setMail({ subject: '', message: 'Dear {{name}},\n\n\n\nRegards,\nRecruitment Cell' })}>E-mail</button>
          <button className="ap-btn sm" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.4)' }} onClick={onClear}>Clear</button>
        </div>
      )}

      {confirm && (
        <div className="ap-modal-bg" onClick={() => setConfirm(false)}>
          <div className="ap-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Move {ids.length} application(s)?</h3>
            <p style={{ fontSize: '.9rem' }}>They will be moved to <strong>{(STATUS_CHOICES.find(([k]) => k === status) || [])[1]}</strong>. Each candidate is notified, and applications that cannot make this move are skipped and listed afterwards.</p>
            {error && <div className="ap-alert err">{error}</div>}
            <div className="ap-field"><label>Comment (optional, added to each history entry)</label><input type="text" value={comment} onChange={(e) => setComment(e.target.value)} /></div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="ap-btn ghost" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy} onClick={() => run('status', { status, comment })}>{busy ? 'Working…' : 'Confirm'}</button>
            </div>
          </div>
        </div>
      )}

      {mail && (
        <div className="ap-modal-bg" onClick={() => setMail(null)}>
          <form className="ap-modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); run('email', mail); }}>
            <h3>E-mail {ids.length} candidate(s)</h3>
            {error && <div className="ap-alert err">{error}</div>}
            <div className="ap-field"><label>Subject *</label><input type="text" value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} required /></div>
            <div className="ap-field">
              <label>Message *</label>
              <textarea rows={9} value={mail.message} onChange={(e) => setMail({ ...mail, message: e.target.value })} required style={{ width: '100%', padding: 10, boxSizing: 'border-box', fontFamily: 'inherit' }} />
              <div className="ap-hint">Placeholders: {'{{name}}'}, {'{{position}}'}, {'{{applicationNumber}}'}.</div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setMail(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
            </div>
          </form>
        </div>
      )}

      {result && (
        <div className={`ap-alert ${failures.length ? 'err' : 'ok'}`} role="status">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span>{result.message}</span>
            <button className="ap-link-btn" onClick={() => setResult(null)}>Dismiss</button>
          </div>
          {failures.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontWeight: 500 }}>
              {failures.slice(0, 10).map((f) => <li key={f.id}>{f.number || f.id}: {f.error}</li>)}
              {failures.length > 10 && <li>and {failures.length - 10} more</li>}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

export default BulkBar;
