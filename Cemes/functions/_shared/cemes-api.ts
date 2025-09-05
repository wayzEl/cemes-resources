interface CemesLoginCredentials {
  username: string;
  password: string;
}

interface CemesApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

class CemesApiClient {
  private baseUrl = 'https://api.cemesportal.com/api';
  private authToken?: string;
  public userId?: number;
  public branchNames: string[] = [];

  async login(credentials: CemesLoginCredentials): Promise<CemesApiResponse> {
    try {
      console.log('Attempting login to Cemes API...');
      
      const response = await fetch(`${this.baseUrl}/Franchise/User/Login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(credentials),
        signal: AbortSignal.timeout(30000),
      });

      console.log('Login response status:', response.status);
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('Login failed:', response.status, errorText);
        return { success: false, error: `Login failed: ${response.status} ${response.statusText}` };
      }

      const data = await response.json();
      console.log('Login response:', data);
      
      // Check if login was successful based on status code
      if (data.statusCode === 200 && data.message === "Login Succeeded") {
        console.log('Login successful!');
        this.authToken = data.token;
        this.userId = data.userDataViewModel.userId;
        this.branchNames = data.userDataViewModel.branchNames;
        return { success: true, data };
      } else {
        console.error('Login failed with response:', data);
        return { success: false, error: data.message || 'Login failed' };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: `Login error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  async getCollectionsToday(branchName?: string, startDate?: Date, endDate?: Date): Promise<CemesApiResponse> {
    try {
      console.log('Fetching collections data...');
      
      // Format dates for API - use today's date
      const today = new Date();
      const start = startDate || today;
      const end = endDate || today;
      const formatDate = (date: Date) => date.toISOString().split('T')[0];
      
      // Build request body with investorId and dates
      const requestBody = {
        investorId: this.userId,
        startDate: formatDate(start),
        endDate: formatDate(end)
      };
      
      console.log('Collections request:', requestBody);
      
      // Use query parameters and include JSON body for better compatibility on ranged queries
      const queryParams = new URLSearchParams({
        investorId: this.userId.toString(),
        startDate: formatDate(start),
        endDate: formatDate(end),
        ...(branchName && { branchName })
      });
      
      const response = await fetch(`${this.baseUrl}/Franchise/CollectionsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.authToken}`,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(30000),
      });

      console.log('Collections response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Collections API failed:', response.status, errorText);
        return { success: false, error: `Collections API failed: ${response.status} ${response.statusText}` };
      }

      const data = await response.json();
      console.log('Collections data received:', Array.isArray(data) ? `${data.length} records` : 'Not an array');
      if (Array.isArray(data) && data.length > 0) {
        console.log('Sample collection record:', JSON.stringify(data[0], null, 2));
      }
      
      // Check if the response is an error string
      if (typeof data === 'string' && data.includes('Error')) {
        console.error('Collections API returned error:', data);
        return { success: false, error: data };
      }
      
      // Filter by branch if specified
      if (branchName && Array.isArray(data)) {
        const filteredData = data.filter((item: any) => item.branchName === branchName);
        console.log(`Filtered collections for branch ${branchName}:`, filteredData.length, 'records');
        return { success: true, data: filteredData };
      }
      
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      console.error('Collections error:', error);
      return { success: false, error: `Collections error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  async getDisbursementsToday(branchName?: string, startDate?: Date, endDate?: Date): Promise<CemesApiResponse> {
    try {
      console.log('Fetching disbursements data...');
      
      // Format dates for API - use today's date
      const today = new Date();
      const start = startDate || today;
      const end = endDate || today;
      const formatDate = (date: Date) => date.toISOString().split('T')[0];
      
      // Build request body with investorId and dates
      const requestBody = {
        investorId: this.userId,
        startDate: formatDate(start),
        endDate: formatDate(end)
      };
      
      console.log('Disbursements request:', requestBody);
      
      // Use query parameters as shown in documentation
      const queryParams = new URLSearchParams({
        investorId: (this.userId ?? '').toString(),
        startDate: formatDate(start),
        endDate: formatDate(end),
        ...(branchName && { branchName })
      });
      
      if (!this.userId || !this.authToken) {
        console.warn('Disbursements: missing auth; attempting login');
        const login = await this.login({ username: 'TestInvestor', password: '@Cemes2030.' });
        if (!login.success) {
          return { success: false, error: 'Authentication required for disbursements' };
        }
      }

      const response = await fetch(`${this.baseUrl}/Franchise/DisbursementsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
          ...(this.authToken ? { 'Authorization': `Bearer ${this.authToken}` } : {}),
        },
        signal: AbortSignal.timeout(30000),
      });

      console.log('Disbursements response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Disbursements API failed:', response.status, errorText);
        return { success: false, error: `Disbursements API failed: ${response.status} ${response.statusText}` };
      }

