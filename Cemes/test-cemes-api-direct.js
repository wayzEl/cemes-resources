#!/usr/bin/env node

import fetch from 'node-fetch';

class DirectCemesTest {
  constructor() {
    this.baseUrl = 'https://api.cemesportal.com/api';
    this.userId = null;
  }

  formatDate(date) {
    return date.toISOString().split('T')[0];
  }

  async login() {
    console.log('🔐 Testing CEMES API Login...');
    
    const response = await fetch(`${this.baseUrl}/Franchise/User/Login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        username: "TestInvestor",
        password: "@Cemes2030."
      }),
    });

    const data = await response.json();
    console.log('✅ Login successful!');
    console.log(`📊 User ID: ${data.userDataViewModel.userId}`);
    console.log(`🏢 Available branches: ${data.userDataViewModel.branchNames.length}`);
    
    this.userId = data.userDataViewModel.userId;
    return data;
  }

  async testCollections(branchName, date) {
    const dateStr = this.formatDate(date);
    console.log(`\n📅 Testing Collections for ${branchName} on ${dateStr}...`);
    
    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
      startDate: dateStr,
      endDate: dateStr,
      branchName: branchName
    });
    
    const response = await fetch(`${this.baseUrl}/Franchise/CollectionsToday?${queryParams}`, {
      method: 'POST',
      headers: {
        'Accept': '*/*',
        'Content-Type': 'application/json',
      },
      body: '',
    });

    if (!response.ok) {
      console.log(`❌ Collections API failed: ${response.status} ${response.statusText}`);
      return null;
    }

    const data = await response.json();
    console.log(`📊 Collections response: ${Array.isArray(data) ? data.length : 'not array'} records`);
    
    if (Array.isArray(data) && data.length > 0) {
      console.log(`💰 Sample transaction:`, {
        amount: data[0].transAmount,
        time: data[0].transTime,
        branch: data[0].branchName
      });
    }
    
    return data;
  }

  async testDisbursements(branchName, date) {
    const dateStr = this.formatDate(date);
    console.log(`\n💸 Testing Disbursements for ${branchName} on ${dateStr}...`);
    
    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
      startDate: dateStr,
      endDate: dateStr,
      branchName: branchName
    });
    
    const response = await fetch(`${this.baseUrl}/Franchise/DisbursementsToday?${queryParams}`, {
      method: 'POST',
      headers: {
        'Accept': '*/*',
        'Content-Type': 'application/json',
      },
      body: '',
    });

    if (!response.ok) {
      console.log(`❌ Disbursements API failed: ${response.status} ${response.statusText}`);
      return null;
    }

    const data = await response.json();
    console.log(`📊 Disbursements response: ${Array.isArray(data) ? data.length : 'not array'} records`);
    
    if (Array.isArray(data) && data.length > 0) {
      console.log(`💰 Sample transaction:`, {
        amount: data[0].disbursedAmount || data[0].transAmount,
        time: data[0].transTime,
        branch: data[0].branchName
      });
    }
    
    return data;
  }

  async testWithdrawals(branchName, date) {
    const dateStr = this.formatDate(date);
    console.log(`\n🏦 Testing Withdrawals for ${branchName} on ${dateStr}...`);
    
    const response = await fetch(`${this.baseUrl}/Franchise/InvestorWithdrawalsDaily`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ investorId: this.userId }),
    });

    if (!response.ok) {
      console.log(`❌ Withdrawals API failed: ${response.status} ${response.statusText}`);
      return null;
    }

    const data = await response.json();
    console.log(`📊 Withdrawals response: ${Array.isArray(data) ? data.length : 'not array'} records`);
    
    if (Array.isArray(data) && data.length > 0) {
      console.log(`💰 Sample transaction:`, {
        amount: data[0].amount,
        time: data[0].transTime,
        branch: data[0].branchName
      });
    }
    
    return data;
  }

  async runTests() {
    try {
      // Login first
      await this.login();
      
      // Test different dates and branches
      const testDates = [
        new Date('2025-08-05'), // Today (should have data)
        new Date('2025-08-02'), // Recent weekday
        new Date('2025-08-01'), // Recent
        new Date('2025-07-31'), // End of July
        new Date('2025-07-30'), // Historical
        new Date('2025-07-29'), // Historical
      ];
      
      const testBranches = ['MLOLONGO', 'NAKURU', 'KISUMU']; // Sample branches
      
      console.log('\n🧪 COMPREHENSIVE API TESTING');
      console.log('='.repeat(50));
      
      for (const date of testDates) {
        console.log(`\n📅 TESTING DATE: ${this.formatDate(date)}`);
        console.log('-'.repeat(30));
        
        for (const branch of testBranches) {
          console.log(`\n🏢 Branch: ${branch}`);
          
          const [collections, disbursements, withdrawals] = await Promise.all([
            this.testCollections(branch, date),
            this.testDisbursements(branch, date),
            this.testWithdrawals(branch, date)
          ]);
          
          const totals = {
            collections: Array.isArray(collections) ? collections.length : 0,
            disbursements: Array.isArray(disbursements) ? disbursements.length : 0,
            withdrawals: Array.isArray(withdrawals) ? withdrawals.length : 0
          };
          
          console.log(`📊 Summary for ${branch} on ${this.formatDate(date)}:`, totals);
          
          // Small delay between requests
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        
        // Longer delay between dates
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      console.log('\n🎉 API testing completed!');
      
    } catch (error) {
      console.error('💥 Test failed:', error.message);
    }
  }
}

const tester = new DirectCemesTest();
tester.runTests();