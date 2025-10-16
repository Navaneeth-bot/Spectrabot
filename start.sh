#!/bin/bash

echo "🚀 Starting MineVuln Explorer..."
echo "⛏️  Minecraft-themed vulnerability scanner"
echo ""

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed. Please install npm first."
    exit 1
fi

# Install dependencies for backend
echo "📦 Installing backend dependencies..."
cd backend
npm install

# Check if OpenAI API key is set
if [ -z "$OPENAI_API_KEY" ]; then
    echo "⚠️  OPENAI_API_KEY not set. AI scanning will be disabled."
    echo "   To enable AI scanning, set your OpenAI API key:"
    echo "   export OPENAI_API_KEY='your-api-key-here'"
    echo ""
fi

# Start the backend server
echo "🔧 Starting backend server on port 4000..."
npm start &
BACKEND_PID=$!

# Wait a moment for the server to start
sleep 2

# Start the frontend server
echo "🎮 Starting frontend server on port 3000..."
cd ..
npm start &
FRONTEND_PID=$!

echo ""
echo "✅ MineVuln Explorer is now running!"
echo "🌐 Frontend: http://localhost:3000"
echo "🔧 Backend API: http://localhost:4000"
echo ""
echo "🎯 Features:"
echo "   • Minecraft-themed 3D vulnerability visualization"
echo "   • Real-time vulnerability scanning"
echo "   • AI-powered analysis (if API key is set)"
echo "   • Dark/Light mode toggle"
echo "   • Mobile-responsive design"
echo "   • Interactive 3D block charts"
echo ""
echo "Press Ctrl+C to stop all servers"

# Function to cleanup on exit
cleanup() {
    echo ""
    echo "🛑 Stopping servers..."
    kill $BACKEND_PID 2>/dev/null
    kill $FRONTEND_PID 2>/dev/null
    echo "✅ Servers stopped"
    exit 0
}

# Set trap to cleanup on script exit
trap cleanup SIGINT SIGTERM

# Wait for processes
wait
