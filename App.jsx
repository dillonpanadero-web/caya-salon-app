import React, { useState, useEffect } from 'react';
import './App.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [stylists, setStylists] = useState([]);
  const [payments, setPayments] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [view, setView] = useState('dashboard'); // dashboard, stylists, payments
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [newStylist, setNewStylist] = useState({ name: '', weekly_rent: '' });
  const [editStylist, setEditStylist] = useState(null);
  const [editAmount, setEditAmount] = useState('');

  // Fetch data when token changes
  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
      fetchStylists();
      fetchDashboard();
      fetchPayments();
    }
  }, [token]);

  const fetchStylists = async () => {
    try {
      const res = await fetch(`${API_URL}/stylists`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setStylists(data);
    } catch (error) {
      setMessage(`Error fetching stylists: ${error.message}`);
    }
  };

  const fetchDashboard = async () => {
    try {
      const res = await fetch(`${API_URL}/dashboard`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setDashboard(data);
    } catch (error) {
      setMessage(`Error fetching dashboard: ${error.message}`);
    }
  };

  const fetchPayments = async () => {
    try {
      const res = await fetch(`${API_URL}/payments`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setPayments(data);
    } catch (error) {
      setMessage(`Error fetching payments: ${error.message}`);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    const email = e.target.email.value;
    const password = e.target.password.value;

    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (data.token) {
        setToken(data.token);
        setUser(data.salon);
        setMessage('Logged in successfully!');
      } else {
        setMessage(data.error || 'Login failed');
      }
    } catch (error) {
      setMessage(`Login error: ${error.message}`);
    }
    setLoading(false);
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    const email = e.target.email.value;
    const password = e.target.password.value;
    const salon_name = e.target.salon_name.value;

    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, salon_name })
      });
      const data = await res.json();
      if (data.token) {
        setToken(data.token);
        setUser(data.salon);
        setMessage('Registered successfully!');
      } else {
        setMessage(data.error || 'Registration failed');
      }
    } catch (error) {
      setMessage(`Registration error: ${error.message}`);
    }
    setLoading(false);
  };

  const handleAddStylist = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/stylists`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newStylist.name,
          weekly_rent: parseFloat(newStylist.weekly_rent)
        })
      });
      if (res.ok) {
        setMessage('Stylist added successfully!');
        setNewStylist({ name: '', weekly_rent: '' });
        fetchStylists();
        fetchDashboard();
      } else {
        setMessage('Failed to add stylist');
      }
    } catch (error) {
      setMessage(`Error: ${error.message}`);
    }
    setLoading(false);
  };

  const handleUpdateRent = async (stylistId) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/stylists/${stylistId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ weekly_rent: parseFloat(editAmount) })
      });
      if (res.ok) {
        setMessage('Stylist rent updated!');
        setEditStylist(null);
        setEditAmount('');
        fetchStylists();
        fetchDashboard();
      }
    } catch (error) {
      setMessage(`Error: ${error.message}`);
    }
    setLoading(false);
  };

  const handleChargeAll = async () => {
    if (!window.confirm('Charge all stylists this week? This will attempt ACH transfers to their bank accounts.')) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/charge-all-stylists`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      setMessage(`Charged ${data.totalCharged} stylists. ${data.failures.length} failed. Check payments tab.`);
      fetchDashboard();
      fetchPayments();
    } catch (error) {
      setMessage(`Error: ${error.message}`);
    }
    setLoading(false);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('token');
    setView('dashboard');
  };

  // Not logged in - show auth screen
  if (!token) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h1>Caya Salon</h1>
          <p>Rental Payment Management</p>
          <AuthForm onLogin={handleLogin} onRegister={handleRegister} loading={loading} message={message} />
        </div>
      </div>
    );
  }

  // Logged in - show dashboard
  return (
    <div className="app">
      <nav className="navbar">
        <div className="nav-left">
          <h1>Caya Salon</h1>
          <span className="user-email">{user?.salon_name}</span>
        </div>
        <div className="nav-center">
          <button className={view === 'dashboard' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('dashboard')}>
            Dashboard
          </button>
          <button className={view === 'stylists' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('stylists')}>
            Stylists ({stylists.length})
          </button>
          <button className={view === 'payments' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('payments')}>
            Payments
          </button>
        </div>
        <button className="logout-btn" onClick={handleLogout}>Logout</button>
      </nav>

      <div className="container">
        {message && <div className="message">{message}</div>}

        {view === 'dashboard' && <Dashboard dashboard={dashboard} stylists={stylists} onChargeAll={handleChargeAll} loading={loading} />}

        {view === 'stylists' && (
          <div className="panel">
            <h2>Manage Stylists</h2>
            
            <div className="add-stylist-form">
              <h3>Add New Stylist</h3>
              <form onSubmit={handleAddStylist}>
                <input
                  type="text"
                  placeholder="Stylist Name"
                  value={newStylist.name}
                  onChange={(e) => setNewStylist({ ...newStylist, name: e.target.value })}
                  required
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Weekly Rent Amount"
                  value={newStylist.weekly_rent}
                  onChange={(e) => setNewStylist({ ...newStylist, weekly_rent: e.target.value })}
                  required
                />
                <button type="submit" disabled={loading}>Add Stylist</button>
              </form>
            </div>

            <div className="stylists-list">
              <h3>Current Stylists</h3>
              {stylists.length === 0 ? (
                <p>No stylists yet. Add one above!</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Weekly Rent</th>
                      <th>Bank Account</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stylists.map((stylist) => (
                      <tr key={stylist.id}>
                        <td>{stylist.name}</td>
                        <td>
                          {editStylist === stylist.id ? (
                            <input
                              type="number"
                              step="0.01"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              autoFocus
                            />
                          ) : (
                            `$${stylist.weekly_rent.toFixed(2)}`
                          )}
                        </td>
                        <td>{stylist.bank_account_token ? '✓ Set' : '✗ Not set'}</td>
                        <td className="actions">
                          {editStylist === stylist.id ? (
                            <>
                              <button onClick={() => handleUpdateRent(stylist.id)} disabled={loading}>Save</button>
                              <button onClick={() => setEditStylist(null)}>Cancel</button>
                            </>
                          ) : (
                            <button onClick={() => { setEditStylist(stylist.id); setEditAmount(stylist.weekly_rent); }}>
                              Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {view === 'payments' && (
          <div className="panel">
            <h2>Payment History</h2>
            {payments.length === 0 ? (
              <p>No payments yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Stylist</th>
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.stylists?.name || 'Unknown'}</td>
                      <td>${payment.amount.toFixed(2)}</td>
                      <td>{new Date(payment.date_charged).toLocaleDateString()}</td>
                      <td className={`status ${payment.status}`}>{payment.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AuthForm({ onLogin, onRegister, loading, message }) {
  const [isLogin, setIsLogin] = useState(true);

  return (
    <div className="auth-form">
      {message && <div className="message">{message}</div>}
      
      {isLogin ? (
        <form onSubmit={onLogin}>
          <h2>Login</h2>
          <input type="email" name="email" placeholder="Email" required />
          <input type="password" name="password" placeholder="Password" required />
          <button type="submit" disabled={loading}>{loading ? 'Loading...' : 'Login'}</button>
          <p>Don't have an account? <button type="button" onClick={() => setIsLogin(false)}>Register</button></p>
        </form>
      ) : (
        <form onSubmit={onRegister}>
          <h2>Register</h2>
          <input type="text" name="salon_name" placeholder="Salon Name" required />
          <input type="email" name="email" placeholder="Email" required />
          <input type="password" name="password" placeholder="Password" required />
          <button type="submit" disabled={loading}>{loading ? 'Loading...' : 'Register'}</button>
          <p>Already have an account? <button type="button" onClick={() => setIsLogin(true)}>Login</button></p>
        </form>
      )}
    </div>
  );
}

function Dashboard({ dashboard, stylists, onChargeAll, loading }) {
  return (
    <div className="panel">
      <h2>Dashboard</h2>
      
      {dashboard && (
        <div className="dashboard-grid">
          <div className="stat-card">
            <div className="stat-label">Total Stylists</div>
            <div className="stat-value">{dashboard.totalStylists}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Weekly Rent (All)</div>
            <div className="stat-value">${dashboard.totalWeeklyRent.toFixed(2)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Collected</div>
            <div className="stat-value">${dashboard.totalCollected.toFixed(2)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Successful Payments</div>
            <div className="stat-value">{dashboard.successfulPayments}</div>
          </div>
        </div>
      )}

      <div className="action-section">
        <h3>Weekly Charging</h3>
        <p>Charge all stylists their weekly rent via ACH transfer.</p>
        <button className="charge-btn" onClick={onChargeAll} disabled={loading || stylists.length === 0}>
          {loading ? 'Processing...' : `Charge All ${stylists.length} Stylists`}
        </button>
        <p className="note">⚠️ Funds will arrive in 1-3 business days. You will receive a notification for each success/failure.</p>
      </div>
    </div>
  );
}
