#!/bin/bash

echo "🚀 Starting Cemes API Testing..."
echo "📍 Testing Live and Historical APIs on mybranch.cemesportal.com"
echo ""

# Change to the correct directory
cd "/Users/lunani/Downloads/cemes live/Cemes"

# Run the comprehensive API test (using .cjs to avoid ES module issues)
node test-api-endpoints.cjs

echo ""
echo "✅ API Testing completed!"
