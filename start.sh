#!/usr/bin/env bash
# start.sh — Convenience script to start all services

set -e

echo ""
echo "RAG Studio — Starting all services"
echo "==================================="

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Check Node
if ! command -v node &> /dev/null; then
  echo "ERROR: Node.js not found. Install from https://nodejs.org"
  exit 1
fi

# Check Python
if ! command -v python3 &> /dev/null; then
  echo "ERROR: Python 3 not found."
  exit 1
fi

# Check MongoDB running
if ! mongosh --quiet --eval "db.runCommand({ping:1})" &> /dev/null; then
  echo -e "${YELLOW}WARNING: MongoDB may not be running. Start it manually.${NC}"
fi

# Check Ollama
if ! curl -sf http://localhost:11434/api/tags &> /dev/null; then
  echo -e "${YELLOW}WARNING: Ollama not running. Starting in background...${NC}"
  ollama serve &
  sleep 3
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Start Python service
echo -e "${GREEN}Starting Python RAG service on :8001...${NC}"
cd "$SCRIPT_DIR/python_service"
if [ -d "venv" ]; then
  source venv/bin/activate
fi
python main.py &
PYTHON_PID=$!

sleep 2

# Start Node backend
echo -e "${GREEN}Starting Node.js backend on :5000...${NC}"
cd "$SCRIPT_DIR/backend"
node server.js &
NODE_PID=$!

sleep 1

# Serve frontend
echo -e "${GREEN}Serving frontend on :3000...${NC}"
cd "$SCRIPT_DIR/frontend"
npx serve . -p 3000 -s &
SERVE_PID=$!

echo ""
echo "==================================="
echo -e "${GREEN}All services started:${NC}"
echo "  Frontend:  http://localhost:3000"
echo "  Backend:   http://localhost:5000"
echo "  Python:    http://localhost:8001"
echo ""
echo "Press Ctrl+C to stop all services."
echo ""

# Wait and cleanup on exit
trap "echo 'Stopping...'; kill $PYTHON_PID $NODE_PID $SERVE_PID 2>/dev/null; exit" INT TERM

wait
