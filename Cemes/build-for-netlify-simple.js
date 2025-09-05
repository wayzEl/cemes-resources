#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🔨 Starting SIMPLIFIED Netlify deployment build...');

function runCommand(command, description) {
  console.log(`📦 ${description}...`);
  try {
    execSync(command, { stdio: 'inherit', cwd: __dirname });
    console.log(`✅ ${description} completed`);
  } catch (error)g {
    console.error(`❌ ${description} failed:`, error.message);
    process.exit(1);
  }
}

// Step 1: Clean previous build
console.log('🧹 Cleaning previous build...');
if (fs.existsSync('dist')) {
  execSync('rm -rf dist', { stdio: 'inherit' });
}

// Step 2: Build TypeScript server
runCommand('node build-server.js', 'Building TypeScript server');

// Step 3: Build Vite client
runCommand('npx vite build', 'Building Vite client');

// Step 4: Create the serverless function
console.log('Creating serverless function...');
const serverDir = path.resolve(__dirname, 'dist', 'server');
const handlerContent = `
import serverless from 'serverless-http';
import app from './index.js';
export const handler = serverless(app);
`;
fs.writeFileSync(path.join(serverDir, 'handler.js'), handlerContent);
console.log('✅ Serverless function created successfully at dist/server/handler.js');

console.log('🎉 Simplified Netlify deployment build successful!');
