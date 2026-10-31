import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, downloadFile } from '../utils/api';

const STATUS_STYLE = {
  OFFERED: { bg: '#fef3c7', fg: '#92400e', label: 'Awaiting reply' },
  ACCEPTED: { bg: '#d1fae5', fg: '#065f46', label: 'Accepted' },
  DECLINED: { bg: '#fee2e2', fg: '#991b1b', label: 'Declined' },
  WITHDRAWN: { bg: '#e2e8f0', fg: '#475569', label: 'Withdrawn' },
  JOINED: { bg: '#dbeafe', fg: '#1e40af', label: 'Joined' }
};

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—');
const dateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

function AdminOffers() {
  const [data, setData] = useState({ offers: [], awaiting: [] });
  const [tab, setTab] = useState('awaiting');
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState(null); // application being offered
  const [form, setForm] = useState({ designation: '', salary: '', joiningDate: '', respondBy: '', terms: '' });
  const [open, setOpen] = useState(null); // offer whose onboarding checklist is shown
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest('/admin/offers'));
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fn();
      setMsg({ kind: 'ok', text: res?.message || okText });
      await load();
      return res;
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startIssue = (a) => {
    setIssue(a);
    setForm({ designation: a.job?.position || '', salary: '', joiningDate: '', respondBy: '', terms: '' });
  };

  const submitOffer = async (e) => {
    e.preventDefault();
    const res = await run(() => apiRequest('/admin/offers', { method: 'POST', body: JSON.stringify({ applicationId: issue.id, ...form }) }));
    if (res) { setIssue(null); setTab('offers'); }
  };

  const patch = (offer, body, text) => run(() => apiRequest(`/admin/offers/${offer.id}`, { method: 'PATCH', body: JSON.stringify(body) }), text);

  const toggleItem = async (offer, item) => {
    const res = await patch(offer, { action: 'checklist', key: item.key, done: !item.done }, 'Checklist updated.');
    if (res?.offer) setOpen(res.offer.id);
  };

  const current = open ? data.offers.find((o) => o.id === open) : null;

  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>Offers &amp; onboarding</h2>
          <p>Issue appointment offers to selected candidates, track their reply and run the joining checklist.</p>
        </div>
      </div>

      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}

      <div className="ap-tabs">
        <button className={`ap-tab${tab === 'awaiting' ? ' active' : ''}`} onClick={() => setTab('awaiting')}>To offer ({data.awaiting.length})</button>
        <button className={`ap-tab${tab === 'offers' ? ' active' : ''}`} onClick={() => setTab('offers')}>All offers ({data.offers.length})</button>
      </div>

      {loading && <p>Loading…</p>}

      {!loading && tab === 'awaiting' && (
        <div className="ap-card ap-table-wrap">
          {data.awaiting.length === 0 ? <p style={{ color: '#64748b', margin: 0 }}>No selected candidate is waiting for an offer.</p> : (
            <table style={{ width: '100%' }}>
              <thead><tr><th>Candidate</th><th>Application</th><th>Position</th><th></th></tr></thead>
              <tbody>
                {data.awaiting.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.applicant?.name}</strong></td>
                    <td><Link to={`/admin/applications/${a.id}`}>{a.applicationNumber}</Link></td>
                    <td>{a.job?.position}<div style={{ fontSize: '.75rem', color: '#64748b' }}>{a.job?.department}</div></td>
                    <td style={{ textAlign: 'right' }}><button className="ap-btn solid sm" onClick={() => startIssue(a)}>Issue offer</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {!loading && tab === 'offers' && (
        <div className="ap-card ap-table-wrap">
          {data.offers.length === 0 ? <p style={{ color: '#64748b', margin: 0 }}>No offers have been issued yet.</p> : (
            <table style={{ width: '100%' }}>
              <thead><tr><th>Candidate</th><th>Designation</th><th>Status</th><th>Reply by</th><th>Joining</th><th></th></tr></thead>
              <tbody>
                {data.offers.map((o) => {
                  const st = STATUS_STYLE[o.status] || STATUS_STYLE.OFFERED;
                  const done = (o.checklist || []).filter((c) => c.done).length;
                  return (
                    <tr key={o.id}>
                      <td><strong>{o.application?.applicant?.name}</strong><div style={{ fontSize: '.75rem', color: '#64748b' }}>{o.application?.applicationNumber}</div></td>
                      <td>{o.designation}</td>
                      <td>
                        <span className="ap-pill" style={{ background: st.bg, color: st.fg }}>{st.label}</span>
                        {o.status === 'DECLINED' && o.declineReason && <div style={{ fontSize: '.74rem', color: '#64748b', marginTop: 4 }}>{o.declineReason}</div>}
                      </td>
                      <td>{fmt(o.respondBy)}</td>
                      <td>{fmt(o.joiningDate)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="ap-btn ghost sm" onClick={() => downloadFile(`/admin/offers/${o.id}/letter`, 'offer-letter.pdf').catch((e) => setMsg({ kind: 'err', text: e.message }))}>Letter</button>{' '}
                        {['ACCEPTED', 'JOINED'].includes(o.status) && <button className="ap-btn ghost sm" onClick={() => setOpen(o.id)}>Onboarding {done}/{(o.checklist || []).length}</button>}{' '}
                        {o.status === 'OFFERED' && <button className="ap-btn ghost sm" disabled={busy} onClick={() => run(() => apiRequest(`/admin/offers/${o.id}/resend`, { method: 'POST' }))}>Resend</button>}{' '}
                        {['OFFERED', 'ACCEPTED'].includes(o.status) && <button className="ap-btn danger sm" disabled={busy} onClick={() => { if (window.confirm('Withdraw this offer?')) patch(o, { action: 'withdraw' }, 'Offer withdrawn.'); }}>Withdraw</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {issue && (
        <div className="ap-modal-bg" onClick={() => setIssue(null)}>
          <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitOffer}>
            <h3>Offer to {issue.applicant?.name}</h3>
            <div className="ap-field"><label>Designation *</label><input type="text" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} required /></div>
            <div className="ap-field"><label>Pay / grade</label><input type="text" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} placeholder="e.g. Level 10, ₹57,700 + allowances" /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="ap-field"><label>Reply by</label><input type="date" value={form.respondBy} onChange={(e) => setForm({ ...form, respondBy: e.target.value })} /></div>
              <div className="ap-field"><label>Joining date</label><input type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} /></div>
            </div>
            <div className="ap-field"><label>Terms &amp; conditions</label><textarea rows={4} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} style={{ width: '100%', padding: 10, boxSizing: 'border-box' }} /></div>
            <div className="ap-hint" style={{ marginBottom: 14 }}>The candidate receives an e-mail with the offer letter (PDF) and can accept or decline from their dashboard.</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setIssue(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>{busy ? 'Sending…' : 'Issue offer'}</button>
            </div>
          </form>
        </div>
      )}

      {current && (
        <div className="ap-modal-bg" onClick={() => setOpen(null)}>
          <div className="ap-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Onboarding &mdash; {current.application?.applicant?.name}</h3>
            <div style={{ marginBottom: 14 }}>
              {(current.checklist || []).map((c) => (
                <label key={c.key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #eef0f6', fontSize: '.9rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={c.done} disabled={busy || current.status === 'JOINED'} onChange={() => toggleItem(current, c)} />
                  <span style={{ textDecoration: c.done ? 'line-through' : 'none', color: c.done ? '#94a3b8' : 'inherit' }}>{c.label}</span>
                </label>
              ))}
            </div>
            <div className="ap-field">
              <label>Joining date</label>
              <input type="date" defaultValue={dateInput(current.joiningDate)} disabled={current.status === 'JOINED'} onBlur={(e) => { if (e.target.value && e.target.value !== dateInput(current.joiningDate)) patch(current, { action: 'reschedule-joining', joiningDate: e.target.value }, 'Joining date updated.'); }} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="ap-btn ghost" onClick={() => setOpen(null)}>Close</button>
              {current.status === 'ACCEPTED' && <button className="ap-btn solid" disabled={busy} onClick={() => patch(current, { action: 'joined' }, 'Marked as joined.')}>Mark as joined</button>}
              {current.status === 'JOINED' && <span className="ap-pill" style={{ background: '#dbeafe', color: '#1e40af' }}>Joined {fmt(current.joinedAt)}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminOffers;
