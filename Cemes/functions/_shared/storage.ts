import { 
  users, loans, cashFlowEntries, callLogs, agents,
  collections, disbursements, withdrawals, syncTracker, openingBalances, aiInsights, dailySnapshotLog,
  type User, type InsertUser, type Loan, type InsertLoan,
  type CashFlow, type InsertCashFlow, type CallLog, type InsertCallLog,
  type Agent, type InsertAgent, type Collection, type InsertCollection,
  type Disbursement, type InsertDisbursement, type Withdrawal, type InsertWithdrawal,
  type SyncTracker, type InsertSyncTracker, type OpeningBalance, type InsertOpeningBalance,
  type AiInsight, type InsertAiInsight
} from "../../shared/schema.js";
import { getDb } from "./db.js";
import { getPostgresDb, type PostgresDB } from "./postgres-db.js";
import { getSQLTimezoneConversion } from "./timezone-utils.js";
import { neon } from '@neondatabase/serverless';
import { eq, and, gte, lte, desc, sql } from "drizzle-orm";
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { D1Database } from '@cloudflare/workers-types';
import * as schema from "../../shared/schema.js";

export interface IStorage {
  // User operations
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<void>;
  
  // Loan operations
  getAllLoans(branchName?: string): Promise<Loan[]>;
  getLoansByStatus(status: string): Promise<Loan[]>;
  createLoan(loan: InsertLoan): Promise<void>;
  updateLoan(id: number, updates: Partial<InsertLoan>): Promise<void>;
  
  // Cemes API data operations
  // Collections
  getCollections(startDate?: Date, endDate?: Date, branchName?: string): Promise<Collection[]>;
  createCollection(collection: InsertCollection): Promise<void>;
  bulkCreateCollections(collections: InsertCollection[]): Promise<void>;
  
  // Disbursements
  getDisbursements(startDate?: Date, endDate?: Date, branchName?: string): Promise<Disbursement[]>;
  createDisbursement(disbursement: InsertDisbursement): Promise<void>;
  bulkCreateDisbursements(disbursements: InsertDisbursement[]): Promise<void>;
  
  // Withdrawals
  getWithdrawals(startDate?: Date, endDate?: Date, branchName?: string): Promise<Withdrawal[]>;
  createWithdrawal(withdrawal: InsertWithdrawal): Promise<void>;
  bulkCreateWithdrawals(withdrawals: InsertWithdrawal[]): Promise<void>;
  
  // Sync tracking
  getSyncTracker(dataType: string, startDate: Date, endDate: Date): Promise<SyncTracker | undefined>;
  createSyncTracker(tracker: InsertSyncTracker): Promise<void>;
  isDateRangeSynced(dataType: string, startDate: Date, endDate: Date): Promise<boolean>;
  
  // Cash flow operations
  getCashFlowEntries(startDate?: Date, endDate?: Date, branchName?: string): Promise<CashFlow[]>;
  createCashFlowEntry(entry: InsertCashFlow): Promise<void>;
  
  // Call log operations
  getRecentCallLogs(limit?: number): Promise<CallLog[]>;
  createCallLog(log: InsertCallLog): Promise<void>;
  
  // Agent operations
  getAllAgents(): Promise<Agent[]>;
  getAgent(id: number): Promise<Agent | undefined>;
  updateAgent(id: number, updates: Partial<InsertAgent>): Promise<void>;
  
  // Opening balance operations
  getOpeningBalances(): Promise<OpeningBalance[]>;
  getOpeningBalance(branchName: string, entityUnit: number): Promise<OpeningBalance | undefined>;
  createOpeningBalance(balance: InsertOpeningBalance): Promise<void>;
  updateOpeningBalance(id: string, updates: Partial<InsertOpeningBalance>): Promise<void>;
  setOpeningBalance(branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string): Promise<void>;
  bulkSetOpeningBalances(balances: Array<{branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string}>): Promise<{updated: number, created: number}>;
  calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number>;
  
  // AI insights operations
  getAiInsights(userId: number, branchFilter?: string): Promise<AiInsight | undefined>;
  createAiInsight(insight: InsertAiInsight): Promise<void>;
  deleteExpiredInsights(): Promise<void>;
  
  // Snapshot logging
  hasSnapshotRunForDate(date: Date, entityUnit: number): Promise<boolean>;
  logSnapshotRun(date: Date, status: string, data: {
    collections: number;
    disbursements: number;
    withdrawals: number;
    netCashFlow: number;
    closingBalance: number;
    branchName: string;
    entityUnit: number;
  }): Promise<void>;

  // Dashboard metrics
  getDashboardMetrics(branchName?: string): Promise<{
    totalLoansDisbursed: string;
    activeBorrowers: number;
    repaymentRate: number;
    par30Days: number;
    netDailyCashFlow: string;
    todaysCollections: string;
    todaysDisbursements: string;
  }>;

  // Branch operations
  getAllBranches(): Promise<Array<{ name: string; entityUnit: number; }>>;
  getBranchByName(branchName: string): Promise<{ name: string; entityUnit: number; } | undefined>;
}

export class D1Storage implements IStorage {
  private db: DrizzleD1Database<typeof schema>;

  constructor(d1: D1Database) {
    this.db = getDb(d1);
  }
  
  // User operations
  async getUser(id: number): Promise<User | undefined> {
    return await this.db.select().from(users).where(eq(users.id, id)).get();
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return await this.db.select().from(users).where(eq(users.username, username)).get();
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return await this.db.select().from(users).where(eq(users.email, email)).get();
  }

  async createUser(insertUser: InsertUser): Promise<void> {
    await this.db.insert(users).values(insertUser);
  }

  // Loan operations
  async getAllLoans(branchName?: string): Promise<Loan[]> {
    let query = this.db.select().from(loans);
    if (branchName) {
      // @ts-ignore
      query = query.where(eq(loans.franchisee, branchName));
    }
    return await query.all();
  }

  async getLoansByStatus(status: string): Promise<Loan[]> {
    return await this.db.select().from(loans).where(eq(loans.status, status)).all();
  }

  async createLoan(insertLoan: InsertLoan): Promise<void> {
    await this.db.insert(loans).values(insertLoan);
  }

  async updateLoan(id: number, updates: Partial<InsertLoan>): Promise<void> {
    await this.db.update(loans).set(updates).where(eq(loans.id, id));
  }

  // Collections operations
  async getCollections(startDate?: Date, endDate?: Date, branchName?: string): Promise<Collection[]> {
    let query = this.db.select().from(collections);
    
    const conditions: any[] = [];
    if (startDate) conditions.push(gte(collections.transTime, Math.floor(startDate.getTime())));
    if (endDate) conditions.push(lte(collections.transTime, Math.floor(endDate.getTime())));
    if (branchName) conditions.push(eq(collections.branchName, branchName));
    
    if (conditions.length > 0) {
      // @ts-ignore
      query = query.where(and(...conditions));
    }
    
    return await query.orderBy(desc(collections.transTime)).all();
  }

  async createCollection(collection: InsertCollection): Promise<void> {
    await this.db.insert(collections).values(collection);
  }

  async bulkCreateCollections(collectionsData: InsertCollection[]): Promise<void> {
    if (collectionsData.length === 0) return;
    await this.db.insert(collections).values(collectionsData);
  }

  // Disbursements operations
  async getDisbursements(startDate?: Date, endDate?: Date, branchName?: string): Promise<Disbursement[]> {
    let query = this.db.select().from(disbursements);
    
    const conditions: any[] = [];
    if (startDate) conditions.push(gte(disbursements.transTime, Math.floor(startDate.getTime())));
    if (endDate) conditions.push(lte(disbursements.transTime, Math.floor(endDate.getTime())));
    if (branchName) conditions.push(eq(disbursements.branchName, branchName));
    
    if (conditions.length > 0) {
      // @ts-ignore
      query = query.where(and(...conditions));
    }
    
    return await query.orderBy(desc(disbursements.transTime)).all();
  }

