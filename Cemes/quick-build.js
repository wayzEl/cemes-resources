#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🔨 Quick production build starting...');

try {
  // First, ensure dist/public directory exists
  const distPublicPath = path.join(__dirname, 'dist', 'public');
  if (!fs.existsSync(distPublicPath)) {
    fs.mkdirSync(distPublicPath, { recursive: true });
  }

  // Clean the dist/public directory
  if (fs.existsSync(path.join(distPublicPath, 'index.html'))) {
    fs.rmSync(path.join(distPublicPath, 'index.html'));
  }

  // Run TypeScript compilation first
  console.log('📦 Compiling TypeScript...');
  execSync('npx tsc', {
    stdio: 'inherit',
    cwd: __dirname
  });

  // Now run Vite build
  console.log('🚀 Building client with Vite...');
  execSync('npx vite build --outDir dist/public', {
    stdio: 'inherit',
    cwd: __dirname,
    env: { ...process.env, NODE_ENV: 'production' }
  });

  console.log('✅ Build complete!');
  
  // Verify the build
  const indexPath = path.join(distPublicPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    const content = fs.readFileSync(indexPath, 'utf-8');
    if (content.includes('type="module"') && !content.includes('Deployment Ready')) {
      console.log('✅ React app built successfully!');
      console.log('📂 Production files are in dist/public/');
    } else {
      console.error('⚠️  Build completed but verification shows potential issues');
    }
  }
} catch (error) {
  console.error('❌ Build failed:', error.message);
  process.exit(1);
}