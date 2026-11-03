import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { apiRequest } from '../utils/api';

const REC = {
  RECOMMEND: ['Recommend', '#d1fae5', '#065f46'],
  RECOMMEND_WITH_RESERVATION: ['With reservation', '#fef3c7', '#92400e'],
  DO_NOT_RECOMMEND: ['Do not recommend', '#fee2e2', '#991b1b']
};
const STATUS = {
  SCORED: ['Scored', '#d1fae5', '#065f46'],
  PENDING: ['Pending', '#fef3c7', '#92400e'],
  RECUSED: ['Recused', '#e2e8f0', '#475569']
};

const pill = ([label, bg, fg]) => <span className="ap-pill" style={{ background: bg, color: fg }}>{label}</span>;
const when = (iv) => new Date(iv.scheduledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const stamp = (d) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

function AdminEvaluations() {
  const [rows, setRows] = useState([]);
  const [panels, setPanels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [panelId, setPanelId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const query = new URLSearchParams();
      if (panelId) query.set('panelId', panelId);
      if (status) query.set('status', status);
      setRows((await apiRequest(`/interviews/evaluations-overview?${query}`)) || []);
    } catch (err) {
      setError(err.message || 'Failed to load evaluations.');
    } finally {
      setLoading(false);
    }
  }, [panelId, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { apiRequest('/admin/panels').then((p) => setPanels(Array.isArray(p) ? p : [])).catch(() => {}); }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((iv) => [
      iv.job?.position, iv.job?.department, iv.job?.vacancyNumber, iv.panel?.name,
      ...iv.candidates.map((c) => c.name), ...iv.panelists.map((p) => p.name)
    ].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [rows, search]);

  const toggle = (id) => setOpen((o) => ({ ...o, [id]: !o[id] }));

  return (
    <div style={{ maxWidth: 1200 }}>
      <div className="ap-head">
        <div>
          <h2>All evaluations</h2>
          <p>Every interview with its panel, each panelist's status and every score sheet in full.</p>
        </div>
      </div>

      <div className="ap-card" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input placeholder="Search candidate, panelist, vacancy…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 260px', padding: '8px 10px' }} />
        <select value={panelId} onChange={(e) => setPanelId(e.target.value)} style={{ padding: '8px 10px' }}>
          <option value="">All panels</option>
          {panels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ padding: '8px 10px' }}>
          <option value="">All interviews</option>
          <option value="complete">Fully scored</option>
          <option value="pending">Scores pending</option>
        </select>
      </div>

      {error && <div className="ap-alert err">{error}</div>}
      {loading ? <p>Loading…</p> : shown.length === 0 ? (
        <div className="ap-card"><p style={{ margin: 0, color: '#64748b' }}>No interviews match.</p></div>
      ) : shown.map((iv) => {
        const isOpen = open[iv.id] ?? false;
        const criteria = iv.rubric?.criteria || [];
        return (
          <div key={iv.id} className="ap-card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', cursor: 'pointer' }} onClick={() => toggle(iv.id)}>
              <div>
                <strong style={{ fontSize: '1.05rem' }}>{iv.candidates.map((c) => c.name).join(', ')}</strong>
                <div style={{ fontSize: '.86rem', color: '#64748b', marginTop: 2 }}>
                  {iv.job?.position} &middot; {iv.job?.department}{iv.job?.vacancyNumber ? ` · ${iv.job.vacancyNumber}` : ''}
                </div>
                <div style={{ fontSize: '.84rem', color: '#64748b', marginTop: 2 }}>
                  {iv.panel?.name || 'No panel'} &middot; {when(iv)}{iv.rubric ? ` · Sheet: ${iv.rubric.name}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                  {iv.complete ? pill(['Fully scored', '#d1fae5', '#065f46']) : pill([`${iv.scoredCount}/${iv.panelistCount} scored`, '#fef3c7', '#92400e'])}
                  {iv.average != null && <strong style={{ fontSize: '1.1rem' }}>Avg {iv.average}<span style={{ fontSize: '.8rem', color: '#64748b' }}> / 100</span></strong>}
                </div>
                <div style={{ fontSize: '.8rem', color: '#64748b', marginTop: 6 }}>{isOpen ? 'Hide details ▲' : 'Show details ▼'}</div>
              </div>
            </div>

            {isOpen && (
              <div style={{ marginTop: 14 }}>
                {iv.panelists.length === 0 ? <p style={{ color: '#64748b' }}>No panelists were assigned to this interview.</p> : (
                  <div className="ap-table-wrap">
                    <table className="ap-table">
                      <thead>
                        <tr>
                          <th>Panelist</th>
                          <th>Status</th>
                          {criteria.map((c) => <th key={c.key} title={`weight ${c.weight}`}>{c.label} <span style={{ fontWeight: 400 }}>/{c.max}</span></th>)}
                          <th>Total /100</th>
                          <th>Recommendation</th>
                          <th>Submitted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {iv.panelists.map((p) => (
                          <tr key={p.email}>
                            <td><strong>{p.name}</strong><div style={{ fontSize: '.78rem', color: '#64748b' }}>{p.designation ? `${p.designation} · ` : ''}{p.email}</div></td>
                            <td>{pill(STATUS[p.status])}</td>
                            {criteria.map((c) => <td key={c.key}>{p.sheet?.scores?.[c.key] ?? '—'}</td>)}
                            <td><strong>{p.sheet ? p.sheet.total : '—'}</strong></td>
                            <td>{p.sheet ? pill(REC[p.sheet.recommendation] || [p.sheet.recommendation, '#e2e8f0', '#475569']) : '—'}</td>
                            <td style={{ fontSize: '.8rem' }}>{p.sheet ? stamp(p.sheet.submittedAt) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {iv.panelists.some((p) => p.sheet?.remarks || p.recusalReason) && (
                  <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                    {iv.panelists.filter((p) => p.sheet?.remarks).map((p) => (
                      <div key={`r-${p.email}`} className="ap-card-soft" style={{ fontSize: '.86rem' }}>
                        <strong>{p.name}'s remarks:</strong> {p.sheet.remarks}
                      </div>
                    ))}
                    {iv.panelists.filter((p) => p.recusalReason).map((p) => (
                      <div key={`c-${p.email}`} className="ap-card-soft" style={{ fontSize: '.86rem' }}>
                        <strong>{p.name} recused:</strong> {p.recusalReason}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default AdminEvaluations;
