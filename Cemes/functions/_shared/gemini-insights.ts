import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

interface Collection {
  branchName: string;
  ro: string;
  transAmount: number;
}

interface Disbursement {
  disbursedAmount: number;
}

interface Withdrawal {
  investorId: number;
  amount: number;
}

interface InsightData {
  collections: Collection[];
  disbursements: Disbursement[];
  withdrawals: Withdrawal[];
  loans: any[];
  userBranches: string[];
  investorId: number;
}

interface InsightResponse {
  branchAnalysis: {
    topPerformer: string;
    comparison: string;
    bestPractices: string[];
  };
  roAnalysis: {
    coaching: string[];
    teamOptimization: string[];
    workloadAnalysis: string[];
  };
  riskAssessment: {
    branchRisks: Array<{
      branch: string;
      riskLevel: string;
      factors: string[];
    }>;
    recommendations: string[];
  };
}

export async function generateInsights(data: InsightData): Promise<InsightResponse> {
  try {
    console.log('Starting Gemini AI analysis...');
    
    // Calculate key metrics for better insights
    const totalCollected = data.collections.reduce((sum, c) => sum + (c.transAmount || 0), 0);
    const totalDisbursed = data.disbursements.reduce((sum, d) => sum + (d.disbursedAmount || 0), 0);
    const totalWithdrawn = data.withdrawals.filter(w => w.investorId === data.investorId)
      .reduce((sum, w) => sum + (w.amount || 0), 0);
    
    // Get top performing branches and ROs
    const branchCollections: Record<string, number> = {};
    const roCollections: Record<string, { amount: number; count: number; branch: string }> = {};
    
    data.collections.forEach(c => {
      branchCollections[c.branchName] = (branchCollections[c.branchName] || 0) + c.transAmount;
      if (!roCollections[c.ro]) {
        roCollections[c.ro] = { amount: 0, count: 0, branch: c.branchName };
      }
      roCollections[c.ro].amount += c.transAmount;
      roCollections[c.ro].count += 1;
    });
    
    const topBranches = Object.entries(branchCollections)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([branch, amount]) => `${branch} (KES ${amount.toLocaleString('en-KE')})`);
    
    const topROs = Object.entries(roCollections)
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 5)
      .map(([ro, data]) => `${ro} from ${data.branch} (KES ${data.amount.toLocaleString('en-KE')}, ${data.count} collections)`);

    // Create a more specific prompt with KES currency and mandatory name usage
    const prompt = `
Analyze this REAL-TIME Kenya microfinance data for ${new Date().toLocaleDateString('en-KE')}:

COLLECTIONS PERFORMANCE (${data.collections.length} transactions today):
- Total collected: KES ${totalCollected.toLocaleString('en-KE')}
- Top 5 branches by collection volume:
${topBranches.map((b, i) => `  ${i+1}. ${b}`).join('\n')}
- Star Relationship Officers:
${topROs.map((ro, i) => `  ${i+1}. ${ro}`).join('\n')}

DISBURSEMENTS (${data.disbursements.length} loans today):
- Total disbursed: KES ${totalDisbursed.toLocaleString('en-KE')}
- Average loan size: KES ${Math.round(totalDisbursed / Math.max(data.disbursements.length, 1)).toLocaleString('en-KE')}
- Disbursement-to-collection ratio: ${((totalDisbursed / totalCollected) * 100).toFixed(1)}%

WITHDRAWALS (${data.withdrawals.filter(w => w.investorId === data.investorId).length} for investor ${data.investorId}):
- Total withdrawn: KES ${totalWithdrawn.toLocaleString('en-KE')}
- Withdrawal pressure: ${((totalWithdrawn / totalCollected) * 100).toFixed(1)}% of collections

BRANCH NETWORK: ${data.userBranches.length} branches under management

CRITICAL REQUIREMENT: You MUST use the exact RO names and branch names listed above. If you use generic terms like "top performer" or "leading branch", this analysis will be rejected.

Generate ULTRA-SPECIFIC insights that management can act on TODAY:

1. BRANCH ANALYSIS: Use the exact branch names from the top 5 list above. Which EXACT branches are underperforming? Tell me WHY based on the data. What SPECIFIC actions should the branch manager take TOMORROW MORNING?

2. RO PERFORMANCE: Use the exact RO names from the Star Relationship Officers list above. Which specific RO from which branch should be deployed where? Who needs urgent support based on today's numbers?

3. RISK ASSESSMENT: Identify SPECIFIC risk patterns using the exact branch names. Which branches have concerning metrics? What IMMEDIATE actions are needed?

MANDATORY REQUIREMENTS:
- Always use real RO names like "MARTIN SIMUYU", "PETER OCHIENG", "MARTHA WAIRIMU"
- Always use real branch names like "MALABA", "KAKAMEGA", "KISUMU", "KWALE"
- Format all amounts in KES with proper formatting (KES 1,234,567)
- Provide specific action items with named individuals and locations
- Calculate exact performance metrics and ratios

EXAMPLES OF REQUIRED OUTPUT:
- "Deploy MARTIN SIMUYU from MALABA (KES 450,000 collections) to mentor underperforming ROs in KAKAMEGA"
- "PETER OCHIENG from KISUMU should increase daily target from KES 35,000 to KES 50,000"
- "KAKAMEGA branch requires immediate intervention with only KES 156,000 collections vs KES 234,000 disbursements"

Use ACTUAL names, REAL numbers, and KES currency throughout. NO GENERIC ADVICE.
`;

    // Add timeout to prevent hanging
    const generateWithTimeout = async () => {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-pro", // Use faster model
        config: {
          systemInstruction: `You are an expert microfinance analyst for Kenya. 
CRITICAL RULES - FAILURE TO FOLLOW WILL RESULT IN REJECTION:
1. ALL monetary values MUST be in KES (Kenyan Shillings) format like KES 1,234,567
2. You MUST use the exact RO names and branch names provided in the data (like MARTIN SIMUYU, PETER OCHIENG, MARTHA WAIRIMU, MALABA, KAKAMEGA, KISUMU, KWALE)
3. NEVER use generic terms like "top performer", "leading branch", "best RO", "high-performing location" - always use specific names
4. Every recommendation must include specific individual names and branch names
5. Calculate exact performance metrics with KES amounts and percentages
6. Provide immediate actionable steps that can be taken tomorrow morning
7. Focus on tactical deployment of specific ROs between specific branches
8. Use the exact RO names from the Star Relationship Officers list in the prompt
9. Use the exact branch names from the Top 5 branches list in the prompt
10. Example format: "Deploy MARTIN SIMUYU from MALABA (KES 450,000 collections) to mentor PETER OCHIENG in KAKAMEGA (KES 156,000 collections)"`,
          responseMimeType: "application/json",
          responseSchema: {
            type: "object",
            properties: {
              branchAnalysis: {
                type: "object",
                properties: {
                  topPerformer: { type: "string" },
                  comparison: { type: "string" },
                  bestPractices: {
                    type: "array",
                    items: { type: "string" }
                  }
                }
              },
              roAnalysis: {
                type: "object",
                properties: {
                  coaching: {
                    type: "array",
                    items: { type: "string" }
                  },
                  teamOptimization: {
                    type: "array",
                    items: { type: "string" }
                  },
                  workloadAnalysis: {
                    type: "array",
                    items: { type: "string" }
                  }
                }
              },
              riskAssessment: {
                type: "object",
                properties: {
                  branchRisks: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        branch: { type: "string" },
                        riskLevel: { type: "string" },
                        factors: {
                          type: "array",
                          items: { type: "string" }
                        }
                      }
                    }
                  },
                  recommendations: {
                    type: "array",
                    items: { type: "string" }
                  }
                }
              }
            }
          }
        },
        contents: prompt
      });
      return response;
    };

    // Create timeout promise
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Gemini API timeout')), 30000); // 30 second timeout
    });

    // Race between API call and timeout
    const response = await Promise.race([generateWithTimeout(), timeoutPromise]) as any;

    console.log('Gemini API call completed successfully');
    
    const rawJson = response.text;
    if (rawJson) {
      const parsedInsights = JSON.parse(rawJson);
      console.log('AI insights parsed successfully');
      return parsedInsights;
    } else {
      throw new Error("Empty response from Gemini");
    }
  } catch (error) {
    console.error("Gemini insights error:", error);
    
    // Fallback insights using actual data analysis
    console.log('Generating fallback insights from data analysis...');
    
    interface BranchStats {
      collections: number;
      amount: number;
    }

    interface ROStats {
      transactions: number;
      amount: number;
      branch: string;
    }

    // Analyze branches by transaction volume
    const branchStats = data.collections.reduce((acc: Record<string, BranchStats>, item: Collection) => {
      if (!acc[item.branchName]) {
        acc[item.branchName] = { collections: 0, amount: 0 };
      }
      acc[item.branchName].collections++;
      acc[item.branchName].amount += item.transAmount || 0;
      return acc;
    }, {});
    
    const sortedBranches = Object.entries(branchStats)
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 3);
    
    // Analyze ROs by performance
    const roStats = data.collections.reduce((acc: Record<string, ROStats>, item: Collection) => {
      if (!acc[item.ro]) {
        acc[item.ro] = { transactions: 0, amount: 0, branch: item.branchName };
      }
      acc[item.ro].transactions++;
      acc[item.ro].amount += item.transAmount || 0;
      return acc;
    }, {});
    
    const topPerformer = sortedBranches.length > 0 ? sortedBranches[0][0] : 'No data available';
    
    return {
      branchAnalysis: {
        topPerformer: topPerformer,
        comparison: `${topPerformer} leads with ${sortedBranches.length > 0 ? sortedBranches[0][1].collections : 0} collections totaling KES ${sortedBranches.length > 0 ? sortedBranches[0][1].amount.toLocaleString() : 0}`,
        bestPractices: [
          "Focus on high-volume collection strategies",
          "Implement consistent follow-up procedures",
          "Optimize transaction processing times"
        ]
      },
      roAnalysis: {
        coaching: [
          "Provide training on collection techniques for underperforming ROs",
          "Share best practices from top performers",
          "Implement regular performance reviews"
        ],
        teamOptimization: [
          "Pair experienced ROs with newer team members",
          "Balance workload distribution across branches",
          "Cross-train staff on different collection methods"
        ],
        workloadAnalysis: [
          `Total collections processed: ${data.collections.length}`,
          `Average transactions per RO: ${Math.round(data.collections.length / Object.keys(roStats).length)}`,
          "Monitor daily transaction patterns for optimization"
        ]
      },
      riskAssessment: {
        branchRisks: sortedBranches.map((branch: any) => ({
          branch: branch[0],
          riskLevel: branch[1].amount > 10000 ? "Low" : "Medium",
          factors: [
            `${branch[1].collections} transactions processed`,
            `KES ${branch[1].amount.toLocaleString()} total collections`,
            "Monitor for pattern consistency"
          ]
        })),
        recommendations: [
          "Increase monitoring of low-performing branches",
          "Implement daily collection targets",
          "Review and adjust disbursement policies",
          "Enhance RO training programs"
        ]
      }
    };
  }
}