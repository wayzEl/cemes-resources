
import { execSync } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🔨 Starting Netlify deployment build with enhanced logging...');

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

// Run the existing build script
runCommand('node build-for-deployment.js', 'Running standard deployment build');

// Create the serverless function inside the server directory with enhanced logging
console.log('Creating serverless function with enhanced logging...');
const serverDir = path.resolve(__dirname, 'dist', 'server');

const handlerContent = `
import serverless from 'serverless-http';
import app from './index.js';

const serverlessHandler = serverless(app);

export const handler = async (event, context) => {
  console.log('--- NETLIFY FUNCTION INVOCATION ---');
  console.log('EVENT: ', JSON.stringify(event, null, 2));
  console.log('CONTEXT: ', JSON.stringify(context, null, 2));
  
  // Log key request details
  console.log('Request Path:', event.path);
  console.log('Request Method:', event.httpMethod);
  console.log('Request Body:', event.body);
  console.log('--- END INVOCATION DETAILS ---');

  try {
    const result = await serverlessHandler(event, context);
    console.log('--- HANDLER RESULT ---');
    console.log('Status Code:', result.statusCode);
    console.log('--- END HANDLER RESULT ---');
    return result;
  } catch (error) {
    console.error('--- HANDLER ERROR ---');
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    console.error('--- END HANDLER ERROR ---');
    return {
      statusCode: 500,
      body: JSON.stringify({ message: 'An internal server error occurred.' })
    };
  }
};
`;

fs.writeFileSync(path.join(serverDir, 'handler.js'), handlerContent);
console.log('✅ Serverless function with enhanced logging created successfully at dist/server/handler.js');

console.log('🎉 Netlify deployment build successful!');
