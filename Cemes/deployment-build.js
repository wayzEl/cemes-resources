#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🚀 Starting deployment build process...');

function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`✅ Created directory: ${dirPath}`);
  }
}

function copyDirectory(src, dest) {
  if (fs.existsSync(src)) {
    fs.copySync(src, dest);
    console.log(`✅ Copied ${src} to ${dest}`);
  } else {
    console.error(`❌ Source directory ${src} does not exist`);
  }
}

function validateBuildOutput() {
  const requiredPaths = [
    'dist/public/index.html',
    'dist/server/public/index.html', 
    'dist/client/index.html',
    'dist/server/index.js'
  ];
  
  let allValid = true;
  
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
  // Step 1: Ensure dist/public exists (from vite build)
  const distPublicPath = path.resolve(__dirname, 'dist', 'public');
  if (!fs.existsSync(path.resolve(distPublicPath, 'index.html'))) {
    console.error('❌ dist/public/index.html not found. Build may have failed.');
    process.exit(1);
  }

  // Step 2: Create server-expected directory structure
  const serverPublicPath = path.resolve(__dirname, 'dist', 'server', 'public');
  ensureDirectoryExists(serverPublicPath);
  
  // Step 3: Create client directory for backward compatibility
  const clientPath = path.resolve(__dirname, 'dist', 'client');
  ensureDirectoryExists(clientPath);
  
  // Step 4: Copy built files to expected locations
  copyDirectory(distPublicPath, serverPublicPath);
  copyDirectory(distPublicPath, clientPath);
  
  // Step 5: Validate all required files exist
  if (validateBuildOutput()) {
    console.log('✅ Deployment build completed successfully!');
    console.log('📁 Files are ready in all expected locations:');
    console.log('   - dist/public/ (original build output)');
    console.log('   - dist/server/public/ (server static files)');
    console.log('   - dist/client/ (backward compatibility)');
  } else {
    console.error('❌ Build validation failed. Some required files are missing.');
    process.exit(1);
  }
  
} catch (error) {
  console.error('❌ Deployment build failed:', error.message);
  process.exit(1);
}