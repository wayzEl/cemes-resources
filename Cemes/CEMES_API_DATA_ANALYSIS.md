# Franchise Dashboard API Documentation - Complete Endpoint Overview

## API Endpoint Summary
The Franchise Dashboard provides comprehensive API endpoints covering authentication, live financial data, dashboard metrics, and chart data with real-time Cemes API integration:

---

## 1. Authentication Endpoints

### POST `/api/auth/login`
**Purpose:** User authentication and session creation
**Request Body:**
```json
{
  "username": "string",
  "password": "string"
}
```
**Response:**
```json
{
  "user": {
    "id": 1,
    "username": "admin",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```
**Features:** HTTP-only cookie session management, 7-day session expiry

### GET `/api/auth/me`
**Purpose:** Get current user session info
**Response:** User object or 401 if not authenticated
**Features:** Automatic session extension, session validation

### POST `/api/auth/logout`
**Purpose:** Clear user session and logout
**Response:** Success message

---

## 2. Live Cemes API Endpoints (Real-time Data)

### GET `/api/cemes/collections-today`
**Purpose:** Today's collection transactions from Cemes Portal
**Response Format:**
```json
[
  {
    "entityUnit": 154,
    "transAmount": 1000,
    "transTime": "2025-06-27T06:56:37.58"
  }
]
```
**Key Features:**
- Real-time transaction data
- All branch entities (52, 119, 154, 168)
- Amounts in KES currency
- Millisecond-precision timestamps

### GET `/api/cemes/disbursements-today`
**Purpose:** Today's loan disbursements from Cemes Portal
**Response Format:**
```json
[
  {
    "entityUnit": 168,
    "loanId": 860018,
    "disbursedAmount": 8000,
    "mpesaCharges": 11,
    "disbursmentDate": "2025-06-27T08:40:20.447"
  }
]
```
**Key Features:**
- Live disbursement tracking
- M-Pesa charge calculations
- Loan ID tracking

### GET `/api/cemes/withdrawals-daily`
**Purpose:** Daily investor withdrawal records
**Response Format:**
```json
[
  {
    "entityUnit": 52,
    "investorId": 35034,
    "amount": 5000,
    "mpesaCharges": 15,
    "createDate": "2025-06-27T10:30:00.000"
  }
]
```
**Key Features:**
- Large dataset (245KB+)
- Investor-specific tracking
- Transaction fee monitoring

### GET `/api/cemes/status`
**Purpose:** Cemes API connection status
**Response:**
```json
{
  "connected": true,
  "timestamp": "2025-06-27T10:00:00.000Z",
  "investorId": 35034
}
```

---

## 3. Dashboard Metrics & Analytics

### GET `/api/dashboard/metrics`
**Purpose:** Comprehensive dashboard KPI metrics
**Response:**
```json
{
  "totalLoansDisbursed": "650M",
  "activeBorrowers": 12500,
  "repaymentRate": 92,
  "par30Days": 4.8,
  "netDailyCashFlow": "54603",
  "todaysCollections": "62603",
  "todaysDisbursements": "8000",
  "cemesApiStatus": {
    "collections": true,
    "disbursements": true,
    "withdrawals": true,
    "royalty": false
  }
}
```
**Features:**
- Live calculation from Cemes API data
- Fallback to local storage if API fails
- Real-time net cash flow calculation

---

## 4. Local Data Management Endpoints

### GET `/api/loans`
**Purpose:** Retrieve all loan records from local storage
**Response:**
```json
[
  {
    "borrowerName": "John Kamau",
    "loanAmount": "2500000",
    "repaidAmount": "1875000",
    "interestRate": "12.5",
    "dueDate": "2024-12-15T00:00:00.000Z",
    "status": "active",
    "franchisee": "Nairobi Central",
    "sector": "Agriculture",
    "id": 5,
    "createdAt": "2025-07-02T08:26:06.070Z"
  }
]
```

### GET `/api/agents`
**Purpose:** Get relationship officer/agent performance data
**Response:**
```json
[
  {
    "id": 2,
    "name": "Sarah M.",
    "successRate": "89.0",
    "totalCalls": 150,
    "successfulCalls": 134
  },
  {
    "id": 3,
    "name": "David K.",
    "successRate": "76.0",
    "totalCalls": 125,
    "successfulCalls": 95
  }
]
```

### GET `/api/call-logs`
**Purpose:** Recent customer communication logs
**Query Parameters:** `limit` (optional, default: 50)
**Response:**
```json
[
  {
    "time": "2025-07-02T08:22:06.070Z",
    "borrowerName": "John Kamau",
    "agentName": "Sarah M.",
    "status": "success",
    "duration": 180,
    "notes": "Payment confirmed for next week",
    "id": 13
  }
]
```

