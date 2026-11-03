import React, { useState, useContext } from 'react';
import PasswordInput from '../components/PasswordInput';
import { useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';

/** Staff self-service: display name, password and two-factor authentication. */
function AdminProfile() {
  const { user, login, refreshUser } = useContext(AuthContext);
  const [params] = useSearchParams();
  const [msg, setMsg] = useState(null); // { kind: 'ok' | 'err', text }
  const [busy, setBusy] = useState('');

  const [name, setName] = useState(user?.name || '');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const [setup, setSetup] = useState(null); // { secret, otpauthUrl }
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [off, setOff] = useState({ password: '', code: '' });

  const flash = (kind, text) => { setMsg({ kind, text }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const act = async (key, fn) => {
    setBusy(key);
    setMsg(null);
    try { await fn(); } catch (err) { flash('err', err.message); } finally { setBusy(''); }
  };

  const saveName = (e) => {
    e.preventDefault();
    act('name', async () => {
      await apiRequest('/auth/profile', { method: 'PUT', body: JSON.stringify({ name }) });
      await refreshUser();
      flash('ok', 'Profile updated.');
    });
  };

  const changePassword = (e) => {
    e.preventDefault();
    act('pw', async () => {
      const res = await apiRequest('/auth/change-password', { method: 'POST', body: JSON.stringify(pw) });
      // Every older session was signed out; keep this one going with the fresh token.
      if (res.token && res.user) login(res.token, res.user);
      setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
      flash('ok', 'Password changed. Other devices have been signed out.');
    });
  };

  const startSetup = () => act('setup', async () => {
    setSetup(await apiRequest('/auth/2fa/setup', { method: 'POST' }));
    setCode('');
  });

  const enable = (e) => {
    e.preventDefault();
    act('enable', async () => {
      const res = await apiRequest('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) });
      setRecovery(res.recoveryCodes);
      setSetup(null);
      await refreshUser();
    });
  };

  const disable = (e) => {
    e.preventDefault();
    act('disable', async () => {
      await apiRequest('/auth/2fa/disable', { method: 'POST', body: JSON.stringify(off) });
      setOff({ password: '', code: '' });
      await refreshUser();
      flash('ok', 'Two-factor authentication is off.');
    });
  };

  const forced = user?.mustChangePassword || user?.twoFactorRequired;

  return (
    <div style={{ maxWidth: 760 }}>
      <div className="ap-head">
        <div>
          <h2>My account</h2>
          <p>{user?.email} &middot; {(user?.role || '').replace(/_/g, ' ')}</p>
        </div>
      </div>

      {(forced || params.get('setup')) && forced && (
        <div className="ap-alert err">
          {user.mustChangePassword && 'Your password is temporary. Choose a new one to continue. '}
          {user.twoFactorRequired && !user.totpEnabled && 'Your role requires two-factor authentication. Turn it on below to continue.'}
        </div>
      )}
      {msg && <div className={`ap-alert ${msg.kind}`}>{msg.text}</div>}

      <div className="ap-card" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 12px' }}>Profile</h3>
        <form onSubmit={saveName}>
          <div className="ap-field">
            <label htmlFor="pf-name">Display name</label>
            <input id="pf-name" type="text" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <button className="ap-btn solid" disabled={busy === 'name'}>Save</button>
        </form>
      </div>

      <div className="ap-card" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 12px' }}>Change password</h3>
        <form onSubmit={changePassword}>
          {!user.mustChangePassword && (
            <div className="ap-field">
            <label htmlFor="pf-cur">Current password</label>
            <PasswordInput id="pf-cur" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
            </div>
          )}
          <div className="ap-field">
            <label htmlFor="pf-new">New password</label>
            <PasswordInput id="pf-new" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
            <div className="ap-hint">At least 10 characters with upper and lower case, a number and a symbol.</div>
          </div>
          <div className="ap-field">
            <label htmlFor="pf-conf">Confirm new password</label>
            <PasswordInput id="pf-conf" autoComplete="new-password" value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} required />
          </div>
          <button className="ap-btn solid" disabled={busy === 'pw'}>Change password</button>
        </form>
      </div>

      <div className="ap-card">
        <h3 style={{ margin: '0 0 4px' }}>Two-factor authentication</h3>
        <p className="ap-hint" style={{ marginTop: 0 }}>
          Status: <span className="ap-pill" style={user?.totpEnabled ? { background: '#d1fae5', color: '#065f46' } : { background: '#fee2e2', color: '#991b1b' }}>{user?.totpEnabled ? 'On' : 'Off'}</span>
        </p>

        {recovery && (
          <div className="ap-alert ok">
            <div style={{ marginBottom: 8 }}>Two-factor authentication is on. Save these recovery codes somewhere safe &mdash; each works once and they will not be shown again.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6, fontFamily: 'monospace' }}>
              {recovery.map((c) => <code key={c}>{c}</code>)}
            </div>
            <button className="ap-btn sm" style={{ marginTop: 10 }} onClick={() => setRecovery(null)}>I have saved them</button>
          </div>
        )}

        {!user?.totpEnabled && !setup && (
          <button className="ap-btn solid" onClick={startSetup} disabled={busy === 'setup'}>Set up two-factor authentication</button>
        )}

        {!user?.totpEnabled && setup && (
          <form onSubmit={enable}>
            <ol style={{ paddingLeft: 18, fontSize: '.88rem', lineHeight: 1.6 }}>
              <li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…).</li>
              <li>Add an account using &ldquo;enter a setup key&rdquo; and type this key (time-based):
                <div style={{ fontFamily: 'monospace', fontSize: '1.05rem', background: '#f1f5f9', padding: '8px 12px', borderRadius: 8, margin: '6px 0', wordBreak: 'break-all', userSelect: 'all' }}>{setup.secret}</div>
                <a href={setup.otpauthUrl} style={{ fontSize: '.8rem' }}>Open in authenticator app (on a phone)</a>
              </li>
              <li>Enter the 6-digit code the app shows:</li>
            </ol>
            <div className="ap-field" style={{ maxWidth: 220 }}>
              <input type="text" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" required style={{ letterSpacing: 4, textAlign: 'center' }} />
            </div>
            <button className="ap-btn solid" disabled={busy === 'enable'}>Turn on</button>
          </form>
        )}

        {user?.totpEnabled && !recovery && (
          <form onSubmit={disable}>
            <p className="ap-hint">To turn it off, confirm your password and a current code.</p>
            <div className="ap-field" style={{ maxWidth: 320 }}>
              <label htmlFor="off-pw">Password</label>
              <PasswordInput id="off-pw" value={off.password} onChange={(e) => setOff({ ...off, password: e.target.value })} required />
            </div>
            <div className="ap-field" style={{ maxWidth: 320 }}>
              <label htmlFor="off-code">Authenticator code</label>
              <input id="off-code" type="text" inputMode="numeric" maxLength={6} value={off.code} onChange={(e) => setOff({ ...off, code: e.target.value })} required />
            </div>
            <button className="ap-btn danger" disabled={busy === 'disable'}>Turn off</button>
          </form>
        )}
      </div>
    </div>
  );
}

export default AdminProfile;
