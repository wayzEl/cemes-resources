#!/usr/bin/env node
import { build } from 'esbuild';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('Building server for deployment with esbuild...');

async function buildServer() {
  try {
    await build({
      entryPoints: ['server/index.ts', 'server/local-server.ts'],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'esm',
      outdir: 'dist/server',
      loader: { '.ts': 'ts' },
      resolveExtensions: ['.ts', '.js'],
      external: ['./node_modules/*'],
    });
    console.log('✅ Server build successful');

    // Also compile the shared directory separately for any other potential use
    console.log('Compiling shared directory...');
    execSync('npx tsc -p tsconfig.shared.json', { stdio: 'inherit' });

  } catch (error) {
    console.error('❌ Server build failed:', error);
    process.exit(1);
  }
}

// Create a tsconfig for the shared directory to be used by other scripts if needed
const tsconfigShared = {
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "outDir": "dist/shared",
    "rootDir": "shared",
  },
  "include": ["shared/**/*.ts"],
};

fs.writeFileSync('tsconfig.shared.json', JSON.stringify(tsconfigShared, null, 2));

buildServer();
