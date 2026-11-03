import React, { useState } from 'react';
import PasswordInput from '../components/PasswordInput';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../utils/api';

/** Reset a forgotten password with a 6-digit code e-mailed to the account (applicants and staff). */
function ForgotPassword() {
  const [params] = useSearchParams();
  const staff = params.get('staff') === '1';
  const [step, setStep] = useState('email'); // email -> reset -> done
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setError('');
    setInfo('');
    setBusy(true);
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const requestCode = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setInfo(res.message);
      setStep('reset');
    });
  };

  const reset = (e) => {
    e.preventDefault();
    run(async () => {
      await apiRequest('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, otp, newPassword, confirmPassword }) });
      setStep('done');
    });
  };

  const backTo = staff ? '/admin/login' : '/login';

  return (
    <div className="container">
      <div style={{ maxWidth: 420, margin: '60px auto', padding: 30, border: '1px solid #cbd5e1', background: '#f8fafc', borderRadius: 16 }}>
        <h2 style={{ border: 'none', margin: '0 0 6px', padding: 0 }}>Reset your password</h2>
        <p style={{ color: '#64748b', fontSize: '0.9rem', marginTop: 0 }}>
          {step === 'email' && 'Enter the e-mail address of your account and we will send you a 6-digit code.'}
          {step === 'reset' && 'Enter the code we e-mailed you and choose a new password.'}
          {step === 'done' && 'Your password has been changed.'}
        </p>

        {error && <div style={{ padding: 10, background: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', marginBottom: 14, fontSize: '0.85rem', borderRadius: 8 }}>{error}</div>}
        {info && step === 'reset' && <div style={{ padding: 10, background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', marginBottom: 14, fontSize: '0.85rem', borderRadius: 8 }}>{info}</div>}

        {step === 'email' && (
          <form onSubmit={requestCode}>
            <div className="form-group">
              <label htmlFor="fp-email">Email</label>
              <input id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset}>
            <div className="form-group">
              <label htmlFor="fp-otp">6-digit code</label>
              <input id="fp-otp" type="text" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} required autoFocus style={{ letterSpacing: 4, textAlign: 'center' }} />
            </div>
            <div className="form-group">
              <label htmlFor="fp-new">New password</label>
              <PasswordInput id="fp-new" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>At least 10 characters with upper and lower case, a number and a symbol.</div>
            </div>
            <div className="form-group">
              <label htmlFor="fp-confirm">Confirm new password</label>
              <PasswordInput id="fp-confirm" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </form>
        )}

        {step === 'done' && <Link to={backTo} className="btn btn-primary btn-block" style={{ textAlign: 'center' }}>Go to sign in</Link>}

        {step !== 'done' && <div style={{ marginTop: 18, textAlign: 'center', fontSize: '0.85rem' }}><Link to={backTo} style={{ color: '#475569' }}>&larr; Back to sign in</Link></div>}
      </div>
    </div>
  );
}

export default ForgotPassword;
