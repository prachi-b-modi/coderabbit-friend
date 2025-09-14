const { contextBridge, ipcRenderer } = require('electron');

// Expose APIs to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
    resizeWindow: (width, height) => ipcRenderer.invoke('resize-window', width, height),
    
    // Text capture functionality
    onTextCaptured: (callback) => {
        ipcRenderer.on('text-captured', (event, data) => callback(data));
    },
    
    removeTextCapturedListener: () => {
        ipcRenderer.removeAllListeners('text-captured');
    },

    // Active app updates
    onActiveApp: (callback) => {
        ipcRenderer.on('active-app', (event, name) => callback(name));
    },
    removeActiveAppListener: () => {
        ipcRenderer.removeAllListeners('active-app');
    },

    // Memory API
    memory: {
        load: () => ipcRenderer.invoke('memory-load'),
        add: (text, source) => ipcRenderer.invoke('memory-add', { text, source }),
        remove: (id) => ipcRenderer.invoke('memory-remove', id),
        clear: () => ipcRenderer.invoke('memory-clear'),
        onUpdated: (callback) => ipcRenderer.on('memory-updated', (e, items) => callback(items)),
        removeUpdatedListeners: () => ipcRenderer.removeAllListeners('memory-updated')
    },

    // OCR / Auto Context API
    ocr: {
        getState: () => ipcRenderer.invoke('ocr-get-state'),
        setEnabled: (enabled) => ipcRenderer.invoke('ocr-set-enabled', enabled),
        selectImage: () => ipcRenderer.invoke('ocr-select-image'),
        extract: () => ipcRenderer.invoke('ocr-extract'),
        extractApp: (appName) => ipcRenderer.invoke('ocr-extract-app', appName)
    },

    // App discovery API
    apps: {
        getRunning: () => ipcRenderer.invoke('get-running-apps')
    },

    // AppleScript execution for text insertion
    runAppleScript: (script) => ipcRenderer.invoke('run-applescript', script)
});
