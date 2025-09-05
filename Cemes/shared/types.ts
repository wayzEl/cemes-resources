// Comprehensive TypeScript types for API responses
export interface DashboardMetrics {
  totalLoansDisbursed: string;
  activeBorrowers: number;
  repaymentRate: number;
  par30Days: number;
  netDailyCashFlow: string;
  todaysCollections: string;
  todaysDisbursements: string;
  cemesApiStatus?: {
    collections: boolean;
    disbursements: boolean;
    withdrawals: boolean;
    royalty?: boolean;
  };
}

export interface Transaction {
  entityUnit: number;
  ro?: string;
  branchName?: string;
  transAmount: number;
  transTime: string;
  loanId?: number;
  disbursedAmount?: number;
  mpesaCharges?: number;
  disbursmentDate?: string;
}

export interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  net: number;
}

export interface WithdrawalData {
  entityUnit: number;
  branchName: string;
  investorId: number;
  amount: number;
  mpesaCharges: number;
  createDate: string;
}

export interface CemesApiStatus {
  connected: boolean;
  timestamp: string;
  investorId?: number;
  error?: string;
}

export interface DelinquencyData {
  month: string;
  rate: number;
}

export interface PortfolioHealthData {
  ageGroup: string;
  current: number;
  par: number;
}

export interface ConcentrationData {
  name: string;
  value: number;
  amount: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface User {
  id: number;
  username: string;
  email: string;
  role: string;
  branchNames?: string[];
  firstName?: string;
  lastName?: string;
  mobileNo?: string;
}

export interface AuthResponse {
  user: User;
}

export interface LoginRequest {
  username: string;
  password: string;
}

// Type guards for runtime type checking
export function isDashboardMetrics(data: any): data is DashboardMetrics {
  return data && 
    typeof data.totalLoansDisbursed === 'string' &&
    typeof data.activeBorrowers === 'number' &&
    typeof data.repaymentRate === 'number' &&
    typeof data.par30Days === 'number' &&
    typeof data.netDailyCashFlow === 'string' &&
    typeof data.todaysCollections === 'string' &&
    typeof data.todaysDisbursements === 'string';
}

// Safe accessor for DashboardMetrics with proper defaults
export function safeGetDashboardMetrics(data: any): DashboardMetrics {
  if (isDashboardMetrics(data)) {
    return data;
  }
  return DEFAULT_DASHBOARD_METRICS;
}

// Additional type definitions for Recharts tooltip compatibility
export interface TooltipPayload {
  color?: string;
  dataKey?: string;
  fill?: string;
  name?: string;
  value?: number | string;
  payload?: any;
}

export interface TooltipProps {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}

// Agent type for communication components
export interface Agent {
  id: number;
  name: string;
  successRate: number;
  callsToday: number;
  avgCallDuration?: number;
  status?: 'active' | 'inactive';
}

export function isTransaction(data: any): data is Transaction {
  return data &&
    typeof data.entityUnit === 'number' &&
    typeof data.transAmount === 'number' &&
    typeof data.transTime === 'string';
}

export function isTransactionArray(data: any): data is Transaction[] {
  return Array.isArray(data) && data.every(isTransaction);
}

export function isCashFlowData(data: any): data is CashFlowData {
  return data &&
    typeof data.date === 'string' &&
    typeof data.collections === 'number' &&
    typeof data.disbursements === 'number' &&
    typeof data.net === 'number';
}

export function isCashFlowDataArray(data: any): data is CashFlowData[] {
  return Array.isArray(data) && data.every(isCashFlowData);
}

export function isWithdrawalData(data: any): data is WithdrawalData {
  return data &&
    typeof data.entityUnit === 'number' &&
    typeof data.branchName === 'string' &&
    typeof data.investorId === 'number' &&
    typeof data.amount === 'number' &&
    typeof data.createDate === 'string';
}

export function isWithdrawalDataArray(data: any): data is WithdrawalData[] {
  return Array.isArray(data) && data.every(isWithdrawalData);
}

// Default values for safe fallbacks
export const DEFAULT_DASHBOARD_METRICS: DashboardMetrics = {
  totalLoansDisbursed: "0",
  activeBorrowers: 0,
  repaymentRate: 0,
  par30Days: 0,
  netDailyCashFlow: "0",
  todaysCollections: "0",
  todaysDisbursements: "0",
  cemesApiStatus: {
    collections: false,
    disbursements: false,
    withdrawals: false,
    royalty: false
  }
};

export const DEFAULT_CEMES_STATUS: CemesApiStatus = {
  connected: false,
  timestamp: new Date().toISOString(),
  error: "Unable to connect"
};