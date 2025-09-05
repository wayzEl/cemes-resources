import { sqliteTable, text, integer, real, index, unique } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  email: text("email").notNull().unique(),
  role: text("role").notNull().default("user"),
});

export const loans = sqliteTable("loans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  borrowerName: text("borrower_name").notNull(),
  loanAmount: real("loan_amount").notNull(),
  repaidAmount: real("repaid_amount").notNull().default(0),
  interestRate: real("interest_rate").notNull(),
  dueDate: integer("due_date").notNull(),
  status: text("status").notNull().default("active"),
  franchisee: text("franchisee").notNull(),
  sector: text("sector").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entityUnit: integer("entity_unit").notNull(),
  ro: text("ro"),
  branchName: text("branch_name").notNull(),
  transAmount: real("trans_amount").notNull(),
  transTime: integer("trans_time").notNull(),
  loanId: integer("loan_id"),
  dateStored: integer("date_stored").notNull(),
  apiSyncId: text("api_sync_id"),
}, (table) => ({
  branchNameTimeIdx: index("collections_branch_name_time_idx").on(table.branchName, table.transTime),
}));

export const disbursements = sqliteTable("disbursements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entityUnit: integer("entity_unit").notNull(),
  ro: text("ro"),
  branchName: text("branch_name").notNull(),
  transAmount: real("trans_amount").notNull(),
  transTime: integer("trans_time").notNull(),
  loanId: integer("loan_id"),
  disbursedAmount: real("disbursed_amount"),
  mpesaCharges: real("mpesa_charges"),
  disbursmentDate: integer("disbursment_date"),
  dateStored: integer("date_stored").notNull(),
  apiSyncId: text("api_sync_id"),
}, (table) => ({
  branchNameTimeIdx: index("disbursements_branch_name_time_idx").on(table.branchName, table.transTime),
}));

export const withdrawals = sqliteTable("withdrawals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entityUnit: integer("entity_unit").notNull(),
  branchName: text("branch_name").notNull(),
  investorId: integer("investor_id").notNull(),
  amount: real("amount").notNull(),
  mpesaCharges: real("mpesa_charges").notNull(),
  createDate: integer("create_date").notNull(),
  dateStored: integer("date_stored").notNull(),
  apiSyncId: text("api_sync_id"),
});

export const openingBalances = sqliteTable("opening_balances", {
  id: text("id").primaryKey(),
  branchName: text("branch_name").notNull(),
  entityUnit: integer("entity_unit").notNull(),
  amount: real("amount").notNull(),
  effectiveDate: integer("effective_date").notNull(),
  createdAt: integer("created_at").notNull(),
  createdBy: text("created_by").notNull(),
});

export const syncTracker = sqliteTable("sync_tracker", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dataType: text("data_type").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  syncedAt: integer("synced_at").notNull(),
  recordCount: integer("record_count").notNull().default(0),
});

export const cashFlowEntries = sqliteTable("cash_flow_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: integer("date").notNull(),
  type: text("type").notNull(),
  amount: real("amount").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  branchName: text("branch_name"),
  entityUnit: integer("entity_unit"),
  closingBalance: real("closing_balance"),
  meta: text("meta"), // Storing JSON as text
}, (table) => ({
  branchNameDateIdx: index("cash_flow_branch_name_date_idx").on(table.branchName, table.date),
}));

export const callLogs = sqliteTable("call_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  time: integer("time").notNull(),
  borrowerName: text("borrower_name").notNull(),
  agentName: text("agent_name").notNull(),
  status: text("status").notNull(),
  duration: integer("duration"),
  notes: text("notes"),
});

export const agents = sqliteTable("agents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  successRate: text("success_rate").notNull().default("0"),
  totalCalls: integer("total_calls").notNull().default(0),
  successfulCalls: integer("successful_calls").notNull().default(0),
});

export const aiInsights = sqliteTable("ai_insights", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  branchFilter: text("branch_filter"),
  insights: text("insights").notNull(),
  generatedAt: integer("generated_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const dailySnapshotLog = sqliteTable("daily_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  snapshotDate: text("snapshot_date").notNull(),
  openingBalance: real("opening_balance").notNull().default(0),
  collections: real("collections").notNull(),
  disbursements: real("disbursements").notNull(),
  withdrawals: real("withdrawals").notNull(),
  transactionCharges: real("transaction_charges").notNull().default(0),
  netCashFlow: real("net_cash_flow").notNull(),
  closingBalance: real("closing_balance").notNull(),
  branchName: text("branch_name").notNull(),
  entityUnit: integer("entity_unit").notNull(),
  createdAt: integer("created_at").notNull(),
  status: text("status"),
}, (table) => ({
  snapshotDateEntityUnitUnique: unique("snapshot_date_entity_unit_unique").on(table.snapshotDate, table.entityUnit),
}));

// Zod schemas for validation
export const insertUserSchema = createInsertSchema(users);
export const insertLoanSchema = createInsertSchema(loans);
export const insertCollectionSchema = createInsertSchema(collections);
export const insertDisbursementSchema = createInsertSchema(disbursements);
export const insertWithdrawalSchema = createInsertSchema(withdrawals);
export const insertOpeningBalanceSchema = createInsertSchema(openingBalances);
export const insertSyncTrackerSchema = createInsertSchema(syncTracker);
export const insertCashFlowSchema = createInsertSchema(cashFlowEntries, {
  meta: z.string().transform(val => JSON.parse(val)).optional(),
});
export const insertCallLogSchema = createInsertSchema(callLogs);
export const insertAgentSchema = createInsertSchema(agents);
export const insertAiInsightSchema = createInsertSchema(aiInsights);
export const insertDailySnapshotSchema = createInsertSchema(dailySnapshotLog);

// Select types
export type User = typeof users.$inferSelect;
export type Loan = typeof loans.$inferSelect;
export type Collection = typeof collections.$inferSelect;
export type Disbursement = typeof disbursements.$inferSelect;
export type Withdrawal = typeof withdrawals.$inferSelect;
export type OpeningBalance = typeof openingBalances.$inferSelect;
export type SyncTracker = typeof syncTracker.$inferSelect;
export type CashFlow = typeof cashFlowEntries.$inferSelect;
export type CallLog = typeof callLogs.$inferSelect;
export type Agent = typeof agents.$inferSelect;
export type AiInsight = typeof aiInsights.$inferSelect;
export type DailySnapshot = typeof dailySnapshotLog.$inferSelect;

// Insert types
export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertLoan = z.infer<typeof insertLoanSchema>;
export type InsertCollection = z.infer<typeof insertCollectionSchema>;
export type InsertDisbursement = z.infer<typeof insertDisbursementSchema>;
export type InsertWithdrawal = z.infer<typeof insertWithdrawalSchema>;
export type InsertOpeningBalance = z.infer<typeof insertOpeningBalanceSchema>;
export type InsertSyncTracker = z.infer<typeof insertSyncTrackerSchema>;
export type InsertCashFlow = z.infer<typeof insertCashFlowSchema>;
export type InsertCallLog = z.infer<typeof insertCallLogSchema>;
export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type InsertAiInsight = z.infer<typeof insertAiInsightSchema>;
export type InsertDailySnapshot = z.infer<typeof insertDailySnapshotSchema>;
