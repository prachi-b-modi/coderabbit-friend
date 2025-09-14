const { app, BrowserWindow, globalShortcut, ipcMain, clipboard, systemPreferences, dialog } = require('electron');
const path = require('path');
const isDev = process.argv.includes('--dev');
const OCR = require('./ocr');
const fs = require('fs');

// Import GPT-4 Vision OCR (CommonJS)
let visionOCR = null;
try {
  visionOCR = require('./visionOCR.js');
  console.log('✅ GPT-4 Vision OCR module loaded');
} catch (error) {
  console.log('⚠️ GPT-4 Vision OCR module failed to load:', error.message);
}

class ChatApp {
  constructor() {
    this.mainWindow = null;
    this._promptedAccessibility = false;
    this._activeAppInterval = null;
    this._memoryFile = null;
    this._memory = [];
    this._ocr = { enabled: false, imagePath: null };
    this._promptedScreenRecording = false;
    // Removed _lastExternalApp - using manual @app tagging instead
    this.init();
  }

  init() {
    app.whenReady().then(() => {
      this.createWindow();
      this.registerGlobalShortcuts();
      this.setupIPC();
      this.setupMemoryStorage();
      this.setupOCR();
      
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

    // Option+K: Capture first, then show + focus (to avoid stealing focus before capture)
    globalShortcut.register('Option+K', async () => {
      try {
        this.captureSelectedText();
      } finally {
        setTimeout(() => this.ensureWindowVisibleAndFocus(), 300);
      }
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
      
      // Reduced timeout for faster feedback
      const timeout = setTimeout(() => {
        if (!python.killed) {
          python.kill('SIGTERM');
          console.log('⏰ Text capture timeout');
        }
      }, 3000);
      
      // Clear timeout when process completes
      python.on('close', () => {
        clearTimeout(timeout);
      });
      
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
    
    // Debug console disabled by default
    // if (isDev) {
    //   this.mainWindow.webContents.openDevTools();
    // }
  }

  async ensureWindowVisibleAndFocus() {
    try {
      // Create window if missing
      if (!this.mainWindow || this.mainWindow.isDestroyed()) {
        this.createWindow();
      }
      // Position near cursor and show
      const { screen } = require('electron');
      const cursorPoint = screen.getCursorScreenPoint();
      this.mainWindow.setPosition(cursorPoint.x + 10, cursorPoint.y + 10);
      this.mainWindow.show();
      this.mainWindow.focus();

      // Focus the input element inside the renderer
      setTimeout(() => {
        try {
          this.mainWindow.webContents.executeJavaScript(
            'document.getElementById("message-input")?.focus();',
            true
          );
        } catch (_) {}
      }, 50);
    } catch (_) {}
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

      // Note: Removed automatic window rect tracking - now using manual @app tagging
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

  // OCR wiring (uses external CLI via src/ocr.js wrapper)
  setupOCR() {
    // IPC state
    ipcMain.handle('ocr-get-state', async () => this._ocr);
    ipcMain.handle('ocr-set-enabled', async (_e, enabled) => {
      this._ocr.enabled = !!enabled;
      return this._ocr;
    });
    ipcMain.handle('ocr-extract', async () => {
      try {
        const tmpPath = await this.captureFrontAppImage();
        if (!tmpPath) {
          return { text: '', lines: [], items: [], error: 'Capture failed or permission denied' };
        }
        const out = await OCR.runOcrCli(tmpPath);
        const cleaned = OCR.postProcess(out.results, {
          minConfidence: 0.35,
          stripLeadingBullets: true,
          minAlphaNumRatio: 0.2,
          dedupeByIoU: true,
          iouDedupeThreshold: 0.75
        });
        // Keep screenshot file in screenshots folder (no cleanup)
        return cleaned;
      } catch (e) {
        return { text: '', lines: [], items: [], error: String(e?.message || e) };
      }
    });

    // App-specific OCR extraction (with GPT-4 Vision OCR priority)
    ipcMain.handle('ocr-extract-app', async (_e, appName) => {
      try {
        console.log(`🎯 IPC: ocr-extract-app called with appName: "${appName}"`);
        const tmpPath = await this.captureAppImage(appName);
        if (!tmpPath) {
          console.log(`❌ IPC: Failed to capture ${appName} window`);
          return { text: '', lines: [], items: [], error: `Failed to capture ${appName} window` };
        }
        console.log(`✅ IPC: Successfully captured ${appName}, running OCR...`);
        
        // Try GPT-4 Vision OCR first if available
        if (visionOCR && visionOCR.isAvailable()) {
          console.log(`🔍 Using GPT-4 Vision OCR for ${appName}`);
          const visionResult = await visionOCR.performAppOCR(tmpPath, appName);
          if (visionResult.success && visionResult.text) {
            console.log(`✅ GPT-4 Vision OCR completed for ${appName}, found ${visionResult.text.length} characters`);
            // Convert to traditional OCR format for compatibility
            return {
              text: visionResult.text,
              summary: visionResult.summary,
              context: visionResult.context,
              source: visionResult.source,
              lines: visionResult.text.split('\n').map(line => ({ text: line })),
              items: []
            };
          } else {
            console.log(`⚠️ GPT-4 Vision OCR failed for ${appName}, falling back to traditional OCR:`, visionResult.error);
          }
        }
        
        // Fallback to traditional OCR
        console.log(`🔍 Using traditional OCR for ${appName}`);
        const out = await OCR.runOcrCli(tmpPath);
        const cleaned = OCR.postProcess(out.results, {
          minConfidence: 0.35,
          stripLeadingBullets: true,
          minAlphaNumRatio: 0.2,
          dedupeByIoU: true,
          iouDedupeThreshold: 0.75
        });
        // Keep screenshot file in screenshots folder (no cleanup)
        console.log(`✅ Traditional OCR completed for ${appName}, found ${cleaned.text ? cleaned.text.length : 0} characters`);
        return cleaned;
      } catch (e) {
        console.error(`❌ IPC: Error in ocr-extract-app for ${appName}:`, e);
        return { text: '', lines: [], items: [], error: String(e?.message || e) };
      }
    });

    // Get running apps for autocomplete
    ipcMain.handle('get-running-apps', async () => {
      try {
        return await this.getRunningApps();
      } catch (e) {
        return [];
      }
    });

    // AppleScript execution for text insertion
    ipcMain.handle('run-applescript', async (_e, script) => {
      try {
        const { spawn } = require('child_process');
        const proc = spawn('osascript', ['-e', script], { stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        proc.stdout.on('data', d => (out += d.toString()));
        proc.stderr.on('data', d => (err += d.toString()));
        
        const exitCode = await new Promise((resolve) => proc.on('close', resolve));
        
        if (exitCode !== 0) {
          console.error('AppleScript error:', err);
          return { success: false, error: err };
        }
        
        return { success: true, output: out.trim() };
      } catch (e) {
        console.error('Error running AppleScript:', e);
        return { success: false, error: String(e.message || e) };
      }
    });

    // GPT-4 Vision OCR handlers
    ipcMain.handle('vision-ocr-available', async () => {
      return visionOCR ? visionOCR.isAvailable() : false;
    });

    ipcMain.handle('vision-ocr-capabilities', async () => {
      return visionOCR ? visionOCR.getCapabilities() : { available: false };
    });

    ipcMain.handle('vision-ocr-extract', async (_e, imagePath, options = {}) => {
      if (!visionOCR) {
        return { success: false, error: 'GPT-4 Vision OCR not available' };
      }
      return await visionOCR.performOCR(imagePath, options);
    });

    ipcMain.handle('vision-ocr-extract-app', async (_e, appName, options = {}) => {
      if (!visionOCR) {
        return { success: false, error: 'GPT-4 Vision OCR not available' };
      }
      try {
        const imagePath = await this.captureAppImage(appName);
        if (!imagePath) {
          return { success: false, error: `Failed to capture ${appName} window` };
        }
        return await visionOCR.performAppOCR(imagePath, appName);
      } catch (e) {
        return { success: false, error: String(e.message || e) };
      }
    });

    ipcMain.handle('vision-ocr-extract-current', async (_e, options = {}) => {
      if (!visionOCR) {
        return { success: false, error: 'GPT-4 Vision OCR not available' };
      }
      try {
        const imagePath = await this.captureFrontAppImage();
        if (!imagePath) {
          return { success: false, error: 'Failed to capture current window' };
        }
        return await visionOCR.performOCR(imagePath, options);
      } catch (e) {
        return { success: false, error: String(e.message || e) };
      }
    });
  }

  async captureFrontAppImage() {
    try {
      const rect = await this.getFrontWindowRectPreferExternal();
      
      // Create screenshots directory in the project folder
      const screenshotsDir = path.join(__dirname, '..', 'screenshots');
      if (!fs.existsSync(screenshotsDir)) {
        fs.mkdirSync(screenshotsDir, { recursive: true });
      }
      
      // Create filename with timestamp for general OCR captures
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `auto_context_${timestamp}.png`;
      const imagePath = path.join(screenshotsDir, fileName);
      
      const { spawn } = require('child_process');
      let args;
      if (rect && rect.w > 0 && rect.h > 0) {
        const x = Math.max(0, Math.round(rect.x));
        const y = Math.max(0, Math.round(rect.y));
        const w = Math.max(1, Math.round(rect.w));
        const h = Math.max(1, Math.round(rect.h));
        args = ['-x', '-R', `${x},${y},${w},${h}`, imagePath];
      } else {
        // fallback: full screen
        args = ['-x', imagePath];
      }
      const proc = spawn('screencapture', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      proc.stderr.on('data', d => (err += d.toString()));
      const ok = await new Promise((resolve) => proc.on('close', (code) => resolve(code === 0)));
      if (!ok) {
        // Likely Screen Recording permission missing — prompt user and open settings
        this.promptScreenRecordingPermissions();
        return null;
      }
      return imagePath;
    } catch (e) {
      return null;
    }
  }

  promptScreenRecordingPermissions() {
    try {
      if (!this._promptedScreenRecording) {
        this._promptedScreenRecording = true;
        this.openScreenRecordingSettings();
      }
      // Show an explicit message box (separate from context UI) so failure isn't silent
      if (this.mainWindow) {
        dialog.showMessageBox(this.mainWindow, {
          type: 'info',
          buttons: ['Open Settings', 'OK'],
          defaultId: 0,
          cancelId: 1,
          title: 'Screen Recording Permission Required',
          message: 'Friend needs Screen Recording permission to capture the current app window for Auto Context (OCR).',
          detail: 'Go to System Settings → Privacy & Security → Screen Recording and enable Electron/Friend, then try again.'
        }).then((res) => {
          if (res.response === 0) this.openScreenRecordingSettings();
        }).catch(() => {});
      }
    } catch (_) {}
  }

  openScreenRecordingSettings() {
    try {
      const { exec } = require('child_process');
      exec('open "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"');
    } catch (_) {}
  }

  async getFrontWindowRect() {
    try {
      const script = `
      tell application "System Events"
        set frontApp to first application process whose frontmost is true
        tell frontApp
          try
            set p to position of window 1
            set s to size of window 1
            set x to item 1 of p
            set y to item 2 of p
            set w to item 1 of s
            set h to item 2 of s
            return x & "," & y & "," & w & "," & h
          on error
            return ""
          end try
        end tell
      end tell`;
      const { spawn } = require('child_process');
      const proc = spawn('osascript', ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      proc.stdout.on('data', d => (out += d.toString()));
      const done = await new Promise((resolve) => proc.on('close', () => resolve(true)));
      if (!done || !out.trim()) return null;
      const parts = out.trim().split(',').map(s => parseFloat(s.trim()));
      if (parts.length !== 4 || parts.some(v => !isFinite(v))) return null;
      return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
    } catch (e) {
      return null;
    }
  }

  async getWindowRectForApp(appName) {
    if (!appName) return null;
    try {
      console.log(`🔍 Getting window rect for app: "${appName}"`);
      const escaped = appName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const script = `
      tell application "System Events"
        if exists application process "${escaped}" then
          tell application process "${escaped}"
            try
              if exists window 1 then
                set p to position of window 1
                set s to size of window 1
                set x to item 1 of p
                set y to item 2 of p
                set w to item 1 of s
                set h to item 2 of s
                -- Convert to strings and ensure clean output without formatting
                return (x as string) & "," & (y as string) & "," & (w as string) & "," & (h as string)
              else
                return ""
              end if
            on error
              return ""
            end try
          end tell
        else
          return ""
        end if
      end tell`;
      const { spawn } = require('child_process');
      const proc = spawn('osascript', ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => (out += d.toString()));
      proc.stderr.on('data', d => (err += d.toString()));
      const done = await new Promise((resolve) => proc.on('close', (code) => {
        console.log(`🔍 AppleScript for ${appName} exited with code: ${code}`);
        if (err) console.log(`🔍 AppleScript stderr: ${err}`);
        resolve(true);
      }));
      
      console.log(`🔍 AppleScript output for ${appName}: "${out.trim()}"`);
      
      if (!done || !out.trim()) {
        console.log(`❌ No output from AppleScript for ${appName}`);
        return null;
      }
      
      // Clean up the output - remove extra commas and parse numbers
      const cleanOutput = out.trim()
        .replace(/,\s*,/g, ',') // Remove double commas
        .replace(/,\s*$/, '')   // Remove trailing comma
        .replace(/^\s*,/, '');  // Remove leading comma
      
      console.log(`🔍 Cleaned AppleScript output: "${cleanOutput}"`);
      
      const parts = cleanOutput.split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0)
        .map(s => parseFloat(s))
        .filter(v => isFinite(v));
      
      console.log(`🔍 Parsed parts: [${parts.join(', ')}]`);
      
      if (parts.length !== 4) {
        console.log(`❌ Expected 4 coordinates, got ${parts.length} for ${appName}: ${cleanOutput}`);
        return null;
      }
      
      console.log(`✅ Window rect for ${appName}: x=${parts[0]}, y=${parts[1]}, w=${parts[2]}, h=${parts[3]}`);
      return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
    } catch (e) {
      console.error(`❌ Error getting window rect for ${appName}:`, e);
      return null;
    }
  }

  isOurAppName(name) {
    const n = String(name || '').toLowerCase();
    return n === 'electron' || n === 'friend';
  }

  async getFrontWindowRectPreferExternal() {
    // Simplified: just capture current front window
    // App-specific capture is now handled via manual @app tagging
    return await this.getFrontWindowRect();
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

  // Get list of running apps for autocomplete
  async getRunningApps() {
    try {
      const script = `
      tell application "System Events"
        set appList to {}
        set appProcesses to every application process whose visible is true
        repeat with appProcess in appProcesses
          set appName to name of appProcess
          -- Skip Friend/Electron to avoid confusion
          if appName is not "Friend" and appName is not "Electron" then
            set end of appList to appName
          end if
        end repeat
        return appList
      end tell`;
      
      const { spawn } = require('child_process');
      const proc = spawn('osascript', ['-e', script], { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => (out += d.toString()));
      proc.stderr.on('data', d => (err += d.toString()));
      await new Promise((resolve) => proc.on('close', (code) => {
        if (code !== 0 && err) console.log(`📱 App discovery error: ${err}`);
        resolve(true);
      }));
      
      if (!out.trim()) {
        return [];
      }
      
      // Parse AppleScript list output (comma-separated)
      const appNames = out.trim().split(', ').map(name => name.trim()).filter(Boolean);
      
      // Create app tags with friendly names
      const appTags = appNames.map(name => ({
        name: name,
        tag: this.createAppTag(name),
        displayName: `@${this.createAppTag(name)} (${name})`
      }));
      
      return appTags;
    } catch (e) {
      console.error('❌ Error getting running apps:', e);
      return [];
    }
  }

  // Create a friendly tag name from app name
  createAppTag(appName) {
    const tagMap = {
      'Messages': 'messages',
      'Cursor': 'cursor',
      'iTerm2': 'iterm',
      'iTerm': 'iterm',
      'Terminal': 'terminal',
      'Safari': 'safari',
      'Google Chrome': 'chrome',
      'Firefox': 'firefox',
      'Visual Studio Code': 'code',
      'VS Code': 'code',
      'Figma': 'figma',
      'Slack': 'slack',
      'Discord': 'discord',
      'Finder': 'finder',
      'Notes': 'notes',
      'TextEdit': 'textedit',
      'Mail': 'mail',
      'Calendar': 'calendar',
      'Spotify': 'spotify',
      'Notion': 'notion',
      'Zoom': 'zoom',
      'Adobe Photoshop': 'photoshop',
      'Adobe Illustrator': 'illustrator',
      'Xcode': 'xcode',
      'GitHub Desktop': 'github',
      'Docker Desktop': 'docker',
      'Postman': 'postman'
    };
    
    return tagMap[appName] || appName.toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');
  }

  // Capture screenshot of a specific app
  async captureAppImage(appName) {
    try {
      console.log(`🔍 Attempting to capture app: "${appName}"`);
      const rect = await this.getWindowRectForApp(appName);
      console.log(`🔍 Window rect for ${appName}:`, rect);
      
      if (!rect || rect.w <= 0 || rect.h <= 0) {
        console.log(`❌ No valid window found for app: ${appName}`);
        return null;
      }
      
      // Create screenshots directory in the project folder
      const screenshotsDir = path.join(__dirname, '..', 'screenshots');
      if (!fs.existsSync(screenshotsDir)) {
        fs.mkdirSync(screenshotsDir, { recursive: true });
      }
      
      // Create filename with timestamp and app name
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `${appName.replace(/[^a-zA-Z0-9]/g, '_')}_${timestamp}.png`;
      const imagePath = path.join(screenshotsDir, fileName);
      
      const { spawn } = require('child_process');
      
      const x = Math.max(0, Math.round(rect.x));
      const y = Math.max(0, Math.round(rect.y));
      const w = Math.max(1, Math.round(rect.w));
      const h = Math.max(1, Math.round(rect.h));
      
      console.log(`📸 Capturing screen region: ${x},${y},${w},${h} -> ${imagePath}`);
      const args = ['-x', '-R', `${x},${y},${w},${h}`, imagePath];
      const proc = spawn('screencapture', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      proc.stderr.on('data', d => (err += d.toString()));
      const ok = await new Promise((resolve) => proc.on('close', (code) => resolve(code === 0)));
      
      if (!ok) {
        console.log(`❌ Screencapture failed with error: ${err}`);
        this.promptScreenRecordingPermissions();
        return null;
      }
      
      console.log(`✅ Successfully captured ${appName} to ${imagePath}`);
      return imagePath;
    } catch (e) {
      console.error(`❌ Error capturing ${appName}:`, e);
      return null;
    }
  }
}

new ChatApp();
