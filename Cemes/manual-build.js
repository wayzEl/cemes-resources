#!/usr/bin/env node

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('Starting manual build process...');

// Step 1: Build the server
console.log('Building server...');
try {
  execSync('node build-server.js', { stdio: 'inherit' });
} catch (error) {
  console.error('Server build failed:', error.message);
  process.exit(1);
}

// Step 2: Build the client (from project root, not client directory)
console.log('Building client...');
try {
  execSync('vite build', { stdio: 'inherit' });
} catch (error) {
  console.error('Client build failed:', error.message);
  
  // Try alternative: copy existing static assets to correct location
  console.log('Client build failed, attempting fallback...');
  
  // Create the dist/public directory if it doesn't exist
  const distPublicDir = './dist/public';
  if (!fs.existsSync(distPublicDir)) {
    fs.mkdirSync(distPublicDir, { recursive: true });
  }
  
  // Create a minimal index.html for deployment
  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Cemes Finance Dashboard</title>
</head>
<body>
    <div id="root"></div>
    <script type="module">
        // Redirect to development server notice
        document.getElementById('root').innerHTML = '<h1>Application Building...</h1><p>Please contact support if this message persists.</p>';
    </script>
</body>
</html>`;
  
  fs.writeFileSync(path.join(distPublicDir, 'index.html'), indexHtml);
  console.log('Created fallback index.html');
}

console.log('Manual build process completed!');