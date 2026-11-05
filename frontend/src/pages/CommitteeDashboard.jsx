import React, { useState, useEffect, useRef } from 'react';
import Toast from '../components/Toast';
import { apiRequest } from '../utils/api';

const RECOMMENDATIONS = [
  ['RECOMMEND', 'Recommend for selection'],
  ['RECOMMEND_WITH_RESERVATION', 'Recommend with reservation'],
  ['DO_NOT_RECOMMEND', 'Do not recommend']
];

const parseScores = (raw) => { try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } };
const candidateNames = (iv) => {
  const list = (iv.candidates || []).map((c) => c.candidate?.name).filter(Boolean);
  return list.length ? list : [iv.candidate?.name || 'Candidate'];
};

/** Seconds left to change a submitted sheet, judged on the server's clock (offset = server - browser at load time). */
const secondsLeft = (evaluation, offset, now) => (evaluation?.editableUntil
  ? Math.max(0, Math.ceil((new Date(evaluation.editableUntil).getTime() - (now + offset)) / 1000))
  : 0);
const clock = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

function CommitteeDashboard() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selected, setSelected] = useState(null);
  const [scores, setScores] = useState({});
  const [recommendation, setRecommendation] = useState('RECOMMEND');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [recuse, setRecuse] = useState(null); // interview being declined
  const [reason, setReason] = useState('');
  const [now, setNow] = useState(Date.now());
  const offset = useRef(0); // server clock minus browser clock

  async function load() {
    try {
      setLoading(true);
      const list = (await apiRequest('/committee/assignments')) || [];
      const stamp = list.flatMap((iv) => iv.evaluations || []).find((e) => e.serverNow)?.serverNow;
      if (stamp) offset.current = new Date(stamp).getTime() - Date.now();
      setAssignments(list);
    } catch (err) {
      setError(err.message || 'Failed to load your assignments.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  // One ticking clock drives every countdown on the page.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // An open edit form closes itself when its window ends.
  const editingLeft = selected ? secondsLeft(selected.evaluations?.[0], offset.current, now) : 0;
  useEffect(() => {
    if (selected?.evaluations?.[0] && editingLeft === 0) {
      setSelected(null);
      setError('');
      setSuccess('');
      load();
    }
  }, [editingLeft, selected]);

  const open = (iv) => {
    const mine = iv.evaluations?.[0];
    const prior = parseScores(mine?.scores);
    const initial = {};
    (iv.rubric?.criteria || []).forEach((c) => { initial[c.key] = prior[c.key] ?? ''; });
    setScores(initial);
    setRecommendation(mine?.recommendation || 'RECOMMEND');
    setRemarks(mine?.remarks || '');
    setError('');
    setSelected(iv);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const numeric = Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Number(v)]));
      await apiRequest(`/interviews/${selected.id}/evaluation`, { method: 'POST', body: JSON.stringify({ scores: numeric, recommendation, remarks }) });
      setSuccess(selected.evaluations?.[0] ? 'Your scores were updated.' : 'Your score sheet has been recorded. You can change it for 2 minutes.');
      setSelected(null);
      load();
    } catch (err) {
      setError(err.message || 'Failed to submit the evaluation.');
    } finally {
      setBusy(false);
    }
  };

  const submitRecusal = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest(`/interviews/${recuse.id}/recuse`, { method: 'POST', body: JSON.stringify({ reason }) });
      setSuccess(res.message);
      setRecuse(null);
      setReason('');
      load();
    } catch (err) {
      setError(err.message || 'Could not record the recusal.');
    } finally {
      setBusy(false);
    }
  };

  const criteria = selected?.rubric?.criteria || [];
  const preview = (() => {
    if (!criteria.length) return null;
    const totalW = criteria.reduce((s, c) => s + c.weight, 0);
    const got = criteria.reduce((s, c) => s + ((Number(scores[c.key]) || 0) / c.max) * c.weight, 0);
    return Math.round((got / totalW) * 10000) / 100;
  })();

  return (
    <div style={{ maxWidth: 1050 }}>
      <div className="ap-head">
        <div>
          <h2>My evaluations</h2>
          <p>Score the candidates on interviews you sit on. Your scores are confidential and independent of the other panelists.</p>
        </div>
      </div>

      {error && !selected && !recuse && <div className="ap-alert err">{error}</div>}
      <Toast message={success} onClose={() => setSuccess('')} />

      {loading ? <p>Loading…</p> : assignments.length === 0 ? (
        <div className="ap-card"><p style={{ margin: 0, color: '#64748b' }}>No interviews are assigned to you right now.</p></div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {assignments.map((iv) => {
            const done = iv.evaluations?.[0];
            const left = secondsLeft(done, offset.current, now);
            const when = new Date(iv.scheduledAt || iv.date);
            return (
              <div key={iv.id} className="ap-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: '1.02rem' }}>{candidateNames(iv).join(', ')}</strong>
                  {done ? <span className="ap-pill" style={{ background: '#d1fae5', color: '#065f46' }}>Scored {done.totalScore}</span> : <span className="ap-pill" style={{ background: '#fef3c7', color: '#92400e' }}>To score</span>}
                </div>
                <div style={{ fontSize: '.84rem', color: '#64748b', margin: '4px 0 12px' }}>{iv.job?.position} &middot; {iv.job?.department}</div>
                <div className="ap-card-soft" style={{ fontSize: '.84rem', marginBottom: 12 }}>
                  {when.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  {iv.rubric && <div style={{ color: '#64748b', marginTop: 4 }}>Sheet: {iv.rubric.name}</div>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {!done && <button className="ap-btn solid sm" onClick={() => open(iv)} disabled={!iv.rubric}>Score candidate</button>}
                  {done && left > 0 && <button className="ap-btn solid sm" onClick={() => open(iv)}>Edit my scores &middot; {clock(left)}</button>}
                  {done && left === 0 && <span style={{ fontSize: '.84rem', color: '#64748b', alignSelf: 'center' }}>Scores are final</span>}
                  {!done && <button className="ap-btn danger sm" onClick={() => { setRecuse(iv); setReason(''); setError(''); }}>I have a conflict</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="ap-modal-bg" onClick={() => setSelected(null)}>
          <form className="ap-modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
            <h3>{candidateNames(selected).join(', ')}</h3>
            <p className="ap-hint" style={{ marginTop: 0 }}>{selected.job?.position} &middot; {selected.rubric?.name}</p>
            {error && <div className="ap-alert err">{error}</div>}
            {selected.evaluations?.[0] && (
              <div className="ap-alert" style={{ background: editingLeft <= 30 ? '#fee2e2' : '#fef3c7', color: editingLeft <= 30 ? '#991b1b' : '#92400e', fontWeight: 700 }}>
                Time left to change your scores: {clock(editingLeft)}. After this your scores are final.
              </div>
            )}
            {criteria.map((c) => (
              <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                <label htmlFor={`cr-${c.key}`} style={{ fontSize: '.88rem', fontWeight: 600 }}>{c.label}<span className="ap-hint" style={{ display: 'block', margin: 0 }}>weight {c.weight}</span></label>
                <input id={`cr-${c.key}`} type="number" min="0" max={c.max} step="0.5" value={scores[c.key]} onChange={(e) => setScores({ ...scores, [c.key]: e.target.value })} placeholder={`0–${c.max}`} required />
              </div>
            ))}
            {preview != null && <div className="ap-card-soft" style={{ margin: '4px 0 14px', fontSize: '.9rem' }}>Weighted total: <strong>{preview}</strong> / 100</div>}
            <div className="ap-field">
              <label>Recommendation *</label>
              <select value={recommendation} onChange={(e) => setRecommendation(e.target.value)}>{RECOMMENDATIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </div>
            <div className="ap-field">
              <label>Confidential remarks</label>
              <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} style={{ width: '100%', padding: 10, boxSizing: 'border-box' }} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setSelected(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={busy}>{busy ? 'Saving…' : 'Submit scores'}</button>
            </div>
          </form>
        </div>
      )}

      {recuse && (
        <div className="ap-modal-bg" onClick={() => setRecuse(null)}>
          <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitRecusal}>
            <h3>Declare a conflict of interest</h3>
            <p style={{ fontSize: '.88rem', marginTop: 0 }}>You will be removed from this interview and will not see the candidate's details. HR is told and the reason is kept in the audit log.</p>
            {error && <div className="ap-alert err">{error}</div>}
            <div className="ap-field">
              <label>Reason * (at least 10 characters)</label>
              <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={10} style={{ width: '100%', padding: 10, boxSizing: 'border-box' }} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setRecuse(null)}>Cancel</button>
              <button className="ap-btn danger" disabled={busy}>Recuse myself</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default CommitteeDashboard;
