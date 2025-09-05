# 🔄 Cloudflare Cron Auto-Updates Setup

## Overview
Since Cloudflare Pages/Workers are serverless, we can't run traditional cron jobs. Instead, we use **Cloudflare Cron Triggers** to automatically update the CEMES data every 15 minutes.

## ✅ What's Already Done
1. ✅ Created `functions/scheduled/auto-update.ts` - Cloudflare Worker with cron functionality
2. ✅ Updated `wrangler.toml` with cron trigger (`*/15 * * * *`)
3. ✅ The worker includes the same logic as our local cron script

## 🚀 Setup Steps

### 1. Deploy to Cloudflare
```bash
npm run build
wrangler pages deploy dist/public --commit-dirty=true
```

### 2. Configure Environment Variables
In your Cloudflare Pages dashboard:
- Go to Settings > Environment Variables
- Add `POSTGRES_URL` with your Neon database connection string

### 3. Enable Cron Triggers
The cron trigger is already configured in `wrangler.toml`:
```toml
[triggers]
crons = ["*/15 * * * *"]  # Every 15 minutes
```

### 4. Verify Deployment
Once deployed, the worker will automatically:
- Run every 15 minutes
- Fetch new data from CEMES API
- Update the Neon database
- Generate daily snapshots

## 📊 Features

### Automatic Scheduling
- **Frequency**: Every 15 minutes
- **Timezone**: UTC (Cloudflare default)
- **Reliability**: Cloudflare guarantees execution

### Manual Triggering
You can also trigger updates manually:
```bash
curl -X POST https://your-worker-url.workers.dev/trigger-update
```

### Monitoring
- Check Cloudflare Workers dashboard for execution logs
- Monitor via real-time logs: `wrangler tail`

## 🔧 Alternative Solutions

If you prefer different approaches:

### Option 1: External Cron Service
- Use services like **cron-job.org** or **EasyCron**
- Set up HTTP endpoint to trigger our update function
- Call the endpoint every 15 minutes

### Option 2: GitHub Actions
```yaml
name: CEMES Data Update
on:
  schedule:
    - cron: '*/15 * * * *'  # Every 15 minutes
jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Update
        run: curl -X POST https://your-app.pages.dev/api/trigger-update
```

### Option 3: Uptime Robot + API Endpoint
- Create API endpoint: `/api/trigger-update`
- Use Uptime Robot to ping it every 15 minutes
- Free tier allows 5-minute intervals

## 🎯 Recommended Approach

**Cloudflare Cron Triggers** (what we've set up) because:
- ✅ Native integration with your existing Cloudflare setup
- ✅ No external dependencies
- ✅ Reliable execution
- ✅ Free tier includes generous cron limits
- ✅ Same codebase and environment

## 📋 Migration from Local Cron

To migrate from your local cron to Cloudflare:

1. **Deploy the updated code** with cron triggers
2. **Disable local cron job**:
   ```bash
   crontab -l | grep -v 'cron-wrapper.sh' | crontab -
   ```
3. **Monitor Cloudflare execution** in the Workers dashboard

## 🔍 Monitoring & Debugging

### View Logs
```bash
wrangler tail --format=pretty
```

### Check Last Execution
The worker logs will show in Cloudflare Workers dashboard under "Logs"

### Test Manual Trigger
```bash
curl -X POST https://your-deployment-url.pages.dev/trigger-update
```

---

**Result**: Your CEMES data will update automatically every 15 minutes, running entirely on Cloudflare's infrastructure with zero server maintenance required!