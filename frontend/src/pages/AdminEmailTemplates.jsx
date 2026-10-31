import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../utils/api';

function AdminEmailTemplates() {
  const [data, setData] = useState({ provider: null, templates: [] });
  const [activeKey, setActiveKey] = useState('');
  const [draft, setDraft] = useState({ subject: '', body: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const pick = useCallback((t) => { setActiveKey(t.key); setDraft({ subject: t.subject, body: t.body }); }, []);

  const load = useCallback(async (keep) => {
    try {
      const res = await apiRequest('/admin/email-templates');
      setData(res);
      const target = res.templates.find((t) => t.key === (keep || activeKey)) || res.templates[0];
      if (target) pick(target);
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [activeKey, pick]);
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const tpl = data.templates.find((t) => t.key === activeKey);
  const dirty = tpl && (draft.subject !== tpl.subject || draft.body !== tpl.body);

  const act = async (key, fn) => {
    setBusy(key);
    setMsg(null);
    try {
      const res = await fn();
      setMsg({ kind: 'ok', text: res.message });
      return true;
    } catch (err) {
      setMsg({ kind: 'err', text: err.message });
      return false;
    } finally {
      setBusy('');
    }
  };

  const save = async () => { if (await act('save', () => apiRequest(`/admin/email-templates/${activeKey}`, { method: 'PUT', body: JSON.stringify(draft) }))) load(activeKey); };
  const reset = async () => {
    if (!window.confirm('Go back to the built-in wording?')) return;
    if (await act('reset', () => apiRequest(`/admin/email-templates/${activeKey}`, { method: 'DELETE' }))) load(activeKey);
  };
  const test = () => act('test', () => apiRequest(`/admin/email-templates/${activeKey}/test`, { method: 'POST', body: JSON.stringify(draft) }));

  const insert = (v) => setDraft((d) => ({ ...d, body: `${d.body}{{${v}}}` }));

  if (loading) return <p>Loading…</p>;

  return (
    <div>
      <div className="ap-head">
        <div>
          <h2>E-mail templates</h2>
          <p>Change the wording of the e-mails candidates receive. Use placeholders such as {'{{name}}'} &mdash; they are filled in for each person.</p>
        </div>
      </div>

      {data.provider && !data.provider.configured && (
        <div className="ap-alert err">E-mail is not configured on the server, so nothing is delivered yet. Test sends will report this too.</div>
      )}
      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}

      <div className="ap-tabs" style={{ flexWrap: 'wrap' }}>
        {data.templates.map((t) => (
          <button key={t.key} className={`ap-tab${t.key === activeKey ? ' active' : ''}`} onClick={() => pick(t)}>
            {t.label}{t.customised && ' •'}
          </button>
        ))}
      </div>

      {tpl && (
        <div className="ap-card">
          <p className="ap-hint" style={{ marginTop: 0 }}>{tpl.description} {tpl.customised ? 'Using your custom wording.' : 'Using the built-in wording.'}</p>
          <div className="ap-field">
            <label htmlFor="tpl-subject">Subject</label>
            <input id="tpl-subject" type="text" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
          </div>
          <div className="ap-field">
            <label htmlFor="tpl-body">Message</label>
            <textarea id="tpl-body" rows={12} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} style={{ width: '100%', padding: 12, boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: 1.5 }} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <span className="ap-hint">Insert placeholder: </span>
            {tpl.vars.map((v) => <button key={v} type="button" className="ap-btn ghost sm" style={{ margin: '2px 4px 2px 0' }} onClick={() => insert(v)}>{v}</button>)}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="ap-btn solid" onClick={save} disabled={!dirty || busy === 'save'}>Save</button>
            <button className="ap-btn ghost" onClick={test} disabled={busy === 'test'}>Send me a test</button>
            {tpl.customised && <button className="ap-btn danger" onClick={reset} disabled={busy === 'reset'}>Reset to built-in</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminEmailTemplates;