  async createDisbursement(disbursement: InsertDisbursement): Promise<void> {
    await this.db.insert(disbursements).values(disbursement);
  }

  async bulkCreateDisbursements(disbursementsData: InsertDisbursement[]): Promise<void> {
    if (disbursementsData.length === 0) return;
    await this.db.insert(disbursements).values(disbursementsData);
  }

  // Withdrawals operations
  async getWithdrawals(startDate?: Date, endDate?: Date, branchName?: string): Promise<Withdrawal[]> {
    let query = this.db.select().from(withdrawals);
    
    const conditions: any[] = [];
    if (startDate) conditions.push(gte(withdrawals.createDate, Math.floor(startDate.getTime())));
    if (endDate) conditions.push(lte(withdrawals.createDate, Math.floor(endDate.getTime())));
    if (branchName) conditions.push(eq(withdrawals.branchName, branchName));
    
    if (conditions.length > 0) {
      // @ts-ignore
      query = query.where(and(...conditions));
    }
    
    return await query.orderBy(desc(withdrawals.createDate)).all();
  }

  async createWithdrawal(withdrawal: InsertWithdrawal): Promise<void> {
    await this.db.insert(withdrawals).values(withdrawal);
  }

  async bulkCreateWithdrawals(withdrawalsData: InsertWithdrawal[]): Promise<void> {
    if (withdrawalsData.length === 0) return;
    await this.db.insert(withdrawals).values(withdrawalsData);
  }

  // Sync tracking operations
  async getSyncTracker(dataType: string, startDate: Date, endDate: Date): Promise<SyncTracker | undefined> {
    return await this.db.select().from(syncTracker).where(
      and(
        eq(syncTracker.dataType, dataType),
        eq(syncTracker.startDate, startDate.toISOString().split('T')[0]),
        eq(syncTracker.endDate, endDate.toISOString().split('T')[0])
      )
    ).get();
  }

  async createSyncTracker(tracker: InsertSyncTracker): Promise<void> {
    await this.db.insert(syncTracker).values(tracker);
  }

  async isDateRangeSynced(dataType: string, startDate: Date, endDate: Date): Promise<boolean> {
    const tracker = await this.getSyncTracker(dataType, startDate, endDate);
    return tracker !== undefined;
  }

  // Cash flow operations
  async getCashFlowEntries(startDate?: Date, endDate?: Date, branchName?: string): Promise<CashFlow[]> {
    let query = this.db.select().from(cashFlowEntries);
    
    const conditions: any[] = [];
    if (startDate) conditions.push(gte(cashFlowEntries.date, Math.floor(startDate.getTime())));
    if (endDate) conditions.push(lte(cashFlowEntries.date, Math.floor(endDate.getTime())));
    if (branchName) conditions.push(eq(cashFlowEntries.branchName, branchName));
    
    if (conditions.length > 0) {
      // @ts-ignore
      query = query.where(and(...conditions));
    }
    
    return await query.orderBy(desc(cashFlowEntries.date)).all();
  }

  async createCashFlowEntry(entry: InsertCashFlow): Promise<void> {
    await this.db.insert(cashFlowEntries).values(entry);
  }

  // Call log operations
  async getRecentCallLogs(limit: number = 50): Promise<CallLog[]> {
    return await this.db.select().from(callLogs).orderBy(desc(callLogs.time)).limit(limit).all();
  }

  async createCallLog(log: InsertCallLog): Promise<void> {
    await this.db.insert(callLogs).values(log);
  }

  // Agent operations
  async getAllAgents(): Promise<Agent[]> {
    return await this.db.select().from(agents).all();
  }

  async getAgent(id: number): Promise<Agent | undefined> {
    return await this.db.select().from(agents).where(eq(agents.id, id)).get();
  }

  async updateAgent(id: number, updates: Partial<InsertAgent>): Promise<void> {
    await this.db.update(agents).set(updates).where(eq(agents.id, id));
  }

  // Opening balance operations
  async getOpeningBalances(): Promise<OpeningBalance[]> {
    return await this.db.select().from(openingBalances).orderBy(desc(openingBalances.effectiveDate)).all();
  }

  async getOpeningBalance(branchName: string, entityUnit: number): Promise<OpeningBalance | undefined> {
    return await this.db.select().from(openingBalances).where(
      and(
        eq(openingBalances.branchName, branchName),
        eq(openingBalances.entityUnit, entityUnit)
      )
    ).orderBy(desc(openingBalances.effectiveDate)).limit(1).get();
  }

  async createOpeningBalance(balance: InsertOpeningBalance): Promise<void> {
    await this.db.insert(openingBalances).values(balance);
  }

  async updateOpeningBalance(id: string, updates: Partial<InsertOpeningBalance>): Promise<void> {
    await this.db.update(openingBalances)
      .set(updates)
      .where(eq(openingBalances.id, id));
  }

  async setOpeningBalance(branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string): Promise<void> {
    // Check if an opening balance already exists for this branch and entity unit
    const existingBalance = await this.getOpeningBalance(branchName, entityUnit);
    
    if (existingBalance) {
      // Update existing balance
      await this.updateOpeningBalance(existingBalance.id, {
        amount,
        effectiveDate: Math.floor(effectiveDate.getTime() / 1000),
        createdAt: Math.floor(new Date().getTime() / 1000),
        createdBy
      });
    } else {
      // Create new balance
      await this.createOpeningBalance({
        id: crypto.randomUUID(),
        branchName,
        entityUnit,
        amount,
        effectiveDate: Math.floor(effectiveDate.getTime() / 1000),
        createdAt: Math.floor(new Date().getTime() / 1000),
        createdBy
      });
    }
  }

  async bulkSetOpeningBalances(balances: Array<{branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string}>): Promise<{updated: number, created: number}> {
    if (balances.length === 0) return {updated: 0, created: 0};
    
    let updated = 0;
    let created = 0;
    
    // Get all existing balances in one query
    const allExisting = await this.getOpeningBalances();
    const existingMap = new Map<string, OpeningBalance>();
    allExisting.forEach(balance => {
      const key = `${balance.branchName}_${balance.entityUnit}`;
      existingMap.set(key, balance);
    });
    
    const toUpdate: Array<{id: string, updates: Partial<InsertOpeningBalance>}> = [];
    const toCreate: InsertOpeningBalance[] = [];
    
    for (const balance of balances) {
      const key = `${balance.branchName}_${balance.entityUnit}`;
      const existing = existingMap.get(key);
      
      if (existing) {
        toUpdate.push({
          id: existing.id,
          updates: {
            amount: balance.amount,
            effectiveDate: Math.floor(balance.effectiveDate.getTime() / 1000),
            createdAt: Math.floor(new Date().getTime() / 1000),
            createdBy: balance.createdBy
          }
        });
        updated++;
      } else {
        toCreate.push({
          id: crypto.randomUUID(),
          branchName: balance.branchName,
          entityUnit: balance.entityUnit,
          amount: balance.amount,
          effectiveDate: Math.floor(balance.effectiveDate.getTime() / 1000),
          createdAt: Math.floor(new Date().getTime() / 1000),
          createdBy: balance.createdBy
        });
        created++;
      }
    }
    
    // Batch operations
    if (toCreate.length > 0) {
      await this.db.insert(openingBalances).values(toCreate);
    }
    
    for (const {id, updates} of toUpdate) {
      await this.updateOpeningBalance(id, updates);
    }
    
    return {updated, created};
  }