      const responseText = await response.text();
      console.log('Disbursements response length:', responseText.length);
      if (responseText.length < 1000) {
        console.log('Disbursements response:', responseText);
      }
      
      // Check if the response is an error string
      if (responseText.startsWith('Error')) {
        console.error('Disbursements API returned error:', responseText);
        return { success: false, error: responseText };
      }
      
      // Try to parse as JSON
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse disbursements response:', parseError);
        return { success: false, error: 'Invalid response format' };
      }
      
      // Filter by branch if specified
      if (branchName && Array.isArray(data)) {
        const filteredData = data.filter((item: any) => item.branchName === branchName);
        console.log(`Filtered disbursements for branch ${branchName}:`, filteredData.length, 'records');
        return { success: true, data: filteredData };
      }
      
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      console.error('Disbursements error:', error);
      return { success: false, error: `Disbursements error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  async getInvestorWithdrawalsDaily(): Promise<CemesApiResponse> {
    try {
      console.log('Fetching investor withdrawals data...');
      console.log('InvestorId:', this.userId);
      
      const response = await fetch(`${this.baseUrl}/Franchise/InvestorWithdrawalsDaily`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...(this.authToken && { 'Authorization': `Bearer ${this.authToken}` }),
        },
        body: JSON.stringify({ investorId: this.userId }),
        signal: AbortSignal.timeout(30000),
      });

      console.log('Withdrawals response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Withdrawals API failed:', response.status, errorText);
        return { success: false, error: `Withdrawals API failed: ${response.status} ${response.statusText}` };
      }

      const data = await response.json();
      console.log('Withdrawals data received:', Array.isArray(data) ? `${data.length} records` : 'Not an array');
      if (Array.isArray(data) && data.length > 0) {
        console.log('Sample withdrawal record:', JSON.stringify(data[0], null, 2));
      }
      
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      console.error('Withdrawals error:', error);
      return { success: false, error: `Withdrawals error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  async getRoyaltyPerInvestor(): Promise<CemesApiResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/Franchise/RoyaltyPerInvestorAsync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.authToken && { 'Authorization': `Bearer ${this.authToken}` }),
        },
        body: JSON.stringify({ investorId: this.userId }),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return { success: false, error: `Royalty API failed: ${response.statusText}` };
      }

      const data = await response.json();
      return { success: true, data };
    } catch (error) {
      return { success: false, error: `Royalty error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  async getManageBranchDisbursements(branchName: string, disbursementFlag: number): Promise<CemesApiResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/Franchise/ManageBranchDisbursements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...(this.authToken && { 'Authorization': `Bearer ${this.authToken}` }),
        },
        body: JSON.stringify({
          branchName,
          disbursementFlag
        }),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return { success: false, error: `ManageBranchDisbursements API failed: ${response.status} ${response.statusText}` };
      }

      const data = await response.json();
      return { success: true, data };
    } catch (error) {
      return { success: false, error: `ManageBranchDisbursements error: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  

  
}

export const cemesApi = new CemesApiClient();
