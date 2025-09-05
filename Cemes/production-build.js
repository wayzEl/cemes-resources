#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🔨 Building production client...');

try {
  // Run vite build for the client
  execSync('npx vite build', {
    stdio: 'inherit',
    cwd: __dirname
  });
  
  console.log('✅ Client build complete!');
  
  // Check if the build was successful
  const indexPath = path.join(__dirname, 'dist', 'public', 'index.html');
  if (fs.existsSync(indexPath)) {
    const content = fs.readFileSync(indexPath, 'utf-8');
    if (content.includes('script') && !content.includes('Deployment Ready')) {
      console.log('✅ Production build verified - React app ready!');
    } else {
      console.error('❌ Build verification failed - incorrect index.html');
    }
  } else {
    console.error('❌ Build failed - no index.html found');
  }
} catch (error) {
  console.error('❌ Build failed:', error.message);
  process.exit(1);
}