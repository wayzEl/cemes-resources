#!/usr/bin/env node

import { execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';

console.log('Starting comprehensive deployment build...');

// Step 1: Clean previous build
console.log('Cleaning previous build...');
try {
  execSync('rm -rf dist', { stdio: 'inherit' });
} catch (error) {
  // Directory might not exist, that's fine
}

// Step 2: Compile TypeScript for server
console.log('Compiling TypeScript...');
try {
  execSync('tsc -p tsconfig.server.json', { stdio: 'inherit' });
} catch (error) {
  console.error('TypeScript compilation failed:', error.message);
  process.exit(1);
}

// Step 3: Build frontend
console.log('Building frontend...');
try {
  execSync('vite build', { stdio: 'inherit' });
} catch (error) {
  console.error('Frontend build failed:', error.message);
  process.exit(1);
}

// Step 4: Fix import paths for ES modules
console.log('Fixing import paths for ES modules...');

function fixImportsInFile(filePath) {
  if (!existsSync(filePath) || !filePath.endsWith('.js')) {
    return;
  }

  let content = readFileSync(filePath, 'utf-8');
  let modified = false;

  // Fix relative imports to include .js extension
  content = content.replace(/from\s+["']\.\/([^"']+)["']/g, (match, filename) => {
    if (filename.endsWith('.js')) {
      return match;
    }
    modified = true;
    return `from "./${filename}.js"`;
  });

  content = content.replace(/from\s+["']\.\.\/([^"']+)["']/g, (match, filename) => {
    if (filename.endsWith('.js')) {
      return match;
    }
    modified = true;
    return `from "../${filename}.js"`;
  });

  // Fix shared directory imports specifically
  content = content.replace(/from\s+["']\.\.\/shared\/([^"']+)["']/g, (match, filename) => {
    if (filename.endsWith('.js')) {
      return match;
    }
    modified = true;
    return `from "../shared/${filename}.js"`;
  });

  if (modified) {
    writeFileSync(filePath, content);
    console.log(`Fixed imports in ${filePath}`);
  }
}

function fixImportsInDirectory(dir) {
  if (!existsSync(dir)) {
    return;
  }
  
  const items = readdirSync(dir);
  for (const item of items) {
    const itemPath = join(dir, item);
    const stat = statSync(itemPath);
    
    if (stat.isDirectory()) {
      fixImportsInDirectory(itemPath);
    } else if (stat.isFile() && item.endsWith('.js')) {
      fixImportsInFile(itemPath);
    }
  }
}

// Fix imports in dist/server and dist/shared directories
fixImportsInDirectory('dist/server');
fixImportsInDirectory('dist/shared');

// Step 5: Verify critical files exist
console.log('Verifying deployment files...');
const criticalFiles = [
  'dist/server/index.js',
  'dist/server/db.js',
  'dist/server/storage.js',
  'dist/server/routes.js',
  'dist/shared/schema.js',
  'dist/public/index.html'
];

let allFilesExist = true;
for (const file of criticalFiles) {
  if (existsSync(file)) {
    console.log(`✓ ${file} exists`);
  } else {
    console.error(`✗ ${file} missing`);
    allFilesExist = false;
  }
}

if (!allFilesExist) {
  console.error('Critical files missing from build!');
  process.exit(1);
}

console.log('');
console.log('=== DEPLOYMENT BUILD COMPLETED SUCCESSFULLY ===');
console.log('Server entry point: dist/server/index.js');
console.log('Frontend files: dist/public/');
console.log('');
console.log('To test the deployment build:');
console.log('  node dist/server/index.js');
console.log('');
console.log('Ready for deployment! 🚀');