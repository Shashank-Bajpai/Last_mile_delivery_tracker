# Last-Mile Delivery Tracker Platform

A premium logistics operations platform where customers can book shipments with real-time volumetric rate calculations, agents receive auto-assigned orders based on GPS coordinate proximity, and administrators manage regions, dispatch rules, rate cards, and order overrides.

---

## Technical Architecture Overview

*   **Frontend**: React (Vite) + Vanilla CSS (Custom design system featuring responsive dashboard, glassmorphism cards, interactive SVG network maps, and status color schemes).
*   **Backend**: Node.js + Express API.
*   **Database**: SQLite (`database.sqlite`) managed via native `sqlite3`. Light-weight, relational, and zero-configuration.
*   **Notifications**: Nodemailer engine. Supports real SMTP configurations (Gmail, Mailtrap) and defaults to an automated logger if credentials are omitted.
*   **Security**: JSON Web Tokens (JWT) with role-based routing access controls (`admin`, `customer`, `delivery agent`).

---

## Quick Setup & Start Guide

### Prerequisites
*   Node.js (v16.0 or higher)
*   NPM (v8.0 or higher)

### 1. Installation
Extract the zip package and enter the project root directory:

```bash
# Go to backend and install dependencies
cd backend
npm install

# Go to frontend and install dependencies
cd ../frontend
npm install
```

### 2. Configure Environment Variables
In the `backend` folder, copy `.env.example` to `.env`:

```env
PORT=5000
JWT_SECRET=supersecretkey123

# Optional SMTP settings:
# SMTP_HOST=smtp.mailtrap.io
# SMTP_PORT=2525
# SMTP_USER=your_username
# SMTP_PASS=your_password
```

### 3. Run Verification Tests
To test the rate engine and database initialization directly without running the servers, run:
```bash
cd backend
node verify.js
```
This runs automated pricing calculations (B2C, B2B, Overweight, COD) and agent auto-assignment tests against a local sqlite setup and outputs verification successes (`✅ SUCCESS`).

### 4. Running the Platform
Start both servers locally:

**Backend Server (Runs on port 5000):**
```bash
cd backend
npm start
```

**Frontend Dev Server (Runs on port 3000):**
```bash
cd frontend
npm run dev
```

Open your browser to `http://localhost:3000`.

---

## Seed Accounts (Ready to Log In)

1.  **Administrator**:
    *   **Email**: `admin@delivery.com`
    *   **Password**: `password123`
2.  **Customer (B2C)**:
    *   **Email**: `customer@delivery.com`
    *   **Password**: `password123`
3.  **Customer (B2B)**:
    *   **Email**: `b2b@customer.com`
    *   **Password**: `password123`
4.  **Delivery Agent (Delhi)**:
    *   **Email**: `agent1@delivery.com`
    *   **Password**: `password123`
5.  **Delivery Agent (Bangalore)**:
    *   **Email**: `agent2@delivery.com`
    *   **Password**: `password123`

---

## System Design & Logistics Engines

### 1. Rate Calculation Engine
When a customer inputs order dimensions ($L \times W \times H$ in cm) and actual weight ($W_{actual}$ in kg), the engine evaluates charges dynamically:

1.  **Volumetric Weight Calculation**:
    $$\text{Volumetric Weight} = \frac{Length \times Width \times Height}{5000}$$
2.  **Billable Weight Determination**:
    $$\text{Billable Weight} = \max(\text{Actual Weight}, \text{Volumetric Weight})$$
3.  **Zone Matching**:
    *   Lookup the pickup zipcode and drop zipcode in the `areas` table to detect their zones.
    *   If `pickup_zone_id == drop_zone_id` $\rightarrow$ Rate Card lookup is **Intra-Zone**.
    *   If `pickup_zone_id != drop_zone_id` $\rightarrow$ Rate Card lookup is **Inter-Zone**.
4.  **Pricing Calculation**:
    $$\text{Charge} = \text{base\_rate} + \lceil\text{Billable Weight} - \text{base\_weight}\rceil \times \text{extra\_rate\_per\_kg}$$
    *(Note: Extra weight is rounded up to the nearest integer kg per standard cargo guidelines).*
5.  **COD Surcharge**:
    If Payment Type is COD, a flat surcharge fee is added from the active rate card.
    $$\text{Total Charge} = \text{Charge} + \text{cod\_surcharge}$$

All variables (base weights, rates, extra kg fees, COD surcharges) are fully configurable by the Admin in the dashboard (stored in `rate_cards`).

### 2. Auto-Assignment Logic
When auto-assignment is triggered:
1.  Resolve the pickup zipcode's coordinate center $(lat_{pickup}, lng_{pickup})$ from the `areas` table.
2.  Query all agents with role `'agent'` and status `'available'`.
3.  Evaluate proximity distance to each agent using Euclidean mapping:
    $$\text{Distance} = \sqrt{(lat_{agent} - lat_{pickup})^2 + (lng_{agent} - lng_{pickup})^2}$$
