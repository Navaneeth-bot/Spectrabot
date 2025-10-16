# 🎮 MineVuln Explorer

**Minecraft-themed vulnerability scanner with 3D visualization**

> ⚡ "Mine vulnerabilities, not just blocks. Craft secure code, not just tools!" ⚡

## 🌟 Features

### 🎨 Minecraft-Themed Interface
- **Blocky Design**: Authentic Minecraft-style UI with pixel-perfect elements
- **3D Visualization**: Interactive 3D bar charts made of Minecraft blocks
- **Block Textures**: Grass blocks (Low), Sand blocks (Medium), Stone blocks (High), Nether blocks (Critical)
- **Pixelated Animations**: Smooth hover effects and tile animations
- **Sound Effects**: Minecraft-style audio feedback for interactions

### 🔍 Vulnerability Scanning
- **Real-time Scanning**: Live vulnerability detection with comprehensive analysis
- **AI-Powered Analysis**: OpenAI integration for advanced security insights
- **OWASP Top 10**: Complete vulnerability encyclopedia with Minecraft-themed explanations
- **Interactive 3D Charts**: Click and explore vulnerabilities in a 3D Minecraft world

### 🎯 User Experience
- **Dark/Light Mode**: Toggle between day and night themes
- **Mobile Responsive**: Optimized for all device sizes
- **Accessibility**: Screen reader friendly with proper ARIA labels
- **Performance**: Optimized rendering with efficient 3D graphics

## 🚀 Quick Start

### Prerequisites
- Node.js (v14 or higher)
- npm (v6 or higher)
- OpenAI API key (optional, for AI scanning)

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd Spectrabot
   ```

2. **Set up OpenAI API key (optional)**
   ```bash
   export OPENAI_API_KEY='your-api-key-here'
   ```

3. **Start the application**
   ```bash
   ./start.sh
   ```
   
   Or manually:
   ```bash
   # Terminal 1 - Backend
   cd backend
   npm install
   npm start
   
   # Terminal 2 - Frontend
   cd ..
   npm install
   npm start
   ```

4. **Open your browser**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:4000

## 🎮 How to Use

### Basic Scanning
1. Enter a website URL in the input field
2. Click "SCAN" to start vulnerability analysis
3. Watch as vulnerabilities appear as Minecraft blocks in 3D space
4. Click on blocks to see detailed information

### 3D Visualization
- **Mouse Controls**: Click and drag to rotate the 3D scene
- **Zoom**: Scroll to zoom in/out
- **Auto Orbit**: Toggle automatic camera rotation
- **Block Interaction**: Click on blocks to view vulnerability details

### Filters and Controls
- **Legend Panel**: Filter vulnerabilities by severity
- **Priority Chart**: View OWASP Top 10 risk rankings
- **Theme Toggle**: Switch between dark and light modes
- **Labels**: Toggle block count labels on/off

## 🏗️ Architecture

### Frontend (`index.html`)
- **Three.js**: 3D graphics and visualization
- **Tailwind CSS**: Responsive styling
- **Web Audio API**: Sound effects
- **Canvas API**: Procedural Minecraft textures

### Backend (`backend/server.js`)
- **Express.js**: REST API server
- **Cheerio**: HTML parsing and analysis
- **OpenAI API**: AI-powered vulnerability detection
- **Cross-fetch**: HTTP requests with timeout handling

## 🔧 API Endpoints

### Health Check
```http
GET /api/health
```

### Basic Scan
```http
POST /api/scan
Content-Type: application/json

{
  "url": "https://example.com"
}
```

### AI-Powered Scan
```http
POST /api/scan/ai
Content-Type: application/json

{
  "url": "https://example.com"
}
```

## 🎨 Customization

### Adding New Vulnerability Types
1. Update the `VULN_CATALOG` array in `index.html`
2. Add corresponding Minecraft-themed descriptions
3. Update the texture generation functions if needed

### Modifying Block Textures
Edit the texture generation functions:
- `makeGrassTexture()` - Low severity
- `makeSandTexture()` - Medium severity  
- `makeStoneTexture()` - High severity
- `makeNetherTexture()` - Critical severity

### Sound Effects
Modify the `playSound()` function to add new audio effects:
- `scan` - Scanning sound
- `hover` - Hover effects
- `click` - Button clicks
- `block-break` - Error sounds

## 🛡️ Security Features

### Vulnerability Detection
- **Security Headers**: CSP, HSTS, X-Frame-Options, X-Content-Type-Options
- **Cookie Security**: Secure and HttpOnly flags
- **Mixed Content**: HTTP resources on HTTPS pages
- **CSRF Protection**: Form token validation
- **Outdated Libraries**: jQuery, Bootstrap version detection
- **Information Disclosure**: Verbose error output detection

### AI Analysis
- **Content Analysis**: HTML structure and security patterns
- **Header Analysis**: Security header evaluation
- **Pattern Recognition**: Common vulnerability signatures

## 📱 Mobile Support

The interface is fully responsive and optimized for mobile devices:
- Touch-friendly controls for 3D navigation
- Collapsible panels for small screens
- Optimized font sizes and spacing
- Gesture-based interactions

## 🎵 Audio Features

Minecraft-style sound effects using Web Audio API:
- **Scanning**: Multi-tone scanning sound
- **Hover**: Gentle triangle wave
- **Click**: Square wave button sound
- **Error**: Sawtooth wave for failures

## 🔮 Future Enhancements

- [ ] Multi-language support
- [ ] Export vulnerability reports
- [ ] Integration with security tools
- [ ] Real-time monitoring dashboard
- [ ] Custom vulnerability rules
- [ ] Team collaboration features

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- **Minecraft**: Inspiration for the blocky aesthetic
- **Three.js**: 3D graphics library
- **OpenAI**: AI-powered vulnerability analysis
- **OWASP**: Security vulnerability standards

---

**Happy Mining! ⛏️**

*Remember: The best defense is a good offense. Mine those vulnerabilities before they mine you!*