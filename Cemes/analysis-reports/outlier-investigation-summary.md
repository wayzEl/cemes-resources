# September 1 Opening Balance Outlier Investigation

## Key Findings

### 1. **NAMANGA** - Missing from Official API
- **Issue**: Missing from `/api/branches/cemes-branches` but exists in backup CSV with `entityUnit 102`
- **Impact**: Δ=-177,303 (massive EXCESS in computed vs expected)
- **Root Cause**: Stale Excel data (Sep1 OB = Aug29 OB = 3,445.03) + large net collections (177,303)
- **Recommendation**: Add NAMANGA back to official branches API or exclude from Sep1 calculations

### 2. **Top Outliers Pattern Analysis**

| Branch | Entity Unit | Difference | Excel Sep1=Aug29? | Net Aug29-31 | Analysis |
|--------|-------------|------------|-------------------|--------------|----------|
| SUBUKIA | 92 | -800,575 | NO | -43,530 | Large Excel reduction unexplained |
| TALA | 39 | -500,029 | NO | +111,902 | Large Excel reduction unexplained |
| KAPENGURIA | 103 | -203,288 | NO | -41,452 | Large Excel reduction unexplained |
| NAMANGA | 102 | -177,303 | **YES** | +177,303 | **STALE EXCEL DATA** |
| LITEIN | 86 | -158,288 | NO | +71,707 | Large Excel reduction unexplained |

### 3. **Transaction Patterns from Breakdown CSVs**

- **NAMANGA**: Only collections (no disbursements/withdrawals) - 177K net inflow but Excel unchanged
- **SUBUKIA**: Normal mixed activity (-43K net) but Excel shows 800K reduction  
- **TALA**: Strong net collections (+112K) but Excel shows 500K reduction
- **MOLO**: Large withdrawal spike (210K on Aug 29) properly tracked

### 4. **Entity Unit Validation**
✅ All entity units match official API except NAMANGA (missing)
✅ No mapping errors detected in our resolution logic

## Recommendations

1. **Fix NAMANGA**: Add to official branches API or use backup entityUnit 102
2. **Excel Data Investigation**: Large reductions in Sep1 OB vs Aug29 OB for top outliers suggest:
   - Manual adjustments not reflected in transaction data
   - Different calculation methodology in Excel
   - Missing large disbursements/withdrawals in our proxy APIs
3. **Next Steps**: Validate against dashboard opening balance calculations for these branches

## Files Generated
- Main report: `sep1-opening-balance-comparison-20250901101230.csv`
- Per-branch breakdowns: `sep1-breakdown-{BRANCH}-20250901101230.csv` (10 files)
