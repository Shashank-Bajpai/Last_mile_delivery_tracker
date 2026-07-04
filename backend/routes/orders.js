const express = require('express');
const router = express.Router();
const { query } = require('../database/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { sendNotification } = require('../utils/notifier');

// --- HELPER FUNCTION: Rate Calculation ---
async function calculateOrderCharges({
  pickup_zipcode,
  drop_zipcode,
  order_type,
  payment_type,
  actual_weight,
  length,
  width,
  height
}) {
  // 1. Resolve zones for pickup and drop zipcodes
  const pickupArea = await query.get('SELECT * FROM areas WHERE zipcode = ?', [pickup_zipcode]);
  const dropArea = await query.get('SELECT * FROM areas WHERE zipcode = ?', [drop_zipcode]);

  if (!pickupArea) {
    throw new Error(`Pickup zipcode ${pickup_zipcode} is not served by any configured zone.`);
  }
  if (!dropArea) {
    throw new Error(`Drop zipcode ${drop_zipcode} is not served by any configured zone.`);
  }

  const pickup_zone_id = pickupArea.zone_id;
  const drop_zone_id = dropArea.zone_id;

  // Check if same or different zone
  const rate_type = (pickup_zone_id === drop_zone_id) ? 'intra' : 'inter';

  // 2. Volumetric Weight Calculation
  const volumetric_weight = (length * width * height) / 5000;

  // 3. Billable Weight (higher of actual vs volumetric)
  const billable_weight = Math.max(actual_weight, volumetric_weight);

  // 4. Rate Card Lookup
  const rateCard = await query.get(
    'SELECT * FROM rate_cards WHERE order_type = ? AND rate_type = ?',
    [order_type, rate_type]
  );

  if (!rateCard) {
    throw new Error(`No rate card configured for ${order_type} (${rate_type}-zone) delivery.`);
  }

  // 5. Calculate base charge
  let base_charge = rateCard.base_rate;
  if (billable_weight > rateCard.base_weight) {
    const extraWeight = billable_weight - rateCard.base_weight;
    // Round up extra weight to nearest kg per industry standard
    base_charge += Math.ceil(extraWeight) * rateCard.extra_rate_per_kg;
  }

  // 6. Calculate COD surcharge
  let cod_charge = 0;
  if (payment_type === 'COD') {
    cod_charge = rateCard.cod_surcharge;
  }

  const total_charge = base_charge + cod_charge;

  // Fetch zone names for output details
  const pickupZone = await query.get('SELECT name FROM zones WHERE id = ?', [pickup_zone_id]);
  const dropZone = await query.get('SELECT name FROM zones WHERE id = ?', [drop_zone_id]);

  return {
    pickup_zone_id,
    drop_zone_id,
    pickup_zone_name: pickupZone ? pickupZone.name : 'Unknown',
    drop_zone_name: dropZone ? dropZone.name : 'Unknown',
    volumetric_weight: parseFloat(volumetric_weight.toFixed(2)),
    billable_weight: parseFloat(billable_weight.toFixed(2)),
    base_charge: parseFloat(base_charge.toFixed(2)),
    cod_charge: parseFloat(cod_charge.toFixed(2)),
    total_charge: parseFloat(total_charge.toFixed(2))
  };
}

// --- HELPER FUNCTION: Auto-Assign Nearest Agent ---
async function assignNearestAgent(orderId, pickupZipcode) {
  // Fetch coordinates of pickup area
  const area = await query.get('SELECT lat, lng, zone_id FROM areas WHERE zipcode = ?', [pickupZipcode]);
  if (!area) return null;

  // Find all available agents
  const agents = await query.all(
    "SELECT id, name, email, current_lat, current_lng, home_zone_id FROM users WHERE role = 'agent' AND status = 'available'"
  );

  if (agents.length === 0) {
    return null; // No agents available
  }

  let selectedAgent = null;
  let minDistance = Infinity;

  // Attempt distance calculation if agents have coordinates
  for (const agent of agents) {
    if (agent.current_lat !== null && agent.current_lng !== null) {
      // Euclidean distance is suitable for regional logistics grids
      const dist = Math.sqrt(
        Math.pow(agent.current_lat - area.lat, 2) +
        Math.pow(agent.current_lng - area.lng, 2)
      );
      if (dist < minDistance) {
        minDistance = dist;
        selectedAgent = agent;
      }
    }
  }

  // Fallback: If no agents have GPS coordinates, find an available agent in the same home zone
  if (!selectedAgent) {
    selectedAgent = agents.find(a => a.home_zone_id === area.zone_id) || agents[0];
  }

  if (selectedAgent) {
    // Assign agent to order and mark agent as busy
    await query.run('UPDATE orders SET agent_id = ?, status = "Assigned" WHERE id = ?', [selectedAgent.id, orderId]);
    await query.run('UPDATE users SET status = "busy" WHERE id = ?', [selectedAgent.id]);
    return selectedAgent;
  }

  return null;
}


// --- API ROUTES ---

// 1. Order Charge Preview (No authentication needed for quick estimates, but authenticated works too)
router.post('/preview', async (req, res) => {
  const {
    pickup_zipcode,
    drop_zipcode,
    order_type,
    payment_type,
    actual_weight,
    length,
    width,
    height
  } = req.body;

  if (!pickup_zipcode || !drop_zipcode || !order_type || !payment_type || actual_weight === undefined || length === undefined || width === undefined || height === undefined) {
    return res.status(400).json({ error: 'Missing parameters for calculation' });
  }

  try {
    const calculation = await calculateOrderCharges({
      pickup_zipcode,
      drop_zipcode,
      order_type,
      payment_type,
      actual_weight: parseFloat(actual_weight),
      length: parseFloat(length),
      width: parseFloat(width),
      height: parseFloat(height)
    });
    res.json(calculation);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Protect remaining routes
router.use(authenticateToken);

// 2. Create Order
router.post('/', async (req, res) => {
  const {
    customer_id, // Admins can specify customer_id, otherwise falls back to current user (customer)
    order_type,
    payment_type,
    pickup_address,
    pickup_zipcode,
    drop_address,
    drop_zipcode,
    actual_weight,
    length,
    width,
    height
  } = req.body;

  // Validation
  if (!order_type || !payment_type || !pickup_address || !pickup_zipcode || !drop_address || !drop_zipcode || actual_weight === undefined || length === undefined || width === undefined || height === undefined) {
    return res.status(400).json({ error: 'All fields are required to create an order' });
  }

  // Define customer ID (auth customer or override by admin)
  let finalCustomerId = req.user.id;
  if (req.user.role === 'admin') {
    if (!customer_id) {
      return res.status(400).json({ error: 'Admin must specify a customer_id to create order on their behalf' });
    }
    finalCustomerId = parseInt(customer_id);
  } else if (req.user.role !== 'customer') {
    return res.status(403).json({ error: 'Only customers or admins can create orders' });
  }

  try {
    // 1. Fetch customer details
    const customer = await query.get('SELECT email, name FROM users WHERE id = ?', [finalCustomerId]);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // 2. Run Rate engine
    const calc = await calculateOrderCharges({
      pickup_zipcode,
      drop_zipcode,
      order_type,
      payment_type,
      actual_weight: parseFloat(actual_weight),
      length: parseFloat(length),
      width: parseFloat(width),
      height: parseFloat(height)
    });

    // 3. Save Order
    const result = await query.run(`
      INSERT INTO orders (
        customer_id, order_type, payment_type, pickup_address, pickup_zipcode, pickup_zone_id,
        drop_address, drop_zipcode, drop_zone_id, length, width, height, actual_weight,
        volumetric_weight, billable_weight, base_charge, cod_charge, total_charge, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Created')
    `, [
      finalCustomerId, order_type, payment_type, pickup_address, pickup_zipcode, calc.pickup_zone_id,
      drop_address, drop_zipcode, calc.drop_zone_id, parseFloat(length), parseFloat(width), parseFloat(height), parseFloat(actual_weight),
      calc.volumetric_weight, calc.billable_weight, calc.base_charge, calc.cod_charge, calc.total_charge
    ]);

    const orderId = result.id;

    // 4. Log in immutable order history
    await query.run(`
      INSERT INTO order_history (order_id, status, changed_by, remarks)
      VALUES (?, 'Created', ?, ?)
    `, [orderId, req.user.id, `Order created by ${req.user.name}`]);

    // Send notifications
    await sendNotification(orderId, customer.email, `Order Created! Your order #${orderId} has been successfully created. Est. total: $${calc.total_charge.toFixed(2)}.`);

    // 5. Try to Auto-Assign agent immediately
    const assignedAgent = await assignNearestAgent(orderId, pickup_zipcode);
    if (assignedAgent) {
      await query.run(`
        INSERT INTO order_history (order_id, status, changed_by, remarks)
        VALUES (?, 'Assigned', ?, ?)
      `, [orderId, req.user.id, `Automatically assigned to agent ${assignedAgent.name} (closest available)`]);

      await sendNotification(orderId, customer.email, `Agent Assigned! Agent ${assignedAgent.name} has been assigned to your order #${orderId}.`);
    }

    res.status(201).json({ message: 'Order created successfully', orderId, charges: calc });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// 3. Get Orders (Role-Specific)
router.get('/', async (req, res) => {
  try {
    let sql = `
      SELECT orders.*, 
             cust.name as customer_name, agent.name as agent_name, agent.phone as agent_phone,
             pz.name as pickup_zone_name, dz.name as drop_zone_name
      FROM orders
      LEFT JOIN users cust ON orders.customer_id = cust.id
      LEFT JOIN users agent ON orders.agent_id = agent.id
      LEFT JOIN zones pz ON orders.pickup_zone_id = pz.id
      LEFT JOIN zones dz ON orders.drop_zone_id = dz.id
    `;
    const params = [];

    if (req.user.role === 'customer') {
      sql += ' WHERE orders.customer_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'agent') {
      sql += ' WHERE orders.agent_id = ?';
      params.push(req.user.id);
    } // Admin gets all (usually admin uses `/admin/orders` but good to have fallback here)

    sql += ' ORDER BY orders.created_at DESC';

    const orders = await query.all(sql, params);
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// 4. Get Tracking details & History
router.get('/:id/track', async (req, res) => {
  const { id } = req.params;

  try {
    const order = await query.get(`
      SELECT orders.*, 
             cust.name as customer_name, cust.email as customer_email,
             agent.name as agent_name, agent.phone as agent_phone,
             pz.name as pickup_zone_name, dz.name as drop_zone_name
      FROM orders
      LEFT JOIN users cust ON orders.customer_id = cust.id
      LEFT JOIN users agent ON orders.agent_id = agent.id
      LEFT JOIN zones pz ON orders.pickup_zone_id = pz.id
      LEFT JOIN zones dz ON orders.drop_zone_id = dz.id
      WHERE orders.id = ?
    `, [id]);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Check permissions: customer and agent can only track their own orders
    if (req.user.role === 'customer' && order.customer_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (req.user.role === 'agent' && order.agent_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const history = await query.all(`
      SELECT oh.*, u.name as user_name, u.role as user_role
      FROM order_history oh
      JOIN users u ON oh.changed_by = u.id
      WHERE oh.order_id = ?
      ORDER BY oh.created_at ASC
    `, [id]);

    res.json({ order, history });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tracking data' });
  }
});

// 5. Update Order Status (Agent and Admin overrides)
router.post('/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status, remarks } = req.body;

  if (!status) {
    return res.status(400).json({ error: 'Status is required' });
  }

  const validStatuses = ['Created', 'Assigned', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered', 'Failed', 'Rescheduled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status value' });
  }

  try {
    const order = await query.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Validate permissions: agent can only update assigned orders, admin can override everything
    if (req.user.role === 'agent') {
      if (order.agent_id !== req.user.id) {
        return res.status(403).json({ error: 'Unauthorized to update this order' });
      }
      // Agents cannot manually mark order back to "Created" or "Assigned" directly without agent reassignment
      if (['Created', 'Assigned', 'Rescheduled'].includes(status)) {
        return res.status(400).json({ error: 'Agents cannot set order status to Created, Assigned, or Rescheduled' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only admins or assigned agents can update order status' });
    }

    // Retrieve customer email for notifications
    const customer = await query.get('SELECT email FROM users WHERE id = ?', [order.customer_id]);

    // Perform updates
    await query.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
    
    // Log history
    await query.run(`
      INSERT INTO order_history (order_id, status, changed_by, remarks)
      VALUES (?, ?, ?, ?)
    `, [id, status, req.user.id, remarks || `Status updated to ${status} by ${req.user.role} (${req.user.name})`]);

    // Handle agent state changes
    if (status === 'Delivered' || status === 'Failed') {
      // Release agent back to available
      if (order.agent_id) {
        await query.run('UPDATE users SET status = "available" WHERE id = ?', [order.agent_id]);
      }
    }

    // Send notifications
    if (customer) {
      let emailText = `Your order #${id} has been updated to: ${status}.`;
      if (status === 'Failed') {
        emailText += ` Reason: ${remarks || 'None provided'}. Please log in to reschedule delivery.`;
      }
      await sendNotification(id, customer.email, emailText);
    }

    res.json({ message: 'Order status updated successfully', status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

// 6. Reschedule Failed Order (Customer only)
router.post('/:id/reschedule', async (req, res) => {
  const { id } = req.params;
  const { reschedule_date } = req.body;

  if (!reschedule_date) {
    return res.status(400).json({ error: 'New delivery date is required for rescheduling' });
  }

  try {
    const order = await query.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Validate permission (only the customer who placed the order can reschedule)
    if (req.user.role !== 'admin' && order.customer_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized to reschedule this order' });
    }

    if (order.status !== 'Failed') {
      return res.status(400).json({ error: 'Only failed deliveries can be rescheduled' });
    }

    // Reset status to Rescheduled, clear agent, set reschedule date, and increment attempts
    const newAttempts = order.reschedule_attempts + 1;
    await query.run(`
      UPDATE orders 
      SET status = 'Rescheduled', agent_id = NULL, reschedule_date = ?, reschedule_attempts = ?
      WHERE id = ?
    `, [reschedule_date, newAttempts, id]);

    // Log history
    await query.run(`
      INSERT INTO order_history (order_id, status, changed_by, remarks)
      VALUES (?, 'Rescheduled', ?, ?)
    `, [id, 'Rescheduled', req.user.id, `Rescheduled for ${reschedule_date} (Attempt #${newAttempts})`]);

    // Send notifications
    const customer = await query.get('SELECT email FROM users WHERE id = ?', [order.customer_id]);
    if (customer) {
      await sendNotification(id, customer.email, `Reschedule Confirmed! Your order #${id} has been rescheduled for ${reschedule_date}. We will assign a new agent shortly.`);
    }

    // Trigger auto-assignment for the rescheduled order
    const newAgent = await assignNearestAgent(id, order.pickup_zipcode);
    if (newAgent) {
      await query.run(`
        INSERT INTO order_history (order_id, status, changed_by, remarks)
        VALUES (?, 'Assigned', ?, ?)
      `, [id, 'Assigned', req.user.id, `Automatically reassigned to agent ${newAgent.name} (closest available)`]);

      if (customer) {
        await sendNotification(id, customer.email, `New Agent Assigned! Agent ${newAgent.name} has been assigned to your rescheduled order #${id}.`);
      }
    }

    res.json({ message: 'Order rescheduled and agent auto-assigned successfully', reschedule_date });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reschedule order' });
  }
});

// 7. Manually Assign or Trigger Auto-Assign Agent (Admin only)
router.post('/:id/assign', async (req, res) => {
  const { id } = req.params;
  const { agent_id, auto } = req.body;

  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can assign agents to orders' });
  }

  try {
    const order = await query.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const customer = await query.get('SELECT email FROM users WHERE id = ?', [order.customer_id]);

    // If there was a previous agent, set them back to available
    if (order.agent_id) {
      await query.run('UPDATE users SET status = "available" WHERE id = ?', [order.agent_id]);
    }

    let assignedAgent = null;

    if (auto) {
      // Auto-assign nearest available agent
      assignedAgent = await assignNearestAgent(id, order.pickup_zipcode);
      if (!assignedAgent) {
        return res.status(400).json({ error: 'No available agents found for auto-assignment.' });
      }
    } else {
      // Manual assignment
      if (!agent_id) return res.status(400).json({ error: 'Agent ID is required for manual assignment' });
      
      const agent = await query.get('SELECT * FROM users WHERE id = ? AND role = "agent"', [agent_id]);
      if (!agent) return res.status(400).json({ error: 'Invalid agent ID' });
      if (agent.status !== 'available') return res.status(400).json({ error: 'Selected agent is currently busy or inactive' });

      await query.run('UPDATE orders SET agent_id = ?, status = "Assigned" WHERE id = ?', [agent.id, id]);
      await query.run('UPDATE users SET status = "busy" WHERE id = ?', [agent.id]);
      assignedAgent = agent;
    }

    // Log in history
    const assignType = auto ? 'auto-assigned' : 'manually assigned';
    await query.run(`
      INSERT INTO order_history (order_id, status, changed_by, remarks)
      VALUES (?, 'Assigned', ?, ?)
    `, [id, 'Assigned', req.user.id, `Agent ${assignedAgent.name} was ${assignType} by Admin`]);

    // Send notifications
    if (customer) {
      await sendNotification(id, customer.email, `Agent Assigned! Agent ${assignedAgent.name} has been assigned to deliver your order #${id}.`);
    }

    res.json({ message: `Agent assigned successfully`, agent: assignedAgent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to assign agent' });
  }
});

module.exports = router;
