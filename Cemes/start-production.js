#!/usr/bin/env node
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// First, build the client if dist/public doesn't have built files
const distPath = join(__dirname, 'dist', 'public');
const indexPath = join(distPath, 'index.html');

console.log('Checking for production build...');

// Check if we have a proper build
let needsBuild = true;
if (fs.existsSync(indexPath)) {
  const content = fs.readFileSync(indexPath, 'utf-8');
  needsBuild = !content.includes('script type="module"') || content.includes('/@vite/');
}

if (needsBuild) {
  console.log('Building client for production...');
  const buildProcess = spawn('npm', ['run', 'build'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, NODE_ENV: 'production' }
  });

  buildProcess.on('close', (code) => {
    if (code !== 0) {
      console.error('Build failed');
      process.exit(1);
    }
    console.log('Build complete, starting server...');
    startServer();
  });
} else {
  console.log('Production build found, starting server...');
  startServer();
}

function startServer() {
  const serverProcess = spawn('node', ['dist/server/index.js'], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' }
  });

  serverProcess.on('error', (err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}