  async calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number> {
    try {
      const targetDateStr = targetDate.toISOString().split('T')[0];
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // First, check if we have a closing balance from the previous day
      const previousSnapshot = await this.db.select().from(dailySnapshotLog)
        .where(and(
          eq(dailySnapshotLog.branchName, branchName),
          eq(dailySnapshotLog.entityUnit, entityUnit),
          eq(dailySnapshotLog.snapshotDate, previousDateStr)
        ))
        .orderBy(desc(dailySnapshotLog.createdAt))
        .limit(1)
        .get();

      if (previousSnapshot && previousSnapshot.closingBalance != null) {
        const closingBalance = parseFloat(previousSnapshot.closingBalance.toString());
        console.log(`Using previous day's closing balance for ${branchName}: ${closingBalance} from ${previousDateStr}`);
        return closingBalance;
      }

      // If no previous snapshot, find the most recent opening balance set by admin
      const targetTimestamp = Math.floor(targetDate.getTime() / 1000);
      const openingBalance = await this.db.select().from(openingBalances)
        .where(and(
          eq(openingBalances.branchName, branchName),
          eq(openingBalances.entityUnit, entityUnit),
          lte(openingBalances.effectiveDate, targetTimestamp)
        ))
        .orderBy(desc(openingBalances.effectiveDate))
        .limit(1)
        .get();

      if (openingBalance) {
        const effectiveDate = new Date(openingBalance.effectiveDate * 1000);
        if (effectiveDate < previousDate) {
          // We need to calculate forward from that date to get the cascaded balance
          console.log(`Calculating cumulative balance from ${effectiveDate.toISOString().split('T')[0]} to ${targetDateStr}`);
          return await this.calculateCumulativeBalance(
            branchName, 
            entityUnit, 
            effectiveDate, 
            targetDate, 
            openingBalance.amount
          );
        }
        console.log(`Using admin-set opening balance for ${branchName}: ${openingBalance.amount}`);
        return openingBalance.amount;
      }

      console.log(`No opening balance found for ${branchName} entity ${entityUnit} on ${targetDate.toISOString()}`);
      return 0;
    } catch (error) {
      console.error('Error calculating dynamic opening balance:', error);
      return 0;
    }
  }

  async calculateCumulativeBalance(
    branchName: string,
    entityUnit: number,
    startDate: Date,
    endDate: Date,
    startingBalance: number
  ): Promise<number> {
    try {
      let balance = startingBalance;
      const currentDate = new Date(startDate);
      currentDate.setDate(currentDate.getDate() + 1); // Start from day after startDate
      
      while (currentDate < endDate) {
        const dateStr = currentDate.toISOString().split('T')[0];
        
        // Check for existing snapshot first
        const snapshot = await this.db.select().from(dailySnapshotLog)
          .where(and(
            eq(dailySnapshotLog.branchName, branchName),
            eq(dailySnapshotLog.entityUnit, entityUnit),
            eq(dailySnapshotLog.snapshotDate, dateStr)
          ))
          .get();
        
        if (snapshot && snapshot.closingBalance != null) {
          balance = parseFloat(snapshot.closingBalance.toString());
          console.log(`Found existing snapshot for ${dateStr}: closing balance ${balance}`);
        } else {
          // Calculate from external APIs (internal database deprecated)
          try {
            const [collectionsTotal, disbursementsTotal, withdrawalsTotal, chargesTotal] = await this.getExternalTransactionTotals(
              branchName, entityUnit, dateStr
            );
            
            const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - chargesTotal;
            balance = balance + netCashFlow;
            
            console.log(`Calculated balance for ${dateStr}: ${balance} (net: ${netCashFlow}) [EXTERNAL APIs]`);
          } catch (apiError) {
            console.warn(`Failed to fetch external data for ${dateStr}, using zero net flow:`, apiError);
            // Continue with current balance if external APIs fail
          }
        }
        
        currentDate.setDate(currentDate.getDate() + 1);
      }
      
      return balance;
    } catch (error) {
      console.error('Error calculating cumulative balance:', error);
      return startingBalance;
    }
  }

