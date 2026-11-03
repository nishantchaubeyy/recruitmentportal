import React, { useState, useContext } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import { homePathForRole, isStaffRole } from '../utils/status';

/** First sign-in with an emailed temporary password: the applicant must choose their own before going further. */
function ChangePassword() {
  const { user, loading, login, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="container"><p>Verifying session...</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (isStaffRole(user.role)) return <Navigate to="/admin/profile?setup=1" replace />;
  if (!user.mustChangePassword) return <Navigate to={homePathForRole(user.role)} replace />;

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.newPassword !== form.confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword })
      });
      login(res.token, res.user);
      navigate(homePathForRole(res.user.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <div style={{ maxWidth: '420px', margin: '60px auto', padding: '30px', border: '2px solid #078052', borderRadius: '8px', backgroundColor: '#ffffff', boxShadow: '0 4px 20px rgba(8,128,82, 0.08)' }}>
        <h2 style={{ border: 'none', margin: '0 0 8px 0', padding: 0, textAlign: 'center', color: '#078052', fontWeight: 800 }}>Choose a new password</h2>
        <p style={{ textAlign: 'center', fontSize: '0.88rem', color: '#64748b', margin: '0 0 20px' }}>
          You signed in with a temporary password. Set your own password to continue.
        </p>

        {error && (
          <div style={{ padding: '10px', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', marginBottom: '15px', fontSize: '0.85rem' }}>{error}</div>
        )}

        <form onSubmit={submit}>
          <div className="form-group">
            <label htmlFor="currentPassword" style={{ color: '#078052', fontWeight: 700 }}>Temporary password</label>
            <input type="password" id="currentPassword" value={form.currentPassword} onChange={set('currentPassword')} autoComplete="current-password" required />
          </div>
          <div className="form-group">
            <label htmlFor="newPassword" style={{ color: '#078052', fontWeight: 700 }}>New password</label>
            <input type="password" id="newPassword" value={form.newPassword} onChange={set('newPassword')} autoComplete="new-password" required />
          </div>
          <div className="form-group">
            <label htmlFor="confirmPassword" style={{ color: '#078052', fontWeight: 700 }}>Confirm new password</label>
            <input type="password" id="confirmPassword" value={form.confirmPassword} onChange={set('confirmPassword')} autoComplete="new-password" required />
          </div>
          <button
            type="submit"
            disabled={busy}
            style={{ width: '100%', padding: '12px', fontSize: '0.92rem', marginTop: '10px', backgroundColor: '#078052', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}
          >
            {busy ? 'Saving...' : 'Save and continue'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button type="button" onClick={logout} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '0.85rem' }}>Sign out</button>
        </div>
      </div>
    </div>
  );
}

export default ChangePassword;
