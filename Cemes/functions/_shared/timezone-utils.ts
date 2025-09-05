/**
 * Timezone Utilities for CEMES Portal
 * 
 * Provides consistent timezone handling for East Africa Time (EAT) / Africa/Nairobi
 * across all database queries and data processing.
 */

export const CEMES_TIMEZONE = 'Africa/Nairobi';

/**
 * Convert epoch milliseconds to EAT date string (YYYY-MM-DD)
 * @param epochMs - Epoch milliseconds timestamp
 * @returns Date string in YYYY-MM-DD format in EAT timezone
 */
export function epochMsToEATDate(epochMs: number): string {
  const date = new Date(epochMs);
  // Convert to EAT and get date only
  return date.toLocaleDateString('en-CA', { 
    timeZone: CEMES_TIMEZONE,
    year: 'numeric',
    month: '2-digit', 
    day: '2-digit'
  });
}

/**
 * Get SQL fragment for converting epoch milliseconds to EAT date
 * Use this in PostgreSQL queries for proper timezone-aware date filtering
 * 
 * @param columnName - Name of the column containing epoch milliseconds
 * @returns SQL fragment for timezone conversion
 */
export function getSQLTimezoneConversion(columnName: string): string {
  return `(to_timestamp(${columnName}/1000) AT TIME ZONE '${CEMES_TIMEZONE}')::date`;
}

/**
 * Get SQL fragment for converting epoch milliseconds to EAT timestamp
 * @param columnName - Name of the column containing epoch milliseconds  
 * @returns SQL fragment for timezone conversion to timestamp
 */
export function getSQLTimezoneTimestamp(columnName: string): string {
  return `to_timestamp(${columnName}/1000) AT TIME ZONE '${CEMES_TIMEZONE}'`;
}

/**
 * Convert date string to start/end of day in EAT as epoch milliseconds
 * @param dateISO - Date string in YYYY-MM-DD format
 * @returns Object with startMs and endMs for the day in EAT
 */
export function getEATDayBounds(dateISO: string): { startMs: number; endMs: number } {
  // Create date in EAT timezone
  const startOfDay = new Date(`${dateISO}T00:00:00`);
  const endOfDay = new Date(`${dateISO}T23:59:59.999`);
  
  // Get timezone offset for EAT (+03:00)
  const eatOffset = 3 * 60 * 60 * 1000; // 3 hours in milliseconds
  
  return {
    startMs: startOfDay.getTime() - eatOffset,
    endMs: endOfDay.getTime() - eatOffset
  };
}

/**
 * Create a Date object representing the start of day in EAT
 * @param dateISO - Date string in YYYY-MM-DD format
 * @returns Date object for start of day in EAT
 */
export function createEATStartOfDay(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00+03:00`);
}

/**
 * Create a Date object representing the end of day in EAT  
 * @param dateISO - Date string in YYYY-MM-DD format
 * @returns Date object for end of day in EAT
 */
export function createEATEndOfDay(dateISO: string): Date {
  return new Date(`${dateISO}T23:59:59.999+03:00`);
}

/**
 * Get current date in EAT timezone as YYYY-MM-DD string
 * @returns Current date string in EAT timezone
 */
export function getCurrentEATDate(): string {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: CEMES_TIMEZONE,
    year: 'numeric', 
    month: '2-digit',
    day: '2-digit'
  });
}

/**
 * Check if two epoch millisecond timestamps fall on the same EAT date
 * @param epochMs1 - First timestamp in epoch milliseconds
 * @param epochMs2 - Second timestamp in epoch milliseconds  
 * @returns True if both timestamps are on the same EAT date
 */
export function isSameEATDate(epochMs1: number, epochMs2: number): boolean {
  return epochMsToEATDate(epochMs1) === epochMsToEATDate(epochMs2);
}
