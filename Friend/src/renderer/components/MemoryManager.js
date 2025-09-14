class MemoryManager {
    constructor() {
        this.memoryItems = [];
        this.memoryContainer = null;
        this.visible = false;
        this.init();
    }

    async init() {
        try {
            if (window.electronAPI?.memory?.onUpdated) {
                window.electronAPI.memory.onUpdated((items) => {
                    this.memoryItems = items || [];
                    this.render();
                });
            }
            await this.load();
        } catch (_) {}
    }

    setContainer(container) {
        this.memoryContainer = container;
    }

    async load() {
        try {
            const items = await window.electronAPI?.memory?.load();
            this.memoryItems = items || [];
            this.render();
        } catch (e) {}
    }

    async add(text, source) {
        if (!text || !text.trim()) return;
        await window.electronAPI?.memory?.add(text, source);
    }

    async remove(id) {
        await window.electronAPI?.memory?.remove(id);
    }

    async clear() {
        await window.electronAPI?.memory?.clear();
    }

    toggleVisibility() {
        this.visible = !this.visible;
        this.render();
    }

    getMemoryForAPI() {
        if (this.memoryItems.length === 0) return '';
        const lines = this.memoryItems.map(item => `- ${item.text}`);
        return `Memory items:\n${lines.join('\n')}\n\n`;
    }

    render() {
        if (!this.memoryContainer) return;
        if (!this.visible) {
            this.memoryContainer.style.display = 'none';
            return;
        }

        this.memoryContainer.style.display = 'block';
        this.memoryContainer.innerHTML = `
            <div class="memory-header">
                <span class="memory-title">Memory (${this.memoryItems.length})</span>
                <div class="memory-header-buttons">
                    <button class="memory-add-btn" onclick="memoryManager.showAddDialog()">+</button>
                    <button class="memory-clear-all" onclick="memoryManager.clear()">Clear All</button>
                </div>
            </div>
            <div class="memory-items">
                ${this.memoryItems.map(item => this.renderItem(item)).join('')}
            </div>
        `;
    }

    renderItem(item) {
        const txt = this.escapeHtml(item.text);
        return `
            <div class="memory-item" data-id="${item.id}">
                <div class="memory-text" title="${txt}">${txt}</div>
                <button class="memory-remove" onclick="memoryManager.remove('${item.id}')">×</button>
            </div>
        `;
    }

    showAddDialog() {
        // Create custom dialog since prompt() is blocked in Electron
        const dialog = document.createElement('div');
        dialog.className = 'memory-add-dialog';
        dialog.innerHTML = `
            <div class="memory-dialog-overlay">
                <div class="memory-dialog-content">
                    <h3>Add to Memory</h3>
                    <input type="text" id="memory-input" placeholder="Enter text to remember..." />
                    <div class="memory-dialog-buttons">
                        <button id="memory-cancel-btn">Cancel</button>
                        <button id="memory-add-btn">Add</button>
                    </div>
                </div>
            </div>
        `;
        
        // Add styles
        dialog.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 10000;
        `;
        
        const overlay = dialog.querySelector('.memory-dialog-overlay');
        overlay.style.cssText = `
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.5);
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        
        const content = dialog.querySelector('.memory-dialog-content');
        content.style.cssText = `
            background: #2a2a2a;
            border-radius: 8px;
            padding: 20px;
            min-width: 300px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
        `;
        
        const title = content.querySelector('h3');
        title.style.cssText = `
            margin: 0 0 15px 0;
            color: white;
            font-size: 16px;
        `;
        
        const input = content.querySelector('#memory-input');
        input.style.cssText = `
            width: 100%;
            padding: 8px 12px;
            border: 1px solid #555;
            border-radius: 4px;
            background: #1a1a1a;
            color: white;
            font-size: 14px;
            margin-bottom: 15px;
            box-sizing: border-box;
        `;
        
        const buttons = content.querySelector('.memory-dialog-buttons');
        buttons.style.cssText = `
            display: flex;
            gap: 10px;
            justify-content: flex-end;
        `;
        
        const cancelBtn = content.querySelector('#memory-cancel-btn');
        const addBtn = content.querySelector('#memory-add-btn');
        
        [cancelBtn, addBtn].forEach(btn => {
            btn.style.cssText = `
                padding: 8px 16px;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 14px;
            `;
        });
        
        cancelBtn.style.background = '#555';
        cancelBtn.style.color = 'white';
        addBtn.style.background = '#007acc';
        addBtn.style.color = 'white';
        
        document.body.appendChild(dialog);
        input.focus();
        
        // Handle events
        const closeDialog = () => {
            document.body.removeChild(dialog);
        };
        
        cancelBtn.onclick = closeDialog;
        
        addBtn.onclick = () => {
            const text = input.value.trim();
            if (text) {
                this.add(text, 'Manual Entry');
            }
            closeDialog();
        };
        
        input.onkeypress = (e) => {
            if (e.key === 'Enter') {
                addBtn.click();
            } else if (e.key === 'Escape') {
                closeDialog();
            }
        };
        
        overlay.onclick = (e) => {
            if (e.target === overlay) {
                closeDialog();
            }
        };
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}
