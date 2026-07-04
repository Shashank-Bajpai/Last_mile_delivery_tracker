const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../database/db');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');

// Register customer or agent
router.post('/register', async (req, res) => {
  const { name, email, password, role, phone, home_zone_id, current_lat, current_lng } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are required' });
  }

  if (!['customer', 'agent'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role. Must be customer or agent.' });
  }

  try {
    const existing = await query.get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync(password, salt);

    const lat = current_lat ? parseFloat(current_lat) : null;
    const lng = current_lng ? parseFloat(current_lng) : null;
    const zoneId = home_zone_id ? parseInt(home_zone_id) : null;

    const result = await query.run(
      `INSERT INTO users (name, email, password_hash, role, phone, home_zone_id, current_lat, current_lng, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, email, passwordHash, role, phone || null, zoneId, lat, lng, role === 'agent' ? 'available' : 'active']
    );

    res.status(201).json({ message: 'User registered successfully', userId: result.id });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const user = await query.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const validPassword = bcrypt.compareSync(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        home_zone_id: user.home_zone_id,
        current_lat: user.current_lat,
        current_lng: user.current_lng,
        status: user.status
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get self info
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const user = await query.get('SELECT id, name, email, role, phone, home_zone_id, current_lat, current_lng, status FROM users WHERE id = ?', [req.user.id]);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (err) {
    console.error('Fetch me error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update profile status & coordinates (specifically for agents)
router.put('/profile', authenticateToken, async (req, res) => {
  const { status, current_lat, current_lng } = req.body;

  try {
    const user = await query.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    let lat = user.current_lat;
    let lng = user.current_lng;
    let userStatus = user.status;

    if (current_lat !== undefined) lat = current_lat ? parseFloat(current_lat) : null;
    if (current_lng !== undefined) lng = current_lng ? parseFloat(current_lng) : null;
    if (status !== undefined) userStatus = status;

    await query.run(
      'UPDATE users SET status = ?, current_lat = ?, current_lng = ? WHERE id = ?',
      [userStatus, lat, lng, req.user.id]
    );

    res.json({
      message: 'Profile updated successfully',
      status: userStatus,
      current_lat: lat,
      current_lng: lng
    });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
