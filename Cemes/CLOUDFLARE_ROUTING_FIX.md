# Cloudflare Pages SPA Routing Fix

## Problem
When deployed to Cloudflare Pages with Functions, direct navigation to routes like `/login` or `/dashboard` returns 404 errors. Only the root URL works, which then redirects to `/login`.

## Root Cause
Cloudflare Pages with Functions automatically creates routing rules that intercept ALL routes (`/*`) and tries to handle them with Functions first. This prevents the SPA's client-side routing from working properly.

## Solution
Configure proper routing rules to ensure:
1. Only API routes are handled by Functions
2. All other routes fall back to static asset serving
3. The `_redirects` file can properly handle SPA routing

## Files Created/Modified

### 1. `client/public/_routes.json`
```json
{
  "version": 1,
  "include": ["/api/*"],
  "exclude": ["/*"]
}
```
This file tells Cloudflare Pages to:
- Only use Functions for `/api/*` routes
- Exclude all other routes from Functions handling

### 2. `client/public/_redirects`
```
# API routes - let Functions handle these
/api/* /api/:splat 200

# SPA routes - serve index.html for all routes
/* /index.html 200
```
This file ensures:
- API routes are properly proxied
- All other routes serve the SPA's index.html

### 3. Updated `build-for-deployment.js`
- Added step to copy `_routes.json` to dist folder
- Added validation for routing files

## How It Works

1. **Request to `/login`** → 
   - Cloudflare checks `_routes.json`
   - Route doesn't match `/api/*`, so it's excluded from Functions
   - Falls back to static asset serving
   - `_redirects` rule matches `/*` and serves `/index.html`
   - Client-side router (wouter) takes over and renders login page

2. **Request to `/api/auth/login`** →
   - Cloudflare checks `_routes.json`
   - Route matches `/api/*`, so it's handled by Functions
   - Function in `functions/api/auth/login.ts` processes the request

## Deployment Steps

1. **Build the application:**
   ```bash
   npm run build:cloudflare
   # or
   node build-for-deployment.js
   ```

2. **Deploy to Cloudflare Pages:**
   ```bash
   npx wrangler pages deploy dist/public
   ```

3. **Verify routing works:**
   - Direct navigation to `/login` should work
   - Direct navigation to `/dashboard` should redirect to login if not authenticated
   - API calls to `/api/*` should be handled by Functions

## Testing Locally

```bash
# Build first
npm run build

# Test with wrangler
npx wrangler pages dev dist/public --compatibility-date=2025-07-28

# Navigate to:
# http://localhost:8788/login (should work directly)
# http://localhost:8788/dashboard (should work directly)
```

## Important Notes

1. **Build Order**: The `_routes.json` and `_redirects` files must be in the `dist/public` folder before deployment
2. **Functions Directory**: Keep Functions in the `functions/` directory at project root
3. **Vite Config**: Vite builds to `dist/public` as configured in `vite.config.ts`

## Troubleshooting

If routing still doesn't work:

1. **Check build output:**
   ```bash
   ls -la dist/public/
   # Should see: _routes.json, _redirects, index.html
   ```

2. **Check Cloudflare Pages dashboard:**
   - Go to your project settings
   - Check "Functions" tab to see deployed functions
   - Check build logs for any errors

3. **Clear Cloudflare cache:**
   - Go to Cloudflare dashboard
   - Purge cache for your domain

4. **Verify environment variables:**
   - Ensure all required env vars are set in Cloudflare Pages settings
   - Both for Production and Preview environments

## Summary

The fix ensures that:
- ✅ Direct navigation to any SPA route works
- ✅ API routes are properly handled by Functions
- ✅ Client-side routing works as expected
- ✅ No 404 errors on direct route access