4.  Sort available agents in ascending order of distance and select the closest one.
5.  **Fallback**: If agents do not have coordinates set, the system filters agents where `home_zone_id == pickup_zone_id`.
6.  Upon assignment:
    *   Order status is set to `'Assigned'`.
    *   Agent status is set to `'busy'` (removing them from the available queue).
    *   An entry is added to `order_history`.
    *   An email notification is dispatched to the customer.

### 3. Failed Delivery Flow
If a delivery attempt fails:
1.  The Agent marks the order status as `'Failed'` and inputs remarks (reason for failure).
2.  The order is flagged as `'Failed'`.
3.  The agent's status is returned to `'available'` so they can receive new assignments.
4.  The customer is notified via email with the agent's remarks.
5.  The customer logs into their dashboard, views the tracking panel for the failed order, and enters a new delivery date.
6.  Upon clicking **Reschedule**:
    *   `reschedule_attempts` is incremented.
    *   `agent_id` is cleared (`NULL`), releasing the order for a fresh assignment.
    *   The status transitions to `'Rescheduled'`.
    *   The backend triggers the **Auto-Assignment Engine** to dispatch a new nearest available agent for the rescheduled delivery.

---

## Database Schema (Relational SQLite)

```
                       +-------------------+
                       |       ZONES       |
                       +-------------------+
                       | id (PK)           |<-----+
                       | name              |      |
                       | description       |      |
                       +-------------------+      |
                                 ^                |
                                 |                |
                       +---------+---------+      |
                       |       AREAS       |      |
                       +-------------------+      |
                       | id (PK)           |      |
                       | zipcode           |      |
                       | name              |      |
                       | zone_id (FK)      |      |
                       | lat, lng          |      |
                       +-------------------+      |
                                                  |
     +--------------------------------------------+
     |
     |                 +-------------------+
     |                 |       USERS       |
     |                 +-------------------+
     |                 | id (PK)           |<--------------------+
     |                 | name, email       |                     |
     |                 | password_hash     |                     |
     |                 | role, phone       |                     |
     +-----------------| home_zone_id (FK) |                     |
                       | lat, lng, status  |                     |
                       +-------------------+                     |
                                 ^                               |
                                 |                               |
                       +---------+---------+                     |
                       |      ORDERS       |                     |
                       +-------------------+                     |
                       | id (PK)           |                     |
                       | customer_id (FK)  |                     |
                       | pickup/drop addr  |                     |
                       | dimensions, wt    |                     |
                       | pricing, status   |                     |
                       | agent_id (FK)     |---------------------+
                       | reschedule details|                     |
                       +-------------------+                     |
                                 ^                               |
                                 |                               |
       +-------------------------+---------+                     |
       |             ORDER HISTORY         |                     |
       +-----------------------------------+                     |
       | id (PK), order_id (FK)            |                     |
       | status, remarks                   |                     |
       | changed_by (FK)                   |---------------------+
       +-----------------------------------+
```

---

## Key API Endpoints

### Authentication (`/api/auth`)
*   `POST /register`: Registers customer or delivery agent (includes home zone & coordinates setup).
*   `POST /login`: Validates credentials, returns JWT token and role profile.
*   `GET /me`: Fetches profile information of the current logged-in user.
*   `PUT /profile`: Updates availability status and latitude/longitude coordinates (for agents).

### Order Management (`/api/orders`)
*   `POST /preview`: Calculates volumetric weight, zone routing type, and invoice estimate (Public).
*   `POST /`: Creates a new delivery shipment (Customers and Admins on customer's behalf).
*   `GET /`: Fetches orders list filtered by role (Customers see their own, Agents see their assigned jobs).
*   `GET /:id/track`: Returns the tracking details and chronological, immutable log history of the order.
*   `POST /:id/status`: Updates order status (agents update status; admins override; releases agent on completion/failure).
*   `POST /:id/reschedule`: Reschedules failed orders to a new date, increments attempt counter, and auto-reassigns a new agent.
*   `POST /:id/assign`: Dispatch assignment route (Admin manually assigns agent or triggers auto-assign).

### Admin Settings (`/api/admin`)
*   `GET /zones` / `POST /zones`: Manage delivery service zones.
*   `GET /areas` / `POST /areas`: Manage zipcode zone mapping and coordinate centroids.
*   `GET /rate-cards` / `POST /rate-cards`: Manage base weights, pricing sheets, and payment COD surcharges.
*   `GET /agents`: List details of all agents, including active location and status.
*   `GET /customers`: List registered customer profiles.
*   `GET /orders`: View all orders across the platform with filters (`status`, `zone_id`, `agent_id`).
