#!/bin/bash

# 🔍 Data Integrity Analysis Suite Launcher v2.0
# Quick launcher script for the new analysis suite

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m' # No Color

# Helper functions
print_header() {
    echo ""
    echo -e "${PURPLE}================================================================================================${NC}"
    echo -e "${PURPLE}🔍 Data Integrity Analysis Suite v2.0${NC}"
    echo -e "${PURPLE}================================================================================================${NC}"
    echo ""
}

print_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

check_prerequisites() {
    print_info "Checking prerequisites..."
    
    # Check if Node.js is installed
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed. Please install Node.js first."
        exit 1
    fi
    
    # Check Node.js version
    NODE_VERSION=$(node --version)
    print_success "Node.js version: $NODE_VERSION"
    
    # Check if required files exist
    REQUIRED_FILES=(
        "master-analysis-suite.cjs"
        "new-data-integrity-analyzer.cjs"
        "discrepancy-detector.cjs"
        "real-time-integrity-monitor.cjs"
    )
    
    for file in "${REQUIRED_FILES[@]}"; do
        if [[ ! -f "$file" ]]; then
            print_error "Required file not found: $file"
            exit 1
        fi
    done
    
    print_success "All required files present"
}

show_help() {
    print_header
    echo "Usage: ./run-analysis.sh [COMMAND] [OPTIONS]"
    echo ""
    echo "Available Commands:"
    echo "  comprehensive    Run comprehensive analysis (recommended)"
    echo "  quick           Run quick daily check"
    echo "  monitor         Start continuous monitoring"
    echo "  detect          Run discrepancy detection for today"
    echo "  analyze         Run advanced historical analysis"
    echo "  help            Show this help message"
    echo ""
    echo "Options:"
    echo "  --start-date YYYY-MM-DD    Start date for analysis"
    echo "  --end-date YYYY-MM-DD      End date for analysis"
    echo "  --verbose                  Enable verbose output"
    echo "  --branch BRANCH_NAME       Analyze specific branch"
    echo ""
    echo "Examples:"
    echo "  ./run-analysis.sh comprehensive                    # Full analysis with defaults"
    echo "  ./run-analysis.sh quick                           # Quick daily check"
    echo "  ./run-analysis.sh comprehensive --start-date 2025-07-27 --end-date 2025-08-13"
    echo "  ./run-analysis.sh detect --branch NAIROBI         # Detect issues for specific branch"
    echo "  ./run-analysis.sh monitor                         # Start continuous monitoring"
    echo ""
}

run_comprehensive() {
    print_info "Starting comprehensive data integrity analysis..."
    
    ARGS="--type comprehensive"
    
    # Parse additional arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --start-date)
                ARGS="$ARGS --start-date $2"
                shift 2
                ;;
            --end-date)
                ARGS="$ARGS --end-date $2"
                shift 2
                ;;
            --verbose)
                ARGS="$ARGS --verbose"
                shift
                ;;
            --base-url)
                ARGS="$ARGS --base-url $2"
                shift 2
                ;;
            *)
                print_warning "Unknown option: $1"
                shift
                ;;
        esac
    done
    
    node master-analysis-suite.cjs $ARGS
}

run_quick() {
    print_info "Starting quick analysis..."
    
    ARGS="--type quick"
    
    # Parse additional arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --verbose)
                ARGS="$ARGS --verbose"
                shift
                ;;
            --base-url)
                ARGS="$ARGS --base-url $2"
                shift 2
                ;;
            *)
                print_warning "Unknown option: $1"
                shift
                ;;
        esac
    done
    
    node master-analysis-suite.cjs $ARGS
}

run_monitor() {
    print_info "Starting continuous monitoring..."
    print_warning "Press Ctrl+C to stop monitoring"
    echo ""
    
    # Default to 5-minute intervals
    INTERVAL=300000
    
    # Parse additional arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --interval)
                INTERVAL=$2
                shift 2
                ;;
            *)
                print_warning "Unknown option: $1"
                shift
                ;;
        esac
    done
    
    node real-time-integrity-monitor.cjs $INTERVAL
}

run_detect() {
    print_info "Running discrepancy detection..."
    
    DATE=$(date +%Y-%m-%d)
    BRANCH=""
    
    # Parse additional arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --date)
                DATE=$2
                shift 2
                ;;
            --branch)
                BRANCH=$2
                shift 2
                ;;
            *)
                print_warning "Unknown option: $1"
                shift
                ;;
        esac
    done
    
    if [[ -n "$BRANCH" ]]; then
        node discrepancy-detector.cjs $DATE $BRANCH
    else
        node discrepancy-detector.cjs $DATE
    fi
}

run_analyze() {
    print_info "Running advanced historical analysis..."
    
    START_DATE=$(date -d '17 days ago' +%Y-%m-%d)
    END_DATE=$(date +%Y-%m-%d)
    
    # Parse additional arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --start-date)
                START_DATE=$2
                shift 2
                ;;
            --end-date)
                END_DATE=$2
                shift 2
                ;;
            *)
                print_warning "Unknown option: $1"
                shift
                ;;
        esac
    done
    
    node new-data-integrity-analyzer.cjs $START_DATE $END_DATE
}

cleanup_reports() {
    print_info "Cleaning up old reports..."
    
    # Remove reports older than 30 days
    find . -name "*-report-*.html" -mtime +30 -type f -delete 2>/dev/null || true
    find . -name "*-report-*.json" -mtime +30 -type f -delete 2>/dev/null || true
    find . -name "*.log" -mtime +7 -type f -delete 2>/dev/null || true
    
    print_success "Old reports cleaned up"
}

setup_monitoring_service() {
    print_info "Setting up monitoring as a system service..."
    
    # Create systemd service file
    cat > /tmp/data-integrity-monitor.service << EOF
[Unit]
Description=Data Integrity Monitor
After=network.target

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=$(pwd)
ExecStart=$(which node) $(pwd)/real-time-integrity-monitor.cjs
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

    print_info "Service file created at /tmp/data-integrity-monitor.service"
    print_info "To install, run: sudo cp /tmp/data-integrity-monitor.service /etc/systemd/system/"
    print_info "Then: sudo systemctl enable data-integrity-monitor && sudo systemctl start data-integrity-monitor"
}

# Main execution
if [[ $# -eq 0 ]]; then
    show_help
    exit 0
fi

# Check prerequisites first
check_prerequisites

# Get the command
COMMAND=$1
shift

# Execute based on command
case $COMMAND in
    comprehensive)
        print_header
        run_comprehensive "$@"
        ;;
    quick)
        print_header
        run_quick "$@"
        ;;
    monitor)
        print_header
        run_monitor "$@"
        ;;
    detect)
        print_header
        run_detect "$@"
        ;;
    analyze)
        print_header
        run_analyze "$@"
        ;;
    cleanup)
        print_header
        cleanup_reports
        ;;
    setup-service)
        print_header
        setup_monitoring_service
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        print_error "Unknown command: $COMMAND"
        echo ""
        show_help
        exit 1
        ;;
esac
