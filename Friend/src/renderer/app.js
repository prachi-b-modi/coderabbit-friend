// Global variable for context manager (needed for onclick handlers)
let contextManager = null;
let memoryManager = null;

// Main application entry point
class App {
    constructor() {
        this.chat = null;
        this.init();
    }

    init() {
        // Wait for DOM to be fully loaded
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.start());
        } else {
            this.start();
        }
    }

    start() {
        try {
            // Initialize chat component only
            this.chat = new Chat();

            // Set global references
            contextManager = this.chat.contextManager;
            memoryManager = this.chat.memoryManager;
            window.chat = this.chat; // Expose chat for message actions

            // Add global keyboard shortcuts
            this.setupGlobalShortcuts();
            
            console.log('🚀 Friend App initialized successfully');
        } catch (error) {
            console.error('❌ Error initializing app:', error);
        }
    }

    setupGlobalShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Clear chat with Cmd/Ctrl + K
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                if (this.chat) {
                    this.chat.clearChat();
                }
            }

            // Focus input with Cmd/Ctrl + L
            if ((e.metaKey || e.ctrlKey) && e.key === 'l') {
                e.preventDefault();
                const input = document.getElementById('message-input');
                if (input) {
                    input.focus();
                }
            }

            // Escape to clear input
            if (e.key === 'Escape') {
                const input = document.getElementById('message-input');
                if (input) {
                    input.value = '';
                    this.chat?.updateSendButton();
                    input.blur();
                }
            }
        });

        // Listen for active app name updates
        if (window.electronAPI && window.electronAPI.onActiveApp) {
            window.electronAPI.onActiveApp((name) => {
                const el = document.getElementById('active-app-label');
                if (el) {
                    el.textContent = name ? `Active: ${name}` : '';
                }
            });
        }
    }
}

// Initialize the app
new App();
