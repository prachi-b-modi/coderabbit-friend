class Message {
    static create(messageData) {
        const messageElement = document.createElement('div');
        messageElement.className = `message ${messageData.type}`;
        messageElement.setAttribute('data-id', messageData.id);

        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';
        bubble.textContent = messageData.text;

        const time = document.createElement('div');
        time.className = 'message-time';
        time.textContent = this.formatTime(messageData.timestamp);

        messageElement.appendChild(bubble);
        messageElement.appendChild(time);

        // Add action buttons for bot messages
        if (messageData.type === 'bot' && !messageData.isStreaming && messageData.text && messageData.text.trim()) {
            const actionsDiv = document.createElement('div');
            actionsDiv.className = 'message-actions';
            
            const copyBtn = document.createElement('button');
            copyBtn.className = 'action-btn copy-btn';
            copyBtn.textContent = 'Copy';
            copyBtn.onclick = () => this.copyMessage(messageData.text);
            
            const insertBtn = document.createElement('button');
            insertBtn.className = 'action-btn insert-btn';
            insertBtn.textContent = 'Insert';
            insertBtn.onclick = () => this.insertMessage(messageData.text);
            
            actionsDiv.appendChild(copyBtn);
            actionsDiv.appendChild(insertBtn);
            messageElement.appendChild(actionsDiv);
        }

        return messageElement;
    }

    static async copyMessage(text) {
        try {
            await navigator.clipboard.writeText(text);
            console.log('📋 Message copied to clipboard');
            // TODO: Add visual feedback (toast notification)
        } catch (e) {
            console.error('Failed to copy message:', e);
        }
    }

    static async insertMessage(text) {
        try {
            // Access the global chat instance to use its insert functionality
            if (window.chat && window.chat.insertText) {
                const success = await window.chat.insertText(text);
                if (success) {
                    console.log('📝 Message inserted successfully');
                    // TODO: Add visual feedback
                } else {
                    console.log('❌ Failed to insert message');
                    // Fallback to clipboard
                    await this.copyMessage(text);
                }
            } else {
                // Fallback to clipboard
                await this.copyMessage(text);
            }
        } catch (e) {
            console.error('Failed to insert message:', e);
            // Fallback to clipboard
            await this.copyMessage(text);
        }
    }

    static formatTime(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) {
            return 'Just now';
        } else if (diffMins < 60) {
            return `${diffMins}m ago`;
        } else if (diffHours < 24) {
            return `${diffHours}h ago`;
        } else if (diffDays < 7) {
            return `${diffDays}d ago`;
        } else {
            return date.toLocaleDateString();
        }
    }

    static update(messageId, newText) {
        const messageElement = document.querySelector(`[data-id="${messageId}"]`);
        if (messageElement) {
            const bubble = messageElement.querySelector('.message-bubble');
            if (bubble) {
                bubble.textContent = newText;
            }
        }
    }

    static remove(messageId) {
        const messageElement = document.querySelector(`[data-id="${messageId}"]`);
        if (messageElement) {
            messageElement.remove();
        }
    }

    static addTypingIndicator() {
        const existingIndicator = document.querySelector('.typing-indicator');
        if (existingIndicator) return;

        const messageElement = document.createElement('div');
        messageElement.className = 'message bot typing-indicator';

        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';
        bubble.innerHTML = `
            <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
            </div>
        `;

        messageElement.appendChild(bubble);
        
        const messagesContainer = document.getElementById('messages');
        messagesContainer.appendChild(messageElement);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;

        return messageElement;
    }

    static removeTypingIndicator() {
        const indicator = document.querySelector('.typing-indicator');
        if (indicator) {
            indicator.remove();
        }
    }
}
