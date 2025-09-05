#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🔨 Starting Cloudflare Pages build...');

function runCommand(command, description) {
  console.log(`📦 ${description}...`);
  try {
    execSync(command, { stdio: 'inherit', cwd: __dirname });
    console.log(`✅ ${description} completed`);
  } catch (error) {
    console.error(`❌ ${description} failed:`, error.message);
    process.exit(1);
  }
}

function copyDirectory(src, dest) {
  if (fs.existsSync(src)) {
    fs.cpSync(src, dest, { recursive: true });
    console.log(`✅ Copied ${src} to ${dest}`);
  } else {
    console.error(`❌ Source directory ${src} does not exist`);
    process.exit(1);
  }
}

function validateBuildOutput() {
  const requiredPaths = [
    'dist/public/index.html',
    'dist/public/_redirects',
    'dist/public/_routes.json',
    'dist/public/functions/api/debug.ts'
  ];
  
  let allValid = true;
  
  console.log('🔍 Validating build output...');
  requiredPaths.forEach(filePath => {
    const fullPath = path.resolve(__dirname, filePath);
    if (fs.existsSync(fullPath)) {
      console.log(`✅ Found: ${filePath}`);
    } else {
      console.error(`❌ Missing: ${filePath}`);
      allValid = false;
    }
  });
  
  return allValid;
}

try {
  // Step 1: Clean previous build
  console.log('🧹 Cleaning previous build...');
  if (fs.existsSync('dist')) {
    execSync('rm -rf dist', { stdio: 'inherit' });
  }
  
  // Step 2: Build Vite client (output to 'dist/public' as per vite.config.ts)
  runCommand('npx vite build', 'Building Vite client');
  
  // Step 3: Copy critical routing files if they don't exist in dist
  const routesJsonSrc = path.resolve(__dirname, 'client', 'public', '_routes.json');
  const routesJsonDest = path.resolve(__dirname, 'dist', 'public', '_routes.json');
  if (fs.existsSync(routesJsonSrc) && !fs.existsSync(routesJsonDest)) {
    fs.copyFileSync(routesJsonSrc, routesJsonDest);
    console.log('✅ _routes.json copied to dist/public');
  }
  
  // Step 4: Copy the functions directory to the output (TypeScript files)
  const functionsSrc = path.resolve(__dirname, 'functions');
  const functionsDest = path.resolve(__dirname, 'dist', 'public', 'functions');
  copyDirectory(functionsSrc, functionsDest);
  
  // Step 4: Validate the build output
  if (validateBuildOutput()) {
    console.log('🎉 Cloudflare Pages build successful!');
    console.log('📂 Build output structure:');
    console.log('   ├── dist/public/ (client assets)');
    console.log('   └── dist/public/functions/ (serverless functions)');
    console.log('');
    console.log('🚀 Ready for deployment!');
  } else {
    console.error('❌ Build validation failed. Some required files are missing.');
    process.exit(1);
  }
  
} catch (error) {
  console.error('❌ Cloudflare Pages build failed:', error.message);
  process.exit(1);
}
