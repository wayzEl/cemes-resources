#!/usr/bin/env node

/**
 * Environment Variables Validation Script
 * 
 * Validates that all required environment variables are present
 * for Cloudflare Pages deployment.
 */

const REQUIRED_ENV_VARS = [
  'POSTGRES_URL',
  'GEMINI_API_KEY',
  'NODE_ENV'
];

const OPTIONAL_ENV_VARS = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_DATABASE_ID', 
  'CLOUDFLARE_API_TOKEN'
];

function validateEnvironment() {
  console.log('🔍 Validating environment variables...\n');
  
  let hasErrors = false;
  
  // Check required variables
  console.log('📋 Required Variables:');
  for (const envVar of REQUIRED_ENV_VARS) {
    const value = process.env[envVar];
    if (!value) {
      console.log(`❌ ${envVar}: Missing`);
      hasErrors = true;
    } else {
      // Show partial value for security
      const maskedValue = value.length > 10 
        ? value.substring(0, 8) + '...' 
        : '***';
      console.log(`✅ ${envVar}: ${maskedValue}`);
    }
  }
  
  // Check optional variables
  console.log('\n📋 Optional Variables (for backfill scripts):');
  for (const envVar of OPTIONAL_ENV_VARS) {
    const value = process.env[envVar];
    if (!value) {
      console.log(`⚠️  ${envVar}: Not set (optional)`);
    } else {
      const maskedValue = value.length > 10 
        ? value.substring(0, 8) + '...' 
        : '***';
      console.log(`✅ ${envVar}: ${maskedValue}`);
    }
  }
  
  console.log('\n' + '='.repeat(50));
  
  if (hasErrors) {
    console.log('❌ Environment validation failed!');
    console.log('\n💡 To fix this:');
    console.log('1. For local development: Set variables in your local environment');
    console.log('2. For Cloudflare Pages: Set in Project Settings → Environment Variables');
    console.log('3. Refer to DEPLOYMENT.md for complete setup instructions');
    process.exit(1);
  } else {
    console.log('✅ Environment validation passed!');
    console.log('🚀 Ready for deployment to Cloudflare Pages');
  }
}

// Run validation
validateEnvironment();