# Deployment Guide

This document provides comprehensive instructions for deploying the franchisee lending platform to production.

## Cloudflare Pages Deployment (Recommended)

### Prerequisites
- Cloudflare account with Pages enabled
- Wrangler CLI installed: `npm install -g wrangler`
- Repository connected to Cloudflare Pages

### Environment Variables Setup
Set these variables in **Cloudflare Pages → Settings → Environment Variables**:

#### Required Variables:
```
POSTGRES_URL=postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require
GEMINI_API_KEY=AIzaSyDN8Uf0G0T0pJNzHgm5265zPoflCP_DjMs
NODE_ENV=production
```

### Build Configuration
Cloudflare Pages will automatically:
- Build command: `npm run build` (Vite builds to `dist/`)
- Output directory: `dist` (configured in `wrangler.toml`)
- Deploy serverless functions from `functions/` directory

### Local Development with Wrangler
```bash
# Build the frontend
npm run build

# Start local development with Pages
wrangler pages dev dist --compatibility-date=2025-07-28

# Test Functions locally
npm run dev  # Vite dev server
# In another terminal:
wrangler pages dev dist --live-reload
```

### Deployment Commands
```bash
# Deploy to production
wrangler pages deploy dist

# Deploy with custom project name
wrangler pages deploy dist --project-name=your-project-name
```

### Functions Architecture
- **Frontend**: Static React app built with Vite
- **Backend**: Serverless functions in `functions/` directory
- **Database**: External PostgreSQL (Neon) via `POSTGRES_URL`
- **API**: Serverless functions handle all API routes

### Troubleshooting Cloudflare Pages
- **Functions timeout**: Ensure DB queries complete within 10 seconds
- **Environment variables**: Verify they're set in both Production and Preview environments
- **Build failures**: Check build logs in Cloudflare dashboard
- **Cold starts**: First request may be slower due to function initialization

---

## Legacy Replit/Express Deployment

## Deployment Build Process

### Quick Build (For Testing)
```bash
node build-for-deployment.js
```

### Manual Build Steps
```bash
# 1. Clean previous build
rm -rf dist/

# 2. Build server with proper ES module support
node build-server.js

# 3. Build client
npm run build

# 4. Create deployment directory structure
node deployment-build.js
```

## Build Output Structure

After successful build, you'll have:

```
dist/
├── public/                 # Original Vite build output
│   ├── index.html
│   ├── assets/
│   └── health.json
├── server/                 # Compiled server files
│   ├── index.js           # Main server entry point
│   ├── routes.js          # API routes
│   ├── storage.js         # Database operations
│   ├── cemes-api.js       # External API integration
│   ├── vite.js            # Static file serving
│   ├── db.js              # Database connection
│   └── public/            # Static files for server
│       ├── index.html
│       ├── assets/
│       └── health.json
├── client/                 # Backward compatibility
│   ├── index.html
│   ├── assets/
│   └── health.json
└── shared/                 # Shared TypeScript definitions
    ├── schema.js
    └── types.js
```

## Deployment Requirements

### Environment Variables
Ensure the following environment variables are set:
- `NODE_ENV=production`
- `DATABASE_URL` (PostgreSQL connection string)
- `PORT` (defaults to 5000)

### File Serving
The server expects static files in these locations:
- Primary: `dist/server/public/`
- Fallback: `dist/client/` (for compatibility)

### Health Check
Health check endpoints are available at:
- `/health.json` - JSON health status
- Root path `/` - Serves the React application

## Production Server

### Starting the Server
```bash
NODE_ENV=production node dist/server/index.js
```

### Testing Production Build
```bash
node test-production.js
```

## Deployment Validation

The build process automatically validates:
- ✅ `dist/server/index.js` exists
- ✅ `dist/server/public/index.html` exists
- ✅ `dist/client/index.html` exists
- ✅ Health check files are created
- ✅ All required directories are present

## Common Deployment Issues

### Missing index.html
**Error:** `Missing dist/client/index.html file`
**Solution:** Run `node build-for-deployment.js` to create all required directory structures.

### Server Build Failures
**Error:** TypeScript compilation fails
**Solution:** Use `node build-server.js` which properly handles ES module imports.

### Static File Serving Issues
**Error:** 404 errors for static assets
**Solution:** Ensure `dist/server/public/` contains all built client files.

## Replit Deployment

This project is configured for Replit Deployments with:
- Health check endpoints at `/health.json`
- Static files served from correct locations
- Production-ready server configuration
- Proper CORS headers for public access

The deployment process automatically:
1. Builds the TypeScript server
2. Builds the React client
3. Creates required directory structures
4. Validates all files are present
5. Serves the application on port 5000

## Architecture Notes

- **Server**: Express.js with TypeScript, compiled to ES modules
- **Client**: React with Vite, built to static files
- **Database**: PostgreSQL with Drizzle ORM
- **API Integration**: Cemes API for financial data
- **Authentication**: Passport.js with local strategy
- **UI Components**: Radix UI with Tailwind CSS