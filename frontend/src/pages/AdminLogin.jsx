import React, { useContext, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import { homePathForRole, isStaffRole } from '../utils/status';

function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const finish = (data) => {
    if (!isStaffRole(data.user.role)) throw new Error('Access denied. This login is restricted to staff accounts.');
    login(data.token, data.user);
    if (data.user.mustChangePassword || data.user.twoFactorRequired) navigate('/admin/profile?setup=1', { replace: true });
    else navigate(homePathForRole(data.user.role), { replace: true });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (challenge) {
        const data = await apiRequest('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ challengeToken: challenge, code }) });
        finish(data);
        return;
      }
      if (!email || !password) throw new Error('Please fill in all fields.');
      const data = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (data.twoFactorRequired && data.challengeToken) {
        setChallenge(data.challengeToken);
        return;
      }
      finish(data);
    } catch (err) {
      setError(err.message);
      if (challenge && /expired/i.test(err.message)) { setChallenge(null); setCode(''); }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="al-shell">
      <style>{`
        .al-shell { min-height: 100dvh; display: grid; grid-template-columns: minmax(360px, .86fr) minmax(520px, 1.14fr); background: #f6f8f7; color: #0f172a; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
        .al-intro { position: relative; overflow: hidden; display: flex; flex-direction: column; min-height: 100dvh; padding: clamp(28px, 4vw, 64px); box-sizing: border-box; color: #fff; background-color: #0f1f2e; background-image: linear-gradient(145deg, rgba(15, 31, 46, 0.92) 0%, rgba(16, 45, 37, 0.88) 58%, rgba(11, 25, 44, 0.82) 150%), url('${import.meta.env.BASE_URL}DYPIU.png'); background-size: cover; background-position: center; }
        .al-intro::before { content: ''; position: absolute; width: 460px; height: 460px; right: -220px; bottom: -180px; border: 1px solid rgba(255,255,255,.12); border-radius: 50%; box-shadow: 0 0 0 80px rgba(255,255,255,.025), 0 0 0 160px rgba(255,255,255,.018); }
        .al-brand { position: relative; z-index: 1; display: inline-flex; align-items: center; color: #ffffff; text-decoration: none; border-bottom: 1px solid rgba(255, 255, 255, 0.12); padding-bottom: 16px; width: 100%; }
        .al-brand-title { margin: 0; font-family: Inter, 'Plus Jakarta Sans', system-ui, sans-serif; font-size: 20px; font-weight: 600; color: #ffffff; letter-spacing: 0.2px; line-height: 1.3; }
        @media (max-width: 640px) {
          .al-brand-title { font-size: 17px; }
        }
        .al-copy { position: relative; z-index: 1; max-width: 570px; margin: auto 0; padding: 58px 0; }
        .al-kicker { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 18px; color: #86efac; font-size: .72rem; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
        .al-kicker::before { content: ''; width: 22px; height: 2px; background: #22c55e; }
        .al-copy h1 { max-width: 540px; margin: 0; font-size: clamp(2.1rem, 4vw, 4.4rem); line-height: 1.03; letter-spacing: -.055em; }
        .al-copy > p { max-width: 480px; margin: 22px 0 30px; color: rgba(255,255,255,.72); font-size: 1rem; line-height: 1.7; }
        .al-features { display: grid; gap: 12px; }
        .al-feature { display: flex; align-items: center; gap: 11px; color: rgba(255,255,255,.88); font-size: .84rem; font-weight: 700; }
        .al-feature i { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; background: rgba(34,197,94,.16); color: #86efac; font-style: normal; }
        .al-intro-foot { position: relative; z-index: 1; color: rgba(255,255,255,.48); font-size: .72rem; }
        .al-main { display: grid; align-content: center; min-width: 0; padding: clamp(24px, 6vw, 88px); box-sizing: border-box; }
        .al-main-inner { width: 100%; max-width: 500px; margin: 0 auto; }
        .al-back { display: inline-flex; align-items: center; gap: 7px; margin-bottom: 26px; color: #64748b; text-decoration: none; font-size: .82rem; font-weight: 700; }
        .al-back:hover { color: #078052; }
        .al-card { padding: clamp(24px, 4vw, 42px); border: 1px solid #dce6e1; border-radius: 24px; background: rgba(255,255,255,.95); box-shadow: 0 24px 70px rgba(15,23,42,.11); }
        .al-lock { width: 48px; height: 48px; display: grid; place-items: center; margin-bottom: 22px; border-radius: 14px; background: #eaf6f0; color: #078052; }
        .al-eyebrow { margin: 0 0 7px; color: #078052; font-size: .7rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
        .al-card h2 { margin: 0; font-size: clamp(1.65rem, 3vw, 2.1rem); line-height: 1.15; letter-spacing: -.035em; }
        .al-lead { margin: 10px 0 26px; color: #64748b; font-size: .88rem; line-height: 1.55; }
        .al-alert { margin-bottom: 17px; padding: 11px 13px; border: 1px solid #fecaca; border-radius: 11px; background: #fef2f2; color: #991b1b; font-size: .82rem; font-weight: 650; }
        .al-field { margin-bottom: 17px; }
        .al-field label { display: block; margin-bottom: 7px; color: #334155; font-size: .78rem; font-weight: 800; }
        .al-field input { width: 100%; min-height: 48px; padding: 11px 13px; border: 1px solid #cbd5e1; border-radius: 12px; outline: 0; background: #fff; color: #0f172a; font: inherit; font-size: .9rem; box-sizing: border-box; transition: border-color .15s, box-shadow .15s; }
        .al-field input:focus { border-color: #078052; box-shadow: 0 0 0 3px rgba(7,128,82,.13); }
        .al-password { position: relative; }
        .al-password input { padding-right: 72px; }
        .al-show { position: absolute; right: 8px; top: 7px; min-height: 34px; padding: 0 9px; border: 0; border-radius: 8px; background: #f1f5f9; color: #475569; font: inherit; font-size: .7rem; font-weight: 800; cursor: pointer; }
        .al-hint { margin-top: 7px; color: #64748b; font-size: .74rem; line-height: 1.45; }
        .al-submit { width: 100%; min-height: 50px; margin-top: 4px; border: 0; border-radius: 12px; background: #078052; color: #fff; font: inherit; font-size: .86rem; font-weight: 850; letter-spacing: .035em; cursor: pointer; box-shadow: 0 10px 24px rgba(7,128,82,.2); }
        .al-submit:hover { background: #056f47; }
        .al-submit:disabled { opacity: .58; cursor: wait; }
        .al-links { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-top: 18px; font-size: .78rem; }
        .al-links a, .al-links button { padding: 0; border: 0; background: none; color: #475569; font: inherit; font-size: inherit; font-weight: 700; text-decoration: none; cursor: pointer; }
        .al-links a:hover, .al-links button:hover { color: #078052; }
        .al-support { margin: 18px 0 0; color: #94a3b8; font-size: .72rem; text-align: center; }
        .al-support a { color: #64748b; font-weight: 700; text-decoration: none; }
        @media (max-width: 880px) {
          .al-shell { grid-template-columns: 1fr; }
          .al-intro { min-height: auto; padding: 18px 20px; }
          .al-copy, .al-intro-foot { display: none; }
          .al-brand img { width: 40px; height: 44px; }
          .al-brand strong { max-width: 260px; font-size: .78rem; }
          .al-main { min-height: calc(100dvh - 80px); align-content: start; padding: 24px 16px 34px; }
          .al-main-inner { max-width: 520px; }
          .al-back { margin-bottom: 16px; }
          .al-card { padding: 24px 20px; border-radius: 18px; }
        }
        @media (max-width: 420px) {
          .al-links { align-items: flex-start; flex-direction: column; }
          .al-lock { width: 42px; height: 42px; margin-bottom: 16px; }
          .al-lead { margin-bottom: 20px; }
        }
      `}</style>

      <section className="al-intro" aria-label="DYPIU recruitment administration">
        <Link to="/" className="al-brand" aria-label="D Y Patil International University, Pune">
          <h1 className="al-brand-title">D Y Patil International University, Pune</h1>
        </Link>
        <div className="al-copy">
          <span className="al-kicker">Authorized staff portal</span>
          <h1>Recruitment operations, in one secure workspace.</h1>
          <p>Manage vacancies, applicants, interviews, approvals and offers through the University recruitment console.</p>
          <div className="al-features">
            <div className="al-feature"><i>✓</i> Role-based access for authorized University staff</div>
            <div className="al-feature"><i>✓</i> Secure vacancy approval and candidate workflows</div>
            <div className="al-feature"><i>✓</i> Audited recruitment actions and communications</div>
          </div>
        </div>
        <div className="al-intro-foot">DYPIU Recruitment Management System</div>
      </section>

      <main className="al-main">
        <div className="al-main-inner">
          <Link to="/login" className="al-back">← Applicant portal</Link>
          <section className="al-card" aria-labelledby="admin-login-title">
            <div className="al-lock" aria-hidden="true">
              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            </div>
            <p className="al-eyebrow">HR &amp; administration</p>
            <h2 id="admin-login-title">{challenge ? 'Verify your identity' : 'Welcome back'}</h2>
            <p className="al-lead">{challenge ? 'Enter the code from your authenticator to continue securely.' : 'Sign in with your authorized DYPIU staff account.'}</p>

            {error && <div className="al-alert" role="alert">{error}</div>}

            <form onSubmit={handleSubmit}>
              {!challenge ? (
                <>
                  <div className="al-field">
                    <label htmlFor="admin-email">Staff email address</label>
                    <input id="admin-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@dypiu.ac.in" autoComplete="username" required />
                  </div>
                  <div className="al-field">
                    <label htmlFor="admin-password">Password</label>
                    <div className="al-password">
                      <input id="admin-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required />
                      <button type="button" className="al-show" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="al-field">
                  <label htmlFor="admin-code">Authentication code</label>
                  <input id="admin-code" type="text" value={code} onChange={(event) => setCode(event.target.value)} autoFocus required inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit or recovery code" style={{ letterSpacing: 3, textAlign: 'center', fontSize: '1.05rem' }} />
                  <div className="al-hint">Open your authenticator app and enter the code for DYPIU Recruitment.</div>
                </div>
              )}

              <button type="submit" className="al-submit" disabled={loading}>{loading ? 'Please wait…' : challenge ? 'Verify and sign in' : 'Sign in to staff portal'}</button>
            </form>

            <div className="al-links">
              {challenge
                ? <button type="button" onClick={() => { setChallenge(null); setCode(''); setError(''); }}>← Use another account</button>
                : <Link to="/forgot-password?staff=1">Forgot password?</Link>}
              <Link to="/">Return to recruitment site</Link>
            </div>
          </section>
          <p className="al-support">Access problems? Contact <a href="mailto:careers@dypiu.ac.in">careers@dypiu.ac.in</a></p>
        </div>
      </main>
    </div>
  );
}

export default AdminLogin;
