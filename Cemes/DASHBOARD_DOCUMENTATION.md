# Cemes Financial Dashboard - Complete Page Documentation

## Overview
The Cemes dashboard is a comprehensive financial analytics platform providing real-time insights into franchise lending operations across 4 branch locations (Nairobi Central, Mombasa, Kisumu West, Nakuru). All data is sourced live from api.cemesportal.com using investor ID 35034.

---

## 1. Executive Overview (Default Dashboard)
**Route:** `/dashboard` or `/dashboard/executive`

### Key Metrics Display:
- **Daily ROI:** Real-time calculation based on net cash flow vs investment base
- **Portfolio Health Grade:** A+ rating with performance indicators
- **Today's Revenue:** Live collections total (e.g., KES 54,913)
- **Active Customers:** Current borrower count (12,500+)
- **Monthly Projection:** Calculated revenue forecast based on daily performance

### Data Sources:
- Live collections from `/api/cemes/collections-today`
- Disbursements from `/api/cemes/disbursements-today`
- Portfolio metrics from `/api/dashboard/metrics`

### Features:
- **Executive Summary Hero:** Portfolio overview with key investor metrics
- **Branch Network Performance:** Individual branch comparisons with scoring (0-100)
- **Financial Health Indicators:** Repayment rate (92%), Portfolio at Risk (4.8%)
- **Investment Risk Profile:** Credit, Liquidity, Operational, Concentration risk assessment
- **Live Transaction Activity:** High-value transaction alerts and velocity metrics

---

## 2. Cash Flow Analysis
**Route:** `/dashboard/cashflow`

### Data Display:
- **Daily Cash Flow Trends:** 13-day historical chart showing income vs expenses
- **Net Flow Calculations:** Collections minus disbursements
- **Target Performance:** Comparison against KES 3.5K daily targets
- **Flow Categories:** Income (green bars), Expenses (orange bars), Target line

### Chart Data:
- Time series from October 19 - November 9
- Income range: KES 2.8K - 6.8K daily
- Expense range: KES 1.5K - 2.9K daily
- Interactive tooltips with exact amounts

---

## 3. Branch Performance
**Route:** `/dashboard/branches`

### Branch Analytics:
- **Individual Branch Metrics:** Collections, disbursements, transaction counts
- **Performance Scoring:** 0-100 scale based on volume and efficiency
- **Profitability Analysis:** Net cash flow per branch
- **Comparative Rankings:** Branch-to-branch performance comparison

### Live Data Per Branch:
- **Nairobi Central (Entity 52):** Highest volume transactions
- **Mombasa Branch (Entity 119):** Consistent performance
- **Kisumu West (Entity 154):** Growth trajectory
- **Nakuru Branch (Entity 168):** Operational efficiency

---

## 4. Investor Withdrawals
**Route:** `/dashboard/withdrawals`

### Withdrawal Tracking:
- **Daily Withdrawal Amounts:** Real-time withdrawal processing
- **M-Pesa Charge Calculations:** Transaction fees and net amounts
- **Investor ID Tracking:** Individual investor withdrawal history
- **Entity Unit Breakdown:** Withdrawals by branch location

### Data Fields:
- Entity Unit, Investor ID, Amount, M-Pesa Charges, Creation Date
- Real-time updates from `/api/cemes/withdrawals-daily`

---

## 5. Communication Center
**Route:** `/dashboard/communication`

### Communication Tools:
- **Message Composition:** Internal team messaging
- **Notification Center:** System alerts and updates
- **Contact Management:** Stakeholder communication
- **Broadcast Features:** Multi-recipient messaging

---

## 6. Advanced Analytics
**Route:** `/dashboard/analytics`

### AI-Powered Insights:
- **Predictive Modeling:** Loan performance forecasting
- **Risk Analytics:** Credit risk assessment algorithms
- **Trend Analysis:** Pattern recognition in transaction data
- **Machine Learning Insights:** Automated pattern detection

### Analytics Features:
- **15+ Chart Types:** Comprehensive visualization options
- **Statistical Analysis:** Correlation and regression analysis
- **Performance Benchmarking:** Industry comparison metrics
- **Custom Report Generation:** Tailored analytics reports

---

## 7. Real-Time Alerts
**Route:** `/dashboard/alerts`

### Alert Categories:
- **Financial Alerts:** High-value transactions, unusual patterns
- **Operational Alerts:** System status, performance thresholds
- **Security Alerts:** Fraud detection, access monitoring
- **Compliance Alerts:** Regulatory requirement notifications

