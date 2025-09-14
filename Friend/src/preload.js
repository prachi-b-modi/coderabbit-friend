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
    }
});
