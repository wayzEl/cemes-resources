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
