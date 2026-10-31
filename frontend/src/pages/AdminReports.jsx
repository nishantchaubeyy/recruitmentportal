import React, { useState, useEffect, useCallback, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';

const STAGE_LABEL = { SUBMITTED: 'Submitted', UNDER_REVIEW: 'Under review', SHORTLISTED: 'Shortlisted', INTERVIEW_SCHEDULED: 'Interview', SELECTED: 'Selected' };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function saveCsv(name, headers, rows) {
  const text = [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function Stat({ label, value, hint }) {
  return (
    <div className="ap-card" style={{ flex: '1 1 170px' }}>
      <div style={{ fontSize: '.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '.5px' }}>{label}</div>
      <div style={{ fontSize: '1.7rem', fontWeight: 800, margin: '4px 0' }}>{value ?? '—'}</div>
      {hint && <div style={{ fontSize: '.76rem', color: '#64748b' }}>{hint}</div>}
    </div>
  );
}

function SummaryTab() {
  const [report, setReport] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/reports').then(setReport).catch((e) => setError(e.message)); }, []);
  return (
    <div className="ap-card ap-table-wrap">
      {error && <div className="ap-alert err">{error}</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span className="ap-hint">Job-wise totals and pipeline breakdown.</span>
        <button className="ap-btn ghost sm" disabled={!report.length} onClick={() => saveCsv('recruitment_report', ['Position', 'Type', 'Department', 'Posted', 'Applications', 'Shortlisted', 'Rejected', 'Under review'], report.map((j) => [j.position, j.type, j.department, new Date(j.postedDate).toLocaleDateString('en-IN'), j.totalApplications, j.shortlisted, j.rejected, j.underReview]))}>Download CSV</button>
      </div>
      {report.length === 0 ? <p style={{ color: '#64748b', margin: 0 }}>No openings found.</p> : (
        <table style={{ width: '100%' }}>
          <thead><tr><th>Position</th><th>Department</th><th>Type</th><th>Posted</th><th>Applications</th><th>Shortlisted</th><th>Rejected</th><th>Under review</th></tr></thead>
          <tbody>
            {report.map((j) => (
              <tr key={j.jobId}>
                <td><strong>{j.position}</strong></td><td>{j.department}</td><td><span className="ap-pill">{j.type}</span></td>
                <td>{new Date(j.postedDate).toLocaleDateString('en-IN')}</td><td><strong>{j.totalApplications}</strong></td>
                <td>{j.shortlisted}</td><td>{j.rejected}</td><td>{j.underReview}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AnalyticsTab() {
  const [filters, setFilters] = useState({ from: '', to: '', type: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, k === 'to' ? `${v}T23:59:59` : v); });
      setData(await apiRequest(`/reports/analytics?${qs}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [filters]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="ap-alert err">{error}</div>;
  if (!data) return <p>Loading…</p>;
  const top = data.funnel[0]?.count || 1;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="ap-toolbar" style={{ marginBottom: 0 }}>
        <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} aria-label="From date" />
        <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} aria-label="To date" />
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
          <option value="">All vacancy types</option><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option><option value="CUSTOM">Custom</option>
        </select>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Stat label="Applications" value={data.totals.applications} hint={`${data.totals.active} in progress`} />
        <Stat label="Selected" value={data.totals.selected} />
        <Stat label="Avg. time to hire" value={data.timeToHire.averageDays != null ? `${data.timeToHire.averageDays} d` : '—'} hint={`median ${data.timeToHire.medianDays ?? '—'} d · ${data.timeToHire.hires} hire(s)`} />
        <Stat label="First response" value={data.firstResponseDays.averageDays != null ? `${data.firstResponseDays.averageDays} d` : '—'} hint="submission to first HR action" />
      </div>

      <div className="ap-card">
        <h3 style={{ margin: '0 0 12px' }}>Recruitment funnel</h3>
        {data.funnel.map((f) => (
          <div key={f.stage} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.84rem', marginBottom: 3 }}>
              <span>{STAGE_LABEL[f.stage] || f.stage}</span>
              <span><strong>{f.count}</strong> <span style={{ color: '#64748b' }}>&middot; {f.ofTotal}% of all &middot; {f.ofPrevious}% of previous</span></span>
            </div>
            <div style={{ background: '#eef0f6', borderRadius: 6, height: 10 }}>
              <div style={{ width: `${Math.max((f.count / top) * 100, f.count ? 2 : 0)}%`, height: '100%', background: '#4f46e5', borderRadius: 6 }} />
            </div>
          </div>
        ))}
      </div>

      <div className="ap-card ap-table-wrap">
        <h3 style={{ margin: '0 0 12px' }}>Time spent in each stage</h3>
        <table style={{ width: '100%' }}>
          <thead><tr><th>Stage</th><th>Average (days)</th><th>Median (days)</th><th>Candidates</th></tr></thead>
          <tbody>{data.timeInStage.map((s) => <tr key={s.stage}><td>{STAGE_LABEL[s.stage] || s.stage}</td><td>{s.averageDays ?? '—'}</td><td>{s.medianDays ?? '—'}</td><td>{s.samples}</td></tr>)}</tbody>
        </table>
      </div>

      <div className="ap-card ap-table-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <h3 style={{ margin: '0 0 12px' }}>By department</h3>
          <button className="ap-btn ghost sm" onClick={() => saveCsv('by_department', ['Department', 'Applications', 'Shortlisted', 'Interviewed', 'Selected'], data.byDepartment.map((d) => [d.department, d.applications, d.shortlisted, d.interviewed, d.selected]))}>CSV</button>
        </div>
        <table style={{ width: '100%' }}>
          <thead><tr><th>Department</th><th>Applications</th><th>Shortlisted</th><th>Interviewed</th><th>Selected</th></tr></thead>
          <tbody>{data.byDepartment.map((d) => <tr key={d.department}><td>{d.department}</td><td>{d.applications}</td><td>{d.shortlisted}</td><td>{d.interviewed}</td><td>{d.selected}</td></tr>)}</tbody>
        </table>
      </div>

      <div className="ap-card ap-table-wrap">
        <h3 style={{ margin: '0 0 12px' }}>By category</h3>
        <table style={{ width: '100%' }}>
          <thead><tr><th>Category</th><th>Applications</th><th>Shortlisted</th><th>Selected</th></tr></thead>
          <tbody>{data.byCategory.map((c) => <tr key={c.category}><td>{c.category}</td><td>{c.applications}</td><td>{c.shortlisted}</td><td>{c.selected}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function ReservationsTab() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/reports/reservations').then(setRows).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="ap-alert err">{error}</div>;
  if (!rows) return <p>Loading…</p>;
  if (rows.length === 0) return <div className="ap-card"><p style={{ margin: 0, color: '#64748b' }}>No vacancy has category-wise posts yet. Add them when creating or editing a vacancy.</p></div>;
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div><button className="ap-btn ghost sm" onClick={() => saveCsv('reservation_roster', ['Vacancy', 'Position', 'Department', 'Category', 'Posts', 'Filled', 'Vacant'], rows.flatMap((r) => r.categories.map((c) => [r.vacancyNumber, r.position, r.department, c.category, c.posts, c.filled, c.vacant])))}>Download CSV</button></div>
      {rows.map((r) => (
        <div key={r.jobId} className="ap-card ap-table-wrap">
          <h3 style={{ margin: '0 0 2px', fontSize: '1rem' }}>{r.position}</h3>
          <div className="ap-hint" style={{ marginBottom: 10 }}>{r.vacancyNumber} &middot; {r.department} &middot; {r.numPositions} post(s)</div>
          <table style={{ width: '100%' }}>
            <thead><tr><th>Category</th><th>Posts</th><th>Filled</th><th>Vacant</th></tr></thead>
            <tbody>
              {r.categories.map((c) => (
                <tr key={c.category}>
                  <td>{c.category}</td><td>{c.posts}</td>
                  <td>{c.filled}{c.over && <span className="ap-pill" style={{ background: '#fee2e2', color: '#991b1b', marginLeft: 6 }}>Over quota</span>}</td>
                  <td>{c.vacant}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

const blankSchedule = () => ({ id: null, name: 'Weekly recruitment summary', recipients: '', frequency: 'WEEKLY', dayOfWeek: 1, dayOfMonth: 1, hour: 8, active: true });

function SchedulesTab({ canSchedule }) {
  const [rows, setRows] = useState([]);
  const [edit, setEdit] = useState(null);
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => apiRequest('/reports/schedules').then(setRows).catch((e) => setMsg({ kind: 'err', text: e.message })), []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fn();
      setMsg({ kind: 'ok', text: res?.message || okText });
      await load();
      return true;
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (await act(() => apiRequest(edit.id ? `/reports/schedules/${edit.id}` : '/reports/schedules', { method: edit.id ? 'PUT' : 'POST', body: JSON.stringify(edit) }), 'Schedule saved.')) setEdit(null);
  };

  const when = (s) => `${s.frequency === 'WEEKLY' ? `Every ${DAYS[s.dayOfWeek]}` : `Day ${s.dayOfMonth} of each month`} at ${String(s.hour).padStart(2, '0')}:00`;

  return (
    <div>
      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        {canSchedule && <button className="ap-btn solid" onClick={() => setEdit(blankSchedule())}>New scheduled report</button>}
        <button className="ap-btn ghost" onClick={async () => { try { setPreview(await apiRequest('/reports/preview')); } catch (err) { setMsg({ kind: 'err', text: err.message }); } }}>Preview the e-mail</button>
      </div>

      <div className="ap-card ap-table-wrap">
        {rows.length === 0 ? <p style={{ margin: 0, color: '#64748b' }}>No scheduled reports. Set one up to e-mail the Registrar or Deans automatically.</p> : (
          <table style={{ width: '100%' }}>
            <thead><tr><th>Report</th><th>Recipients</th><th>When</th><th>Last sent</th><th></th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong>{!s.active && <span className="ap-pill" style={{ marginLeft: 6, background: '#e2e8f0', color: '#475569' }}>Paused</span>}</td>
                  <td style={{ fontSize: '.8rem', maxWidth: 240, wordBreak: 'break-word' }}>{s.recipients}</td>
                  <td>{when(s)}</td>
                  <td style={{ fontSize: '.8rem' }}>{s.lastRunAt ? new Date(s.lastRunAt).toLocaleString('en-IN') : 'Never'}{s.lastStatus && <div style={{ color: '#64748b' }}>{s.lastStatus}</div>}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {canSchedule && <>
                      <button className="ap-btn ghost sm" disabled={busy} onClick={() => act(() => apiRequest(`/reports/schedules/${s.id}/run`, { method: 'POST' }))}>Send now</button>{' '}
                      <button className="ap-btn ghost sm" onClick={() => setEdit({ ...s })}>Edit</button>{' '}
                      <button className="ap-btn danger sm" disabled={busy} onClick={() => { if (window.confirm('Delete this schedule?')) act(() => apiRequest(`/reports/schedules/${s.id}`, { method: 'DELETE' })); }}>Delete</button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {edit && (
        <div className="ap-modal-bg" onClick={() => setEdit(null)}>
          <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h3>{edit.id ? 'Edit scheduled report' : 'New scheduled report'}</h3>
            <div className="ap-field"><label>Name *</label><input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></div>
            <div className="ap-field"><label>Recipients * (comma separated e-mails)</label><input type="text" value={edit.recipients} onChange={(e) => setEdit({ ...edit, recipients: e.target.value })} placeholder="registrar@dypiu.ac.in, dean@dypiu.ac.in" required /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <div className="ap-field"><label>Repeat</label>
                <select value={edit.frequency} onChange={(e) => setEdit({ ...edit, frequency: e.target.value })}><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select>
              </div>
              {edit.frequency === 'WEEKLY' ? (
                <div className="ap-field"><label>Day</label>
                  <select value={edit.dayOfWeek} onChange={(e) => setEdit({ ...edit, dayOfWeek: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
                </div>
              ) : (
                <div className="ap-field"><label>Day of month</label><input type="number" min="1" max="28" value={edit.dayOfMonth} onChange={(e) => setEdit({ ...edit, dayOfMonth: Number(e.target.value) })} /></div>
              )}
              <div className="ap-field"><label>Hour (0&ndash;23)</label><input type="number" min="0" max="23" value={edit.hour} onChange={(e) => setEdit({ ...edit, hour: Number(e.target.value) })} /></div>
            </div>
            <label style={{ fontSize: '.86rem', display: 'block', marginBottom: 14 }}><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>Save</button>
            </div>
          </form>
        </div>
      )}

      {preview && (
        <div className="ap-modal-bg" onClick={() => setPreview(null)}>
          <div className="ap-modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
            <h3>{preview.subject}</h3>
            <iframe title="Report preview" sandbox="" srcDoc={preview.html} style={{ width: '100%', height: 460, border: '1px solid #e2e8f0', borderRadius: 10 }} />
            <div style={{ textAlign: 'right', marginTop: 12 }}><button className="ap-btn ghost" onClick={() => setPreview(null)}>Close</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminReports() {
  const { can } = useContext(AuthContext);
  const [tab, setTab] = useState('analytics');
  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>Analytics &amp; reports</h2>
          <p>Funnel, time-to-hire, category-wise roster and automatic e-mailed reports.</p>
        </div>
      </div>
      <div className="ap-tabs" style={{ flexWrap: 'wrap' }}>
        {[['analytics', 'Analytics'], ['summary', 'Vacancy summary'], ['reservations', 'Reservation roster'], ['schedules', 'Scheduled reports']].map(([k, label]) => (
          <button key={k} className={`ap-tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'analytics' && <AnalyticsTab />}
      {tab === 'summary' && <SummaryTab />}
      {tab === 'reservations' && <ReservationsTab />}
      {tab === 'schedules' && <SchedulesTab canSchedule={can('reports.schedule')} />}
    </div>
  );
}

export default AdminReports;