  // Helper method to fetch external transaction totals for a specific date
  private async getExternalTransactionTotals(
    branchName: string, 
    entityUnit: number, 
    dateStr: string
  ): Promise<[number, number, number, number]> {
    // Use external APIs instead of internal database
    const apiBaseUrl = 'https://mybranch.cemesportal.com'; // Default base URL
    
    const [collectionsRes, disbursementsRes, withdrawalsRes] = await Promise.all([
      fetch(`${apiBaseUrl}/api/cemes/collections-today?investorId=33906&branch=${entityUnit}&startDate=${dateStr}&endDate=${dateStr}`, 
        { signal: AbortSignal.timeout(30000) }),
      fetch(`${apiBaseUrl}/api/cemes/disbursements-today?investorId=33906&branch=${entityUnit}&startDate=${dateStr}&endDate=${dateStr}`, 
        { signal: AbortSignal.timeout(30000) }),
      fetch(`${apiBaseUrl}/api/cemes/withdrawals-hybrid`, 
        { signal: AbortSignal.timeout(30000) })
    ]);

    if (!collectionsRes.ok || !disbursementsRes.ok || !withdrawalsRes.ok) {
      throw new Error(`External API error for ${dateStr}: collections=${collectionsRes.status}, disbursements=${disbursementsRes.status}, withdrawals=${withdrawalsRes.status}`);
    }

    const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
      collectionsRes.json(),
      disbursementsRes.json(), 
      withdrawalsRes.json()
    ]);

    // Process collections
    const collections = Array.isArray(collectionsData) ? collectionsData :
                       Array.isArray(collectionsData?.data) ? collectionsData.data :
                       Array.isArray(collectionsData?.result) ? collectionsData.result : [];
    
    const collectionsTotal = collections.reduce((sum: number, c: any) => {
      const amount = Number(c?.transAmount || c?.transactionAmount || c?.amountCollected || c?.amount || c?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

    // Process disbursements
    const disbursements = Array.isArray(disbursementsData) ? disbursementsData :
                         Array.isArray(disbursementsData?.data) ? disbursementsData.data :
                         Array.isArray(disbursementsData?.result) ? disbursementsData.result : [];
    
    const disbursementsTotal = disbursements.reduce((sum: number, d: any) => {
      const amount = Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

    const disbursementCharges = disbursements.reduce((sum: number, d: any) => {
      const charges = Number(d?.mpesaCharges || d?.charges || d?.transactionCharges || 0);
      return sum + (Number.isFinite(charges) ? charges : 0);
    }, 0);

    // Process withdrawals (filter to target date)
    const withdrawals = Array.isArray(withdrawalsData) ? withdrawalsData :
                       Array.isArray(withdrawalsData?.data) ? withdrawalsData.data :
                       Array.isArray(withdrawalsData?.result) ? withdrawalsData.result : [];
    
    const dayWithdrawals = withdrawals.filter((w: any) => {
      const wDate = w?.createDate || w?.dateTime || w?.date || w?.createdAt;
      if (!wDate) return false;
      const wDateStr = new Date(wDate).toISOString().split('T')[0];
      return wDateStr === dateStr;
    });
    
    const withdrawalsTotal = dayWithdrawals.reduce((sum: number, w: any) => {
      const amount = Number(w?.amount || w?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

    const withdrawalCharges = dayWithdrawals.reduce((sum: number, w: any) => {
      const charges = Number(w?.mpesaCharges || w?.charges || w?.transactionCharges || 0);
      return sum + (Number.isFinite(charges) ? charges : 0);
    }, 0);

    const totalCharges = disbursementCharges + withdrawalCharges;

    return [collectionsTotal, disbursementsTotal, withdrawalsTotal, totalCharges];
  }

  // AI insights operations
  async getAiInsights(userId: number, branchFilter?: string): Promise<AiInsight | undefined> {
    let query = this.db.select().from(aiInsights).where(eq(aiInsights.userId, userId));
    
    if (branchFilter) {
      // @ts-ignore
      query = query.where(eq(aiInsights.branchFilter, branchFilter));
    }
    
    const insight = await query.orderBy(desc(aiInsights.generatedAt)).limit(1).get();
    
    if (insight && new Date(insight.expiresAt) < new Date()) {
      await this.db.delete(aiInsights).where(eq(aiInsights.id, insight.id));
      return undefined;
    }
    
    return insight;
  }

  async createAiInsight(insight: InsertAiInsight): Promise<void> {
    await this.db.insert(aiInsights).values(insight);
  }

  async deleteExpiredInsights(): Promise<void> {
    await this.db.delete(aiInsights).where(lte(aiInsights.expiresAt, Math.floor(Date.now())));
  }

  // Snapshot logging
  async hasSnapshotRunForDate(date: Date, entityUnit: number): Promise<boolean> {
    const log = await this.db.select().from(dailySnapshotLog).where(
      and(
        eq(dailySnapshotLog.snapshotDate, date.toISOString().split('T')[0]),
        eq(dailySnapshotLog.entityUnit, entityUnit),
        eq(dailySnapshotLog.status, 'success')
      )
    ).get();
    return !!log;
  }

  async logSnapshotRun(
    date: Date,
    status: string,
    data: {
      openingBalance?: number;
      collections: number;
      disbursements: number;
      withdrawals: number;
      transactionCharges?: number;
      netCashFlow: number;
      closingBalance: number;
      branchName: string;
      entityUnit: number;
    }
  ): Promise<void> {
    await this.db.insert(dailySnapshotLog).values({
      snapshotDate: date.toISOString().split('T')[0],
      status,
      openingBalance: data.openingBalance || 0,
      collections: data.collections,
      disbursements: data.disbursements,
      withdrawals: data.withdrawals,
      transactionCharges: data.transactionCharges || 0,
      netCashFlow: data.netCashFlow,
      closingBalance: data.closingBalance,
      branchName: data.branchName,
      entityUnit: data.entityUnit,
      createdAt: Math.floor(Date.now())
    });
  }

  // Dashboard metrics
  async getDashboardMetrics(branchName?: string): Promise<{
    totalLoansDisbursed: string;
    activeBorrowers: number;
    repaymentRate: number;
    par30Days: number;
    netDailyCashFlow: string;
    todaysCollections: string;
    todaysDisbursements: string;
  }> {
    const allLoans = await this.getAllLoans(branchName);
    const activeLoans = allLoans.filter(loan => loan.status === 'active');
    
    const totalDisbursed = allLoans.reduce((sum, loan) => sum + parseFloat(String(loan.loanAmount || 0)), 0);
    const totalRepaid = allLoans.reduce((sum, loan) => sum + parseFloat(String(loan.repaidAmount || 0)), 0);
    const repaymentRate = totalDisbursed > 0 ? (totalRepaid / totalDisbursed) * 100 : 0;

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const par30Loans = activeLoans.filter(loan => new Date(loan.dueDate) < thirtyDaysAgo);
    const par30Value = par30Loans.reduce((sum, loan) => sum + (parseFloat(String(loan.loanAmount || 0)) - parseFloat(String(loan.repaidAmount || 0))), 0);
    const totalOutstanding = activeLoans.reduce((sum, loan) => sum + (parseFloat(String(loan.loanAmount || 0)) - parseFloat(String(loan.repaidAmount || 0))), 0);
    const par30Days = totalOutstanding > 0 ? (par30Value / totalOutstanding) * 100 : 0;

    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    
    const todayCollections = await this.getCollections(todayStart, undefined, branchName);
    const todayDisbursements = await this.getDisbursements(todayStart, undefined, branchName);

    const totalCollections = todayCollections.reduce((sum, col) => sum + parseFloat(String(col.transAmount || 0)), 0);
    const totalDisbursements = todayDisbursements.reduce((sum, disb) => sum + parseFloat(String(disb.disbursedAmount || disb.transAmount || 0)), 0);
    
    const netCashFlow = totalCollections - totalDisbursements;

    return {
      totalLoansDisbursed: `${(totalDisbursed / 1000000).toFixed(0)}M`,
      activeBorrowers: activeLoans.length,
      repaymentRate: Math.round(repaymentRate),
      par30Days: parseFloat(par30Days.toFixed(2)),
      netDailyCashFlow: `${(netCashFlow / 1000).toFixed(0)}K`,
      todaysCollections: `${(totalCollections / 1000).toFixed(0)}K`,
      todaysDisbursements: `${(totalDisbursements / 1000).toFixed(0)}K`
    };
  }

  // Branch operations
  async getAllBranches(): Promise<Array<{ name: string; entityUnit: number; }>> {
    try {
      // Get unique branches from opening_balances table
      const result = await this.db
        .select({
          name: openingBalances.branchName,
          entityUnit: openingBalances.entityUnit
        })
        .from(openingBalances)
        .groupBy(openingBalances.branchName, openingBalances.entityUnit)
        .orderBy(openingBalances.branchName)
        .all();

      return result.map(row => ({
        name: row.name,
        entityUnit: row.entityUnit
      }));
    } catch (error) {
      console.error('Error getting all branches:', error);
      // Fallback to hardcoded branch list if database fails
      return this.getHardcodedBranches();
    }
  }

  async getBranchByName(branchName: string): Promise<{ name: string; entityUnit: number; } | undefined> {
    try {
      const result = await this.db
        .select({
          name: openingBalances.branchName,
          entityUnit: openingBalances.entityUnit
        })
        .from(openingBalances)
        .where(eq(openingBalances.branchName, branchName))
        .limit(1)
        .get();

      if (result) {
        return {
          name: result.name,
          entityUnit: result.entityUnit
        };
      }

      // Fallback to hardcoded list
      const hardcodedBranches = this.getHardcodedBranches();
      return hardcodedBranches.find(branch => branch.name === branchName);
    } catch (error) {
      console.error('Error getting branch by name:', error);
      // Fallback to hardcoded list
      const hardcodedBranches = this.getHardcodedBranches();
      return hardcodedBranches.find(branch => branch.name === branchName);
    }
  }

  private getHardcodedBranches(): Array<{ name: string; entityUnit: number; }> {
    return [
      { name: "KAJIADO", entityUnit: 28 },
      { name: "KWALE", entityUnit: 52 },
      { name: "KAKAMEGA", entityUnit: 119 },
      { name: "MALABA", entityUnit: 154 },
      { name: "KISII", entityUnit: 168 },
      { name: "NAKURU", entityUnit: 49 },
      { name: "KITALE", entityUnit: 75 },
      { name: "THIKA", entityUnit: 101 },
      { name: "NAIVASHA", entityUnit: 57 },
      { name: "GILGIL", entityUnit: 67 },
      { name: "NYAHURURU", entityUnit: 123 },
      { name: "MOLO", entityUnit: 87 },
      { name: "NJORO", entityUnit: 121 },
      { name: "ELDAMA RAVINE", entityUnit: 63 },
      { name: "RUIRU", entityUnit: 147 },
      { name: "MWINGI", entityUnit: 79 },
      { name: "NANDI HILLS", entityUnit: 91 },
      { name: "KABARNET", entityUnit: 73 },
      { name: "LITEIN", entityUnit: 86 },
      { name: "MWEA", entityUnit: 93 },
      { name: "CHUKA", entityUnit: 59 },
      { name: "KACHIBORA", entityUnit: 71 },
      { name: "SUBUKIA", entityUnit: 149 },
      { name: "RUNYENJES", entityUnit: 145 },
      { name: "KAPSABET", entityUnit: 74 },
      { name: "KAPENGURIA", entityUnit: 103 },
      { name: "KAGIO", entityUnit: 72 },
      { name: "RUAI", entityUnit: 146 },
      { name: "Ngong", entityUnit: 122 },
      { name: "KIMILILI", entityUnit: 117 },
      { name: "KISUMU", entityUnit: 160 },
      { name: "KASARANI", entityUnit: 162 },
      { name: "MURANGA", entityUnit: 167 },
      { name: "LIMURU", entityUnit: 183 },
      { name: "KIAMBU", entityUnit: 187 },
      { name: "KILGORIS", entityUnit: 196 }
    ];
  }
}

// PostgresStorage class for production use with Neon database
export class PostgresStorage implements IStorage {
  private db: PostgresDB;
  private sql: any;

  constructor(env: any) {
    try {
      this.db = getPostgresDb(env);
      // Also get the raw SQL function for direct queries
      const POSTGRES_URL = env.POSTGRES_URL || env.DATABASE_URL;
      if (POSTGRES_URL) {
        this.sql = neon(POSTGRES_URL);
      } else {
        console.warn("PostgresStorage: No POSTGRES_URL found, some methods may not work");
        this.sql = null;
      }
    } catch (error) {
      console.warn("PostgresStorage initialization failed:", error);
      this.db = null as any;
      this.sql = null;
    }
  }

  // User operations - stub implementations for now
  async getUser(id: number): Promise<User | undefined> {
    // TODO: Implement when users table is needed in Postgres
    return undefined;
  }

  // Stub implementations to satisfy IStorage interface for non-critical methods
  async getRecentCallLogs(limit?: number): Promise<CallLog[]> { return []; }
  async createCallLog(log: InsertCallLog): Promise<void> { /* no-op */ }
  async getAllAgents(): Promise<Agent[]> { return []; }
  async getAgent(id: number): Promise<Agent | undefined> { return undefined; }
  async updateAgent(id: number, updates: Partial<InsertAgent>): Promise<void> { /* no-op */ }
  async createSyncTracker(tracker: InsertSyncTracker): Promise<void> { /* no-op */ }
  async isDateRangeSynced(dataType: string, startDate: Date, endDate: Date): Promise<boolean> { return false; }
  async deleteExpiredInsights(): Promise<void> { /* no-op */ }
  async hasSnapshotRunForDate(date: Date, entityUnit: number): Promise<boolean> { return false; }
  async logSnapshotRun(
    date: Date,
    status: string,
    data: {
      openingBalance?: number;
      collections: number;
      disbursements: number;
      withdrawals: number;
      transactionCharges?: number;
      netCashFlow: number;
      closingBalance: number;
      branchName: string;
      entityUnit: number;
    }
  ): Promise<void> { /* no-op */ }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return undefined;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return undefined;
  }

  async createUser(user: InsertUser): Promise<void> {
    // TODO: Implement when needed
  }

  // Loan operations - stub implementations for now
  async getAllLoans(branchName?: string): Promise<Loan[]> {
    return [];
  }

  async getLoansByStatus(status: string): Promise<Loan[]> {
    return [];
  }

  async createLoan(insertLoan: InsertLoan): Promise<void> {
    // TODO: Implement when needed
  }

  async updateLoan(id: number, updates: Partial<InsertLoan>): Promise<void> {
    // TODO: Implement when needed
  }

  // Collections operations - MAIN FUNCTIONALITY
  async getCollections(startDate?: Date, endDate?: Date, branchName?: string): Promise<Collection[]> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return [];
      }

      let query = `
        SELECT 
          id,
          entity_unit as "entityUnit",
          branch_name as "branchName", 
          trans_amount as "transAmount",
          trans_time as "transTime",
          loan_id as "loanId",
          date_stored as "dateStored",
          api_sync_id as "apiSyncId"
        FROM collections 
        WHERE 1=1
      `;
      
      const params: any[] = [];
      let paramIndex = 1;
      
      if (startDate) {
        query += ` AND ${getSQLTimezoneConversion('trans_time')} >= $${paramIndex}`;
        params.push(startDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (endDate) {
        query += ` AND ${getSQLTimezoneConversion('trans_time')} <= $${paramIndex}`;
        params.push(endDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (branchName) {
        query += ` AND branch_name = $${paramIndex}`;
        params.push(branchName);
        paramIndex++;
      }
      
      query += ` ORDER BY trans_time DESC`;
      
      const result = await this.sql(query, params);
      return result as Collection[];
    } catch (error) {
      console.error('Error getting collections:', error);
      return [];
    }
  }

  async createCollection(collection: InsertCollection): Promise<void> {
    // TODO: Implement when needed for data insertion
  }

  async bulkCreateCollections(collectionsData: InsertCollection[]): Promise<void> {
    // TODO: Implement when needed for bulk data insertion
  }

  // Disbursements operations - MAIN FUNCTIONALITY
  async getDisbursements(startDate?: Date, endDate?: Date, branchName?: string): Promise<Disbursement[]> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return [];
      }

      let query = `
        SELECT 
          id,
          entity_unit as "entityUnit",
          branch_name as "branchName",
          trans_amount as "transAmount", 
          disbursed_amount as "disbursedAmount",
          trans_time as "transTime",
          loan_id as "loanId",
          mpesa_charges as "mpesaCharges",
          disbursment_date as "disbursmentDate",
          date_stored as "dateStored",
          api_sync_id as "apiSyncId"
        FROM disbursements
        WHERE 1=1
      `;
      
      const params: any[] = [];
      let paramIndex = 1;
      
      if (startDate) {
        query += ` AND ${getSQLTimezoneConversion('trans_time')} >= $${paramIndex}`;
        params.push(startDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (endDate) {
        query += ` AND ${getSQLTimezoneConversion('trans_time')} <= $${paramIndex}`;
        params.push(endDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (branchName) {
        query += ` AND branch_name = $${paramIndex}`;
        params.push(branchName);
        paramIndex++;
      }
      
      query += ` ORDER BY trans_time DESC`;
      
      const result = await this.sql(query, params);
      return result as Disbursement[];
    } catch (error) {
      console.error('Error getting disbursements:', error);
      return [];
    }
  }

  async createDisbursement(disbursement: InsertDisbursement): Promise<void> {
    // TODO: Implement when needed
  }

  async bulkCreateDisbursements(disbursementsData: InsertDisbursement[]): Promise<void> {
    // TODO: Implement when needed
  }

  // Withdrawals operations
  async getWithdrawals(startDate?: Date, endDate?: Date, branchName?: string): Promise<Withdrawal[]> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return [];
      }

      let query = `
        SELECT 
          id,
          entity_unit as "entityUnit",
          branch_name as "branchName",
          investor_id as "investorId",
          amount,
          mpesa_charges as "mpesaCharges",
          create_date as "createDate",
          date_stored as "dateStored",
          api_sync_id as "apiSyncId"
        FROM withdrawals
        WHERE 1=1
      `;
      
      const params: any[] = [];
      let paramIndex = 1;
      
      if (startDate) {
        query += ` AND ${getSQLTimezoneConversion('create_date')} >= $${paramIndex}`;
        params.push(startDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (endDate) {
        query += ` AND ${getSQLTimezoneConversion('create_date')} <= $${paramIndex}`;
        params.push(endDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      
      if (branchName) {
        query += ` AND branch_name = $${paramIndex}`;
        params.push(branchName);
        paramIndex++;
      }
      
      query += ` ORDER BY create_date DESC`;
      
      const result = await this.sql(query, params);
      return result as Withdrawal[];
    } catch (error) {
      console.error('Error getting withdrawals:', error);
      return [];
    }
  }

  async createWithdrawal(withdrawal: InsertWithdrawal): Promise<void> {
    // TODO: Implement when needed
  }

  async bulkCreateWithdrawals(withdrawalsData: InsertWithdrawal[]): Promise<void> {
    // TODO: Implement when needed
  }

  // Cash flow operations - stub for now
  async getCashFlowEntries(startDate?: Date, endDate?: Date, branchName?: string): Promise<CashFlow[]> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return [];
      }

      let query = `
        SELECT 
          snapshot_date as date,
          branch_name as "branchName",
          entity_unit as "entityUnit",
          opening_balance as "openingBalance",
          collections,
          disbursements,
          LEAST(withdrawals, 5000000) as withdrawals,  -- Cap withdrawals at 5M KES
          LEAST(transaction_charges, 50000) as "transactionCharges",  -- Cap charges at 50K KES
          (collections - disbursements - LEAST(withdrawals, 5000000) - LEAST(transaction_charges, 50000)) as "netCashFlow",  -- Recalculate
          CASE 
            WHEN ABS(closing_balance) > 100000000 THEN (collections - disbursements - LEAST(withdrawals, 5000000) - LEAST(transaction_charges, 50000))
            ELSE closing_balance
          END as "closingBalance"  -- Fix extreme closing balances
        FROM daily_snapshots
        WHERE 1=1
      `;

      const params: any[] = [];
      let paramIndex = 1;

      if (startDate) {
        query += ` AND snapshot_date >= $${paramIndex}`;
        params.push(startDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      if (endDate) {
        query += ` AND snapshot_date <= $${paramIndex}`;
        params.push(endDate.toISOString().split('T')[0]);
        paramIndex++;
      }
      if (branchName) {
        query += ` AND branch_name = $${paramIndex}`;
        params.push(branchName);
        paramIndex++;
      }

      query += ` ORDER BY snapshot_date ASC`;

      const rows = await this.sql(query, params);

      // Map rows to CashFlow-like entries expected by historical endpoint
      const entries: CashFlow[] = (rows as any[]).map((r: any, idx: number) => ({
        id: idx + 1,
        // use epoch ms for date for compatibility
        date: new Date(r.date).getTime(),
        type: 'daily_snapshot',
        amount: Number(r.netCashFlow || 0),
        description: 'Daily snapshot',
        category: 'operational',
        branchName: r.branchName ?? null,
        entityUnit: r.entityUnit ?? null,
        closingBalance: Number(r.closingBalance ?? 0),
        meta: JSON.stringify({
          openingBalance: Number(r.openingBalance || 0),
          collections: Number(r.collections || 0),
          disbursements: Number(r.disbursements || 0),
          withdrawals: Number(r.withdrawals || 0),
          transactionCharges: Number(r.transactionCharges || 0),
        }),
      }));

      return entries;
    } catch (error) {
      console.error('Error getting cash flow entries:', error);
      return [];
    }
  }

  async createCashFlowEntry(entry: InsertCashFlow): Promise<void> {
    // TODO: Implement when needed
  }

  async bulkCreateCashFlowEntries(entries: InsertCashFlow[]): Promise<void> {
    // TODO: Implement when needed
  }

  // Other stub operations (already declared above to satisfy interface)

  async getSyncTracker(dataType: string, startDate: Date, endDate: Date): Promise<SyncTracker | undefined> {
    // TODO: Implement when needed - return single tracker or undefined
    return undefined;
  }

  async updateSyncTracker(tracker: InsertSyncTracker): Promise<void> {
    // TODO: Implement when needed
  }

  async getOpeningBalances(): Promise<OpeningBalance[]> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return [];
      }

      const result = await this.sql(`
        SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        FROM opening_balances 
        ORDER BY effective_date DESC, created_at DESC
      `);
      
      return result.map((row: any) => ({
        id: row.id,
        branchName: row.branch_name,
        entityUnit: row.entity_unit,
        amount: parseFloat(row.amount || '0'),
        effectiveDate: row.effective_date,
        createdAt: row.created_at,
        createdBy: row.created_by
      }));
    } catch (error) {
      console.error('Error fetching opening balances:', error);
      return [];
    }
  }

  async createOpeningBalance(balance: InsertOpeningBalance): Promise<void> {
    // TODO: Implement when needed
  }

  async getOpeningBalance(branchName: string, entityUnit: number): Promise<OpeningBalance | undefined> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return undefined;
      }

      const result = await this.sql(`
        SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        FROM opening_balances 
        WHERE branch_name = $1 AND entity_unit = $2
        ORDER BY effective_date DESC, created_at DESC
        LIMIT 1
      `, [branchName, entityUnit]);
      
      if (result.length === 0) return undefined;
      
      const row = result[0];
      return {
        id: row.id,
        branchName: row.branch_name,
        entityUnit: row.entity_unit,
        amount: parseFloat(row.amount || '0'),
        effectiveDate: row.effective_date,
        createdAt: row.created_at,
        createdBy: row.created_by
      };
    } catch (error) {
      console.error('Error fetching opening balance:', error);
      return undefined;
    }
  }

  async updateOpeningBalance(id: string, updates: Partial<InsertOpeningBalance>): Promise<void> {
    // TODO: Implement when needed
  }

  async setOpeningBalance(branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string): Promise<void> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return;
      }

      // Check if an opening balance already exists for this branch and entity unit
      const existing = await this.getOpeningBalance(branchName, entityUnit);
      
      if (existing) {
        // Update existing balance
        await this.sql`
          UPDATE opening_balances 
          SET amount = ${amount}, 
              effective_date = ${effectiveDate.toISOString()}, 
              created_at = ${new Date().toISOString()},
              created_by = ${createdBy}
          WHERE id = ${existing.id}
        `;
      } else {
        // Create new balance
        await this.sql`
          INSERT INTO opening_balances (id, branch_name, entity_unit, amount, effective_date, created_at, created_by)
          VALUES (${crypto.randomUUID()}, ${branchName}, ${entityUnit}, ${amount}, ${effectiveDate.toISOString()}, ${new Date().toISOString()}, ${createdBy})
        `;
      }
    } catch (error) {
      console.error('Error setting opening balance:', error);
      throw error;
    }
  }

  async bulkSetOpeningBalances(balances: Array<{branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string}>): Promise<{updated: number, created: number}> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return {updated: 0, created: 0};
      }
      
      if (balances.length === 0) return {updated: 0, created: 0};
      
      let updated = 0;
      let created = 0;
      
      // Get all existing balances in one query
      const allExisting = await this.getOpeningBalances();
      const existingMap = new Map<string, OpeningBalance>();
      allExisting.forEach(balance => {
        const key = `${balance.branchName}_${balance.entityUnit}`;
        existingMap.set(key, balance);
      });
      
      const toUpdate: Array<{id: string, amount: number, effectiveDate: string, createdAt: string, createdBy: string}> = [];
      const toCreate: Array<{id: string, branchName: string, entityUnit: number, amount: number, effectiveDate: string, createdAt: string, createdBy: string}> = [];
      
      const now = new Date().toISOString();
      
      for (const balance of balances) {
        const key = `${balance.branchName}_${balance.entityUnit}`;
        const existing = existingMap.get(key);
        
        if (existing) {
          toUpdate.push({
            id: existing.id,
            amount: balance.amount,
            effectiveDate: balance.effectiveDate.toISOString(),
            createdAt: now,
            createdBy: balance.createdBy
          });
          updated++;
        } else {
          toCreate.push({
            id: crypto.randomUUID(),
            branchName: balance.branchName,
            entityUnit: balance.entityUnit,
            amount: balance.amount,
            effectiveDate: balance.effectiveDate.toISOString(),
            createdAt: now,
            createdBy: balance.createdBy
          });
          created++;
        }
      }
      
      // Process creates in a single bulk INSERT operation
      if (toCreate.length > 0) {
        const placeholders = toCreate.map((_, index) => {
          const base = index * 7;
          return `($${base + 1}, $${base + 2}, $${base + 3}::int, $${base + 4}::real, $${base + 5}::timestamp, $${base + 6}::timestamp, $${base + 7})`;
        }).join(', ');
        
        const insertQuery = `
          INSERT INTO opening_balances (id, branch_name, entity_unit, amount, effective_date, created_at, created_by)
          VALUES ${placeholders}
        `;
        
        const insertParams = toCreate.flatMap(item => [
          item.id,
          item.branchName,
          item.entityUnit,
          item.amount,
          item.effectiveDate,
          item.createdAt,
          item.createdBy
        ]);
        
        await this.sql(insertQuery, insertParams);
      }
      
      // Process updates in a single bulk operation using a VALUES table (fully parameterized)
      if (toUpdate.length > 0) {
        const valuePlaceholders = toUpdate
          .map((_, index) => {
            const base = index * 5;
            return `($${base + 1}, $${base + 2}::timestamp, $${base + 3}::real, $${base + 4}::timestamp, $${base + 5})`;
          })
          .join(', ');

        const updateQuery = `
          UPDATE opening_balances AS ob
          SET
            effective_date = v.effective_date,
            amount = v.amount,
            created_at = v.created_at,
            created_by = v.created_by
          FROM (
            VALUES ${valuePlaceholders}
          ) AS v(id, effective_date, amount, created_at, created_by)
          WHERE ob.id = v.id
        `;

        const updateParams = toUpdate.flatMap(u => [
          u.id,
          u.effectiveDate,
          u.amount,
          u.createdAt,
          u.createdBy,
        ]);

        await this.sql(updateQuery, updateParams);
      }
      
      return {updated, created};
    } catch (error) {
      console.error('Error bulk setting opening balances:', error);
      throw error;
    }
  }

  async calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return 0;
      }

      const targetDateStr = targetDate.toISOString().split('T')[0];
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // First, check if we have a closing balance from the previous day
      const snapshotResult = await this.sql`
        SELECT closing_balance, snapshot_date
        FROM daily_snapshots 
        WHERE branch_name = ${branchName}
          AND entity_unit = ${entityUnit}
          AND snapshot_date = ${previousDateStr}
        ORDER BY created_at DESC
        LIMIT 1
      `;

      if (snapshotResult.length > 0 && snapshotResult[0].closing_balance != null) {
        const closingBalance = parseFloat(snapshotResult[0].closing_balance || '0');
        console.log(`Using previous day's closing balance for ${branchName}: ${closingBalance} from ${previousDateStr}`);
        return closingBalance;
      }

      // If no previous snapshot, find the most recent opening balance set by admin
      const result = await this.sql`
        SELECT amount, effective_date
        FROM opening_balances 
        WHERE branch_name = ${branchName}
          AND entity_unit = ${entityUnit}
          AND effective_date <= ${targetDateStr}
        ORDER BY effective_date DESC, created_at DESC
        LIMIT 1
      `;

      if (result.length === 0) {
        console.log(`No opening balance found for ${branchName} entity ${entityUnit} on ${targetDate.toISOString()}`);
        return 0;
      }

      const amount = parseFloat(result[0].amount || '0');
      const effectiveDate = new Date(result[0].effective_date);
      
      if (effectiveDate < previousDate) {
        // We need to calculate forward from that date to get the cascaded balance
        console.log(`Calculating cumulative balance from ${effectiveDate.toISOString().split('T')[0]} to ${targetDateStr}`);
        return await this.calculateCumulativeBalance(
          branchName, 
          entityUnit, 
          effectiveDate, 
          targetDate, 
          amount
        );
      }
      
      console.log(`Using admin-set opening balance for ${branchName}: ${amount}`);
      return amount;
    } catch (error) {
      console.error('Error calculating dynamic opening balance:', error);
      return 0;
    }
  }

  async calculateCumulativeBalance(
    branchName: string,
    entityUnit: number,
    startDate: Date,
    endDate: Date,
    startingBalance: number
  ): Promise<number> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return startingBalance;
      }

      let balance = startingBalance;
      const currentDate = new Date(startDate);
      currentDate.setDate(currentDate.getDate() + 1); // Start from day after startDate
      
      while (currentDate < endDate) {
        const dateStr = currentDate.toISOString().split('T')[0];
        
        // Check for existing snapshot
        const snapshotResult = await this.sql(`
          SELECT closing_balance
          FROM daily_snapshots 
          WHERE branch_name = $1 
            AND entity_unit = $2
            AND snapshot_date = $3
          ORDER BY created_at DESC
          LIMIT 1
        `, [branchName, entityUnit, dateStr]);
        
        if (snapshotResult.length > 0 && snapshotResult[0].closing_balance != null) {
          balance = parseFloat(snapshotResult[0].closing_balance || '0');
          console.log(`Found existing snapshot for ${dateStr}: closing balance ${balance}`);
        } else {
          // Calculate from raw transactions (FIXED: Added entity_unit filter + timezone conversion)
          const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
            this.sql(`SELECT COALESCE(SUM(trans_amount), 0) as total FROM collections WHERE branch_name = $1 AND entity_unit = $2 AND ${getSQLTimezoneConversion('trans_time')} = $3`, [branchName, entityUnit, dateStr]),
            this.sql(`SELECT COALESCE(SUM(disbursed_amount), 0) as disbursed, COALESCE(SUM(mpesa_charges), 0) as charges FROM disbursements WHERE branch_name = $1 AND entity_unit = $2 AND ${getSQLTimezoneConversion('trans_time')} = $3`, [branchName, entityUnit, dateStr]),
            this.sql(`SELECT COALESCE(SUM(amount), 0) as total, COALESCE(SUM(mpesa_charges), 0) as charges FROM withdrawals WHERE branch_name = $1 AND entity_unit = $2 AND ${getSQLTimezoneConversion('create_date')} = $3`, [branchName, entityUnit, dateStr])
          ]);

          const collectionsTotal = parseFloat(collectionsResult[0]?.total || '0');
          const disbursementsTotal = parseFloat(disbursementsResult[0]?.disbursed || '0');
          const disbursementCharges = parseFloat(disbursementsResult[0]?.charges || '0');
          const withdrawalsTotal = parseFloat(withdrawalsResult[0]?.total || '0');
          const withdrawalCharges = parseFloat(withdrawalsResult[0]?.charges || '0');
          const transactionCharges = disbursementCharges + withdrawalCharges;
          
          const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - transactionCharges;
          balance = balance + netCashFlow;
          
          console.log(`Calculated balance for ${dateStr}: ${balance} (net: ${netCashFlow})`);
        }
        
        currentDate.setDate(currentDate.getDate() + 1);
      }
      
      return balance;
    } catch (error) {
      console.error('Error calculating cumulative balance:', error);
      return startingBalance;
    }
  }

  async getAiInsights(userId: number, branchFilter?: string): Promise<AiInsight | undefined> {
    // TODO: Implement when needed - return single insight or undefined
    return undefined;
  }

  async createAiInsight(insight: InsertAiInsight): Promise<void> {
    // TODO: Implement when needed
  }

  async deleteExpiredAiInsights(): Promise<void> {
    // TODO: Implement when needed
  }


  async getDashboardMetrics(branchName?: string): Promise<{
    totalLoansDisbursed: string;
    activeBorrowers: number;
    repaymentRate: number;
    par30Days: number;
    netDailyCashFlow: string;
    todaysCollections: string;
    todaysDisbursements: string;
  }> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return {
          totalLoansDisbursed: "0M",
          activeBorrowers: 0,
          repaymentRate: 0,
          par30Days: 0,
          netDailyCashFlow: "0K",
          todaysCollections: "0K",
          todaysDisbursements: "0K"
        };
      }

      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];

      // Get today's collections
      let collectionsQuery = `
        SELECT COALESCE(SUM(CAST(trans_amount AS DECIMAL)), 0) as total_collections
        FROM collections 
        WHERE DATE(trans_time) = $1
      `;
      const collectionsParams = [todayStr];
      
      if (branchName) {
        collectionsQuery += ` AND branch_name = $2`;
        collectionsParams.push(branchName);
      }

      // Get today's disbursements
      let disbursementsQuery = `
        SELECT COALESCE(SUM(CAST(disbursed_amount AS DECIMAL)), 0) as total_disbursements
        FROM disbursements 
        WHERE DATE(trans_time) = $1
      `;
      const disbursementsParams = [todayStr];
      
      if (branchName) {
        disbursementsQuery += ` AND branch_name = $2`;
        disbursementsParams.push(branchName);
      }

      // Get loan portfolio metrics
      let loansQuery = `
        SELECT 
          COUNT(*) as total_loans,
          COUNT(CASE WHEN status = 'active' THEN 1 END) as active_loans,
          COALESCE(SUM(CASE WHEN status = 'active' THEN CAST(loan_amount AS DECIMAL) ELSE 0 END), 0) as total_disbursed,
          COALESCE(SUM(CASE WHEN status = 'active' THEN CAST(repaid_amount AS DECIMAL) ELSE 0 END), 0) as total_repaid,
          COALESCE(SUM(CASE WHEN status = 'active' AND due_date < (DATE($1) - interval '30 days') 
                            THEN (CAST(loan_amount AS DECIMAL) - CAST(repaid_amount AS DECIMAL)) 
                            ELSE 0 END), 0) as par30_value,
          COALESCE(SUM(CASE WHEN status = 'active' 
                            THEN (CAST(loan_amount AS DECIMAL) - CAST(repaid_amount AS DECIMAL)) 
                            ELSE 0 END), 0) as total_outstanding
        FROM loans
      `;
      const loansParams = [todayStr];
      
      if (branchName) {
        loansQuery += ` WHERE branch_name = $2`;
        loansParams.push(branchName);
      }

      // Execute all queries in parallel
      const [collectionsResult, disbursementsResult, loansResult] = await Promise.all([
        this.sql(collectionsQuery, collectionsParams),
        this.sql(disbursementsQuery, disbursementsParams),
        this.sql(loansQuery, loansParams)
      ]);

      // Process results
      const totalCollections = parseFloat(collectionsResult[0]?.total_collections || '0');
      const totalDisbursements = parseFloat(disbursementsResult[0]?.total_disbursements || '0');
      const netCashFlow = totalCollections - totalDisbursements;

      const loanData = loansResult[0] || {};
      const totalDisbursed = parseFloat(loanData.total_disbursed || '0');
      const totalRepaid = parseFloat(loanData.total_repaid || '0');
      const par30Value = parseFloat(loanData.par30_value || '0');
      const totalOutstanding = parseFloat(loanData.total_outstanding || '0');
      const activeBorrowers = parseInt(loanData.active_loans || '0');

      const repaymentRate = totalDisbursed > 0 ? (totalRepaid / totalDisbursed) * 100 : 0;
      const par30Days = totalOutstanding > 0 ? (par30Value / totalOutstanding) * 100 : 0;

      return {
        totalLoansDisbursed: `${(totalDisbursed / 1000000).toFixed(0)}M`,
        activeBorrowers,
        repaymentRate: Math.round(repaymentRate),
        par30Days: parseFloat(par30Days.toFixed(2)),
        netDailyCashFlow: `${(netCashFlow / 1000).toFixed(0)}K`,
        todaysCollections: `${(totalCollections / 1000).toFixed(0)}K`,
        todaysDisbursements: `${(totalDisbursements / 1000).toFixed(0)}K`
      };
    } catch (error) {
      console.error('Error in PostgresStorage getDashboardMetrics:', error);
      return {
        totalLoansDisbursed: "0M",
        activeBorrowers: 0,
        repaymentRate: 0,
        par30Days: 0,
        netDailyCashFlow: "0K",
        todaysCollections: "0K",
        todaysDisbursements: "0K"
      };
    }
  }

  // Branch operations
  async getAllBranches(): Promise<Array<{ name: string; entityUnit: number; }>> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        return this.getHardcodedBranches();
      }

      // Get unique branches from opening_balances table
      const result = await this.sql(`
        SELECT DISTINCT branch_name as name, entity_unit as "entityUnit"
        FROM opening_balances 
        ORDER BY branch_name
      `);

      if (result.length > 0) {
        return result.map((row: any) => ({
          name: row.name,
          entityUnit: row.entityUnit
        }));
      }

      // Fallback to hardcoded branches if no data in database
      return this.getHardcodedBranches();
    } catch (error) {
      console.error('Error getting all branches:', error);
      return this.getHardcodedBranches();
    }
  }

  async getBranchByName(branchName: string): Promise<{ name: string; entityUnit: number; } | undefined> {
    try {
      if (!this.sql) {
        console.error('PostgresStorage: SQL connection not available');
        const hardcodedBranches = this.getHardcodedBranches();
        return hardcodedBranches.find(branch => branch.name === branchName);
      }

      const result = await this.sql(`
        SELECT branch_name as name, entity_unit as "entityUnit"
        FROM opening_balances 
        WHERE branch_name = $1
        LIMIT 1
      `, [branchName]);

      if (result.length > 0) {
        return {
          name: result[0].name,
          entityUnit: result[0].entityUnit
        };
      }

      // Fallback to hardcoded list
      const hardcodedBranches = this.getHardcodedBranches();
      return hardcodedBranches.find(branch => branch.name === branchName);
    } catch (error) {
      console.error('Error getting branch by name:', error);
      // Fallback to hardcoded list
      const hardcodedBranches = this.getHardcodedBranches();
      return hardcodedBranches.find(branch => branch.name === branchName);
    }
  }

  private getHardcodedBranches(): Array<{ name: string; entityUnit: number; }> {
    return [
      { name: "KAJIADO", entityUnit: 28 },
      { name: "KWALE", entityUnit: 52 },
      { name: "KAKAMEGA", entityUnit: 119 },
      { name: "MALABA", entityUnit: 154 },
      { name: "KISII", entityUnit: 168 },
      { name: "NAKURU", entityUnit: 49 },
      { name: "KITALE", entityUnit: 75 },
      { name: "THIKA", entityUnit: 101 },
      { name: "NAIVASHA", entityUnit: 57 },
      { name: "GILGIL", entityUnit: 67 },
      { name: "NYAHURURU", entityUnit: 123 },
      { name: "MOLO", entityUnit: 87 },
      { name: "NJORO", entityUnit: 121 },
      { name: "ELDAMA RAVINE", entityUnit: 63 },
      { name: "RUIRU", entityUnit: 147 },
      { name: "MWINGI", entityUnit: 79 },
      { name: "NANDI HILLS", entityUnit: 91 },
      { name: "KABARNET", entityUnit: 73 },
      { name: "LITEIN", entityUnit: 86 },
      { name: "MWEA", entityUnit: 93 },
      { name: "CHUKA", entityUnit: 59 },
      { name: "KACHIBORA", entityUnit: 71 },
      { name: "SUBUKIA", entityUnit: 149 },
      { name: "RUNYENJES", entityUnit: 145 },
      { name: "KAPSABET", entityUnit: 74 },
      { name: "KAPENGURIA", entityUnit: 103 },
      { name: "KAGIO", entityUnit: 72 },
      { name: "RUAI", entityUnit: 146 },
      { name: "Ngong", entityUnit: 122 },
      { name: "KIMILILI", entityUnit: 117 },
      { name: "KISUMU", entityUnit: 160 },
      { name: "KASARANI", entityUnit: 162 },
      { name: "MURANGA", entityUnit: 167 },
      { name: "LIMURU", entityUnit: 183 },
      { name: "KIAMBU", entityUnit: 187 },
      { name: "KILGORIS", entityUnit: 196 }
    ];
  }
}
