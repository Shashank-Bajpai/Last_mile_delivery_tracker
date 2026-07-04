const express = require('express');
const router = express.Router();
const { query } = require('../database/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// Protect all sub-routes to require Admin role
router.use(authenticateToken, authorizeRoles('admin'));

// --- ZONE MANAGEMENT ---
router.get('/zones', async (req, res) => {
  try {
    const zones = await query.all('SELECT * FROM zones ORDER BY name');
    res.json(zones);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch zones' });
  }
});

router.post('/zones', async (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Zone name is required' });

  try {
    const result = await query.run('INSERT INTO zones (name, description) VALUES (?, ?)', [name, description]);
    res.status(201).json({ id: result.id, name, description });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(400).json({ error: 'Zone with this name already exists' });
    }
    res.status(500).json({ error: 'Failed to create zone' });
  }
});

router.put('/zones/:id', async (req, res) => {
  const { name, description } = req.body;
  const { id } = req.params;
  if (!name) return res.status(400).json({ error: 'Zone name is required' });

  try {
    await query.run('UPDATE zones SET name = ?, description = ? WHERE id = ?', [name, description, id]);
    res.json({ id, name, description });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update zone' });
  }
});

router.delete('/zones/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await query.run('DELETE FROM zones WHERE id = ?', [id]);
    res.json({ message: 'Zone deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete zone' });
  }
});


// --- AREA (ZIPCODE) MANAGEMENT ---
router.get('/areas', async (req, res) => {
  try {
    const areas = await query.all(`
      SELECT areas.*, zones.name as zone_name 
      FROM areas 
      LEFT JOIN zones ON areas.zone_id = zones.id 
      ORDER BY areas.zipcode
    `);
    res.json(areas);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch areas' });
  }
});

router.post('/areas', async (req, res) => {
  const { zipcode, name, zone_id, lat, lng } = req.body;
  if (!zipcode || !name || !zone_id || lat === undefined || lng === undefined) {
    return res.status(400).json({ error: 'Zipcode, name, zone_id, lat, and lng are required' });
  }

  try {
    const result = await query.run(
      'INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)',
      [zipcode, name, zone_id, parseFloat(lat), parseFloat(lng)]
    );
    res.status(201).json({ id: result.id, zipcode, name, zone_id, lat, lng });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(400).json({ error: 'Area with this zipcode already exists' });
    }
    res.status(500).json({ error: 'Failed to create area' });
  }
});

router.put('/areas/:id', async (req, res) => {
  const { zipcode, name, zone_id, lat, lng } = req.body;
  const { id } = req.params;
  if (!zipcode || !name || !zone_id || lat === undefined || lng === undefined) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    await query.run(
      'UPDATE areas SET zipcode = ?, name = ?, zone_id = ?, lat = ?, lng = ? WHERE id = ?',
      [zipcode, name, zone_id, parseFloat(lat), parseFloat(lng), id]
    );
    res.json({ id, zipcode, name, zone_id, lat, lng });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update area' });
  }
});

router.delete('/areas/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await query.run('DELETE FROM areas WHERE id = ?', [id]);
    res.json({ message: 'Area deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete area' });
  }
});


// --- RATE CARD MANAGEMENT ---
router.get('/rate-cards', async (req, res) => {
  try {
    const cards = await query.all('SELECT * FROM rate_cards ORDER BY order_type, rate_type');
    res.json(cards);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch rate cards' });
  }
});

// Create or update rate card
router.post('/rate-cards', async (req, res) => {
  const { order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge } = req.body;
  if (!order_type || !rate_type || base_weight === undefined || base_rate === undefined || extra_rate_per_kg === undefined || cod_surcharge === undefined) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    // Upsert logic for SQLite using INSERT OR REPLACE
    const result = await query.run(`
      INSERT OR REPLACE INTO rate_cards (order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [order_type, rate_type, parseFloat(base_weight), parseFloat(base_rate), parseFloat(extra_rate_per_kg), parseFloat(cod_surcharge)]);
    
    res.json({ message: 'Rate card saved successfully', id: result.id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save rate card' });
  }
});


// --- GET ALL AGENTS ---
router.get('/agents', async (req, res) => {
  try {
    const agents = await query.all(`
      SELECT users.id, users.name, users.email, users.phone, users.current_lat, users.current_lng, users.status, zones.name as zone_name
      FROM users 
      LEFT JOIN zones ON users.home_zone_id = zones.id
      WHERE users.role = 'agent'
    `);
    res.json(agents);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch agents' });
  }
});


// --- GET ALL CUSTOMERS ---
router.get('/customers', async (req, res) => {
  try {
    const customers = await query.all("SELECT id, name, email, phone FROM users WHERE role = 'customer'");
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});


// --- GET ALL ORDERS WITH FILTERS ---
router.get('/orders', async (req, res) => {
  const { status, zone_id, agent_id } = req.query;
  let sql = `
    SELECT orders.*, 
           cust.name as customer_name, cust.email as customer_email,
           agent.name as agent_name, agent.phone as agent_phone,
           pz.name as pickup_zone_name, dz.name as drop_zone_name
    FROM orders
    LEFT JOIN users cust ON orders.customer_id = cust.id
    LEFT JOIN users agent ON orders.agent_id = agent.id
    LEFT JOIN zones pz ON orders.pickup_zone_id = pz.id
    LEFT JOIN zones dz ON orders.drop_zone_id = dz.id
    WHERE 1=1
  `;
  const params = [];

  if (status) {
    sql += ' AND orders.status = ?';
    params.push(status);
  }
  if (zone_id) {
    sql += ' AND (orders.pickup_zone_id = ? OR orders.drop_zone_id = ?)';
    params.push(zone_id, zone_id);
  }
  if (agent_id) {
    sql += ' AND orders.agent_id = ?';
    params.push(agent_id);
  }

  sql += ' ORDER BY orders.created_at DESC';

  try {
    const orders = await query.all(sql, params);
    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

module.exports = router;
