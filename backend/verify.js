const { initDb, query } = require('./database/db');
const { exec } = require('child_process');

async function testPricingEngine() {
  console.log('--- STARTING PRICING ENGINE VERIFICATION ---');
  
  // Initialize Database
  await initDb();

  console.log('\n--- TESTING CASE 1: B2C INTRA-ZONE DELIVERY ---');
  // From 110001 (North Zone) to 110002 (North Zone)
  // Volumetric weight: 10x10x10 / 5000 = 0.2kg
  // Billable weight: max(1.5kg, 0.2kg) = 1.5kg (falls under B2C Intra 2.0kg base weight)
  // Expected charge: base_rate ($40.00) + Prepaid (no surcharge) = $40.00
  try {
    const pickupZip = '110001';
    const dropZip = '110002';
    const orderType = 'B2C';
    const paymentType = 'Prepaid';
    const weight = 1.5;
    const l = 10, w = 10, h = 10;

    const result = await calculateOrderChargesTest({
      pickup_zipcode: pickupZip,
      drop_zipcode: dropZip,
      order_type: orderType,
      payment_type: paymentType,
      actual_weight: weight,
      length: l,
      width: w,
      height: h
    });

    console.log('Result:', result);
    console.log(result.total_charge === 40 ? '✅ SUCCESS' : '❌ FAILED');
  } catch (err) {
    console.error('Error in Case 1:', err);
  }

  console.log('\n--- TESTING CASE 2: B2B INTER-ZONE COD DELIVERY (OVERWEIGHT) ---');
  // From 110001 (North Zone) to 560001 (South Zone)
  // Volumetric weight: 40x45x50 / 5000 = 18.0kg
  // Billable weight: max(10.0kg, 18.0kg) = 18.0kg
  // B2B Inter rate card: base_weight = 5.0kg, base_rate = $250.00, extra_rate_per_kg = $15.00, cod_surcharge = $50.00
  // Excess weight = 18.0 - 5.0 = 13.0kg
  // Extra charge = 13 * $15 = $195.00
  // Total = base_rate ($250) + extra ($195) + COD ($50) = $495.00
  try {
    const pickupZip = '110001';
    const dropZip = '560001';
    const orderType = 'B2B';
    const paymentType = 'COD';
    const weight = 10.0;
    const l = 40, w = 45, h = 50;

    const result = await calculateOrderChargesTest({
      pickup_zipcode: pickupZip,
      drop_zipcode: dropZip,
      order_type: orderType,
      payment_type: paymentType,
      actual_weight: weight,
      length: l,
      width: w,
      height: h
    });

    console.log('Result:', result);
    console.log(result.total_charge === 495 ? '✅ SUCCESS' : '❌ FAILED');
  } catch (err) {
    console.error('Error in Case 2:', err);
  }

  console.log('\n--- TESTING CASE 3: AUTO-ASSIGNMENT DISTANCE LOGIC ---');
  // Order Pickup Zipcode: 110001 (Delhi Center: lat: 28.6304, lng: 77.2177)
  // Agents available:
  // - Delhi Express Agent (lat: 28.6310, lng: 77.2185) -> Dist = sqrt((28.6310-28.6304)^2 + (77.2185-77.2177)^2) = 0.001
  // - Bangalore Speed Agent (lat: 12.9720, lng: 77.5950) -> Dist = 22.1 (Very far)
  // Expected assigned agent: Delhi Express Agent
  try {
    const agents = await query.all("SELECT id, name, current_lat, current_lng FROM users WHERE role = 'agent'");
    console.log('Agents currently in system:', agents.map(a => `${a.name} (${a.current_lat}, ${a.current_lng})`));

    // Simulate auto-assign logic
    const pickupArea = await query.get('SELECT lat, lng FROM areas WHERE zipcode = "110001"');
    console.log(`Pickup coordinate for 110001: (${pickupArea.lat}, ${pickupArea.lng})`);

    let selectedAgent = null;
    let minDistance = Infinity;

    for (const agent of agents) {
      if (agent.current_lat !== null && agent.current_lng !== null) {
        const dist = Math.sqrt(
          Math.pow(agent.current_lat - pickupArea.lat, 2) +
          Math.pow(agent.current_lng - pickupArea.lng, 2)
        );
        console.log(`Distance to ${agent.name}: ${dist.toFixed(5)} units`);
        if (dist < minDistance) {
          minDistance = dist;
          selectedAgent = agent;
        }
      }
    }

    console.log(`Nearest Agent Assigned: ${selectedAgent.name}`);
    console.log(selectedAgent.name.includes('Delhi') ? '✅ SUCCESS' : '❌ FAILED');
  } catch (err) {
    console.error('Error in Case 3:', err);
  }

  console.log('\n--- VERIFICATION COMPLETED ---');
  process.exit(0);
}

// Inline reproduction of backend calculateOrderCharges helper
async function calculateOrderChargesTest({
  pickup_zipcode,
  drop_zipcode,
  order_type,
  payment_type,
  actual_weight,
  length,
  width,
  height
}) {
  const pickupArea = await query.get('SELECT * FROM areas WHERE zipcode = ?', [pickup_zipcode]);
  const dropArea = await query.get('SELECT * FROM areas WHERE zipcode = ?', [drop_zipcode]);
  const rate_type = (pickupArea.zone_id === dropArea.zone_id) ? 'intra' : 'inter';
  const volumetric_weight = (length * width * height) / 5000;
  const billable_weight = Math.max(actual_weight, volumetric_weight);

  const rateCard = await query.get(
    'SELECT * FROM rate_cards WHERE order_type = ? AND rate_type = ?',
    [order_type, rate_type]
  );

  let base_charge = rateCard.base_rate;
  if (billable_weight > rateCard.base_weight) {
    const extraWeight = billable_weight - rateCard.base_weight;
    base_charge += Math.ceil(extraWeight) * rateCard.extra_rate_per_kg;
  }

  let cod_charge = 0;
  if (payment_type === 'COD') {
    cod_charge = rateCard.cod_surcharge;
  }

  const total_charge = base_charge + cod_charge;

  return {
    pickup_zone_id: pickupArea.zone_id,
    drop_zone_id: dropArea.zone_id,
    volumetric_weight,
    billable_weight,
    base_charge,
    cod_charge,
    total_charge
  };
}

testPricingEngine();
