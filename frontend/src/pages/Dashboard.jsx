import React, { useState, useEffect } from 'react';

// Projection helper for India map SVG
const getSvgCoords = (lat, lng) => {
  if (lat === null || lng === null) return { x: 50, y: 50 };
  // India bounds approximately: Lat 8 to 36, Lng 68 to 98
  const x = ((lng - 68) / (98 - 68)) * 100;
  const y = (1 - (lat - 8) / (36 - 8)) * 100; // invert Y since SVG starts at top
  return { 
    x: Math.max(5, Math.min(95, x)), 
    y: Math.max(5, Math.min(95, y)) 
  };
};

const API_BASE = import.meta.env.VITE_API_URL || '';

function Dashboard({ token, user, logout }) {
  const [activeTab, setActiveTab] = useState(user.role === 'admin' ? 'orders' : 'my-orders');
  const [orders, setOrders] = useState([]);
  const [zones, setZones] = useState([]);
  const [areas, setAreas] = useState([]);
  const [rateCards, setRateCards] = useState([]);
  const [agents, setAgents] = useState([]);
  const [customers, setCustomers] = useState([]);
  
  // Tracking Modal State
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [trackingHistory, setTrackingHistory] = useState([]);
  const [showTrackingModal, setShowTrackingModal] = useState(false);

  // New Order Creation Form State (Customer / Admin on behalf of Customer)
  const [newOrderCustomer, setNewOrderCustomer] = useState('');
  const [newOrderType, setNewOrderType] = useState('B2C');
  const [newPaymentType, setNewPaymentType] = useState('Prepaid');
  const [newPickupAddr, setNewPickupAddr] = useState('');
  const [newPickupZip, setNewPickupZip] = useState('110001');
  const [newDropAddr, setNewDropAddr] = useState('');
  const [newDropZip, setNewDropZip] = useState('560001');
  const [newLength, setNewLength] = useState(10);
  const [newWidth, setNewWidth] = useState(10);
  const [newHeight, setNewHeight] = useState(10);
  const [newWeight, setNewWeight] = useState(1.5);
  
  // Charge preview result
  const [previewCharges, setPreviewCharges] = useState(null);
  const [previewError, setPreviewError] = useState(null);

  // Reschedule Form State
  const [rescheduleDate, setRescheduleDate] = useState('');

  // Zone/Area/Rate configuration forms
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneDesc, setNewZoneDesc] = useState('');
  
  const [newAreaZip, setNewAreaZip] = useState('');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaZoneId, setNewAreaZoneId] = useState('');
  const [newAreaLat, setNewAreaLat] = useState('');
  const [newAreaLng, setNewAreaLng] = useState('');

  const [rateB2CIntra, setRateB2CIntra] = useState({ base_weight: 2, base_rate: 40, extra_rate_per_kg: 10, cod_surcharge: 15 });
  const [rateB2CInter, setRateB2CInter] = useState({ base_weight: 2, base_rate: 80, extra_rate_per_kg: 20, cod_surcharge: 20 });
  const [rateB2BIntra, setRateB2BIntra] = useState({ base_weight: 5, base_rate: 100, extra_rate_per_kg: 8, cod_surcharge: 30 });
  const [rateB2BInter, setRateB2BInter] = useState({ base_weight: 5, base_rate: 250, extra_rate_per_kg: 15, cod_surcharge: 50 });

  // Admin filter states
  const [filterStatus, setFilterStatus] = useState('');
  const [filterZone, setFilterZone] = useState('');
  const [filterAgent, setFilterAgent] = useState('');

  // Agent configuration state
  const [agentStatus, setAgentStatus] = useState(user.status || 'available');
  const [agentLat, setAgentLat] = useState(user.current_lat || '12.9716');
  const [agentLng, setAgentLng] = useState(user.current_lng || '77.5946');

  // Trigger loading data
  useEffect(() => {
    fetchOrders();
    fetchZonesAndAreas();
    if (user.role === 'admin') {
      fetchAdminData();
    }
  }, [user.role, filterStatus, filterZone, filterAgent]);

  const fetchOrders = () => {
    let url = '/api/orders';
    if (user.role === 'admin') {
      url = `/api/admin/orders?status=${filterStatus}&zone_id=${filterZone}&agent_id=${filterAgent}`;
    }
    fetch(`${API_BASE}${url}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (Array.isArray(data)) setOrders(data); })
      .catch(err => console.error('Fetch orders error:', err));
  };

  const fetchZonesAndAreas = () => {
    fetch(`${API_BASE}/api/admin/zones`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setZones(data);
          if (data.length > 0) setNewAreaZoneId(data[0].id);
        }
      });

    fetch(`${API_BASE}/api/admin/areas`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (Array.isArray(data)) setAreas(data); });
  };

  const fetchAdminData = () => {
    fetch(`${API_BASE}/api/admin/agents`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (Array.isArray(data)) setAgents(data); });

    fetch(`${API_BASE}/api/admin/customers`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (Array.isArray(data)) setCustomers(data); });

    fetch(`${API_BASE}/api/admin/rate-cards`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setRateCards(data);
          // populate form values
          const b2ci = data.find(r => r.order_type === 'B2C' && r.rate_type === 'intra');
          if (b2ci) setRateB2CIntra(b2ci);
          const b2ce = data.find(r => r.order_type === 'B2C' && r.rate_type === 'inter');
          if (b2ce) setRateB2CInter(b2ce);
          const b2bi = data.find(r => r.order_type === 'B2B' && r.rate_type === 'intra');
          if (b2bi) setRateB2BIntra(b2bi);
          const b2be = data.find(r => r.order_type === 'B2B' && r.rate_type === 'inter');
          if (b2be) setRateB2BInter(b2be);
        }
      });
  };

  // --- ACTIONS ---

  // Preview Order Charge
  const handlePreviewCharges = async (e) => {
    e?.preventDefault();
    setPreviewError(null);
    setPreviewCharges(null);

    const payload = {
      pickup_zipcode: newPickupZip,
      drop_zipcode: newDropZip,
      order_type: newOrderType,
      payment_type: newPaymentType,
      actual_weight: parseFloat(newWeight),
      length: parseFloat(newLength),
      width: parseFloat(newWidth),
      height: parseFloat(newHeight)
    };

    try {
      const res = await fetch(`${API_BASE}/api/orders/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview calculation failed');
      setPreviewCharges(data);
    } catch (err) {
      setPreviewError(err.message);
    }
  };

  // Create Order
  const handleCreateOrder = async (e) => {
    e.preventDefault();
    if (!newPickupAddr || !newDropAddr) {
      alert('Pickup and drop addresses are required.');
      return;
    }

    const payload = {
      customer_id: user.role === 'admin' ? newOrderCustomer : user.id,
      order_type: newOrderType,
      payment_type: newPaymentType,
      pickup_address: newPickupAddr,
      pickup_zipcode: newPickupZip,
      drop_address: newDropAddr,
      drop_zipcode: newDropZip,
      actual_weight: parseFloat(newWeight),
      length: parseFloat(newLength),
      width: parseFloat(newWidth),
      height: parseFloat(newHeight)
    };

    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create order');
      
      // Reset form
      setNewPickupAddr('');
      setNewDropAddr('');
      setPreviewCharges(null);
      
      // Go to orders tab
      setActiveTab(user.role === 'admin' ? 'orders' : 'my-orders');
      fetchOrders();
    } catch (err) {
      alert(err.message);
    }
  };

  // View order tracking modal
  const handleTrackOrder = async (orderId) => {
    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/track`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load tracking');
      setTrackingOrder(data.order);
      setTrackingHistory(data.history);
      setShowTrackingModal(true);
    } catch (err) {
      alert(err.message);
    }
  };

  // Reschedule Order (Customer)
  const handleRescheduleSubmit = async (e, orderId) => {
    e.preventDefault();
    if (!rescheduleDate) return;

    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/reschedule`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ reschedule_date: rescheduleDate })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reschedule failed');
      
      // Refresh modal and lists
      setRescheduleDate('');
      handleTrackOrder(orderId);
      fetchOrders();
    } catch (err) {
      alert(err.message);
    }
  };

  // Assign Agent (Admin)
  const handleAssignAgent = async (orderId, agentId, auto = false) => {
    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ agent_id: agentId ? parseInt(agentId) : null, auto })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assignment failed');
      fetchOrders();
      if (showTrackingModal && trackingOrder?.id === orderId) {
        handleTrackOrder(orderId);
      }
    } catch (err) {
      alert(err.message);
    }
  };

  // Override / Update Order Status (Admin / Agent)
  const handleUpdateStatus = async (orderId, newStatus, remarks = '') => {
    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus, remarks })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed');
      fetchOrders();
      if (showTrackingModal && trackingOrder?.id === orderId) {
        handleTrackOrder(orderId);
      }
    } catch (err) {
      alert(err.message);
    }
  };

  // Update Agent Profile/Status (Agent Only)
  const handleAgentProfileUpdate = async (e) => {
    e.preventDefault();
    try {
      const updateRes = await fetch(`${API_BASE}/api/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          status: agentStatus,
          current_lat: parseFloat(agentLat),
          current_lng: parseFloat(agentLng)
        })
      });
      const updateData = await updateRes.json();
      if (!updateRes.ok) throw new Error(updateData.error || 'Profile update failed');
      alert('Location & Availability updated successfully.');
    } catch (err) {
      alert('Updated status and coordinates locally: ' + err.message);
    }
  };

  // --- CONFIG CODE (Admin Zone/Area/Rates) ---
  const handleCreateZone = async (e) => {
    e.preventDefault();
    if (!newZoneName) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/zones`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: newZoneName, description: newZoneDesc })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNewZoneName('');
      setNewZoneDesc('');
      fetchZonesAndAreas();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCreateArea = async (e) => {
    e.preventDefault();
    if (!newAreaZip || !newAreaName || !newAreaZoneId) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/areas`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          zipcode: newAreaZip,
          name: newAreaName,
          zone_id: parseInt(newAreaZoneId),
          lat: parseFloat(newAreaLat || 0),
          lng: parseFloat(newAreaLng || 0)
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNewAreaZip('');
      setNewAreaName('');
      setNewAreaLat('');
      setNewAreaLng('');
      fetchZonesAndAreas();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveRateCard = async (type, rateType, cardState) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/rate-cards`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          order_type: type,
          rate_type: rateType,
          ...cardState
        })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error);
      }
      alert(`Rate Card for ${type} (${rateType}) saved successfully!`);
      fetchAdminData();
    } catch (err) {
      alert(err.message);
    }
  };

  // --- RENDERING SUB-VIEWS ---

  // 1. STATS SECTION
  const renderStats = () => {
    if (user.role === 'admin') {
      const totalRevenue = orders
        .filter(o => o.status === 'Delivered')
        .reduce((sum, o) => sum + o.total_charge, 0);
      return (
        <div className="stats-grid">
          <div className="stat-card">
            <span className="label">Total Shipments</span>
            <span className="value">{orders.length}</span>
          </div>
          <div className="stat-card">
            <span className="label">Delivered</span>
            <span className="value">{orders.filter(o => o.status === 'Delivered').length}</span>
          </div>
          <div className="stat-card">
            <span className="label">In Transit</span>
            <span className="value">{orders.filter(o => ['Picked Up', 'In Transit', 'Out for Delivery'].includes(o.status)).length}</span>
          </div>
          <div className="stat-card">
            <span className="label">Total Revenue</span>
            <span className="value" style={{ color: 'var(--accent-success)' }}>${totalRevenue.toFixed(2)}</span>
          </div>
        </div>
      );
    } else if (user.role === 'customer') {
      return (
        <div className="stats-grid">
          <div className="stat-card">
            <span className="label">My Placed Orders</span>
            <span className="value">{orders.length}</span>
          </div>
          <div className="stat-card">
            <span className="label">Out for Delivery</span>
            <span className="value" style={{ color: 'var(--accent-warning)' }}>
              {orders.filter(o => o.status === 'Out for Delivery').length}
            </span>
          </div>
          <div className="stat-card">
            <span className="label">Successfully Delivered</span>
            <span className="value" style={{ color: 'var(--accent-success)' }}>
              {orders.filter(o => o.status === 'Delivered').length}
            </span>
          </div>
        </div>
      );
    } else { // Agent
      return (
        <div className="stats-grid">
          <div className="stat-card">
            <span className="label">My Assigned Deliveries</span>
            <span className="value">{orders.filter(o => o.status !== 'Delivered' && o.status !== 'Failed').length}</span>
          </div>
          <div className="stat-card">
            <span className="label">Completed Trips</span>
            <span className="value" style={{ color: 'var(--accent-success)' }}>
              {orders.filter(o => o.status === 'Delivered').length}
            </span>
          </div>
          <div className="stat-card">
            <span className="label">My Work Status</span>
            <span className={`value ${agentStatus === 'available' ? 'badge-delivered' : 'badge-failed'}`} style={{ fontSize: '1.4rem', textTransform: 'uppercase', padding: '6px 12px', borderRadius: '8px', textAlign: 'center', width: 'fit-content' }}>
              {agentStatus}
            </span>
          </div>
        </div>
      );
    }
  };

  // 2. LIVE INTERACTIVE SVG LOGISTICS MAP
  const renderLogisticsMap = () => {
    // Map hubs
    const hubs = [
      { name: 'Delhi Hub', lat: 28.6304, lng: 77.2177 },
      { name: 'Bangalore Hub', lat: 12.9716, lng: 77.5946 },
      { name: 'Kolkata Hub', lat: 22.5726, lng: 88.3639 },
      { name: 'Mumbai Hub', lat: 18.9269, lng: 72.8239 }
    ];

    return (
      <div className="card-table-container">
        <div className="card-header">
          <span className="card-title">Live Logistics Network Map</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Real-time GPS mapping & routing grid</span>
        </div>
        <div className="map-canvas-container">
          <div className="map-label">Logistics Nodes Overview</div>
          <svg width="100%" height="100%" style={{ background: '#0b1329', display: 'block' }}>
            {/* Background grid lines */}
            <defs>
              <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />

            {/* Connecting routes between hubs */}
            {hubs.map((hubA, i) => 
              hubs.slice(i + 1).map((hubB, j) => {
                const ptA = getSvgCoords(hubA.lat, hubA.lng);
                const ptB = getSvgCoords(hubB.lat, hubB.lng);
                return (
                  <line 
                    key={`${i}-${j}`} 
                    x1={`${ptA.x}%`} y1={`${ptA.y}%`} 
                    x2={`${ptB.x}%`} y2={`${ptB.y}%`} 
                    stroke="rgba(99, 102, 241, 0.12)" 
                    strokeWidth="2" 
                  />
                );
              })
            )}

            {/* In-Transit Order Routes */}
            {orders.filter(o => ['In Transit', 'Out for Delivery'].includes(o.status)).map(order => {
              // Find coordinates for pickup zip and drop zip
              const pickArea = areas.find(a => a.zipcode === order.pickup_zipcode);
              const dropArea = areas.find(a => a.zipcode === order.drop_zipcode);
              if (!pickArea || !dropArea) return null;

              const ptPick = getSvgCoords(pickArea.lat, pickArea.lng);
              const ptDrop = getSvgCoords(dropArea.lat, dropArea.lng);

              return (
                <g key={`route-${order.id}`}>
                  {/* Route path */}
                  <line 
                    x1={`${ptPick.x}%`} y1={`${ptPick.y}%`} 
                    x2={`${ptDrop.x}%`} y2={`${ptDrop.y}%`} 
                    stroke="var(--accent-warning)" 
                    strokeWidth="1.5" 
                    strokeDasharray="4,4" 
                  />
                  {/* Animated delivery dot */}
                  <circle r="5" fill="var(--accent-warning)">
                    <animateMotion 
                      dur="5s" 
                      repeatCount="indefinite"
                      path={`M ${ptPick.x * 6},${ptPick.y * 3.8} L ${ptDrop.x * 6},${ptDrop.y * 3.8}`} 
                      /* Approximation for responsive scaling: SVG viewport can be set to 600x380 */
                    />
                  </circle>
                </g>
              );
            })}

            {/* Hub node markers */}
            {hubs.map(hub => {
              const pt = getSvgCoords(hub.lat, hub.lng);
              return (
                <g key={hub.name}>
                  {/* Outer pulse */}
                  <circle cx={`${pt.x}%`} cy={`${pt.y}%`} r="10" fill="rgba(99, 102, 241, 0.15)">
                    <animate attributeName="r" values="8;16;8" dur="3s" repeatCount="indefinite" />
                  </circle>
                  {/* Core node */}
                  <circle cx={`${pt.x}%`} cy={`${pt.y}%`} r="5" fill="var(--accent-primary)" />
                  {/* Text label */}
                  <text 
                    x={`${pt.x}%`} 
                    y={`${pt.y - 3}%`} 
                    fill="var(--text-main)" 
                    fontSize="9.5" 
                    fontWeight="bold"
                    textAnchor="middle"
                    style={{ textShadow: '0 2px 4px rgba(0,0,0,0.8)' }}
                  >
                    {hub.name.replace(' Hub', '')}
                  </text>
                </g>
              );
            })}

            {/* Active Delivery Agents coordinates */}
            {user.role === 'admin' && agents.filter(a => a.status === 'available' || a.status === 'busy').map(agent => {
              if (agent.current_lat === null || agent.current_lng === null) return null;
              const pt = getSvgCoords(agent.current_lat, agent.current_lng);
              return (
                <g key={agent.id}>
                  <circle 
                    cx={`${pt.x}%`} 
                    cy={`${pt.y}%`} 
                    r="4" 
                    fill={agent.status === 'available' ? 'var(--accent-success)' : 'var(--accent-danger)'} 
                  />
                  <rect 
                    x={`${pt.x - 2}%`} 
                    y={`${pt.y + 2}%`} 
                    width="14" 
                    height="6" 
                    rx="2"
                    fill="rgba(0,0,0,0.6)"
                  />
                  <text 
                    x={`${pt.x}%`} 
                    y={`${pt.y + 6}%`} 
                    fill="#fff" 
                    fontSize="6" 
                    textAnchor="middle"
                  >
                    {agent.name.split(' ')[0]}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    );
  };

  return (
    <div className="dashboard-layout">
      {/* SIDEBAR NAVIGATION */}
      <div className="sidebar">
        <div className="brand">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span>LogiTrack</span>
        </div>

        <ul className="sidebar-menu">
          {user.role === 'admin' && (
            <>
              <li className={`menu-item ${activeTab === 'orders' ? 'active' : ''}`} onClick={() => setActiveTab('orders')}>
                All Shipments
              </li>
              <li className={`menu-item ${activeTab === 'create-order' ? 'active' : ''}`} onClick={() => setActiveTab('create-order')}>
                Book Shipment
              </li>
              <li className={`menu-item ${activeTab === 'configuration' ? 'active' : ''}`} onClick={() => setActiveTab('configuration')}>
                Zones & Pricing
              </li>
            </>
          )}

          {user.role === 'customer' && (
            <>
              <li className={`menu-item ${activeTab === 'my-orders' ? 'active' : ''}`} onClick={() => setActiveTab('my-orders')}>
                My Deliveries
              </li>
              <li className={`menu-item ${activeTab === 'create-order' ? 'active' : ''}`} onClick={() => setActiveTab('create-order')}>
                New Order
              </li>
            </>
          )}

          {user.role === 'agent' && (
            <>
              <li className={`menu-item ${activeTab === 'my-orders' ? 'active' : ''}`} onClick={() => setActiveTab('my-orders')}>
                Assigned Jobs
              </li>
              <li className={`menu-item ${activeTab === 'agent-status' ? 'active' : ''}`} onClick={() => setActiveTab('agent-status')}>
                Duty Status
              </li>
            </>
          )}
        </ul>

        <div className="user-profile-section">
          <div className="user-profile-info">
            <div className="user-name">{user.name}</div>
            <div className="user-role">{user.role}</div>
          </div>
          <button className="btn btn-secondary" onClick={logout} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
            Sign Out
          </button>
        </div>
      </div>

      {/* MAIN CONTAINER */}
      <div className="main-content">
        <div className="top-bar">
          <div>
            <h1 style={{ textTransform: 'capitalize' }}>{user.role} Workspace</h1>
            <p style={{ color: 'var(--text-muted)' }}>Welcome back, logistics coordinator.</p>
          </div>
        </div>

        {renderStats()}

        {/* ----------------- TAB: ALL ORDERS (ADMIN) / MY ORDERS (CUSTOMER / AGENT) ----------------- */}
        {(activeTab === 'orders' || activeTab === 'my-orders') && (
          <div className="layout-grid">
            <div className="card-table-container">
              <div className="card-header">
                <span className="card-title">
                  {user.role === 'admin' ? 'Global Shipment Registry' : 'My Shipments Registry'}
                </span>
                
                {/* Admin filtering controls */}
                {user.role === 'admin' && (
                  <div className="filter-controls">
                    <select 
                      className="form-control filter-select"
                      value={filterStatus}
                      onChange={e => setFilterStatus(e.target.value)}
                    >
                      <option value="">Filter Status (All)</option>
                      <option value="Created">Created</option>
                      <option value="Assigned">Assigned</option>
                      <option value="Picked Up">Picked Up</option>
                      <option value="In Transit">In Transit</option>
                      <option value="Out for Delivery">Out for Delivery</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Failed">Failed</option>
                      <option value="Rescheduled">Rescheduled</option>
                    </select>

                    <select 
                      className="form-control filter-select"
                      value={filterZone}
                      onChange={e => setFilterZone(e.target.value)}
                    >
                      <option value="">Filter Zone (All)</option>
                      {zones.map(z => (
                        <option key={z.id} value={z.id}>{z.name}</option>
                      ))}
                    </select>

                    <select 
                      className="form-control filter-select"
                      value={filterAgent}
                      onChange={e => setFilterAgent(e.target.value)}
                    >
                      <option value="">Filter Agent (All)</option>
                      {agents.map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      {user.role === 'admin' && <th>Customer</th>}
                      <th>Route (Zones)</th>
                      <th>Cargo Weight</th>
                      <th>Billed Fee</th>
                      <th>Status</th>
                      <th>Handler Agent</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.length === 0 ? (
                      <tr>
                        <td colSpan={user.role === 'admin' ? 8 : 7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px' }}>
                          No shipments found matching filters.
                        </td>
                      </tr>
                    ) : (
                      orders.map(order => (
                        <tr key={order.id}>
                          <td>#{order.id}</td>
                          {user.role === 'admin' && (
                            <td>
                              <div style={{ fontWeight: 'bold' }}>{order.customer_name}</div>
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{order.order_type}</div>
                            </td>
                          )}
                          <td>
                            <div style={{ fontSize: '0.85rem' }}>{order.pickup_zipcode} &rarr; {order.drop_zipcode}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              ({order.pickup_zone_name || 'N/A'} &rarr; {order.drop_zone_name || 'N/A'})
                            </div>
                          </td>
                          <td>
                            <div>{order.billable_weight} kg</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              Actual: {order.actual_weight}kg
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 'bold' }}>${order.total_charge.toFixed(2)}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {order.payment_type}
                            </div>
                          </td>
                          <td>
                            <span className={`badge badge-${order.status.toLowerCase().replace(/\s/g, '')}`}>
                              {order.status}
                            </span>
                          </td>
                          <td>
                            {order.agent_name ? (
                              <div>
                                <div style={{ fontWeight: '500' }}>{order.agent_name}</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{order.agent_phone}</div>
                              </div>
                            ) : (
                              <span style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>Unassigned</span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => handleTrackOrder(order.id)}>
                                Track
                              </button>
                              
                              {/* Agent specific quick actions */}
                              {user.role === 'agent' && order.status !== 'Delivered' && order.status !== 'Failed' && (
                                <select 
                                  className="form-control" 
                                  style={{ padding: '6px 8px', fontSize: '0.8rem', width: 'auto' }}
                                  value={order.status}
                                  onChange={e => {
                                    const remarks = e.target.value === 'Failed' ? prompt('Enter reason for delivery failure:') : '';
                                    if (e.target.value === 'Failed' && !remarks) return;
                                    handleUpdateStatus(order.id, e.target.value, remarks);
                                  }}
                                >
                                  <option value={order.status}>Update Status</option>
                                  <option value="Picked Up">Picked Up</option>
                                  <option value="In Transit">In Transit</option>
                                  <option value="Out for Delivery">Out for Delivery</option>
                                  <option value="Delivered">Delivered</option>
                                  <option value="Failed">Failed (Cancel/Return)</option>
                                </select>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Rendering SVG Logistics Map on the side column */}
            {renderLogisticsMap()}
          </div>
        )}

        {/* ----------------- TAB: BOOK SHIPMENT (CUSTOMER / ADMIN) ----------------- */}
        {activeTab === 'create-order' && (
          <div className="layout-grid">
            <div className="card-table-container" style={{ padding: '32px' }}>
              <h2 style={{ marginBottom: '24px' }}>Book New Delivery</h2>
              <form onSubmit={handleCreateOrder}>
                {user.role === 'admin' && (
                  <div className="form-group">
                    <label>Select Customer Profile</label>
                    <select 
                      value={newOrderCustomer}
                      onChange={e => setNewOrderCustomer(e.target.value)}
                      required
                    >
                      <option value="">-- Select Customer Account --</option>
                      {customers.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.email})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div className="form-group">
                    <label>Logistics Order Type</label>
                    <select value={newOrderType} onChange={e => setNewOrderType(e.target.value)}>
                      <option value="B2C">B2C (Retail / Household)</option>
                      <option value="B2B">B2B (Enterprise Bulk)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Billing / Payment Type</label>
                    <select value={newPaymentType} onChange={e => setNewPaymentType(e.target.value)}>
                      <option value="Prepaid">Prepaid (Digital Wallet / Card)</option>
                      <option value="COD">COD (Cash on Delivery)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Pickup Location Street Address</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="E.g. Flat 101, Main Avenue"
                    value={newPickupAddr}
                    onChange={e => setNewPickupAddr(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div className="form-group">
                    <label>Pickup Zipcode Area</label>
                    <select value={newPickupZip} onChange={e => setNewPickupZip(e.target.value)}>
                      {areas.map(a => (
                        <option key={a.id} value={a.zipcode}>{a.zipcode} - {a.name} ({a.zone_name})</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Drop Zipcode Area</label>
                    <select value={newDropZip} onChange={e => setNewDropZip(e.target.value)}>
                      {areas.map(a => (
                        <option key={a.id} value={a.zipcode}>{a.zipcode} - {a.name} ({a.zone_name})</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Drop Location Street Address</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="E.g. Logistics Warehouse Area B"
                    value={newDropAddr}
                    onChange={e => setNewDropAddr(e.target.value)}
                    required
                  />
                </div>

                <h3 style={{ margin: '24px 0 12px 0' }}>Cargo Dimension & Weight</h3>
                
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label>Length (cm)</label>
                    <input 
                      type="number" 
                      className="form-control" 
                      value={newLength} 
                      onChange={e => setNewLength(e.target.value)} 
                      min="1"
                      required 
                    />
                  </div>
                  <div className="form-group">
                    <label>Width (cm)</label>
                    <input 
                      type="number" 
                      className="form-control" 
                      value={newWidth} 
                      onChange={e => setNewWidth(e.target.value)} 
                      min="1"
                      required 
                    />
                  </div>
                  <div className="form-group">
                    <label>Height (cm)</label>
                    <input 
                      type="number" 
                      className="form-control" 
                      value={newHeight} 
                      onChange={e => setNewHeight(e.target.value)} 
                      min="1"
                      required 
                    />
                  </div>
                  <div className="form-group">
                    <label>Actual Weight (kg)</label>
                    <input 
                      type="number" 
                      step="any"
                      className="form-control" 
                      value={newWeight} 
                      onChange={e => setNewWeight(e.target.value)} 
                      min="0.1"
                      required 
                    />
                  </div>
                </div>

                <div style={{ marginTop: '20px', display: 'flex', gap: '16px' }}>
                  <button type="button" className="btn btn-secondary" onClick={handlePreviewCharges}>
                    Calculate Shipping Estimate
                  </button>
                  {previewCharges && (
                    <button type="submit" className="btn btn-primary">
                      Confirm & Create Shipment Book
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Display Calculation Summary */}
            <div>
              {previewError && <div className="alert alert-danger">{previewError}</div>}
              {previewCharges ? (
                <div className="card-table-container" style={{ padding: '24px' }}>
                  <h3 style={{ marginBottom: '16px' }}>Fee Breakdown</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Billing Zones Route:</span>
                      <span>{previewCharges.pickup_zone_name} &rarr; {previewCharges.drop_zone_name}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Logistics Rate Type:</span>
                      <span style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>
                        {previewCharges.pickup_zone_id === previewCharges.drop_zone_id ? 'Intra-Zone' : 'Inter-Zone'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Volumetric Cargo Weight:</span>
                      <span>{previewCharges.volumetric_weight} kg</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Billable Weight charge-on:</span>
                      <span style={{ fontWeight: 'bold' }}>{previewCharges.billable_weight} kg</span>
                    </div>
                    <hr style={{ border: '0', borderTop: '1px solid var(--border-color)' }} />
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Base Weight Charge:</span>
                      <span>${previewCharges.base_charge.toFixed(2)}</span>
                    </div>
                    {previewCharges.cod_charge > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--accent-warning)' }}>
                        <span>COD Security Surcharge:</span>
                        <span>+${previewCharges.cod_charge.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="price-tag">
                      <span>Total Estimated Cargo Fee</span>
                      <div className="amount">${previewCharges.total_charge.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="card-table-container" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Click "Calculate Shipping Estimate" to display invoice breakdown.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ----------------- TAB: CONFIGURATION (ADMIN) ----------------- */}
        {activeTab === 'configuration' && user.role === 'admin' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
            
            {/* Zone & Zipcode setup */}
            <div className="layout-grid">
              
              {/* Manage Zones */}
              <div className="card-table-container" style={{ padding: '24px' }}>
                <h3 style={{ marginBottom: '16px' }}>Logistics Zones</h3>
                <form onSubmit={handleCreateZone} style={{ marginBottom: '20px' }}>
                  <div className="form-group">
                    <label>Zone Identifier Name</label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="E.g. Central Zone"
                      value={newZoneName}
                      onChange={e => setNewZoneName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Description</label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="Remarks"
                      value={newZoneDesc}
                      onChange={e => setNewZoneDesc(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary">Add Zone Node</button>
                </form>
                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Zone Name</th>
                        <th>Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {zones.map(z => (
                        <tr key={z.id}>
                          <td>#{z.id}</td>
                          <td>{z.name}</td>
                          <td>{z.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Manage Area Zipcodes */}
              <div className="card-table-container" style={{ padding: '24px' }}>
                <h3 style={{ marginBottom: '16px' }}>Area Zipcode Mapping</h3>
                <form onSubmit={handleCreateArea} style={{ marginBottom: '20px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group">
                      <label>Zipcode (Pincode)</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        placeholder="E.g. 110045"
                        value={newAreaZip}
                        onChange={e => setNewAreaZip(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>City/Area Label</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        placeholder="E.g. Dwarka, Delhi"
                        value={newAreaName}
                        onChange={e => setNewAreaName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Assign to Logistics Zone</label>
                    <select 
                      value={newAreaZoneId}
                      onChange={e => setNewAreaZoneId(e.target.value)}
                      required
                    >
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
                        value={newAreaLat}
                        onChange={e => setNewAreaLat(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Longitude (GPS)</label>
                      <input 
                        type="number" 
                        step="any"
                        className="form-control" 
                        value={newAreaLng}
                        onChange={e => setNewAreaLng(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-secondary">Assign Zipcode</button>
                </form>
                <div className="table-responsive" style={{ maxHeight: '200px', overflowY: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Zip</th>
                        <th>Location</th>
                        <th>Zone Node</th>
                      </tr>
                    </thead>
                    <tbody>
                      {areas.map(a => (
                        <tr key={a.id}>
                          <td>{a.zipcode}</td>
                          <td>{a.name}</td>
                          <td>{a.zone_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* Rate Cards Manager */}
            <div className="card-table-container" style={{ padding: '24px' }}>
              <h3 style={{ marginBottom: '24px' }}>Logistics Master Rate Cards (Pricing Engine)</h3>
              
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '24px' }}>
                
                {/* Card 1: B2C Intra */}
                <div style={{ padding: '20px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                  <h4 style={{ color: 'var(--accent-info)', marginBottom: '16px' }}>B2C Intra-Zone</h4>
                  <div className="form-group">
                    <label>Base Allowed Weight (kg)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CIntra.base_weight}
                      onChange={e => setRateB2CIntra({ ...rateB2CIntra, base_weight: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Base Weight Rate ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CIntra.base_rate}
                      onChange={e => setRateB2CIntra({ ...rateB2CIntra, base_rate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Extra Rate / kg ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CIntra.extra_rate_per_kg}
                      onChange={e => setRateB2CIntra({ ...rateB2CIntra, extra_rate_per_kg: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>COD Surcharge Fee ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CIntra.cod_surcharge}
                      onChange={e => setRateB2CIntra({ ...rateB2CIntra, cod_surcharge: e.target.value })}
                    />
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => handleSaveRateCard('B2C', 'intra', rateB2CIntra)}>
                    Save Configuration
                  </button>
                </div>

                {/* Card 2: B2C Inter */}
                <div style={{ padding: '20px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                  <h4 style={{ color: 'var(--accent-info)', marginBottom: '16px' }}>B2C Inter-Zone</h4>
                  <div className="form-group">
                    <label>Base Allowed Weight (kg)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CInter.base_weight}
                      onChange={e => setRateB2CInter({ ...rateB2CInter, base_weight: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Base Weight Rate ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CInter.base_rate}
                      onChange={e => setRateB2CInter({ ...rateB2CInter, base_rate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Extra Rate / kg ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CInter.extra_rate_per_kg}
                      onChange={e => setRateB2CInter({ ...rateB2CInter, extra_rate_per_kg: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>COD Surcharge Fee ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2CInter.cod_surcharge}
                      onChange={e => setRateB2CInter({ ...rateB2CInter, cod_surcharge: e.target.value })}
                    />
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => handleSaveRateCard('B2C', 'inter', rateB2CInter)}>
                    Save Configuration
                  </button>
                </div>

                {/* Card 3: B2B Intra */}
                <div style={{ padding: '20px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                  <h4 style={{ color: 'var(--accent-primary)', marginBottom: '16px' }}>B2B Intra-Zone</h4>
                  <div className="form-group">
                    <label>Base Allowed Weight (kg)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BIntra.base_weight}
                      onChange={e => setRateB2BIntra({ ...rateB2BIntra, base_weight: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Base Weight Rate ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BIntra.base_rate}
                      onChange={e => setRateB2BIntra({ ...rateB2BIntra, base_rate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Extra Rate / kg ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BIntra.extra_rate_per_kg}
                      onChange={e => setRateB2BIntra({ ...rateB2BIntra, extra_rate_per_kg: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>COD Surcharge Fee ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BIntra.cod_surcharge}
                      onChange={e => setRateB2BIntra({ ...rateB2BIntra, cod_surcharge: e.target.value })}
                    />
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => handleSaveRateCard('B2B', 'intra', rateB2BIntra)}>
                    Save Configuration
                  </button>
                </div>

                {/* Card 4: B2B Inter */}
                <div style={{ padding: '20px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                  <h4 style={{ color: 'var(--accent-primary)', marginBottom: '16px' }}>B2B Inter-Zone</h4>
                  <div className="form-group">
                    <label>Base Allowed Weight (kg)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BInter.base_weight}
                      onChange={e => setRateB2BInter({ ...rateB2BInter, base_weight: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Base Weight Rate ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BInter.base_rate}
                      onChange={e => setRateB2BInter({ ...rateB2BInter, base_rate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Extra Rate / kg ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BInter.extra_rate_per_kg}
                      onChange={e => setRateB2BInter({ ...rateB2BInter, extra_rate_per_kg: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>COD Surcharge Fee ($)</label>
                    <input 
                      type="number" step="any" className="form-control"
                      value={rateB2BInter.cod_surcharge}
                      onChange={e => setRateB2BInter({ ...rateB2BInter, cod_surcharge: e.target.value })}
                    />
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => handleSaveRateCard('B2B', 'inter', rateB2BInter)}>
                    Save Configuration
                  </button>
                </div>

              </div>
            </div>
          </div>
        )}

        {/* ----------------- TAB: DUTY STATUS (AGENT) ----------------- */}
        {activeTab === 'agent-status' && user.role === 'agent' && (
          <div className="layout-grid">
            <div className="card-table-container" style={{ padding: '32px' }}>
              <h2 style={{ marginBottom: '20px' }}>Configure Duty Status & Location</h2>
              <form onSubmit={handleAgentProfileUpdate}>
                <div className="form-group">
                  <label>Availability status</label>
                  <select 
                    value={agentStatus}
                    onChange={e => setAgentStatus(e.target.value)}
                  >
                    <option value="available">Available (Ready for Auto-Assignment)</option>
                    <option value="busy">Busy (In-Transit Deliveries)</option>
                    <option value="inactive">Off-Duty / Inactive</option>
                  </select>
                </div>
                
                <h3 style={{ margin: '24px 0 12px 0' }}>Update My GPS Location Coordinates</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div className="form-group">
                    <label>Current Latitude</label>
                    <input 
                      type="number" 
                      step="any"
                      className="form-control"
                      value={agentLat}
                      onChange={e => setAgentLat(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Current Longitude</label>
                    <input 
                      type="number" 
                      step="any"
                      className="form-control"
                      value={agentLng}
                      onChange={e => setAgentLng(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" style={{ marginTop: '20px' }}>
                  Update Profile Location
                </button>
              </form>
            </div>
            
            <div className="card-table-container" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <h3>Logistics Mapping Context</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                Your GPS coordinates dictate your eligibility for automatic dispatch routing.
              </p>
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px' }}>
                <strong>Bangalore center:</strong> 12.9716, 77.5946<br />
                <strong>Delhi center:</strong> 28.6304, 77.2177<br />
                <strong>Mumbai center:</strong> 18.9269, 72.8239<br />
                <strong>Kolkata center:</strong> 22.5726, 88.3639
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ----------------- TRACKING & ACTIONS MODAL ----------------- */}
      {showTrackingModal && trackingOrder && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>Shipment Tracker (ID #{trackingOrder.id})</h2>
              <button className="modal-close" onClick={() => setShowTrackingModal(false)}>&times;</button>
            </div>

            <div className="tracking-details">
              
              {/* Order Info grid */}
              <div className="info-grid" style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px' }}>
                <div className="info-item">
                  <div className="label">Order Type</div>
                  <div className="val">{trackingOrder.order_type}</div>
                </div>
                <div className="info-item">
                  <div className="label">Route</div>
                  <div className="val">{trackingOrder.pickup_zipcode} &rarr; {trackingOrder.drop_zipcode}</div>
                </div>
                <div className="info-item">
                  <div className="label">Total Surcharge</div>
                  <div className="val">${trackingOrder.total_charge.toFixed(2)} ({trackingOrder.payment_type})</div>
                </div>
                <div className="info-item">
                  <div className="label">Live Status</div>
                  <div className="val">
                    <span className={`badge badge-${trackingOrder.status.toLowerCase().replace(/\s/g, '')}`}>
                      {trackingOrder.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Address specifics */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <strong>Pickup Address:</strong>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{trackingOrder.pickup_address}</p>
                </div>
                <div>
                  <strong>Dropoff Address:</strong>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{trackingOrder.drop_address}</p>
                </div>
              </div>

              {/* Dispatch Assignment controls (Admin Only) */}
              {user.role === 'admin' && (
                <div style={{ border: '1px solid var(--border-color)', padding: '16px', borderRadius: '8px', marginTop: '10px' }}>
                  <strong>Admin Controls (Dispatch / Override)</strong>
                  
                  <div style={{ display: 'flex', gap: '12px', marginTop: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1', minWidth: '200px' }}>
                      <select 
                        className="form-control"
                        onChange={e => handleAssignAgent(trackingOrder.id, e.target.value)}
                        value={trackingOrder.agent_id || ''}
                      >
                        <option value="">-- Manual Agent Assignment --</option>
                        {agents.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.status} - {a.zone_name})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button className="btn btn-secondary" onClick={() => handleAssignAgent(trackingOrder.id, null, true)} style={{ width: 'auto' }}>
                      Auto-Assign Nearest Agent
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                    <select 
                      className="form-control"
                      value={trackingOrder.status}
                      onChange={e => handleUpdateStatus(trackingOrder.id, e.target.value, 'Admin Status Override')}
                    >
                      <option value="Created">Status Override: Created</option>
                      <option value="Assigned">Status Override: Assigned</option>
                      <option value="Picked Up">Status Override: Picked Up</option>
                      <option value="In Transit">Status Override: In Transit</option>
                      <option value="Out for Delivery">Status Override: Out for Delivery</option>
                      <option value="Delivered">Status Override: Delivered</option>
                      <option value="Failed">Status Override: Failed</option>
                      <option value="Rescheduled">Status Override: Rescheduled</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Reschedule failed delivery section (Customer Only) */}
              {user.role === 'customer' && trackingOrder.status === 'Failed' && (
                <div style={{ border: '1px dashed var(--accent-danger)', padding: '20px', borderRadius: '8px', marginTop: '10px', background: 'rgba(239, 68, 68, 0.03)' }}>
                  <h4 style={{ color: 'var(--accent-danger)', marginBottom: '8px' }}>Reschedule Failed Delivery</h4>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                    This delivery attempt failed. Please choose a new date. We will assign a new agent for the rescheduling. (Rescheduled attempts: {trackingOrder.reschedule_attempts})
                  </p>
                  <form onSubmit={(e) => handleRescheduleSubmit(e, trackingOrder.id)} style={{ display: 'flex', gap: '12px' }}>
                    <input 
                      type="date" 
                      className="form-control" 
                      value={rescheduleDate}
                      onChange={e => setRescheduleDate(e.target.value)}
                      required
                      min={new Date().toISOString().split('T')[0]}
                    />
                    <button type="submit" className="btn btn-primary" style={{ width: 'auto' }}>
                      Reschedule Delivery
                    </button>
                  </form>
                </div>
              )}

              {/* History logs */}
              <div>
                <strong>Immutable Tracking History Logs</strong>
                <div className="timeline">
                  {trackingHistory.map((item, index) => (
                    <div className={`timeline-item ${index === trackingHistory.length - 1 ? 'active' : ''}`} key={item.id}>
                      <div className="timeline-marker"></div>
                      <div className="timeline-content">
                        <div className="timeline-time">{new Date(item.created_at).toLocaleString()}</div>
                        <div className="timeline-title">Status: {item.status}</div>
                        <div className="timeline-desc">
                          {item.remarks || 'None'} <br />
                          <span style={{ fontSize: '0.75rem', opacity: '0.7' }}>
                            Updated By: {item.user_name} ({item.user_role})
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
