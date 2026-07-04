# System Design Document: Last-Mile Delivery Tracker

This document provides a technical overview of the primary architectures, logic flows, and database designs powering the Last-Mile Logistics platform.

---

## 1. Rate Calculation Engine

The rate calculation engine is designed to be fully dynamic, configurable, and accurate. It eliminates hardcoding by performing database lookups on administrative pricing definitions.

### Calculation Logic Flow
1.  **Metric Ingestion**: The engine receives dimensions ($L, W, H$ in cm) and actual weight ($W_{\text{actual}}$ in kg).
2.  **Volumetric Transformation**: Industry standards dictate billing on whichever is higher: physical density or space occupied. Space occupied is converted to a weight equivalent:
    $$W_{\text{volumetric}} = \frac{L \times W \times H}{5000}$$
3.  **Billable Weight selection**:
    $$W_{\text{billable}} = \max(W_{\text{actual}}, W_{\text{volumetric}})$$
4.  **Routing Type Classification**: The engine resolves zone IDs mapped to the pickup and drop zipcodes.
    *   If $\text{pickup\_zone\_id} = \text{drop\_zone\_id} \rightarrow$ **Intra-Zone** routing.
    *   If $\text{pickup\_zone\_id} \neq \text{drop\_zone\_id} \rightarrow$ **Inter-Zone** routing.
5.  **Lookup & Tier Valuation**: The engine queries the `rate_cards` table for the matching `(order_type, rate_type)` configuration:
    *   If $W_{\text{billable}} \le \text{base\_weight}$: $\text{Base Charge} = \text{base\_rate}$
    *   If $W_{\text{billable}} > \text{base\_weight}$:
        $$\text{Base Charge} = \text{base\_rate} + \lceil W_{\text{billable}} - \text{base\_weight} \rceil \times \text{extra\_rate\_per\_kg}$$
6.  **Surcharge Annexation**: If the order is COD, a flat surcharge fee is retrieved from the rate card and appended:
    $$\text{Total Fee} = \text{Base Charge} + \text{cod\_surcharge}$$

---

## 2. Zone Detection Approach

Zone detection acts as the geographical router.
*   **Hierarchical Structure**: Geography is divided into **Zones** (macro regions, e.g., North Zone, South Zone) and **Areas** (micro zipcodes/postal codes mapped to a single Zone).
*   **Coordinate Representation**: Each micro area contains centroid GPS coordinates (Latitude/Longitude).
*   **Resolution Protocol**:
    1.  When an order is created, the pickup and drop zipcodes are looked up in the `areas` table.
    2.  This lookup yields the corresponding `zone_id` and the GPS coordinates of the locations.
    3.  If a zipcode is not found, the system rejects order creation with an invalid region error.

This structure allows the logistics system to transition from flat zipcode tables to dynamic spatial mapping.

---

## 3. Auto-Assignment Logic

Auto-assignment reduces delivery delays by matching orders to the closest available agent using coordinate-based sorting.

### Allocation Algorithm
1.  **Filter Available Pool**: Fetch all users where `role = 'agent'` and `status = 'available'`.
2.  **GPS Proximity Sorting**: Retrieve the centroid coordinates $(X_p, Y_p)$ of the pickup zipcode. For each available agent with active GPS coordinates $(X_a, Y_a)$, calculate the straight-line distance:
    $$\text{Proximity} = \sqrt{(X_a - X_p)^2 + (Y_a - Y_p)^2}$$
3.  **Home Zone Fallback**: If agents do not have GPS coordinates active, the system filters agents where `home_zone_id = pickup_zone_id`.
4.  **Selection**: The agent with the minimum distance is selected.
5.  **Status Transition**:
    *   Order `agent_id` is updated, status changes to `'Assigned'`.
    *   Agent `status` changes to `'busy'` (locking them from subsequent assignments).
    *   The transition is logged in the tracking history.

---

## 4. Failed Delivery Handling

To ensure reliability, delivery failures trigger a structured rescheduling and agent reassignment cycle:

```mermaid
graph TD
    A[Order: Out for Delivery] --> B{Agent Attempt}
    B -->|Success| C[Delivered]
    B -->|Failure| D[Flag Status: Failed]
    D --> E[Release Agent to 'available']
    D --> F[Send Email Alert with Remarks]
    F --> G[Customer Reschedules with New Date]
    G --> H[Increment Reschedule Counter]
    G --> I[Clear agent_id to NULL]
    I --> J[Trigger Auto-Assignment Engine]
    J --> K[Assign New Nearest Agent]
```

1.  **Failure Capture**: If a delivery fails, the agent records the failure reason. The order status is set to `'Failed'`.
2.  **Agent Release**: The agent's status is reset to `'available'` so they can receive other orders.
3.  **Notification & Rescheduling**: The customer receives an alert. They log in and select a new delivery date.
4.  **Reassignment**: Upon confirmation:
    *   The `reschedule_attempts` is incremented.
    *   The previous `agent_id` is cleared (`NULL`).
    *   The status transitions to `'Rescheduled'`.
    *   The backend triggers the **Auto-Assignment Engine** to automatically assign a new available agent for the rescheduled delivery.
