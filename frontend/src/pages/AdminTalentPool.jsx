import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../utils/api';

const STATUS_LABEL = { WAITLISTED: 'Waitlisted', REJECTED: 'Not selected', CLOSED: 'Closed' };

function AdminTalentPool() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState({ people: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  const [jobs, setJobs] = useState([]);
  const [jobId, setJobId] = useState('');
  const [matches, setMatches] = useState(null);
  const [picked, setPicked] = useState([]);

  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({ tags: '', note: '' });
  const [busy, setBusy] = useState(false);

  const search = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page });
      if (q) qs.set('q', q);
      if (type) qs.set('type', type);
      if (status) qs.set('status', status);
      if (tag) qs.set('tag', tag);
      setRes(await apiRequest(`/admin/talent-pool?${qs}`));
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [q, type, status, tag, page]);

  useEffect(() => { search(); }, [search]);

  useEffect(() => {
    apiRequest('/admin/vacancies').then((list) => {
      const rows = Array.isArray(list) ? list : list.vacancies || list.jobs || [];
      setJobs(rows.filter((j) => j.status === 'PUBLISHED'));
    }).catch(() => {});
  }, []);

  const loadMatches = async (id) => {
    setJobId(id);
    setPicked([]);
    setMatches(null);
    if (!id) return;
    try { setMatches(await apiRequest(`/admin/talent-pool/matches/${id}`)); } catch (err) { setMsg({ kind: 'err', text: err.message }); }
  };

  const invite = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiRequest('/admin/talent-pool/invite', { method: 'POST', body: JSON.stringify({ jobId, applicantIds: picked }) });
      setMsg({ kind: 'ok', text: r.message });
      setPicked([]);
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest(`/admin/talent-pool/${editing.applicantId}`, { method: 'PUT', body: JSON.stringify(draft) });
      setEditing(null);
      search();
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pages = Math.max(1, Math.ceil(res.total / res.pageSize));

  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>Talent pool</h2>
          <p>Past candidates who were waitlisted or not selected. Tag them, keep notes, and invite them when a matching vacancy opens.</p>
        </div>
      </div>
      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}

      <div className="ap-card" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 8px' }}>Invite to a vacancy</h3>
        <div className="ap-toolbar" style={{ marginBottom: matches ? 12 : 0 }}>
          <select value={jobId} onChange={(e) => loadMatches(e.target.value)}>
            <option value="">Choose an open vacancy…</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.position} — {j.department}</option>)}
          </select>
          {matches && <button className="ap-btn solid" disabled={busy || picked.length === 0} onClick={invite}>Invite {picked.length || ''} selected</button>}
        </div>
        {matches && (matches.matches.length === 0 ? <p className="ap-hint">No past candidates look like a match for this vacancy.</p> : (
          <div className="ap-table-wrap">
            <table style={{ width: '100%' }}>
              <thead><tr><th></th><th>Candidate</th><th>Previously applied for</th><th>Match</th></tr></thead>
              <tbody>
                {matches.matches.map((m) => (
                  <tr key={m.applicantId}>
                    <td><input type="checkbox" checked={picked.includes(m.applicantId)} onChange={() => toggle(m.applicantId)} /></td>
                    <td><strong>{m.name}</strong><div style={{ fontSize: '.75rem', color: '#64748b' }}>{m.email}</div></td>
                    <td>{m.lastPosition}<div style={{ fontSize: '.75rem', color: '#64748b' }}>{m.lastDepartment}</div></td>
                    <td style={{ fontSize: '.8rem' }}><span className="ap-pill">{m.score >= 5 ? 'Strong' : m.score >= 3 ? 'Good' : 'Possible'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      <div className="ap-toolbar">
        <input type="text" placeholder="Search name, position, skills…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">All types</option><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option><option value="CUSTOM">Custom</option>
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Any outcome</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="text" placeholder="Tag" value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }} style={{ minWidth: 100 }} />
      </div>

      <div className="ap-card ap-table-wrap">
        {loading ? <p>Loading…</p> : res.people.length === 0 ? <p style={{ color: '#64748b', margin: 0 }}>No candidates found.</p> : (
          <table style={{ width: '100%' }}>
            <thead><tr><th>Candidate</th><th>Last applied for</th><th>Outcome</th><th>Tags &amp; notes</th><th></th></tr></thead>
            <tbody>
              {res.people.map((p) => (
                <tr key={p.applicantId}>
                  <td><strong>{p.name}</strong><div style={{ fontSize: '.75rem', color: '#64748b' }}>{p.email}{p.mobile ? ` · ${p.mobile}` : ''}</div></td>
                  <td>{p.lastPosition}<div style={{ fontSize: '.75rem', color: '#64748b' }}>{p.lastDepartment}</div></td>
                  <td><span className="ap-pill">{STATUS_LABEL[p.lastStatus] || p.lastStatus}</span>{!p.available && <div style={{ fontSize: '.72rem', color: '#b45309', marginTop: 4 }}>In another process</div>}</td>
                  <td style={{ maxWidth: 260, fontSize: '.8rem' }}>
                    {p.tags && p.tags.split(',').map((t) => <span key={t} className="ap-pill" style={{ marginRight: 4 }}>{t.trim()}</span>)}
                    {p.note && <div style={{ color: '#64748b', marginTop: 4 }}>{p.note}</div>}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <Link className="ap-btn ghost sm" to={`/admin/applications/${p.applicationId}`}>Open</Link>{' '}
                    <button className="ap-btn ghost sm" onClick={() => { setEditing(p); setDraft({ tags: p.tags, note: p.note }); }}>Tag / note</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pages > 1 && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', alignItems: 'center', marginTop: 14 }}>
            <button className="ap-btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span style={{ fontSize: '.84rem' }}>Page {page} of {pages}</span>
            <button className="ap-btn ghost sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </div>

      {editing && (
        <div className="ap-modal-bg" onClick={() => setEditing(null)}>
          <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveNote}>
            <h3>{editing.name}</h3>
            <div className="ap-field"><label>Tags (comma separated)</label><input type="text" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} placeholder="e.g. strong-research, call-back" /></div>
            <div className="ap-field"><label>Private note</label><textarea rows={4} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} style={{ width: '100%', padding: 10, boxSizing: 'border-box' }} /></div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default AdminTalentPool;
