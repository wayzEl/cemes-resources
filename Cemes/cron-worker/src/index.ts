// Cloudflare Worker for CEMES Auto-Updates
// This worker runs every 15 minutes and triggers the update endpoint

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface Environment {
  CEMES_APP_URL: string;
}

export default {
  async scheduled(event: ScheduledEvent, env: Environment, ctx: ExecutionContext): Promise<void> {
    const timestamp = new Date(event.scheduledTime).toISOString();
    console.log(`🔔 CEMES Auto-Update triggered: ${event.cron} at ${timestamp}`);
    
    try {
      // Call the trigger-update endpoint on the main app
      const response = await fetch(`${env.CEMES_APP_URL}/api/trigger-update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'CEMES-Cron-Worker/1.0'
        },
        signal: AbortSignal.timeout(120000), // 2 minute timeout
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (result.success) {
        console.log(`✅ Update successful: ${result.message}`);
        console.log(`📊 Processed: ${result.processed.collections} collections, ${result.processed.disbursements} disbursements, ${result.processed.withdrawals} withdrawals, ${result.processed.snapshots} snapshots`);
      } else {
        console.error(`❌ Update failed: ${result.message}`);
      }
      
    } catch (error: any) {
      console.error(`❌ Cron trigger failed: ${error.message}`);
      
      // You could add alerting here (send to Slack, email, etc.)
      // For now, we'll just log the error
    }
  },

  // Optional: HTTP handler for manual testing
  async fetch(request: Request, env: Environment): Promise<Response> {
    if (request.method === 'GET' && new URL(request.url).pathname === '/test') {
      console.log('🧪 Manual test trigger');
      
      try {
        const response = await fetch(`${env.CEMES_APP_URL}/api/trigger-update`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'CEMES-Cron-Worker-Test/1.0'
          },
        });

        const result = await response.json();
        
        return new Response(JSON.stringify({
          success: true,
          message: 'Manual trigger completed',
          result
        }), {
          headers: { 'Content-Type': 'application/json' }
        });
        
      } catch (error: any) {
        return new Response(JSON.stringify({
          success: false,
          message: `Manual trigger failed: ${error.message}`
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 500
        });
      }
    }
    
    return new Response('CEMES Auto-Update Cron Worker\n\nUse /test for manual testing', {
      headers: { 'Content-Type': 'text/plain' }
    });
  }
};