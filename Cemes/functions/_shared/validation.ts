/**
 * SHARED VALIDATION UTILITIES
 * 
 * This module provides validation functions to prevent corrupted data entry
 * that could cause historical endpoint issues.
 */

export interface ValidationResult {
  isValid: boolean;
  correctedValue?: number;
  warningMessage?: string;
  errorMessage?: string;
}

export interface SnapshotValidation {
  collections: ValidationResult;
  disbursements: ValidationResult;
  withdrawals: ValidationResult;
  transactionCharges: ValidationResult;
  netCashFlow: ValidationResult;
  isValid: boolean;
  warnings: string[];
  errors: string[];
}

/**
 * Validation thresholds (in KES)
 */
export const VALIDATION_THRESHOLDS = {
  // Maximum reasonable daily values per branch
  MAX_DAILY_COLLECTIONS: 50000000,    // 50M KES
  MAX_DAILY_DISBURSEMENTS: 50000000,   // 50M KES  
  MAX_DAILY_WITHDRAWALS: 5000000,      // 5M KES (key fix for historical issues)
  MAX_DAILY_CHARGES: 1000000,          // 1M KES
  
  // Minimum values (should be non-negative)
  MIN_VALUE: 0,
  
  // Net cash flow limits
  MAX_POSITIVE_NET_FLOW: 100000000,    // 100M KES
  MAX_NEGATIVE_NET_FLOW: -100000000,   // -100M KES
  
  // Opening/closing balance limits
  MAX_BALANCE: 500000000,              // 500M KES
  MIN_BALANCE: -100000000,             // -100M KES (allow some negative for overdrafts)
};

/**
 * Validate and correct a single financial value
 */
export function validateFinancialValue(
  value: number, 
  type: 'collections' | 'disbursements' | 'withdrawals' | 'charges' | 'balance' | 'netflow',
  branchName?: string
): ValidationResult {
  
  const numValue = Number(value || 0);
  
  // Check for non-numeric values
  if (isNaN(numValue)) {
    return {
      isValid: false,
      correctedValue: 0,
      errorMessage: `Invalid numeric value: ${value}`
    };
  }
  
  // Check minimum (non-negative for most types)
  if (numValue < VALIDATION_THRESHOLDS.MIN_VALUE && type !== 'balance' && type !== 'netflow') {
    return {
      isValid: false,
      correctedValue: 0,
      errorMessage: `${type} cannot be negative: ${numValue}`
    };
  }
  
  // Check maximum thresholds based on type
  let maxThreshold: number;
  let correctedValue: number;
  
  switch (type) {
    case 'collections':
      maxThreshold = VALIDATION_THRESHOLDS.MAX_DAILY_COLLECTIONS;
      correctedValue = Math.min(numValue, maxThreshold);
      break;
      
    case 'disbursements':
      maxThreshold = VALIDATION_THRESHOLDS.MAX_DAILY_DISBURSEMENTS;
      correctedValue = Math.min(numValue, maxThreshold);
      break;
      
    case 'withdrawals':
      maxThreshold = VALIDATION_THRESHOLDS.MAX_DAILY_WITHDRAWALS;
      correctedValue = Math.min(numValue, maxThreshold);
      break;
      
    case 'charges':
      maxThreshold = VALIDATION_THRESHOLDS.MAX_DAILY_CHARGES;
      correctedValue = Math.min(numValue, maxThreshold);
      break;
      
    case 'balance':
      if (numValue > VALIDATION_THRESHOLDS.MAX_BALANCE) {
        return {
          isValid: false,
          correctedValue: VALIDATION_THRESHOLDS.MAX_BALANCE,
          warningMessage: `Balance ${numValue} exceeds maximum, capped at ${VALIDATION_THRESHOLDS.MAX_BALANCE}`
        };
      }
      if (numValue < VALIDATION_THRESHOLDS.MIN_BALANCE) {
        return {
          isValid: false,
          correctedValue: VALIDATION_THRESHOLDS.MIN_BALANCE,
          warningMessage: `Balance ${numValue} below minimum, capped at ${VALIDATION_THRESHOLDS.MIN_BALANCE}`
        };
      }
      return { isValid: true };
      
    case 'netflow':
      if (numValue > VALIDATION_THRESHOLDS.MAX_POSITIVE_NET_FLOW) {
        return {
          isValid: false,
          correctedValue: VALIDATION_THRESHOLDS.MAX_POSITIVE_NET_FLOW,
          warningMessage: `Net flow ${numValue} exceeds maximum positive`
        };
      }
      if (numValue < VALIDATION_THRESHOLDS.MAX_NEGATIVE_NET_FLOW) {
        return {
          isValid: false,
          correctedValue: VALIDATION_THRESHOLDS.MAX_NEGATIVE_NET_FLOW,
          warningMessage: `Net flow ${numValue} exceeds maximum negative`
        };
      }
      return { isValid: true };
      
    default:
      return { isValid: true };
  }
  
  // Check if correction was needed
  if (correctedValue !== numValue) {
    const branchInfo = branchName ? ` for ${branchName}` : '';
    return {
      isValid: false,
      correctedValue,
      warningMessage: `${type}${branchInfo} ${numValue} exceeds threshold ${maxThreshold}, capped at ${correctedValue}`
    };
  }
  
  return { isValid: true };
}

