// Fix Branch Entity Unit Mapping
// Fetch correct entity units from CEMES API to resolve duplicates

import { Pool } from 'pg';

class BranchEntityFixer {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
    this.userId = null;
  }

  async fixEntityMapping() {
    console.log('🔧 Fixing branch entity unit mapping...\n');
    
    try {
      // Login to CEMES API
      await this.loginToCemes();
      
      // Fetch correct branch mapping from API
      const correctMapping = await this.fetchCorrectBranchMapping();
      
      // Compare with current mapping
      await this.compareWithCurrentMapping(correctMapping);
      
      // Generate corrected branch map
      this.generateCorrectedBranchMap(correctMapping);
      
    } catch (error) {
      console.error('❌ Failed to fix entity mapping:', error);
    } finally {
      await this.pool.end();
    }
  }

  async loginToCemes() {
    console.log('🔐 Logging into CEMES API...');
    try {
      const response = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
      });

      const data = await response.json();
      if (data.statusCode === 200) {
        this.userId = data.userDataViewModel.userId;
        console.log(`✅ Login successful, userId: ${this.userId}\n`);
        return;
      }
      throw new Error(`Login failed: ${data.message}`);
    } catch (error) {
      console.error('❌ CEMES login failed:', error.message);
      throw error;
    }
  }

  async fetchCorrectBranchMapping() {
    console.log('📊 Fetching branch data from API to determine correct entity units...');
    
    // Get recent collections data to extract branch-entity relationships
    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
      startDate: '2025-08-20',
      endDate: '2025-08-21'
    });

    try {
      const response = await fetch(`https://api.cemesportal.com/api/Franchise/CollectionsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
      }

      const data = await response.json();
      
      // Extract unique branch-entity mappings from API data
      const branchEntityMap = new Map();
      data.forEach(transaction => {
        if (transaction.branchName && transaction.entityUnit) {
          branchEntityMap.set(transaction.branchName, transaction.entityUnit);
        }
      });

      console.log(`✅ Extracted ${branchEntityMap.size} branch-entity mappings from API\n`);
      return branchEntityMap;
      
    } catch (error) {
      console.error('❌ Failed to fetch branch mapping from API:', error);
      
      // Fallback: get from database
      console.log('📋 Falling back to database analysis...');
      return await this.extractFromDatabase();
    }
  }

  async extractFromDatabase() {
    const result = await this.pool.query(`
      SELECT DISTINCT branch_name, entity_unit
      FROM collections 
      WHERE trans_time::date >= '2025-08-18'
      ORDER BY branch_name
    `);

    const mapping = new Map();
    result.rows.forEach(row => {
      mapping.set(row.branch_name, row.entity_unit);
    });

    console.log(`📊 Extracted ${mapping.size} mappings from database\n`);
    return mapping;
  }

  getCurrentMapping() {
    return new Map(Object.entries({
      "KAJIADO": 28, "KWALE": 52, "KAKAMEGA": 119, "MALABA": 154, "KISII": 168,
      "NAKURU": 49, "KITALE": 75, "THIKA": 101, "NAIVASHA": 89, "GILGIL": 67,
      "NYAHURURU": 123, "MOLO": 87, "NJORO": 121, "ELDAMA RAVINE": 63, "RUIRU": 147,
      "MWINGI": 79, "NANDI HILLS": 91, "KABARNET": 73, "LITEIN": 77, "MWEA": 93,
      "CHUKA": 59, "KACHIBORA": 71, "SUBUKIA": 149, "RUNYENJES": 145, "KAPSABET": 74,
      "KAPENGURIA": 76, "KAGIO": 72, "RUAI": 146, "Ngong": 122, "KIMILILI": 78,
      "KENOL": 76, "LUANDA": 81, "BUNGOMA": 57, "NYERI": 125, "WEBUYE": 167,
      "KISUMU": 80, "KASARANI": 75, "MIGORI": 86, "MBALE": 83, "KARATINA": 74,
      "MURANGA": 89, "MUMIAS": 90, "ENGINEER": 64, "MARIGAT": 82, "OYUGIS": 127,
      "Maralal": 84, "KIAMBU": 77, "ISIBANIA": 69, "Ugunja": 162, "CHAKA": 58,
      "LIMURU": 80, "BONDO": 56, "OTHAYA": 126, "KEHANCHA": 76, "HOMABAY": 68,
      "SIAYA": 148, "MAU NAROK": 85, "SOTIK": 150, "KILGORIS": 78, "RONGO": 144,
      "MAKINDU": 34, "TALA": 151
    }));
  }

  async compareWithCurrentMapping(correctMapping) {
    console.log('🔍 Comparing API mapping with current hardcoded mapping:');
    console.log('='.repeat(60));
    
    const currentMapping = this.getCurrentMapping();
    const differences = [];
    const missing = [];
    const duplicates = new Map();

    // Check for differences
    for (const [branch, correctUnit] of correctMapping) {
      const currentUnit = currentMapping.get(branch);
      
      if (!currentUnit) {
        missing.push(`${branch} -> ${correctUnit} (MISSING in current)`);
      } else if (currentUnit !== correctUnit) {
        differences.push(`${branch}: ${currentUnit} -> ${correctUnit}`);
      }
    }

    // Check for duplicates in current mapping
    const unitCount = new Map();
    for (const [branch, unit] of currentMapping) {
      if (!unitCount.has(unit)) unitCount.set(unit, []);
      unitCount.get(unit).push(branch);
    }

    for (const [unit, branches] of unitCount) {
      if (branches.length > 1) {
        duplicates.set(unit, branches);
      }
    }

    console.log(`Branches in API data: ${correctMapping.size}`);
    console.log(`Branches in current mapping: ${currentMapping.size}`);
    console.log(`Differences found: ${differences.length}`);
    console.log(`Missing from current: ${missing.length}`);
    console.log(`Duplicate entity units: ${duplicates.size}\n`);

    if (differences.length > 0) {
      console.log('📝 Entity unit differences:');
      differences.forEach(diff => console.log(`  ${diff}`));
      console.log('');
    }

    if (missing.length > 0) {
      console.log('❌ Missing branches:');
      missing.forEach(miss => console.log(`  ${miss}`));
      console.log('');
    }

    if (duplicates.size > 0) {
      console.log('⚠️ Duplicate entity units in current mapping:');
      for (const [unit, branches] of duplicates) {
        console.log(`  Entity ${unit}: ${branches.join(', ')}`);
      }
      console.log('');
    }

    return { differences, missing, duplicates: Array.from(duplicates.entries()) };
  }

  generateCorrectedBranchMap(correctMapping) {
    console.log('🛠️ Generated corrected branch mapping:');
    console.log('='.repeat(50));
    
    const sortedBranches = Array.from(correctMapping.entries()).sort();
    
    console.log('```javascript');
    console.log('getBranchMap() {');
    console.log('  const entityUnitMap = {');
    
    sortedBranches.forEach(([branch, unit], index) => {
      const comma = index < sortedBranches.length - 1 ? ',' : '';
      console.log(`    "${branch}": ${unit}${comma}`);
    });
    
    console.log('  };');
    console.log('  return new Map(Object.entries(entityUnitMap));');
    console.log('}');
    console.log('```\n');

    // Generate summary statistics
    const entityUnits = Array.from(correctMapping.values());
    const uniqueUnits = new Set(entityUnits);
    
    console.log(`📊 Summary:`);
    console.log(`  Total branches: ${correctMapping.size}`);
    console.log(`  Unique entity units: ${uniqueUnits.size}`);
    console.log(`  Duplicates resolved: ${entityUnits.length - uniqueUnits.size === 0 ? 'Yes' : 'No'}`);
  }
}

// Export for use as module or run directly
export { BranchEntityFixer };

if (import.meta.url === `file://${process.argv[1]}`) {
  const fixer = new BranchEntityFixer();
  fixer.fixEntityMapping();
}