### Alert Management:
- **Priority Levels:** Critical, High, Medium, Low
- **Dismissal System:** Mark alerts as read/resolved
- **Filter Options:** Category-based alert filtering
- **Real-time Notifications:** Live alert streaming

---

## 8. Smart Insights
**Route:** `/dashboard/insights`

### AI-Generated Insights:
- **Performance Recommendations:** Data-driven improvement suggestions
- **Risk Assessments:** Automated risk scoring and recommendations
- **Growth Opportunities:** Market expansion insights
- **Operational Efficiency:** Process optimization recommendations

### Insight Categories:
- **Financial Performance:** Revenue optimization strategies
- **Risk Management:** Portfolio health recommendations
- **Market Analysis:** Competitive positioning insights
- **Operational Excellence:** Efficiency improvement suggestions

---

## 9. Data Visualization
**Route:** `/dashboard/visualization`

### Visualization Suite:
- **Interactive Charts:** 15+ chart types with real-time data
- **Custom Dashboards:** User-configurable visualization layouts
- **Export Features:** PDF, Excel, image export capabilities
- **Drill-down Analytics:** Multi-level data exploration

### Chart Types:
- Line charts, Bar charts, Pie charts, Area charts
- Scatter plots, Heatmaps, Waterfall charts
- Gauge charts, Funnel charts, Tree maps

---

## 10. Performance Metrics Hub
**Route:** `/dashboard/performance`

### KPI Dashboard:
- **Financial KPIs:** ROI, profit margins, growth rates
- **Operational KPIs:** Transaction volume, processing times
- **Customer KPIs:** Acquisition, retention, satisfaction scores
- **Risk KPIs:** Default rates, portfolio quality metrics

### Metric Categories:
- **Daily Metrics:** Real-time performance indicators
- **Monthly Trends:** Historical performance analysis
- **Comparative Analysis:** Branch and period comparisons
- **Target Tracking:** Goal achievement monitoring

---

## 11. Live Transactions
**Route:** `/dashboard/live-transactions`

### Real-Time Transaction Feed:
- **Live Transaction Stream:** 30-second refresh intervals
- **Transaction Summary Cards:** Count, collections, disbursements, net flow
- **Transaction Table:** Time, branch, type, amount, status
- **High-Value Alerts:** Transactions exceeding KES 5,000

### Transaction Data:
- **Collections:** Loan repayments and interest payments
- **Disbursements:** New loan distributions
- **Branch Attribution:** Entity unit identification
- **Status Tracking:** Completed, pending, failed transactions

---

## 12. API Status Monitor
**Route:** `/dashboard/api-status`

### System Health Dashboard:
- **API Endpoint Status:** Real-time connectivity monitoring
- **Response Time Metrics:** Performance measurement
- **Error Rate Tracking:** Failure rate monitoring
- **System Uptime:** Availability statistics

### Monitored Endpoints:
- Collections API, Disbursements API, Withdrawals API, Royalty API
- Connection status indicators (green = healthy, red = issues)

---

## Data Sources & Integration

### Primary API Endpoints:
1. **Collections:** `/api/cemes/collections-today` - Real-time loan collections
2. **Disbursements:** `/api/cemes/disbursements-today` - Daily loan distributions
3. **Withdrawals:** `/api/cemes/withdrawals-daily` - Investor withdrawal tracking
4. **Metrics:** `/api/dashboard/metrics` - Aggregated performance data

### Data Refresh Rates:
- **Executive Overview:** 30-second intervals
- **Live Transactions:** 30-second intervals
- **Withdrawals:** 2-minute intervals
- **General Metrics:** 30-second intervals

### Authentication:
- **Login Required:** All dashboard pages require authentication
- **Default Credentials:** admin/admin123 for demo access
- **Session Management:** Automatic session handling

---

## Technical Features

### Responsive Design:
- Mobile-optimized layouts
- Tablet-friendly interfaces
- Desktop-first design approach

### Real-Time Updates:
- Live data streaming
- Automatic refresh mechanisms
- Real-time notification system

### Data Export:
- PDF report generation
- Excel data export
- CSV download capabilities

### Accessibility:
- Screen reader compatible
- Keyboard navigation support
- High contrast mode available

---

## Summary

The Cemes dashboard provides comprehensive financial oversight across 12 distinct pages, each serving specific analytical needs. From executive-level portfolio overview to granular transaction monitoring, the platform delivers real-time insights into franchise lending operations with authentic data integration from the Cemes API infrastructure.