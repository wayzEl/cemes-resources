#!/bin/bash

# CEMES Auto-Update Cron Setup Script
# This script sets up automatic data updates every 15 minutes

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CRON_SCRIPT="$SCRIPT_DIR/auto-update-cron.js"
LOG_FILE="$SCRIPT_DIR/logs/auto-update.log"

echo "🔧 Setting up CEMES auto-update cron job..."

# Create logs directory if it doesn't exist
mkdir -p "$SCRIPT_DIR/logs"

# Make the cron script executable
chmod +x "$CRON_SCRIPT"

# Create a wrapper script that handles logging and environment
WRAPPER_SCRIPT="$SCRIPT_DIR/cron-wrapper.sh"
cat > "$WRAPPER_SCRIPT" << 'EOF'
#!/bin/bash
# CEMES Auto-Update Cron Wrapper

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Set up environment (add Node.js to PATH if needed)
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

# Set timezone
export TZ="Africa/Nairobi"

# Run the update script with logging
echo "=== $(date) ===" >> logs/auto-update.log
node auto-update-cron.js >> logs/auto-update.log 2>&1
echo "" >> logs/auto-update.log
EOF

chmod +x "$WRAPPER_SCRIPT"

# Check if cron job already exists
CRON_EXISTS=$(crontab -l 2>/dev/null | grep -c "auto-update-cron.js\|cron-wrapper.sh")

if [ $CRON_EXISTS -gt 0 ]; then
    echo "⚠️  Cron job already exists. Removing old entry..."
    crontab -l 2>/dev/null | grep -v "auto-update-cron.js\|cron-wrapper.sh" | crontab -
fi

# Add new cron job (every 15 minutes)
echo "📅 Adding cron job to run every 15 minutes..."
(crontab -l 2>/dev/null; echo "*/15 * * * * $WRAPPER_SCRIPT") | crontab -

echo "✅ Cron job setup complete!"
echo ""
echo "📋 Cron job details:"
echo "   • Runs every 15 minutes"
echo "   • Script: $CRON_SCRIPT"
echo "   • Logs: $LOG_FILE"
echo "   • Timezone: Africa/Nairobi (EAT)"
echo ""
echo "🔍 To view current cron jobs:"
echo "   crontab -l"
echo ""
echo "📜 To view logs:"
echo "   tail -f $LOG_FILE"
echo ""
echo "🛑 To remove cron job:"
echo "   crontab -l | grep -v 'cron-wrapper.sh' | crontab -"
echo ""

# Test the script once
echo "🧪 Running initial test..."
cd "$SCRIPT_DIR"
node auto-update-cron.js

echo ""
echo "🎉 Setup complete! The system will now auto-update every 15 minutes."