#!/usr/bin/env node
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function testProductionServer() {
  console.log('🚀 Testing production server...');
  
  const serverProcess = spawn('node', ['dist/server/local-server.js'], {
    stdio: 'inherit',
    env: { 
      ...process.env, 
      NODE_ENV: 'production',
      PORT: '5001'
    }
  });
  
  serverProcess.on('error', (err) => {
    console.error('❌ Failed to start production server:', err);
    process.exit(1);
  });
  
  serverProcess.on('exit', (code) => {
    console.log(`🛑 Production server exited with code ${code}`);
  });
  
  // Keep the process alive
  process.on('SIGINT', () => {
    console.log('\n🛑 Stopping production server...');
    serverProcess.kill();
    process.exit(0);
  });
  
  console.log('✅ Production server should be running on port 5001');
  console.log('🌐 Visit http://localhost:5001 to test the application');
  console.log('📋 Press Ctrl+C to stop the server');
}

// Check if built files exist
const requiredFiles = [
  'dist/server/index.js',
  'dist/server/public/index.html',
  'dist/client/index.html'
];

let missingFiles = [];
requiredFiles.forEach(file => {
  if (!fs.existsSync(file)) {
    missingFiles.push(file);
  }
});

if (missingFiles.length > 0) {
  console.error('❌ Missing required files for production:');
  missingFiles.forEach(file => console.error(`   - ${file}`));
  console.error('');
  console.error('🔧 Please run: node build-for-deployment.js');
  process.exit(1);
}

testProductionServer();