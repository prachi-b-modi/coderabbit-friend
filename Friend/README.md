# Friend - macOS Text Capture Electron App

A powerful Electron application that captures selected text from any macOS application using native Accessibility APIs and sends it directly to your AI chat interface.

## 🚀 Features

- **Global Text Capture**: Press `Cmd+Shift+S` or `Option+C` to capture selected text from ANY macOS application
- **Pure Accessibility API**: Uses macOS native APIs - NO clipboard manipulation required
- **Cross-Application Support**: Works in Safari, Chrome, TextEdit, VS Code, Notes, and more
- **Always On Top**: Stays visible while you work in other applications
- **Smart Context Management**: Captured text appears as context chips with individual remove buttons
- **Permission Management**: Automatic accessibility permission checking and user guidance
- **Global Shortcuts**: `Option+F` to show/hide, `Cmd+Shift+S` to capture text

## 🛠 Technical Implementation

### Core Components

1. **main.js** - Electron main process with global shortcuts and IPC
2. **text_capture.py** - Python script using AppleScript + Accessibility APIs
3. **permission_checker.py** - Accessibility permission validation
4. **ContextManager.js** - React component for context display and management

### How It Works

1. **Global Shortcut Registration**: Uses Electron's `globalShortcut` module
2. **Accessibility API Access**: Python script queries focused UI elements via AppleScript
3. **Multi-Strategy Text Capture**:
   - Direct `AXSelectedText` attribute access
   - App-specific element traversal (Safari, Chrome, TextEdit, etc.)
   - Fallback to focused UI element inspection
4. **IPC Communication**: JSON-based communication between Python and Electron
5. **Context Integration**: Captured text becomes AI conversation context

## 📋 Prerequisites

- macOS (tested on macOS 13+)
- Node.js and npm
- Python 3 (system default)
- Electron

## 🔧 Installation & Setup

### 1. Install Dependencies

```bash
cd Friend
npm install
```

### 2. Make Scripts Executable

```bash
chmod +x src/text_capture.py
chmod +x src/permission_checker.py
```

### 3. Grant Accessibility Permissions

**CRITICAL**: The app requires accessibility permissions to read selected text from other applications.

1. Run the app: `npm start`
2. When prompted, go to **System Settings** (or System Preferences)
3. Navigate to **Privacy & Security** → **Accessibility**
4. Click the lock icon and enter your password
5. Find **"Friend"** or **"Electron"** in the list
6. Check the box to enable permissions
7. Restart the Friend app

### 4. Test the Setup

```bash
# Check permissions
python3 src/permission_checker.py

# Test text capture
python3 src/text_capture.py
```

## 🎮 Usage

### Running the App

```bash
# Development mode
npm start

# Build executable
npm run build
```

### Global Shortcuts

- **`Option+F`**: Show/hide Friend window
- **`Cmd+Shift+S`**: Capture selected text (primary shortcut)
- **`Option+C`**: Capture selected text (backup shortcut)

### Workflow

1. **Launch Friend**: App appears as always-on-top window
2. **Select text**: Highlight text in any application (Safari, Chrome, TextEdit, etc.)
3. **Capture**: Press `Cmd+Shift+S`
4. **Context appears**: Text shows as a chip above the input box
5. **Chat with context**: AI uses captured text as conversation context

## 🔍 Troubleshooting

### Permission Issues

If you see "No text was selected or captured":

1. **Check accessibility permissions**:
   ```bash
   python3 src/permission_checker.py
   ```

2. **Grant permissions manually**:
   - System Settings → Privacy & Security → Accessibility
   - Add Friend/Electron and enable

3. **Restart the app** after granting permissions

### Text Capture Not Working

1. **Verify text is actually selected** (highlighted)
2. **Try different applications** (some apps have better accessibility support)
3. **Check console output** for error messages
4. **Test with simple apps first** (TextEdit, Notes)

### Supported Applications

✅ **Excellent Support**:
- TextEdit
- Notes
- Safari
- Chrome
- VS Code
- Terminal

⚠️ **Limited Support**:
- Some proprietary apps
- Apps with custom text rendering

## 🏗 Building for Distribution

### Create Executable

```bash
npm run build
```

This creates:
- `dist/mac-arm64/Friend.app` - Standalone application
- `dist/Friend-1.0.0-arm64.dmg` - DMG installer
- `dist/Friend-1.0.0-arm64-mac.zip` - ZIP package

### Installation from Build

1. Double-click `Friend-1.0.0-arm64.dmg`
2. Drag Friend.app to Applications
3. Launch and grant accessibility permissions

## 🧪 Development & Testing

### Test Text Capture Directly

```bash
# Test permission checking
python3 src/permission_checker.py check

# Test text capture (select some text first)
python3 src/text_capture.py
```

### Debug Mode

```bash
npm start -- --dev
```

This opens Developer Tools for debugging.

### Console Output

The app provides detailed logging:
- `🔍 Attempting to capture selected text...`
- `✅ Text captured successfully from [App]: [text preview]`
- `⚠️ No text was selected or accessible`
- `🔐 Checking accessibility permissions...`

## 📁 Project Structure

```
Friend/
├── src/
│   ├── main.js                 # Electron main process
│   ├── preload.js             # Preload script
│   ├── text_capture.py        # Text capture via Accessibility APIs
│   ├── permission_checker.py  # Permission validation
│   └── renderer/
│       ├── index.html         # Main UI
│       ├── app.js            # React app
│       ├── components/
│       │   ├── Chat.js       # Chat interface
│       │   ├── ContextManager.js # Context display
│       │   └── Message.js    # Message component
│       └── styles/
│           └── main.css      # Styling
├── package.json              # Dependencies & scripts
└── README.md                # This file
```

## 🔒 Privacy & Security

- **No data collection**: All processing happens locally
- **No clipboard interference**: Uses direct Accessibility APIs
- **Minimal permissions**: Only requires accessibility access
- **Open source**: Full code transparency

## 🚀 Hackathon Ready

This implementation is designed for hackathon environments:

- **Quick setup**: `npm install && npm start`
- **Reliable text capture**: Works across major macOS applications
- **No external dependencies**: Uses system Python and AppleScript
- **Error handling**: Comprehensive error messages and fallbacks
- **Documentation**: Complete setup and troubleshooting guide

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Test thoroughly on different macOS applications
4. Submit a pull request

## 📄 License

MIT License - feel free to use in your hackathon projects!

---

**Built for hackathons with ❤️ - Reliable macOS text capture without the clipboard hassle!**
