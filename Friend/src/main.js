const { app, BrowserWindow, globalShortcut, ipcMain, clipboard, systemPreferences } = require('electron');
const path = require('path');
const isDev = process.argv.includes('--dev');

class ChatApp {
  constructor() {
    this.mainWindow = null;
    this._promptedAccessibility = false;
    this._activeAppInterval = null;
    this._memoryFile = null;
    this._memory = [];
    this.init();
  }

  init() {
    app.whenReady().then(() => {
      this.createWindow();
      this.registerGlobalShortcuts();
      this.setupIPC();
      this.setupMemoryStorage();
      
      // Check accessibility permissions on startup
      this.checkAccessibilityPermissions();
      
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          this.createWindow();
        }
      });
    });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });

    app.on('will-quit', () => {
      // Unregister all shortcuts
      globalShortcut.unregisterAll();
      if (this._activeAppInterval) clearInterval(this._activeAppInterval);
    });
  }

  setupIPC() {
    // Handle window resize requests from renderer
    ipcMain.handle('resize-window', (event, width, height) => {
      if (this.mainWindow) {
        this.mainWindow.setSize(width, height);
        return { success: true };
      }
      return { success: false };
    });
  }

  // Try to find a usable python3 path across environments
  resolvePythonPath() {
    try {
      const { spawnSync } = require('child_process');
      if (process.env.PYTHON_PATH) return process.env.PYTHON_PATH;

      const which = spawnSync('which', ['python3'], { encoding: 'utf8' });
      if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();

      const candidates = [
        '/usr/bin/python3',
        '/opt/homebrew/bin/python3',
        '/usr/local/bin/python3',
      ];
      for (const c of candidates) {
        const check = spawnSync(c, ['--version'], { encoding: 'utf8' });
        if (check.status === 0) return c;
      }
    } catch (_) {}
    // Fallback to relying on PATH
    return 'python3';
  }

  // Convenience: open macOS Accessibility settings to help user grant permissions
  openAccessibilitySettings() {
    try {
      const { exec } = require('child_process');
      // Try modern System Settings pane (macOS 13+)
      exec('open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"');
    } catch (_) {
      try {
        const { exec } = require('child_process');
        // Fallback: open Security & Privacy pane
        exec('open "/System/Library/PreferencePanes/Security.prefPane"');
      } catch (_) {
        // Ignore
      }
    }
  }

  registerGlobalShortcuts() {
    // Register Option+F to toggle window visibility
    globalShortcut.register('Option+F', () => {
      if (this.mainWindow) {
        if (this.mainWindow.isVisible()) {
          this.mainWindow.hide();
        } else {
          // Move to cursor position before showing
          const { screen } = require('electron');
          const cursorPoint = screen.getCursorScreenPoint();
          this.mainWindow.setPosition(cursorPoint.x + 10, cursorPoint.y + 10);
          this.mainWindow.show();
          this.mainWindow.focus();
        }
      }
    });

    // Register Cmd+Shift+S to capture selected text (as requested)
    globalShortcut.register('CommandOrControl+Shift+S', () => {
      this.captureSelectedText();
    });

    // Keep Option+C as backup
    globalShortcut.register('Option+C', () => {
      this.captureSelectedText();
    });

    // Convenience: Option+A opens Accessibility settings pane
    globalShortcut.register('Option+A', () => {
      this.openAccessibilitySettings();
    });

    // Option+M: Capture selection straight to Memory
    globalShortcut.register('Option+M', () => {
      this.captureSelectedText({ toMemory: true });
    });
  }

  async captureSelectedText(options = {}) {
    if (!this.mainWindow) return;

    try {
      // If Accessibility not granted, guide user and bail early
      if (systemPreferences && typeof systemPreferences.isTrustedAccessibilityClient === 'function') {
        const trusted = systemPreferences.isTrustedAccessibilityClient(false);
        if (!trusted) {
          this.mainWindow.webContents.send('text-captured', {
            text: '🔐 Accessibility permissions missing. Enable “Electron” (dev) or “Friend” in System Settings → Privacy & Security → Accessibility. Press Option+A to open the pane.',
            source: 'Friend System',
            timestamp: Date.now(),
            id: Date.now() + '_no_access'
          });
          // Open pane to assist
          if (!this._promptedAccessibility) {
            this._promptedAccessibility = true;
            if (typeof systemPreferences.isTrustedAccessibilityClient === 'function') {
              systemPreferences.isTrustedAccessibilityClient(true);
            }
            this.openAccessibilitySettings();
          }
          return;
        }
      }

      const { spawn } = require('child_process');
      const pythonPath = this.resolvePythonPath();
      const scriptPath = path.join(__dirname, 'text_capture.py');
      
      console.log('🔍 Attempting to capture selected text...');
      
      // Execute the Python script
      const python = spawn(pythonPath, [scriptPath], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
      
      let output = '';
      let errorOutput = '';
      
      python.stdout.on('data', (data) => {
        output += data.toString();
      });
      
      python.stderr.on('data', (data) => {
        errorOutput += data.toString();
      });
      
      python.on('close', (code) => {
        try {
          if (code === 0 && output.trim()) {
            const result = JSON.parse(output.trim());
            
            if (result.success && result.text && result.text.trim()) {
              const payload = {
                text: result.text.trim(),
                source: result.source || 'External App',
                timestamp: Date.now(),
                id: Date.now()
              };

              if (options.toMemory) {
                this.addMemoryItem(payload.text, payload.source);
              } else {
                // Success! We got selected text for context
                this.mainWindow.webContents.send('text-captured', payload);
              }
              console.log('✅ Text captured successfully from', payload.source + ':', payload.text.substring(0, 50) + '...');
            } else {
              // No text was selected
              console.log('⚠️ No text was selected or accessible');
              this.mainWindow.webContents.send('text-captured', {
                text: '⚠️ No text selected. Please select some text first, then press Option+C.',
                source: 'Friend System',
                timestamp: Date.now(),
                id: Date.now() + '_no_selection'
              });
            }
          } else {
            // Error occurred
            console.error('❌ Python script error:', errorOutput);
            this.mainWindow.webContents.send('text-captured', {
              text: '❌ Error accessing selected text. Make sure you have selected some text and granted accessibility permissions.',
              source: 'Friend System',
              timestamp: Date.now(),
              id: Date.now() + '_error'
            });
          }
        } catch (parseError) {
          console.error('❌ Error parsing Python output:', parseError, 'Output:', output);
          this.mainWindow.webContents.send('text-captured', {
            text: '❌ Error processing captured text. Please try again.',
            source: 'Friend System',
            timestamp: Date.now(),
            id: Date.now() + '_parse_error'
          });
        }
      });
      
      // Set a timeout for the operation
      setTimeout(() => {
        python.kill();
        console.log('⏰ Text capture timeout');
      }, 5000);
      
    } catch (error) {
      console.error('❌ Error in captureSelectedText:', error);
      this.mainWindow.webContents.send('text-captured', {
        text: '❌ Error capturing text. Please try again.',
        source: 'Friend System',
        timestamp: Date.now(),
        id: Date.now() + '_error'
      });
    }
  }

  async checkAccessibilityPermissions() {
    if (!this.mainWindow) return;

    try {
      console.log('🔐 Checking accessibility permissions...');

      // Prefer Electron's native check when available
      let hasPermission = false;
      if (systemPreferences && typeof systemPreferences.isTrustedAccessibilityClient === 'function') {
        hasPermission = systemPreferences.isTrustedAccessibilityClient(false);
      }

      if (!hasPermission) {
        console.log('⚠️ Accessibility permissions not granted');

        // Politely prompt System Settings (does not auto-grant)
        if (systemPreferences && typeof systemPreferences.isTrustedAccessibilityClient === 'function') {
          // Passing true triggers the prompt to open the Accessibility pane on some macOS versions
          systemPreferences.isTrustedAccessibilityClient(true);
        }

        // Show permission request message in UI
        setTimeout(() => {
          this.mainWindow.webContents.send('text-captured', {
            text: '🔐 Accessibility permissions required. Enable “Electron” (dev) or “Friend” in System Settings → Privacy & Security → Accessibility. Then restart Friend. Tip: press Option+A to open the pane.',
            source: 'Friend System',
            timestamp: Date.now(),
            id: Date.now() + '_permission_request'
          });
        }, 1000);

        // Also open the pane as a fallback/assist
        if (!this._promptedAccessibility) {
          this._promptedAccessibility = true;
          this.openAccessibilitySettings();
        }
      } else {
        console.log('✅ Accessibility permissions granted');
        setTimeout(() => {
          this.mainWindow.webContents.send('text-captured', {
            text: '✅ Friend is ready! Press Cmd+Shift+S or Option+C to capture selected text from any app.',
            source: 'Friend System',
            timestamp: Date.now(),
            id: Date.now() + '_ready'
          });
        }, 800);
      }

    } catch (error) {
      console.error('❌ Error checking permissions (native):', error);
      // Fallback to Python permission checker if native path failed
      try {
        const { spawn } = require('child_process');
        const pythonPath = this.resolvePythonPath();
        const scriptPath = path.join(__dirname, 'permission_checker.py');
        const python = spawn(pythonPath, [scriptPath, 'check'], { stdio: ['pipe', 'pipe', 'pipe'] });
        let output = '';
        python.stdout.on('data', (d) => (output += d.toString()));
        python.on('close', () => {
          try {
            const result = JSON.parse((output || '').trim() || '{}');
            const ok = !!result.hasPermission;
            if (!ok) this.openAccessibilitySettings();
          } catch (_) {}
        });
      } catch (_) {}
    }
  }

  getActiveAppName() {
    // Simple fallback - in a real implementation, you might use native APIs
    // to get the actual active application name
    return 'External App';
  }

  createWindow() {
    // Get cursor position
    const { screen } = require('electron');
    const cursorPoint = screen.getCursorScreenPoint();
    
    this.mainWindow = new BrowserWindow({
      width: 800,
      height: 160,
      minWidth: 700,
      minHeight: 160,
      x: cursorPoint.x + 10, // Offset slightly from cursor
      y: cursorPoint.y + 10,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      vibrancy: 'under-window',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'customButtonsOnHover',
      trafficLightPosition: { x: -100, y: -100 },
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        enableRemoteModule: false,
        preload: path.join(__dirname, 'preload.js')
      }
    });

    // Make window draggable
    this.mainWindow.setMovable(true);
    
    // Remove menu bar completely
    this.mainWindow.setMenuBarVisibility(false);
    this.mainWindow.setAutoHideMenuBar(true);
    
    // Show window when ready
    this.mainWindow.once('ready-to-show', () => {
      this.mainWindow.show();
      this.startActiveAppBroadcast();
    });

    this.mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    
    if (isDev) {
      this.mainWindow.webContents.openDevTools();
    }
  }

  // Periodically send the current active app to renderer
  startActiveAppBroadcast() {
    if (!this.mainWindow) return;
    if (this._activeAppInterval) clearInterval(this._activeAppInterval);
    const sendActive = async () => {
      const name = await this.fetchActiveApp();
      try {
        this.mainWindow.webContents.send('active-app', name || '');
      } catch (_) {}
    };
    sendActive();
    this._activeAppInterval = setInterval(sendActive, 2000);
  }

  async fetchActiveApp() {
    try {
      const { spawn } = require('child_process');
      const pythonPath = this.resolvePythonPath();
      const script = `tell application "System Events" to get name of first application process whose frontmost is true`;
      return await new Promise((resolve) => {
        const proc = spawn('osascript', ['-e', script], { stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        proc.stdout.on('data', d => out += d.toString());
        proc.on('close', () => resolve(out.trim()));
      });
    } catch (e) {
      return '';
    }
  }

  // Memory storage setup and helpers
  setupMemoryStorage() {
    try {
      this._memoryFile = path.join(app.getPath('userData'), 'memory.json');
      const fs = require('fs');
      if (fs.existsSync(this._memoryFile)) {
        const raw = fs.readFileSync(this._memoryFile, 'utf8');
        this._memory = JSON.parse(raw || '[]');
      } else {
        this._memory = [];
        fs.writeFileSync(this._memoryFile, '[]', 'utf8');
      }
    } catch (e) {
      this._memory = [];
    }

    // IPC for memory
    ipcMain.handle('memory-load', async () => this._memory);
    ipcMain.handle('memory-add', async (_e, { text, source }) => {
      this.addMemoryItem(text, source);
      return this._memory;
    });
    ipcMain.handle('memory-remove', async (_e, id) => {
      this.removeMemoryItem(id);
      return this._memory;
    });
    ipcMain.handle('memory-clear', async () => {
      this.clearMemory();
      return this._memory;
    });
  }

  persistMemory() {
    if (!this._memoryFile) return;
    try {
      const fs = require('fs');
      fs.writeFileSync(this._memoryFile, JSON.stringify(this._memory, null, 2), 'utf8');
    } catch (_) {}
  }

  addMemoryItem(text, source = 'External App') {
    if (!text || !text.trim()) return;
    const item = { id: Date.now().toString(), text: text.trim(), source, timestamp: Date.now() };
    this._memory.push(item);
    this.persistMemory();
    try { this.mainWindow?.webContents.send('memory-updated', this._memory); } catch (_) {}
  }

  removeMemoryItem(id) {
    const key = id != null ? String(id) : '';
    this._memory = this._memory.filter(it => String(it.id) !== key);
    this.persistMemory();
    try { this.mainWindow?.webContents.send('memory-updated', this._memory); } catch (_) {}
  }

  clearMemory() {
    this._memory = [];
    this.persistMemory();
    try { this.mainWindow?.webContents.send('memory-updated', this._memory); } catch (_) {}
  }
}

new ChatApp();
