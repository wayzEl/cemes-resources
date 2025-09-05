# 🚨 CRITICAL: PostgreSQL Schema Mismatch Analysis

## **The Problem**

The application has a **fundamental schema mismatch**:

### **Schema Definition** (schema.ts)
```typescript
import { sqliteTable, integer } from "drizzle-orm/sqlite-core"; // ← SQLite!

export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  transTime: integer("trans_time").notNull(), // ← Integer timestamps (SQLite)
});
```

### **Production Database** 
- **PostgreSQL** (Neon) with proper timestamp columns
- **But code expects SQLite schema!**

## **Current Workaround Strategy**

The team has been **forced into raw SQL** to work around this:

```typescript
// postgres-db.ts - Schema bypassed entirely!
const sql = neon(NEON_CONNECTION_STRING);
// Don't pass schema since we'll use raw SQL for now  ← COMMENT REVEALS THE ISSUE!
return drizzle(sql);
```

### **Raw SQL Workarounds Everywhere**

```typescript
// PostgresStorage - Manual column mapping required
async getCollections() {
  let query = `
    SELECT 
      entity_unit as "entityUnit",     -- ← Manual mapping snake_case → camelCase
      trans_time::date >= $1           -- ← PostgreSQL casting
    FROM collections 
    WHERE DATE(trans_time) = $1        -- ← PostgreSQL date functions
  `;
  // Raw SQL because Drizzle ORM can't work with schema mismatch
}
```

Compare to **D1Storage** (works because schema matches):
```typescript
// D1Storage - Clean Drizzle ORM usage
async getCollections() {
  return this.db.select().from(collections)  // ← Proper ORM!
    .where(gte(collections.transTime, startTime))
    .orderBy(desc(collections.transTime));
}
```

## **Impact Analysis**

### **Why Some Endpoints Work and Others Don't**

✅ **Working**: Endpoints using raw SQL workarounds
❌ **Failing**: Endpoints trying to use Drizzle ORM methods

### **Dashboard Metrics Failure Root Cause**
The metrics endpoint was probably using:
```typescript
// This FAILS with schema mismatch
const metrics = await this.db.select().from(loans)  // ← Drizzle ORM call
  .where(conditions);
```

Instead of raw SQL that works.

### **Data Format Issues**
- SQLite schema expects `integer` timestamps  
- PostgreSQL has proper `timestamp` columns
- Manual conversion everywhere: `trans_time::date`

## **Evidence in Code**

1. **Raw SQL Queries with PostgreSQL syntax**:
   ```sql
   trans_time::date >= $1              -- PostgreSQL casting
   CAST(trans_amount AS DECIMAL)       -- PostgreSQL types  
   DATE(trans_time) = $1               -- PostgreSQL functions
   ```

2. **Manual Column Mapping**:
   ```typescript
   entity_unit as "entityUnit",        -- Snake to camel case
   branch_name as "branchName",
   trans_amount as "transAmount"
   ```

3. **Schema Bypass Comment**:
   ```typescript
   // Don't pass schema since we'll use raw SQL for now
   ```

## **Performance & Maintenance Issues**

### **Performance Problems**
- No Drizzle query optimization
- Manual SQL construction 
- Type casting overhead
- No prepared statement benefits

### **Development Issues**  
- Two different query styles in codebase
- No type safety on raw SQL
- Error-prone manual column mapping
- New developers need PostgreSQL knowledge

### **Bugs Introduced**
- Type conversion errors
- Column name mismatches  
- Date/timestamp handling issues
- Inconsistent error handling

## **Solution Options**

### **Option 1: Proper PostgreSQL Schema** ⭐ (RECOMMENDED)
```typescript
// Create: shared/pg-schema.ts
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const collections = pgTable("collections", {
  id: serial("id").primaryKey(),
  transTime: timestamp("trans_time").notNull(),
  // ... proper PostgreSQL types
});
```

### **Option 2: Full Raw SQL** 
- Remove Drizzle dependency
- Standardize on raw SQL throughout
- Lose type safety and ORM benefits

### **Option 3: Database Migration**
- Migrate PostgreSQL to match SQLite schema
- Complex and risky
- Still suboptimal (integer timestamps, etc.)

## **Immediate Action Needed**

1. **Create PostgreSQL schema definitions**
2. **Migrate PostgresStorage to use proper ORM**  
3. **Remove raw SQL workarounds**
4. **Add proper type safety**
5. **Fix dashboard metrics and other failing endpoints**

## **Why This Wasn't Caught Earlier**

- Some endpoints work (raw SQL workarounds)
- Development might use SQLite while production uses PostgreSQL
- Schema mismatch manifests as runtime errors, not compile errors
- Complex hybrid approach masks the root cause

---

**Status**: 🚨 **CRITICAL INFRASTRUCTURE ISSUE**
**Impact**: **Dashboard failures, data inconsistencies, maintenance nightmare**  
**Priority**: **IMMEDIATE FIX REQUIRED**
