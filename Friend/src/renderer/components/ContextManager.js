class ContextManager {
    constructor() {
        this.contextItems = [];
        this.contextContainer = null;
        this.onContextChangeCallback = null;
        this.init();
    }

    init() {
        // Listen for text capture events from main process
        if (window.electronAPI && window.electronAPI.onTextCaptured) {
            window.electronAPI.onTextCaptured((data) => {
                // Ignore internal system notices if user doesn't want them
                if (data && data.source === 'Friend System') return;
                this.addContextItem(data);
            });
        }

        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            const dropdown = document.getElementById('context-dropdown');
            const indicator = document.querySelector('.context-indicator');
            
            if (dropdown && dropdown.classList.contains('visible')) {
                if (!indicator?.contains(e.target) && !dropdown.contains(e.target)) {
                    dropdown.classList.remove('visible');
                }
            }
        });
    }

    setContextContainer(container) {
        this.contextContainer = container;
    }

    setOnContextChangeCallback(callback) {
        this.onContextChangeCallback = callback;
    }

    addContextItem(data) {
        // Avoid duplicates
        const isDuplicate = this.contextItems.some(item => 
            item.text === data.text && item.source === data.source
        );
        
        if (!isDuplicate) {
            this.contextItems.push(data);
            this.renderContextItems();
            this.notifyContextChange();
        }
    }

    removeContextItem(id) {
        const targetId = id != null ? id.toString() : '';
        this.contextItems = this.contextItems.filter(item => (item?.id + '') !== targetId);
        this.renderContextItems();
        this.notifyContextChange();
    }

    clearAllContext() {
        this.contextItems = [];
        this.renderContextItems();
        this.notifyContextChange();
    }

    getContextItems() {
        return this.contextItems;
    }

    getContextForAPI() {
        if (this.contextItems.length === 0) return '';
        
        const contextText = this.contextItems.map(item => 
            `From ${item.source}: "${item.text}"`
        ).join('\n\n');
        
        return `Context information:\n${contextText}\n\n`;
    }

    notifyContextChange() {
        if (this.onContextChangeCallback) {
            this.onContextChangeCallback(this.contextItems);
        }
    }

    renderContextItems() {
        if (!this.contextContainer) return;

        if (this.contextItems.length === 0) {
            this.contextContainer.style.display = 'none';
            return;
        }

        this.contextContainer.style.display = 'block';
        this.contextContainer.style.position = 'relative';
        
        // Render minimal context indicator pill
        this.contextContainer.innerHTML = `
            <div class="context-indicator" onclick="contextManager.toggleDropdown()">
                <div class="context-indicator-dot"></div>
                <span class="context-indicator-text">Context</span>
                <span class="context-indicator-count">${this.contextItems.length}</span>
            </div>
            <div class="context-dropdown" id="context-dropdown">
                <div class="context-dropdown-header">
                    <span class="context-dropdown-title">Context (${this.contextItems.length})</span>
                    <button class="context-clear-all" onclick="contextManager.clearAllContext()">
                        Clear All
                    </button>
                </div>
                <div class="context-items">
                    ${this.contextItems.map(item => this.renderContextItem(item)).join('')}
                </div>
            </div>
        `;
    }

    renderContextItem(item) {
        const truncatedText = item.text.length > 100 
            ? item.text.substring(0, 100) + '...' 
            : item.text;
        
        const timeAgo = this.getTimeAgo(item.timestamp);
        
        return `
            <div class="context-item" data-id="${item.id}">
                <div class="context-item-header">
                    <span class="context-source">${item.source}</span>
                    <span class="context-time">${timeAgo}</span>
                    <button class="context-remove" onclick="contextManager.removeContextItem('${item.id}')">
                        ×
                    </button>
                </div>
                <div class="context-text">${this.escapeHtml(truncatedText)}</div>
            </div>
        `;
    }

    getTimeAgo(timestamp) {
        const now = Date.now();
        const diff = now - timestamp;
        const minutes = Math.floor(diff / 60000);
        
        if (minutes < 1) return 'just now';
        if (minutes === 1) return '1 min ago';
        if (minutes < 60) return `${minutes} mins ago`;
        
        const hours = Math.floor(minutes / 60);
        if (hours === 1) return '1 hour ago';
        if (hours < 24) return `${hours} hours ago`;
        
        return 'yesterday';
    }

    toggleDropdown() {
        const dropdown = document.getElementById('context-dropdown');
        if (dropdown) {
            dropdown.classList.toggle('visible');
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}
