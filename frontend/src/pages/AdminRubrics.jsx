import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../utils/api';

const APPLIES = { ANY: 'Any vacancy', TEACHING: 'Teaching', NON_TEACHING: 'Non-teaching', CUSTOM: 'Custom' };
const blank = () => ({ id: null, name: '', appliesTo: 'ANY', isDefault: false, active: true, criteria: [{ key: '', label: '', max: 10, weight: 1 }] });

function AdminRubrics() {
  const [rubrics, setRubrics] = useState([]);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRubrics(await apiRequest('/admin/rubrics')); } catch (err) { setMsg({ kind: 'err', text: err.message }); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const setCrit = (i, patch) => setEdit((e) => ({ ...e, criteria: e.criteria.map((c, k) => (k === i ? { ...c, ...patch } : c)) }));
  const addCrit = () => setEdit((e) => ({ ...e, criteria: [...e.criteria, { key: '', label: '', max: 10, weight: 1 }] }));
  const dropCrit = (i) => setEdit((e) => ({ ...e, criteria: e.criteria.filter((_, k) => k !== i) }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const body = JSON.stringify({ ...edit, criteria: edit.criteria.map((c) => ({ ...c, max: Number(c.max), weight: Number(c.weight) })) });
    try {
      await apiRequest(edit.id ? `/admin/rubrics/${edit.id}` : '/admin/rubrics', { method: edit.id ? 'PUT' : 'POST', body });
      setEdit(null);
      setMsg({ kind: 'ok', text: 'Rubric saved.' });
      load();
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r) => {
    if (!window.confirm(`Remove "${r.name}"?`)) return;
    try {
      const res = await apiRequest(`/admin/rubrics/${r.id}`, { method: 'DELETE' });
      setMsg({ kind: 'ok', text: res.message });
      load();
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    }
  };

  const totalWeight = edit ? edit.criteria.reduce((s, c) => s + (Number(c.weight) || 0), 0) : 0;

  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>Interview scoring rubrics</h2>
          <p>Define what panel members score and how much each criterion counts. The final score is weighted and shown out of 100.</p>
        </div>
        <button className="ap-btn solid" onClick={() => setEdit(blank())}>New rubric</button>
      </div>
      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}
      {loading && <p>Loading…</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
        {rubrics.map((r) => (
          <div key={r.id} className="ap-card" style={{ opacity: r.active ? 1 : 0.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>{r.name}</h3>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <span className="ap-pill">{APPLIES[r.appliesTo]}</span>
                {r.isDefault && <span className="ap-pill" style={{ background: '#d1fae5', color: '#065f46' }}>Default</span>}
                {!r.active && <span className="ap-pill" style={{ background: '#e2e8f0', color: '#475569' }}>Off</span>}
              </div>
            </div>
            <ul style={{ margin: '12px 0', paddingLeft: 18, fontSize: '.84rem', color: '#334155' }}>
              {r.criteria.map((c) => <li key={c.key}>{c.label} <span style={{ color: '#94a3b8' }}>&middot; 0&ndash;{c.max}, weight {c.weight}</span></li>)}
            </ul>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="ap-btn ghost sm" onClick={() => setEdit({ ...r })}>Edit</button>
              <button className="ap-btn danger sm" onClick={() => remove(r)}>Remove</button>
            </div>
          </div>
        ))}
      </div>

      {edit && (
        <div className="ap-modal-bg" onClick={() => setEdit(null)}>
          <form className="ap-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h3>{edit.id ? 'Edit rubric' : 'New rubric'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
              <div className="ap-field"><label>Name *</label><input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></div>
              <div className="ap-field"><label>Used for</label>
                <select value={edit.appliesTo} onChange={(e) => setEdit({ ...edit, appliesTo: e.target.value })}>
                  {Object.entries(APPLIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>

            <div style={{ fontSize: '.78rem', fontWeight: 700, color: '#475569', marginBottom: 6 }}>Criteria</div>
            {edit.criteria.map((c, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 70px 70px 32px', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                <input type="text" placeholder="Criterion, e.g. Subject knowledge" value={c.label} onChange={(e) => setCrit(i, { label: e.target.value })} required />
                <input type="number" min="1" max="100" title="Maximum score" value={c.max} onChange={(e) => setCrit(i, { max: e.target.value })} required />
                <input type="number" min="0.1" step="0.1" title="Weight" value={c.weight} onChange={(e) => setCrit(i, { weight: e.target.value })} required />
                <button type="button" className="ap-btn danger sm" onClick={() => dropCrit(i)} disabled={edit.criteria.length <= 1} aria-label="Remove criterion">&times;</button>
              </div>
            ))}
            <div className="ap-hint" style={{ marginBottom: 10 }}>Columns: criterion &middot; maximum score &middot; weight. Total weight {totalWeight.toFixed(1)}.</div>
            <button type="button" className="ap-btn ghost sm" onClick={addCrit} disabled={edit.criteria.length >= 15}>Add criterion</button>

            <div style={{ display: 'flex', gap: 18, margin: '16px 0', fontSize: '.86rem' }}>
              <label><input type="checkbox" checked={edit.isDefault} onChange={(e) => setEdit({ ...edit, isDefault: e.target.checked })} /> Default rubric</label>
              <label><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>Save rubric</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default AdminRubrics;
