const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.resolve(__dirname, '../database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Could not connect to database', err);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
  }
});

// Helper functions to wrap sqlite3 with Promises
const query = {
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  },
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  },
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  },
  exec(sql) {
    return new Promise((resolve, reject) => {
      db.exec(sql, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }
};

async function initDb() {
  // Create tables if they do not exist
  await query.exec(`
    CREATE TABLE IF NOT EXISTS zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS areas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zipcode TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      zone_id INTEGER,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'customer', 'agent')) NOT NULL,
      phone TEXT,
      home_zone_id INTEGER,
      current_lat REAL,
      current_lng REAL,
      status TEXT DEFAULT 'available',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (home_zone_id) REFERENCES zones(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS rate_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_type TEXT CHECK(order_type IN ('B2B', 'B2C')) NOT NULL,
      rate_type TEXT CHECK(rate_type IN ('intra', 'inter')) NOT NULL,
      base_weight REAL NOT NULL,
      base_rate REAL NOT NULL,
      extra_rate_per_kg REAL NOT NULL,
      cod_surcharge REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(order_type, rate_type)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      order_type TEXT CHECK(order_type IN ('B2B', 'B2C')) NOT NULL,
      payment_type TEXT CHECK(payment_type IN ('Prepaid', 'COD')) NOT NULL,
      pickup_address TEXT NOT NULL,
      pickup_zipcode TEXT NOT NULL,
      pickup_zone_id INTEGER,
      drop_address TEXT NOT NULL,
      drop_zipcode TEXT NOT NULL,
      drop_zone_id INTEGER,
      length REAL NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      actual_weight REAL NOT NULL,
      volumetric_weight REAL NOT NULL,
      billable_weight REAL NOT NULL,
      base_charge REAL NOT NULL,
      cod_charge REAL NOT NULL,
      total_charge REAL NOT NULL,
      status TEXT CHECK(status IN ('Created', 'Assigned', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered', 'Failed', 'Rescheduled')) DEFAULT 'Created',
      agent_id INTEGER,
      reschedule_date TEXT,
      reschedule_attempts INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES users(id),
      FOREIGN KEY (pickup_zone_id) REFERENCES zones(id),
      FOREIGN KEY (drop_zone_id) REFERENCES zones(id),
      FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      changed_by INTEGER NOT NULL,
      remarks TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (changed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      type TEXT NOT NULL,
      recipient TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT DEFAULT 'Pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
  `);

  console.log('Database tables verified/created.');

  // Seed data if empty
  const zoneCount = await query.get('SELECT COUNT(*) as count FROM zones');
  if (zoneCount.count === 0) {
    console.log('Seeding database with default values...');

    // Seed Zones
    const z1 = await query.run('INSERT INTO zones (name, description) VALUES (?, ?)', ['North Zone', 'Serves North regions']);
    const z2 = await query.run('INSERT INTO zones (name, description) VALUES (?, ?)', ['South Zone', 'Serves South regions']);
    const z3 = await query.run('INSERT INTO zones (name, description) VALUES (?, ?)', ['East Zone', 'Serves East regions']);
    const z4 = await query.run('INSERT INTO zones (name, description) VALUES (?, ?)', ['West Zone', 'Serves West regions']);

    // Seed Areas (Zipcodes)
    // Delhi (North) - 110001, Bangalore (South) - 560001, Kolkata (East) - 700001, Mumbai (West) - 400001
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['110001', 'Connaught Place, Delhi', z1.id, 28.6304, 77.2177]);
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['560001', 'MG Road, Bangalore', z2.id, 12.9716, 77.5946]);
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['700001', 'Park Street, Kolkata', z3.id, 22.5726, 88.3639]);
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['400001', 'Fort, Mumbai', z4.id, 18.9269, 72.8239]);

    // Extra areas for same-zone routing tests
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['110002', 'Daryaganj, Delhi', z1.id, 28.6433, 77.2408]);
    await query.run('INSERT INTO areas (zipcode, name, zone_id, lat, lng) VALUES (?, ?, ?, ?, ?)', ['560002', 'Chickpet, Bangalore', z2.id, 12.9675, 77.5806]);

    // Seed Users
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync('password123', salt);

    // Admin
    await query.run('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)', 
      ['System Administrator', 'admin@delivery.com', hash, 'admin', '+15550100']);

    // Customers
    await query.run('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)', 
      ['Acme Corp (B2B)', 'b2b@customer.com', hash, 'customer', '+15550200']);
    await query.run('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)', 
      ['John Doe (B2C)', 'customer@delivery.com', hash, 'customer', '+15550201']);

    // Agents
    // Agent 1 in North Zone (Delhi)
    await query.run('INSERT INTO users (name, email, password_hash, role, phone, home_zone_id, current_lat, current_lng, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 
      ['Delhi Express Agent', 'agent1@delivery.com', hash, 'agent', '+15550300', z1.id, 28.6310, 77.2185, 'available']);
    
    // Agent 2 in South Zone (Bangalore)
    await query.run('INSERT INTO users (name, email, password_hash, role, phone, home_zone_id, current_lat, current_lng, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 
      ['Bangalore Speed Agent', 'agent2@delivery.com', hash, 'agent', '+15550301', z2.id, 12.9720, 77.5950, 'available']);

    // Agent 3 in West Zone (Mumbai)
    await query.run('INSERT INTO users (name, email, password_hash, role, phone, home_zone_id, current_lat, current_lng, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 
      ['Mumbai Swift Agent', 'agent3@delivery.com', hash, 'agent', '+15550302', z4.id, 18.9280, 72.8250, 'available']);

    // Seed Rate Cards
    // base_weight: 2kg, extra_rate: per kg, cod_surcharge: flat fee
    // B2C Intra
    await query.run('INSERT INTO rate_cards (order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge) VALUES (?, ?, ?, ?, ?, ?)', 
      ['B2C', 'intra', 2.0, 40.0, 10.0, 15.0]);
    // B2C Inter
    await query.run('INSERT INTO rate_cards (order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge) VALUES (?, ?, ?, ?, ?, ?)', 
      ['B2C', 'inter', 2.0, 80.0, 20.0, 20.0]);
    // B2B Intra
    await query.run('INSERT INTO rate_cards (order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge) VALUES (?, ?, ?, ?, ?, ?)', 
      ['B2B', 'intra', 5.0, 100.0, 8.0, 30.0]);
    // B2B Inter
    await query.run('INSERT INTO rate_cards (order_type, rate_type, base_weight, base_rate, extra_rate_per_kg, cod_surcharge) VALUES (?, ?, ?, ?, ?, ?)', 
      ['B2B', 'inter', 5.0, 250.0, 15.0, 50.0]);

    console.log('Seeding completed successfully.');
  }
}

module.exports = {
  query,
  initDb
};