/**
 * Validate a complete daily snapshot before insertion
 */
export function validateDailySnapshot(snapshot: {
  collections?: number;
  disbursements?: number; 
  withdrawals?: number;
  transactionCharges?: number;
  netCashFlow?: number;
  openingBalance?: number;
  closingBalance?: number;
  branchName?: string;
  snapshotDate?: string;
}): SnapshotValidation {
  
  const warnings: string[] = [];
  const errors: string[] = [];
  
  // Validate individual components
  const collectionsValidation = validateFinancialValue(snapshot.collections || 0, 'collections', snapshot.branchName);
  const disbursementsValidation = validateFinancialValue(snapshot.disbursements || 0, 'disbursements', snapshot.branchName);
  const withdrawalsValidation = validateFinancialValue(snapshot.withdrawals || 0, 'withdrawals', snapshot.branchName);
  const chargesValidation = validateFinancialValue(snapshot.transactionCharges || 0, 'charges', snapshot.branchName);
  
  // Calculate expected net cash flow
  const correctedCollections = collectionsValidation.correctedValue ?? snapshot.collections ?? 0;
  const correctedDisbursements = disbursementsValidation.correctedValue ?? snapshot.disbursements ?? 0;
  const correctedWithdrawals = withdrawalsValidation.correctedValue ?? snapshot.withdrawals ?? 0;
  const correctedCharges = chargesValidation.correctedValue ?? snapshot.transactionCharges ?? 0;
  
  const expectedNetCashFlow = correctedCollections - correctedDisbursements - correctedWithdrawals - correctedCharges;
  const netFlowValidation = validateFinancialValue(expectedNetCashFlow, 'netflow', snapshot.branchName);
  
  // Collect warnings and errors
  [collectionsValidation, disbursementsValidation, withdrawalsValidation, chargesValidation, netFlowValidation].forEach(validation => {
    if (validation.warningMessage) warnings.push(validation.warningMessage);
    if (validation.errorMessage) errors.push(validation.errorMessage);
  });
  
  // Additional business logic validations
  if (correctedCollections === 0 && correctedDisbursements === 0 && correctedWithdrawals === 0) {
    warnings.push(`All transaction values are zero for ${snapshot.branchName} on ${snapshot.snapshotDate}`);
  }
  
  // Extreme ratio checks
  if (correctedWithdrawals > correctedCollections * 2 && correctedCollections > 0) {
    warnings.push(`Withdrawals (${correctedWithdrawals}) are unusually high compared to collections (${correctedCollections})`);
  }
  
  const isValid = errors.length === 0;
  
  return {
    collections: collectionsValidation,
    disbursements: disbursementsValidation,
    withdrawals: withdrawalsValidation,
    transactionCharges: chargesValidation,
    netCashFlow: netFlowValidation,
    isValid,
    warnings,
    errors
  };
}

/**
 * Apply validated corrections to a snapshot object
 */
export function applyCorrectedValues(snapshot: any, validation: SnapshotValidation): any {
  const corrected = { ...snapshot };
  
  if (validation.collections.correctedValue !== undefined) {
    corrected.collections = validation.collections.correctedValue;
  }
  if (validation.disbursements.correctedValue !== undefined) {
    corrected.disbursements = validation.disbursements.correctedValue;
  }
  if (validation.withdrawals.correctedValue !== undefined) {
    corrected.withdrawals = validation.withdrawals.correctedValue;
  }
  if (validation.transactionCharges.correctedValue !== undefined) {
    corrected.transactionCharges = validation.transactionCharges.correctedValue;
  }
  
  // Recalculate net cash flow with corrected values
  corrected.netCashFlow = (corrected.collections || 0) - 
                         (corrected.disbursements || 0) - 
                         (corrected.withdrawals || 0) - 
                         (corrected.transactionCharges || 0);
  
  return corrected;
}

/**
 * Log validation results
 */
export function logValidationResults(validation: SnapshotValidation, branchName?: string, date?: string): void {
  const prefix = branchName && date ? `[${branchName} ${date}]` : branchName ? `[${branchName}]` : '';
  
  if (!validation.isValid) {
    console.warn(`⚠️  VALIDATION ISSUES ${prefix}:`);
    validation.errors.forEach(error => console.error(`   ERROR: ${error}`));
    validation.warnings.forEach(warning => console.warn(`   WARNING: ${warning}`));
  } else if (validation.warnings.length > 0) {
    console.warn(`⚠️  VALIDATION WARNINGS ${prefix}:`);
    validation.warnings.forEach(warning => console.warn(`   ${warning}`));
  }
}

/**
 * Quick validation for insertion - throws on critical errors, logs warnings
 */
export function validateForInsertion(snapshot: any): any {
  const validation = validateDailySnapshot(snapshot);
  
  // Log all validation results
  logValidationResults(validation, snapshot.branchName, snapshot.snapshotDate);
  
  // Critical errors should prevent insertion
  if (validation.errors.length > 0) {
    throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
  }
  
  // Apply corrections for warnings
  return applyCorrectedValues(snapshot, validation);
}

export default {
  validateFinancialValue,
  validateDailySnapshot,
  applyCorrectedValues,
  logValidationResults,
  validateForInsertion,
  VALIDATION_THRESHOLDS
};









