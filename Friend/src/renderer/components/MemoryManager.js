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
                <button class="memory-clear-all" onclick="memoryManager.clear()">Clear All</button>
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

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