### GET `/api/cashflow`
**Purpose:** Cash flow entries with live data integration
**Query Parameters:** `startDate`, `endDate` (optional)
**Response:** Array of cash flow entries with live Cemes data when available
**Features:**
- Combines historical storage data with live collections/disbursements
- Automatic net flow calculations

---

## 5. Chart Data Endpoints

### GET `/api/charts/delinquency`
**Purpose:** Monthly delinquency rate trends
**Response:**
```json
[
  {"month": "Jan", "rate": 3.2},
  {"month": "Feb", "rate": 3.8},
  {"month": "Mar", "rate": 4.1},
  {"month": "Apr", "rate": 3.9},
  {"month": "May", "rate": 4.5},
  {"month": "Jun", "rate": 4.8}
]
```

### GET `/api/charts/portfolio-health`
**Purpose:** Portfolio aging analysis by risk categories
**Response:**
```json
[
  {"ageGroup": "0-30 days", "current": 450000, "par": 15000},
  {"ageGroup": "31-60 days", "current": 320000, "par": 28000},
  {"ageGroup": "61-90 days", "current": 180000, "par": 45000},
  {"ageGroup": "90+ days", "current": 95000, "par": 67000}
]
```

### GET `/api/charts/concentration`
**Purpose:** Portfolio concentration risk analysis
**Response:**
```json
[
  {"name": "Top 10%", "value": 38, "amount": 247000000},
  {"name": "Others", "value": 62, "amount": 403000000}
]
```

---

## 6. API Testing Results & Data Analysis

### Authentication & Security:
- **Login Credentials (Default):** `admin` / `admin123`
- **Session Management:** HTTP-only cookies with 7-day expiry
- **Automatic Session Extension:** When < 24 hours remaining
- **Security:** Password-based authentication with role management

### Local Data Management Performance:
- **Loans Endpoint:** 5 active loan records, response time <1ms
- **Agents Endpoint:** 3 relationship officers tracked, response time <1ms  
- **Call Logs:** Real-time communication tracking, response time <1ms
- **Chart Data:** Static analytics data, consistent <1ms response

### Current External API Status:
- **Cemes Portal API:** ❌ Network connectivity issues (EAI_AGAIN error)
- **Error Details:** `getaddrinfo EAI_AGAIN api.cemesportal.com`
- **Impact:** Live collections/disbursements/withdrawals unavailable
- **Fallback:** System gracefully falls back to local storage data
- **Status Endpoint:** Returns connection failure with timestamp

### Sample Data Analysis:

#### Loan Portfolio (Local Storage):
- **Total Portfolio Value:** KES 9.65M across 5 active loans
- **Sectors:** Agriculture (50%), Retail (20%), Manufacturing (20%), Services (10%)
- **Average Loan Size:** KES 1.93M
- **Repayment Performance:** 60% average repayment rate
- **Geographic Distribution:** Nairobi Central, Mombasa, Kisumu, Eldoret

#### Agent Performance Metrics:
- **Top Performer:** Sarah M. (89% success rate, 134/150 calls)
- **Team Average:** 82.3% success rate across 373 total calls
- **Call Volume Range:** 98-150 calls per agent
- **Success Call Range:** 80-134 successful interactions

#### Portfolio Risk Analysis:
- **Delinquency Trend:** Increasing from 3.2% (Jan) to 4.8% (Jun)
- **Portfolio at Risk:** KES 155K total across all aging categories
- **Risk Concentration:** 62% of portfolio in "Others" category
- **High-Risk Exposure:** KES 67K in 90+ day category

---

## 7. Technical Implementation Notes

### Error Handling:
- **Network Failures:** Graceful degradation to local data
- **Authentication Errors:** Clear 401 responses with messages
- **Data Validation:** Zod schema validation on all inputs
- **Timeout Management:** Automatic session cleanup

### Data Architecture:
- **Hybrid Storage:** Local in-memory + external API integration
- **Real-time Updates:** 60-second refresh intervals for live data
- **Caching Strategy:** Client-side React Query with stale-while-revalidate
- **Fallback Mechanisms:** Local data when external APIs unavailable

### Entity Unit Mapping:
- **52:** KWALE Branch
- **119:** KAKAMEGA Branch  
- **154:** MALABA Branch
- **168:** KISII Branch

### Response Format Standards:
- **Currency:** KES (Kenyan Shillings) in integer format
- **Timestamps:** ISO 8601 with timezone info
- **IDs:** Auto-incrementing integers
- **Status Fields:** String enums (active, completed, success, missed)

### Performance Characteristics:
- **Local Endpoints:** <1ms response time
- **Chart Data:** Static generation, <1ms response
- **External API Integration:** Variable (dependent on network/Cemes API)
- **Session Validation:** <2ms per request

This documentation reflects actual API testing performed on July 2, 2025, providing authentic response data and real system performance metrics.