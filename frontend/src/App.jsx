import React, { useState, useEffect } from 'react';
import Dashboard from './pages/Dashboard';

const API_BASE = import.meta.env.VITE_API_URL || '';

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!token);
  const [authView, setAuthView] = useState('login'); // 'login' or 'register'
  
  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regRole, setRegRole] = useState('customer'); // default customer
  const [regHomeZone, setRegHomeZone] = useState('');
  const [regLat, setRegLat] = useState('12.9716'); // Default Bangalore lat
  const [regLng, setRegLng] = useState('77.5946'); // Default Bangalore lng
  
  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  
  // Alert message
  const [alert, setAlert] = useState(null);
  
  // Zones list for registration dropdown
  const [zones, setZones] = useState([]);

  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => {
          if (!res.ok) throw new Error('Session expired');
          return res.json();
        })
        .then(userData => {
          setUser(userData);
          setLoading(false);
        })
        .catch(err => {
          console.error(err);
          logout();
          setLoading(false);
        });
    }
  }, [token]);

  // Load zones for registration dropdown
  useEffect(() => {
    if (authView === 'register') {
      fetch(`${API_BASE}/api/orders/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipcode: '110001' })
      })
      .then(() => {
        return fetch(`${API_BASE}/api/admin/zones`);
      })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setZones(data);
      })
      .catch(() => {
        // Fallback zones
        setZones([
          { id: 1, name: 'North Zone' },
          { id: 2, name: 'South Zone' },
          { id: 3, name: 'East Zone' },
          { id: 4, name: 'West Zone' }
        ]);
      });
    }
  }, [authView]);

  const showAlert = (msg, type = 'success') => {
    setAlert({ msg, type });
    setTimeout(() => setAlert(null), 5000);
  };

  const login = (jwtToken, userData) => {
    localStorage.setItem('token', jwtToken);
    setToken(jwtToken);
    setUser(userData);
    showAlert('Logged in successfully!');
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    showAlert('Logged out successfully.');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!loginEmail || !loginPassword) {
      showAlert('Please enter your email and password.', 'danger');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Login failed');
      }
      login(data.token, data.user);
    } catch (err) {
      showAlert(err.message, 'danger');
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!regName || !regEmail || !regPassword || !regRole) {
      showAlert('Name, email, password, and role are required.', 'danger');
      return;
    }

    const payload = {
      name: regName,
      email: regEmail,
      password: regPassword,
      role: regRole,
      phone: regPhone,
      home_zone_id: regRole === 'agent' && regHomeZone ? parseInt(regHomeZone) : null,
      current_lat: regRole === 'agent' ? parseFloat(regLat) : null,
      current_lng: regRole === 'agent' ? parseFloat(regLng) : null,
    };

    try {
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Registration failed');
      }
      showAlert('Registration successful! Please log in.');
      setAuthView('login');
      // Clear fields
      setRegName('');
      setRegEmail('');
      setRegPassword('');
      setRegPhone('');
    } catch (err) {
      showAlert(err.message, 'danger');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', color: 'white' }}>
        <div style={{ textAlign: 'center' }}>
          <h2>Loading Session...</h2>
          <p style={{ color: 'var(--text-muted)' }}>Initializing Last-Mile Logistics Dashboard</p>
        </div>
      </div>
    );
  }

  // Render Logged-in Dashboard
  if (token && user) {
    return (
      <div className="app-container">
        {alert && (
          <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 10000 }}>
            <div className={`alert alert-${alert.type}`}>{alert.msg}</div>
          </div>
        )}
        <Dashboard token={token} user={user} logout={logout} />
      </div>
    );
  }

  // Render Authentication Shell
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <h1>LogiTrack</h1>
          <p>Last-Mile Delivery Operations Platform</p>
        </div>

        {alert && <div className={`alert alert-${alert.type}`}>{alert.msg}</div>}

        {authView === 'login' ? (
          <form onSubmit={handleLoginSubmit}>
            <div className="form-group">
              <label>Email Address</label>
              <input
                type="email"
                className="form-control"
                placeholder="admin@delivery.com or customer@delivery.com"
                value={loginEmail}
                onChange={e => setLoginEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                className="form-control"
                placeholder="password123"
                value={loginPassword}
                onChange={e => setLoginPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }}>
              Access Dashboard
            </button>
            <div className="auth-footer">
              Don't have an account?{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); setAuthView('register'); }}>
                Create Account
              </a>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit}>
            <div className="form-group">
              <label>Full Name / Business Name</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. Acme Corp or John Doe"
                value={regName}
                onChange={e => setRegName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Email Address</label>
              <input
                type="email"
                className="form-control"
                placeholder="e.g. user@domain.com"
                value={regEmail}
                onChange={e => setRegEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                className="form-control"
                placeholder="At least 6 characters"
                value={regPassword}
                onChange={e => setRegPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Phone Number</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. +1 555 1234"
                value={regPhone}
                onChange={e => setRegPhone(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Account Role</label>
              <select
                value={regRole}
                onChange={e => setRegRole(e.target.value)}
              >
                <option value="customer">Customer (Order Placement & Tracking)</option>
                <option value="agent">Delivery Agent (Transit Updates)</option>
              </select>
            </div>

            {regRole === 'agent' && (
              <>
                <div className="form-group">
                  <label>Home Delivery Zone</label>
                  <select
                    value={regHomeZone}
                    onChange={e => setRegHomeZone(e.target.value)}
                    required
                  >
                    <option value="">Select a Zone</option>
                    {zones.map(z => (
                      <option key={z.id} value={z.id}>{z.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label>Latitude (GPS)</label>
                    <input
                      type="number"
                      step="any"
                      className="form-control"
                      value={regLat}
                      onChange={e => setRegLat(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Longitude (GPS)</label>
                    <input
                      type="number"
                      step="any"
                      className="form-control"
                      value={regLng}
                      onChange={e => setRegLng(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }}>
              Create Account
            </button>
            <div className="auth-footer">
              Already have an account?{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); setAuthView('login'); }}>
                Log In
              </a>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default App;
