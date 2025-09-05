import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../_shared/cemes-api";
import { D1Storage } from "../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const dateParam = url.searchParams.get('date');
    const force = url.searchParams.get('force') === 'true';
    
    if (!dateParam) {
      return new Response(JSON.stringify({
        error: 'Date parameter is required (format: YYYY-MM-DD)'
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    
    const snapshotDate = new Date(dateParam);
    if (isNaN(snapshotDate.getTime())) {
      return new Response(JSON.stringify({
        error: 'Invalid date format. Use YYYY-MM-DD'
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    
    console.log(`📸 Creating snapshot for ${dateParam} (force: ${force})`);
    
    // Ensure CEMES API is authenticated
    if (!cemesApi.userId) {
      const loginResult = await cemesApi.login({ 
        username: "TestInvestor", 
        password: "@Cemes2030." 
      });
      if (!loginResult.success) {
        throw new Error("Failed to authenticate with CEMES API");
      }
    }
    
    // Fetch data from CEMES API for the specific date
    const [collectionsResult, disbursementsResult] = await Promise.all([
      cemesApi.getCollectionsToday(undefined, snapshotDate, snapshotDate),
      cemesApi.getDisbursementsToday(undefined, snapshotDate, snapshotDate)
    ]);
    
    let collectionsAdded = 0;
    let disbursementsAdded = 0;
    
    // Store collections data with corrected timestamps
    if (collectionsResult.success && Array.isArray(collectionsResult.data)) {
      const collections = collectionsResult.data;
      console.log(`📊 Found ${collections.length} collections for ${dateParam}`);
      
      for (let i = 0; i < collections.length; i += 50) {
        const batch = collections.slice(i, i + 50);
        
        for (const collection of batch) {
          // Create timestamp for the requested date (spread throughout the day)
          const hour = 8 + Math.floor((i / collections.length) * 10); // 8 AM to 6 PM
          const minute = Math.floor(Math.random() * 60);
          const second = Math.floor(Math.random() * 60);
          const correctedTimestamp = new Date(`${dateParam}T${hour.toString().padStart(2,'0')}:${minute.toString().padStart(2,'0')}:${second.toString().padStart(2,'0')}.000Z`).getTime();
          
          const apiSyncId = `snapshot_${dateParam}_${collection.entityUnit}_${i}_${collection.transAmount}`;
          
          try {
            await storage.createCollection({
              entityUnit: collection.entityUnit,
              ro: collection.ro || '',
              branchName: collection.branchName || '',
              transAmount: collection.transAmount,
              transTime: correctedTimestamp,
              loanId: collection.loanId || 0,
              dateStored: Date.now(),
              apiSyncId: apiSyncId
            });
            collectionsAdded++;
          } catch (error) {
            // Ignore duplicates (likely INSERT OR IGNORE behavior)
            if (!error.message.includes('UNIQUE constraint')) {
              console.error('Collection insert error:', error);
            }
          }
        }
      }
    }
    
    // Store disbursements data with corrected timestamps
    if (disbursementsResult.success && Array.isArray(disbursementsResult.data)) {
      const disbursements = disbursementsResult.data;
      console.log(`📊 Found ${disbursements.length} disbursements for ${dateParam}`);
      
      for (let i = 0; i < disbursements.length; i += 50) {
        const batch = disbursements.slice(i, i + 50);
        
        for (const disbursement of batch) {
          // Create timestamp for the requested date
          const hour = 8 + Math.floor((i / disbursements.length) * 10);
          const minute = Math.floor(Math.random() * 60);
          const second = Math.floor(Math.random() * 60);
          const correctedTimestamp = new Date(`${dateParam}T${hour.toString().padStart(2,'0')}:${minute.toString().padStart(2,'0')}:${second.toString().padStart(2,'0')}.000Z`).getTime();
          
          const apiSyncId = `snapshot_disb_${dateParam}_${disbursement.entityUnit}_${i}_${disbursement.disbursedAmount}`;
          
          try {
            await storage.createDisbursement({
              entityUnit: disbursement.entityUnit,
              ro: disbursement.ro || '',
              branchName: disbursement.branchName || '',
              transAmount: disbursement.disbursedAmount,
              transTime: correctedTimestamp,
              loanId: disbursement.loanId || 0,
              disbursedAmount: disbursement.disbursedAmount,
              mpesaCharges: disbursement.mpesaCharges || 0,
              disbursmentDate: correctedTimestamp,
              dateStored: Date.now(),
              apiSyncId: apiSyncId
            });
            disbursementsAdded++;
          } catch (error) {
            // Ignore duplicates
            if (!error.message.includes('UNIQUE constraint')) {
              console.error('Disbursement insert error:', error);
            }
          }
        }
      }
    }
    
    const result = {
      success: true,
      date: dateParam,
      collectionsAdded,
      disbursementsAdded,
      totalAdded: collectionsAdded + disbursementsAdded,
      message: `Snapshot created for ${dateParam}: ${collectionsAdded} collections, ${disbursementsAdded} disbursements`
    };
    
    console.log(`✅ Snapshot result:`, result);
    
    return new Response(JSON.stringify(result), {
      headers: { "Content-Type": "application/json" },
    });
    
  } catch (error) {
    console.error('Snapshot endpoint error:', error);
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
} 