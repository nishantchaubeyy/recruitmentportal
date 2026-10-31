import React, { useState, useContext } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import { homePathForRole, isStaffRole } from '../utils/status';

function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null); // set once the password is accepted and a 2FA code is needed
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const finish = (data) => {
    if (!isStaffRole(data.user.role)) {
      throw new Error('Access denied. This login is restricted to staff accounts.');
    }
    login(data.token, data.user);
    // A temporary password or a mandatory 2FA enrolment must be dealt with before anything else.
    if (data.user.mustChangePassword || data.user.twoFactorRequired) {
      navigate('/admin/profile?setup=1', { replace: true });
    } else {
      navigate(homePathForRole(data.user.role), { replace: true });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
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
    <div className="container">
      <div style={{ maxWidth: '400px', margin: '60px auto', padding: '30px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', borderRadius: 16 }}>
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <span style={{ fontSize: '0.8rem', color: '#b91c1c', fontWeight: 600, display: 'block', letterSpacing: '0.5px' }}>
            D Y PATIL INTERNATIONAL UNIVERSITY
          </span>
          <h2 style={{ border: 'none', margin: '5px 0 0 0', padding: 0 }}>HR / Admin Portal</h2>
        </div>

        {error && (
          <div style={{ padding: '10px', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', marginBottom: '15px', fontSize: '0.85rem', borderRadius: 8 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {!challenge ? (
            <>
              <div className="form-group">
                <label htmlFor="email">Admin Email <span className="required">*</span></label>
                <input type="email" id="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="e.g. admin@dypiu.edu" required />
              </div>
              <div className="form-group">
                <label htmlFor="password">Password <span className="required">*</span></label>
                <input type="password" id="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter admin password" required />
              </div>
            </>
          ) : (
            <div className="form-group">
              <label htmlFor="code">Authentication code <span className="required">*</span></label>
              <input
                type="text" id="code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus required
                inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code or a recovery code"
                style={{ letterSpacing: 3, textAlign: 'center', fontSize: '1.1rem' }}
              />
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 6 }}>Open your authenticator app and enter the code for DYPIU Recruitment.</div>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" style={{ padding: '10px', fontSize: '0.9rem', marginTop: '10px', backgroundColor: '#0f172a' }} disabled={loading}>
            {loading ? 'Please wait…' : challenge ? 'Verify and sign in' : 'Admin Login'}
          </button>
        </form>

        <div style={{ marginTop: '20px', textAlign: 'center', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {challenge
            ? <button type="button" onClick={() => { setChallenge(null); setCode(''); setError(''); }} style={{ background: 'none', border: 0, color: '#475569', cursor: 'pointer' }}>&larr; Use a different account</button>
            : <Link to="/forgot-password?staff=1" style={{ color: '#0f172a', fontWeight: 600 }}>Forgot your password?</Link>}
          <Link to="/login" style={{ color: '#475569', textDecoration: 'none' }}>&larr; Back to Applicant Portal</Link>
        </div>
      </div>
    </div>
  );
}

export default AdminLogin;
