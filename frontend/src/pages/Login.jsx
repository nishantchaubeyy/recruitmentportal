import React, { useState, useContext } from 'react';
import PasswordInput from '../components/PasswordInput';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import { homePathForRole, isStaffRole } from '../utils/status';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all fields.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });

      login(data.token, data.user);

      // Return to the page the user was trying to reach (e.g. /apply or /apply?jobId=...),
      // checking URL query params (?redirect= or ?returnTo=) as well as router state.
      if (data.user.mustChangePassword && !isStaffRole(data.user.role)) {
        navigate('/change-password', { replace: true });
        return;
      }

      const searchParams = new URLSearchParams(location.search);
      const redirectTarget = searchParams.get('redirect') || searchParams.get('returnTo') || location.state?.from;

      if (redirectTarget && !isStaffRole(data.user.role)) {
        navigate(redirectTarget, { replace: true });
      } else {
        navigate(homePathForRole(data.user.role), { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container">
      <div style={{ maxWidth: '400px', margin: '60px auto', padding: '30px', border: '2px solid #078052', borderRadius: '8px', backgroundColor: '#ffffff', boxShadow: '0 4px 20px rgba(8,128,82, 0.08)' }}>
        <h2 style={{ border: 'none', margin: '0 0 20px 0', padding: 0, textAlign: 'center', color: '#078052', fontWeight: 800 }}>Applicant Login</h2>
        
        {/* Show message when redirected from a protected route */}
        {location.state?.message && (
          <div style={{ padding: '10px', backgroundColor: '#fef3c7', border: '1px solid #E78619', color: '#92400e', marginBottom: '15px', fontSize: '0.85rem', borderRadius: '4px', fontWeight: 600 }}>
            ℹ {location.state.message}
          </div>
        )}

        {error && (
          <div style={{ padding: '10px', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', marginBottom: '15px', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}


        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="email" style={{ color: '#078052', fontWeight: 700 }}>Email Address <span className="required">*</span></label>
            <input 
              type="email" 
              id="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. candidate@example.com"
              required 
            />
          </div>

          <div className="form-group">
            <label htmlFor="password" style={{ color: '#078052', fontWeight: 700 }}>Password <span className="required">*</span></label>
            <PasswordInput id="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required 
            />
          </div>

          <button 
            type="submit" 
            style={{ width: '100%', padding: '12px', fontSize: '0.92rem', marginTop: '10px', backgroundColor: '#078052', color: '#FF8A00', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}
            disabled={loading}
          >
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 12, fontSize: '0.85rem' }}>
          <Link to="/forgot-password" style={{ color: '#078052', fontWeight: 600 }}>Forgot your password?</Link>
        </div>

        <div style={{
          marginTop: '22px',
          padding: '12px 14px',
          backgroundColor: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: '6px',
          textAlign: 'center',
          fontSize: '0.82rem',
          color: '#475569',
          lineHeight: '1.45'
        }}>
          <div style={{ fontWeight: 700, color: '#0F172A', marginBottom: '3px' }}>
            New Applicant?
          </div>
          <div>
            Login credentials are automatically generated and sent to your email after submitting an application form.
          </div>
          <div style={{ marginTop: '8px' }}>
            <Link to="/" style={{ fontWeight: 700, color: '#078052', textDecoration: 'none' }}>
              Explore Vacancies & Apply Online →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;
