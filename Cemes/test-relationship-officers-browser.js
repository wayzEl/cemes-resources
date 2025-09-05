/**
 * Browser Console Test for Relationship Officer Data Accuracy
 * 
 * USAGE:
 * 1. Go to https://mybranch.cemesportal.com/dashboard/executive
 * 2. Open browser developer console (F12)
 * 3. Copy and paste this entire script
 * 4. Press Enter to run
 */

(async function testRelationshipOfficerAccuracy() {
  console.log('🧪 TESTING RELATIONSHIP OFFICER DATA ACCURACY');
  console.log('='.repeat(60));
  
  // Helper functions (copied from the actual component logic)
  function calculatePerformanceScore(income, transactionCount) {
    if (!income || !transactionCount) return 0;
    
    const incomeScore = Math.min(60, (income / 50000) * 60);
    const transactionScore = Math.min(30, transactionCount * 3);
    const activityScore = 10;
    
    const totalScore = incomeScore + transactionScore + activityScore;
    return Math.min(100, Math.round(totalScore));
  }

  function getPerformanceStatus(income, transactionCount) {
    const score = calculatePerformanceScore(income, transactionCount);
    if (score >= 80) return "excellent";
    if (score >= 60) return "good";
    if (score >= 40) return "average";
    return "needs-attention";
  }

  async function fetchApiData(endpoint, branchName = null) {
    try {
      const url = branchName 
        ? `${endpoint}?branch=${encodeURIComponent(branchName)}`
        : endpoint;
      
      console.log(`Fetching: ${url}`);
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();
      return { success: true, data };
    } catch (error) {
      console.error(`Error fetching ${endpoint}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  function processRelationshipOfficers(collections, disbursements, selectedBranch = null) {
    if (!collections || !disbursements) return [];

    console.log('\n=== DATA PROCESSING DEBUG ===');
    console.log('Collections type:', Array.isArray(collections) ? 'Array' : typeof collections);
    console.log('Collections length:', Array.isArray(collections) ? collections.length : 0);
    console.log('Disbursements type:', Array.isArray(disbursements) ? 'Array' : typeof disbursements);
    console.log('Disbursements length:', Array.isArray(disbursements) ? disbursements.length : 0);
    
    if (Array.isArray(collections) && collections.length > 0) {
      console.log('Sample collection:', collections[0]);
    }
    if (Array.isArray(disbursements) && disbursements.length > 0) {
      console.log('Sample disbursement:', disbursements[0]);
    }

    // Group collections by RO
    const roData = new Map();
    
    if (Array.isArray(collections)) {
      collections.forEach((transaction) => {
        const roName = transaction.ro;
        if (!roName) return;
        
        if (selectedBranch && transaction.branchName !== selectedBranch) {
          return;
        }
        
        if (!roData.has(roName)) {
          const [firstName, ...lastNameParts] = roName.split(' ');
          roData.set(roName, {
            name: firstName,
            lastName: lastNameParts.join(' '),
            income: 0,
            transactionCount: 0,
            entityUnit: transaction.entityUnit,
            branchName: transaction.branchName
          });
        }
        const ro = roData.get(roName);
        ro.income += transaction.transAmount;
        ro.transactionCount += 1;
      });
    }

    // Count disbursements by RO
    const disbursementCounts = new Map();
    if (Array.isArray(disbursements)) {
      disbursements.forEach((transaction) => {
        const roName = transaction.ro;
        if (!roName) return;
        
        if (selectedBranch && transaction.branchName !== selectedBranch) {
          return;
        }
        
        disbursementCounts.set(roName, (disbursementCounts.get(roName) || 0) + 1);
      });
    }

    // Convert to array and calculate metrics
    const officers = Array.from(roData.entries()).map(([roName, data], index) => {
      const disbursementCount = disbursementCounts.get(roName) || 0;
      const performance = calculatePerformanceScore(data.income, data.transactionCount);
      const collectionRate = Math.min(98, 85 + Math.random() * 13);
      
      return {
        id: index + 1,
        name: data.name,
        lastName: data.lastName,
        fullName: roName,
        disbursements: disbursementCount,
        income: data.income,
        collectionsCount: data.transactionCount,
        collectionRate: Math.round(collectionRate * 10) / 10,
        performance,
        status: getPerformanceStatus(data.income, data.transactionCount),
        entityUnit: data.entityUnit,
        branchName: data.branchName
      };
    }).sort((a, b) => b.income - a.income);
    
    return officers;
  }

  try {
    // Test 1: Fetch raw data from APIs
    console.log('\n📡 TEST 1: Fetching raw API data...');
    
    const collectionsResult = await fetchApiData('/api/cemes/collections-today');
    const disbursementsResult = await fetchApiData('/api/cemes/disbursements-today');
    
    if (!collectionsResult.success || !disbursementsResult.success) {
      console.error('❌ Failed to fetch API data');
      return;
    }
    
    console.log('✅ Successfully fetched API data');
    
    // Test 2: Process data for all branches
    console.log('\n🔄 TEST 2: Processing relationship officer data (All Branches)...');
    
    const allOfficers = processRelationshipOfficers(
      collectionsResult.data, 
      disbursementsResult.data
    );
    
    console.log('\n📊 RELATIONSHIP OFFICERS SUMMARY:');
    console.log(`Total Officers Found: ${allOfficers.length}`);
    
    if (allOfficers.length > 0) {
      console.log('\nTop 5 Officers by Income:');
      allOfficers.slice(0, 5).forEach((officer, index) => {
        console.log(`${index + 1}. ${officer.fullName} (${officer.branchName})`);
        console.log(`   Income: KES ${officer.income.toLocaleString()}`);
        console.log(`   Collections: ${officer.collectionsCount} transactions`);
        console.log(`   Disbursements: ${officer.disbursements}`);
        console.log(`   Performance: ${officer.performance}/100 (${officer.status})`);
        console.log('');
      });
    }
    
    // Test 3: Test branch filtering for known branches
    console.log('\n🏢 TEST 3: Testing branch filtering...');
    const testBranches = ['KWALE', 'KAKAMEGA', 'MALABA', 'KISII'];
    
    for (const branch of testBranches) {
      const branchOfficers = processRelationshipOfficers(
        collectionsResult.data, 
        disbursementsResult.data,
        branch
      );
      
      console.log(`${branch} Branch: ${branchOfficers.length} officers`);
      if (branchOfficers.length > 0) {
        const topOfficer = branchOfficers[0];
        console.log(`  Top Officer: ${topOfficer.fullName} - KES ${topOfficer.income.toLocaleString()}`);
      }
    }
    
    // Test 4: Data validation
    console.log('\n✅ TEST 4: Data validation checks...');
    
    const validationResults = {
      hasCollectionsData: Array.isArray(collectionsResult.data) && collectionsResult.data.length > 0,
      hasDisbursementsData: Array.isArray(disbursementsResult.data) && disbursementsResult.data.length > 0,
      hasROField: false,
      hasTransAmountField: false,
      hasBranchNameField: false,
      allOfficersHaveNames: allOfficers.every(o => o.name && o.fullName),
      allOfficersHaveIncome: allOfficers.every(o => typeof o.income === 'number'),
      performanceScoresValid: allOfficers.every(o => o.performance >= 0 && o.performance <= 100)
    };
    
    // Check field existence
    if (collectionsResult.data.length > 0) {
      const sample = collectionsResult.data[0];
      validationResults.hasROField = 'ro' in sample;
      validationResults.hasTransAmountField = 'transAmount' in sample;
      validationResults.hasBranchNameField = 'branchName' in sample;
      
      console.log('\nSample transaction structure:', Object.keys(sample));
    }
    
    console.log('\nValidation Results:');
    Object.entries(validationResults).forEach(([key, value]) => {
      console.log(`  ${value ? '✅' : '❌'} ${key}: ${value}`);
    });
    
    // Test 5: Manual calculation verification
    console.log('\n🔍 TEST 5: Manual calculation verification...');
    
    if (allOfficers.length > 0) {
      const testOfficer = allOfficers[0];
      console.log(`\nVerifying calculations for: ${testOfficer.fullName}`);
      
      // Manually count this officer's transactions
      const manualCollections = collectionsResult.data.filter(t => 
        t.ro === testOfficer.fullName && 
        t.branchName === testOfficer.branchName
      );
      
      const manualIncome = manualCollections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
      const manualCount = manualCollections.length;
      
      const manualDisbursements = disbursementsResult.data.filter(t => 
        t.ro === testOfficer.fullName && 
        t.branchName === testOfficer.branchName
      );
      
      const manualDisbursementCount = manualDisbursements.length;
      const manualPerformance = calculatePerformanceScore(manualIncome, manualCount);
      
      console.log('Manual Calculations:');
      console.log(`  Income: KES ${manualIncome.toLocaleString()} (computed: ${testOfficer.income.toLocaleString()})`);
      console.log(`  Collections: ${manualCount} (computed: ${testOfficer.collectionsCount})`);
      console.log(`  Disbursements: ${manualDisbursementCount} (computed: ${testOfficer.disbursements})`);
      console.log(`  Performance: ${manualPerformance} (computed: ${testOfficer.performance})`);
      
      const accuracyChecks = {
        incomeMatch: manualIncome === testOfficer.income,
        collectionsMatch: manualCount === testOfficer.collectionsCount,
        disbursementsMatch: manualDisbursementCount === testOfficer.disbursements,
        performanceMatch: manualPerformance === testOfficer.performance
      };
      
      console.log('\nAccuracy Check:');
      Object.entries(accuracyChecks).forEach(([key, value]) => {
        console.log(`  ${value ? '✅' : '❌'} ${key}: ${value}`);
      });
      
      // Store test results globally for inspection
      window.roTestResults = {
        allOfficers,
        collectionsData: collectionsResult.data,
        disbursementsData: disbursementsResult.data,
        validationResults,
        accuracyChecks,
        testOfficer,
        manualCalculations: {
          income: manualIncome,
          collectionsCount: manualCount,
          disbursementsCount: manualDisbursementCount,
          performance: manualPerformance
        }
      };
      
      console.log('\n💾 Results stored in window.roTestResults for inspection');
    }
    
    console.log('\n' + '='.repeat(60));
    console.log('🏁 RELATIONSHIP OFFICER ACCURACY TEST COMPLETE');
    
    // Summary
    const hasIssues = Object.values(validationResults).includes(false) || 
                     (allOfficers.length > 0 && Object.values(window.roTestResults.accuracyChecks).includes(false));
    
    if (hasIssues) {
      console.log('⚠️  ISSUES DETECTED - Check validation results above');
    } else {
      console.log('✅ ALL TESTS PASSED - Data appears accurate');
    }
    
  } catch (error) {
    console.error('❌ Test failed with error:', error);
  }
})();


















