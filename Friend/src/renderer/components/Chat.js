class Chat {
    constructor() {
        this.messages = this.loadMessages();
        this.messagesContainer = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendBtn = document.getElementById('send-btn');
        this.memoryBtn = document.getElementById('memory-btn');
        this.inputWrapper = document.querySelector('.input-wrapper');
        
        // App autocomplete state
        this.autocompleteVisible = false;
        this.availableApps = [];
        this.filteredApps = [];
        this.selectedAppIndex = 0;
        this.autocompleteStartPos = 0;
        
        // Text insertion tracking
        this.lastActiveTextElement = null;
        this.lastActiveApp = null;
        
        // Separate tracking for external app context (for Insert feature)
        this.insertTargetApp = null;
        
        // Conversation ID for maintaining chat history
        this.conversationId = this.loadConversationId();
        
        // Inkeep API configuration
        this.inkeepConfig = {
            baseUrl: "http://localhost:3003",
            tenant: "default",
            project: "default",
            graph: "stlK43VWMgqs5LCySzfkH"
        };
        
        // Initialize context manager
        this.contextManager = new ContextManager();
        this.contextManager.setContextContainer(document.getElementById('context-container'));
        this.contextManager.setOnContextChangeCallback((contextItems) => {
            this.updateContextIndicator(contextItems);
        });

        // Initialize memory manager
        this.memoryManager = new MemoryManager();
        this.memoryManager.setContainer(document.getElementById('memory-container'));
        
        this.init();
    }

    async init() {
        this.setupEventListeners();
        this.setupTextareaAutoResize();
        this.setupAutocomplete();
        this.setupTextFieldTracking();
        this.autoFocusInput();
        
        // Load available apps for autocomplete
        await this.loadAvailableApps();
        // Don't render messages or show empty state initially
    }

    autoFocusInput() {
        // Auto-focus the input when the app loads
        setTimeout(() => {
            this.messageInput.focus();
        }, 100);
    }

    setupEventListeners() {
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                // Only send message if autocomplete is not visible
                if (!this.autocompleteVisible) {
                    this.sendMessage();
                }
                // Autocomplete Enter handling is done in keydown event
            }
        });

        this.messageInput.addEventListener('input', (e) => {
            this.updateSendButton();
            this.autoResizeTextarea();
            this.handleAutocompleteInput(e);
        });

        // Handle special keys for autocomplete
        this.messageInput.addEventListener('keydown', (e) => {
            if (this.autocompleteVisible) {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    this.selectNextApp();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    this.selectPrevApp();
                } else if (e.key === 'Tab') {
                    e.preventDefault();
                    this.insertSelectedApp();
                } else if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    this.insertSelectedApp();
                    // Don't send message immediately, let user continue typing
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    this.hideAutocomplete();
                }
            }
        });

        // Toggle memory panel
        if (this.memoryBtn) {
            this.memoryBtn.addEventListener('click', () => {
                this.memoryManager.toggleVisibility();
            });
        }


    }


    buildFormattedUserMessage(rawUserText, { ocrText = '' } = {}) {
        const sections = [];

        // Active app: always include header (even if empty)
        const activeEl = document.getElementById('active-app-label');
        const activeName = (activeEl?.textContent || '').replace(/^Active:\s*/, '').trim();
        sections.push(`Active app: ${activeName || ''}`);

        // Memory items: always include header; dedupe by text
        let memLines = [];
        if (this.memoryManager) {
            const mem = this.memoryManager.memoryItems || [];
            const seen = new Set();
            for (const m of mem) {
                const t = (m?.text || '').trim();
                if (!t || seen.has(t)) continue;
                seen.add(t);
                memLines.push(`- ${t}`);
            }
        }
        sections.push(`Memory items:${memLines.length ? '\n' + memLines.join('\n') : ''}`);

        // Context information: always include header; dedupe by text
        let ctxLines = [];
        if (this.contextManager) {
            const contexts = this.contextManager.getContextItems() || [];
            const seenCtx = new Set();
            for (const item of contexts) {
                const t = (item?.text || '').trim();
                if (!t || seenCtx.has(t)) continue;
                seenCtx.add(t);
                ctxLines.push(`"${t}"`);
            }
        }
        // Merge OCR text as additional context (split by lines)
        if (ocrText) {
            const seenCtx = new Set(ctxLines.map(s => s.slice(1, -1))); // remove quotes for compare
            const lines = ocrText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            for (const l of lines) {
                if (!seenCtx.has(l)) {
                    ctxLines.push(`"${l}"`);
                    seenCtx.add(l);
                }
            }
        }
        sections.push(`Context information:${ctxLines.length ? '\n' + ctxLines.join('\n') : ''}`);

        // Append the user's actual question/request
        sections.push(rawUserText);

        return sections.join('\n\n');
    }


    async getInkeepResponse(userMessage) {
        try {
            // Create a placeholder bot message for streaming
            const botMessage = {
                id: Date.now(),
                text: '',
                type: 'bot',
                timestamp: new Date(),
                isStreaming: true
            };

            this.addMessage(botMessage);
            const botMessageElement = this.messagesContainer.lastElementChild.querySelector('.message-bubble');
            
            // Show thinking indicator
            this.showThinkingIndicator(botMessageElement);

            // Build the full message history including the new user message
            const messageHistory = this.buildMessageHistory();
            
            // Add the current user message to the history
            messageHistory.push({
                role: "user",
                content: userMessage
            });

            // Call Inkeep API with conversation history and conversation ID
            const response = await fetch(`${this.inkeepConfig.baseUrl}/api/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-inkeep-tenant-id": this.inkeepConfig.tenant,
                    "x-inkeep-project-id": this.inkeepConfig.project,
                    "x-inkeep-graph-id": this.inkeepConfig.graph
                },
                body: JSON.stringify({
                    "messages": messageHistory,
                    "conversationId": this.conversationId
                })
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${await response.text()}`);
            }

            // Handle streaming response with faster word-by-word animation
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let fullMessage = '';
            let pendingText = '';
            let isAnimating = false;

            const animateText = () => {
                if (pendingText.length === 0) {
                    isAnimating = false;
                    return;
                }
                // Next token: a word (with trailing space/newline), or punctuation, or whitespace
                const match = pendingText.match(/^(\S+\s+|\S+[.,!?;:]|\s+)/);
                const nextToken = match ? match[0] : pendingText.charAt(0);
                pendingText = pendingText.slice(nextToken.length);
                fullMessage += nextToken;

                this.updateMessageWithFormatting(botMessageElement, fullMessage);
                this.scrollToBottom();

                // Faster cadence per token
                let delay = 35; // default per word
                if (/\n/.test(nextToken)) delay = 45; // brief pause for line breaks
                if (/[.!?]$/.test(nextToken.trim())) delay = 70; // small pause after sentence

                setTimeout(() => {
                    if (pendingText.length > 0) {
                        requestAnimationFrame(animateText);
                    } else {
                        isAnimating = false;
                    }
                }, delay);
            };

            const startAnimation = () => {
                if (!isAnimating && pendingText.length > 0) {
                    isAnimating = true;
                    requestAnimationFrame(animateText);
                }
            };
            
            while (true) {
                const { done, value } = await reader.read();
                
                if (done) break;
                
                // Decode the chunk and add to buffer
                buffer += decoder.decode(value, { stream: true });
                
                // Process complete lines
                const lines = buffer.split('\n');
                buffer = lines.pop(); // Keep incomplete line in buffer
                
                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const jsonStr = line.substring(6); // Remove "data: " prefix
                        if (jsonStr.trim() && jsonStr !== '[DONE]') {
                            try {
                                const chunk = JSON.parse(jsonStr);
                                
                                // Extract content from Inkeep's text-delta chunks
                                if (chunk.type === 'text-delta' && chunk.delta) {
                                    // Remove thinking indicator on first content
                                    if (fullMessage === '' && pendingText === '') {
                                        this.hideThinkingIndicator(botMessageElement);
                                    }
                                    // Add characters to pending text queue
                                    pendingText += chunk.delta;
                                    startAnimation();
                                }
                            } catch (e) {
                                // Skip malformed chunks
                                continue;
                            }
                        }
                    }
                }
            }
            
            // Wait for animation to complete
            while (isAnimating || pendingText.length > 0) {
                await new Promise(resolve => setTimeout(resolve, 30));
            }

            // Update the final message
            botMessage.text = fullMessage;
            botMessage.isStreaming = false;
            this.updateMessage(botMessage);

        } catch (error) {
            console.error('Error getting Inkeep response:', error);
            
            // Show error message
            const errorMessage = {
                id: Date.now(),
                text: "Sorry, I'm having trouble connecting right now. Please try again.",
                type: 'bot',
                timestamp: new Date()
            };
            
            this.addMessage(errorMessage);
        }
    }

    addMessage(message) {
        this.messages.push(message);
        this.saveMessages();
        this.showMessagesContainer();
        this.renderMessage(message);
        this.scrollToBottom();
        this.expandWindow();
    }

    updateMessage(message) {
        // Find and update the message in the array
        const index = this.messages.findIndex(m => m.id === message.id);
        if (index !== -1) {
            this.messages[index] = message;
            this.saveMessages();
            
            // Add action buttons for completed bot messages
            if (message.type === 'bot' && !message.isStreaming && message.text && message.text.trim()) {
                const messageElement = document.querySelector(`[data-id="${message.id}"]`);
                if (messageElement && !messageElement.querySelector('.message-actions')) {
                    this.addActionButtons(messageElement, message.text);
                }
            }
        }
    }

    renderMessages() {
        this.messagesContainer.innerHTML = '';
        this.messages.forEach(message => this.renderMessage(message));
        this.scrollToBottom();
    }

    renderMessage(message) {
        const messageElement = Message.create(message);
        this.messagesContainer.appendChild(messageElement);
        
        // Add action buttons for bot messages that don't have them yet
        if (message.type === 'bot' && !message.isStreaming && message.text && message.text.trim()) {
            if (!messageElement.querySelector('.message-actions')) {
                this.addActionButtons(messageElement, message.text);
            }
        }
    }

    updateSendButton() {
        const hasText = this.messageInput.value.trim().length > 0;
        this.sendBtn.disabled = !hasText;
    }

    scrollToBottom() {
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    setupTextareaAutoResize() {
        this.autoResizeTextarea();
    }

    autoResizeTextarea() {
        this.messageInput.style.height = 'auto';
        const newHeight = Math.min(this.messageInput.scrollHeight, 120);
        this.messageInput.style.height = newHeight + 'px';
    }

    showMessagesContainer() {
        if (this.messagesContainer.style.display === 'none') {
            this.messagesContainer.style.display = 'block';
        }
    }

    expandWindow() {
        // Calculate needed height based on messages
        const messageCount = this.messages.length;
        if (messageCount === 0) return;

        // Base height for input area (doubled to match larger window)
        const baseHeight = 160;
        
        // Additional height per message (approximate)
        const messageHeight = 60;
        
        // Calculate new height (max 400px to keep it reasonable)
        const newHeight = Math.min(baseHeight + (messageCount * messageHeight), 400);
        
        // Send resize request to main process (use wider window)
        if (window.electronAPI && window.electronAPI.resizeWindow) {
            window.electronAPI.resizeWindow(800, newHeight);
        }
    }

    loadMessages() {
        try {
            const saved = localStorage.getItem('chat-messages');
            return saved ? JSON.parse(saved) : [];
        } catch (error) {
            console.error('Error loading messages:', error);
            return [];
        }
    }

    saveMessages() {
        try {
            localStorage.setItem('chat-messages', JSON.stringify(this.messages));
        } catch (error) {
            console.error('Error saving messages:', error);
        }
    }

    loadConversationId() {
        try {
            let conversationId = localStorage.getItem('conversation-id');
            if (!conversationId) {
                // Generate a new conversation ID if none exists
                conversationId = 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
                localStorage.setItem('conversation-id', conversationId);
            }
            return conversationId;
        } catch (error) {
            console.error('Error loading conversation ID:', error);
            // Fallback to generating a new ID
            return 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        }
    }

    saveConversationId() {
        try {
            localStorage.setItem('conversation-id', this.conversationId);
        } catch (error) {
            console.error('Error saving conversation ID:', error);
        }
    }

    // Convert stored messages to Inkeep API format
    buildMessageHistory() {
        const apiMessages = [];
        
        // Check if user wants insert mode (detect keywords and phrases)
        const userText = this.messages.length > 0 ? this.messages[this.messages.length - 1]?.text || '' : '';
        const isInsertMode = /\b(insert|write|draft|compose|create|generate|make|reply|respond|send|email|message|text|content|copy|paste)\b/i.test(userText) ||
                           /\b(for me|to send|to use|to copy|to paste|ready to|can use)\b/i.test(userText) ||
                           /\?(email|message|text|reply|response)/i.test(userText);
        
        // Add system message first
        const systemMessage = isInsertMode ? (
            'You are Friend, a precise writing assistant in INSERT MODE. ' +
            'Generate ONLY the exact text that should be inserted/written, with NO explanations, introductions, or meta-commentary. ' +
            'Use any context provided ("Active app:", "Memory items:", "Context information:") to inform your writing. ' +
            'Output should be ready to copy-paste directly into any text field. ' +
            'Be concise, professional, and contextually appropriate. ' +
            'Do not include phrases like "Here is...", "I wrote...", or "This is...". ' +
            'Just provide the raw insertable content.'
        ) : (
            'You are Friend, a concise macOS assistant. ' +
            'Use any sections the user includes ("Active app:", "Memory items:", "Context information:") to ground your answer. ' +
            'This is the OCR of given app - ordering of text might be off - so answer based on your best guess for the question. ' +
            'Do not ask any clarifications back. Also answer only very minimal. ' +
            'If an external action is needed (calendar/notes/gmail/terminal), briefly confirm intent then return an Action block; otherwise answer directly. ' + 
            'Do not say I ran this, I ran that, here is your response, etc. just answer the question and nothing else.'
        );
        
        apiMessages.push({
            role: "system",
            content: systemMessage
        });
        
        // Add conversation history (excluding streaming messages)
        for (const message of this.messages) {
            if (message.isStreaming) continue; // Skip messages that are still streaming
            
            if (message.type === 'user') {
                apiMessages.push({
                    role: "user",
                    content: message.text
                });
            } else if (message.type === 'bot' && message.text && message.text.trim()) {
                apiMessages.push({
                    role: "assistant",
                    content: message.text
                });
            }
        }
        
        return apiMessages;
    }

    updateMessageWithFormatting(element, text) {
        // Convert markdown-style formatting to HTML
        let formattedText = text
            // Handle newlines first
            .replace(/\n/g, '<br>')
            
            // Handle bullet points (• or - or *)
            .replace(/^[•\-\*]\s+(.+)$/gm, '<div style="margin: 4px 0; padding-left: 16px; position: relative;"><span style="position: absolute; left: 0;">•</span>$1</div>')
            
            // Handle numbered lists (1. 2. etc.)
            .replace(/^(\d+)\.\s+(.+)$/gm, '<div style="margin: 4px 0; padding-left: 20px; position: relative;"><span style="position: absolute; left: 0; font-weight: 500;">$1.</span>$2</div>')
            
            // Handle bold text (**text** or __text__)
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/__(.*?)__/g, '<strong>$1</strong>')
            
            // Handle italic text (*text* or _text_)
            .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>')
            .replace(/(?<!_)_([^_]+)_(?!_)/g, '<em>$1</em>')
            
            // Handle inline code (`code`)
            .replace(/`([^`]+)`/g, '<code style="background: rgba(255,255,255,0.1); padding: 2px 4px; border-radius: 3px; font-family: monospace; font-size: 0.9em;">$1</code>')
            
            // Handle code blocks (```code```)
            .replace(/```([\s\S]*?)```/g, '<pre style="background: rgba(255,255,255,0.1); padding: 12px; border-radius: 6px; margin: 8px 0; overflow-x: auto; font-family: monospace; font-size: 0.9em; white-space: pre-wrap;"><code>$1</code></pre>')
            
            // Handle headers (# ## ###)
            .replace(/^### (.+)$/gm, '<h3 style="font-size: 1.1em; font-weight: 600; margin: 12px 0 6px 0; color: rgba(255,255,255,0.9);">$1</h3>')
            .replace(/^## (.+)$/gm, '<h2 style="font-size: 1.2em; font-weight: 600; margin: 14px 0 8px 0; color: rgba(255,255,255,0.9);">$1</h2>')
            .replace(/^# (.+)$/gm, '<h1 style="font-size: 1.3em; font-weight: 600; margin: 16px 0 10px 0; color: rgba(255,255,255,0.9);">$1</h1>')
            
            // Handle links [text](url)
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" style="color: #667eea; text-decoration: underline;">$1</a>')
            
            // Handle blockquotes (> text)
            .replace(/^>\s+(.+)$/gm, '<blockquote style="border-left: 3px solid rgba(255,255,255,0.3); padding-left: 12px; margin: 8px 0; font-style: italic; opacity: 0.9;">$1</blockquote>')
            
            // Handle horizontal rules (--- or ***)
            .replace(/^(---|\*\*\*)$/gm, '<hr style="border: none; border-top: 1px solid rgba(255,255,255,0.2); margin: 16px 0;">')
            
            // Handle line breaks for better paragraph spacing
            .replace(/\n\n/g, '<br><br>');

        // Set the HTML content
        element.innerHTML = formattedText;
    }

    showThinkingIndicator(element) {
        // Create thinking indicator with animated dots
        element.innerHTML = `
            <div class="thinking-indicator" style="
                display: inline-flex;
                align-items: center;
                padding: 8px 12px;
                background: rgba(255,255,255,0.05);
                border-radius: 16px;
                border: 1px solid rgba(255,255,255,0.1);
                font-size: 12px;
                color: rgba(255,255,255,0.7);
                gap: 6px;
            ">
                <span>thinking</span>
                <div class="thinking-dots" style="display: flex; gap: 2px;">
                    <div class="dot" style="
                        width: 4px;
                        height: 4px;
                        border-radius: 50%;
                        background: rgba(255,255,255,0.5);
                        animation: thinking-pulse 1.4s infinite ease-in-out;
                    "></div>
                    <div class="dot" style="
                        width: 4px;
                        height: 4px;
                        border-radius: 50%;
                        background: rgba(255,255,255,0.5);
                        animation: thinking-pulse 1.4s infinite ease-in-out 0.2s;
                    "></div>
                    <div class="dot" style="
                        width: 4px;
                        height: 4px;
                        border-radius: 50%;
                        background: rgba(255,255,255,0.5);
                        animation: thinking-pulse 1.4s infinite ease-in-out 0.4s;
                    "></div>
                </div>
            </div>
        `;
        
        // Add CSS animation if not already added
        if (!document.querySelector('#thinking-animation-styles')) {
            const style = document.createElement('style');
            style.id = 'thinking-animation-styles';
            style.textContent = `
                @keyframes thinking-pulse {
                    0%, 60%, 100% {
                        opacity: 0.3;
                        transform: scale(0.8);
                    }
                    30% {
                        opacity: 1;
                        transform: scale(1);
                    }
                }
            `;
            document.head.appendChild(style);
        }
    }

    hideThinkingIndicator(element) {
        // Clear the thinking indicator
        element.innerHTML = '';
    }

    updateContextIndicator(contextItems) {
        // Update input wrapper to show context indicator
        if (contextItems.length > 0) {
            this.inputWrapper.classList.add('has-context');
        } else {
            this.inputWrapper.classList.remove('has-context');
        }
    }

    addActionButtons(messageElement, messageText) {
        // Create action buttons for bot messages
        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'message-actions';
        
        const copyBtn = document.createElement('button');
        copyBtn.className = 'action-btn copy-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.onclick = async () => {
            try {
                await navigator.clipboard.writeText(messageText);
                console.log('📋 Message copied to clipboard');
                // Visual feedback
                copyBtn.textContent = 'Copied!';
                setTimeout(() => copyBtn.textContent = 'Copy', 2000);
            } catch (e) {
                console.error('Failed to copy message:', e);
            }
        };
        
        const insertBtn = document.createElement('button');
        insertBtn.className = 'action-btn insert-btn';
        insertBtn.textContent = 'Insert';
        insertBtn.onclick = async () => {
            try {
                console.log(`🎯 Insert clicked - External target: ${this.insertTargetApp || 'none'}`);
                console.log(`🎯 Internal target: ${this.lastActiveApp || 'none'}`);
                console.log(`🎯 Last text element: ${this.lastActiveTextElement ? 'yes' : 'no'}`);
                
                const success = await this.insertText(messageText);
                if (success) {
                    console.log('📝 Message inserted successfully');
                    // Visual feedback
                    insertBtn.textContent = 'Inserted!';
                    setTimeout(() => insertBtn.textContent = 'Insert', 2000);
                } else {
                    console.log('❌ Failed to insert, copying to clipboard instead');
                    await navigator.clipboard.writeText(messageText);
                    insertBtn.textContent = 'Copied!';
                    setTimeout(() => insertBtn.textContent = 'Insert', 2000);
                }
            } catch (e) {
                console.error('Failed to insert message:', e);
                // Fallback to clipboard
                try {
                    await navigator.clipboard.writeText(messageText);
                    insertBtn.textContent = 'Copied!';
                    setTimeout(() => insertBtn.textContent = 'Insert', 2000);
                } catch (clipErr) {
                    console.error('Failed to copy to clipboard:', clipErr);
                }
            }
        };
        
        actionsDiv.appendChild(copyBtn);
        actionsDiv.appendChild(insertBtn);
        messageElement.appendChild(actionsDiv);
    }

    clearChat() {
        this.messages = [];
        this.saveMessages();
        this.messagesContainer.innerHTML = '';
        this.messagesContainer.style.display = 'none';
        
        // Generate a new conversation ID for the next chat
        this.conversationId = 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        this.saveConversationId();
        
        // Reset window to larger default size
        if (window.electronAPI && window.electronAPI.resizeWindow) {
            window.electronAPI.resizeWindow(800, 160);
        }
    }


    // === App Autocomplete Methods ===

    setupAutocomplete() {
        // Create autocomplete dropdown
        this.autocompleteDropdown = document.createElement('div');
        this.autocompleteDropdown.className = 'app-autocomplete-dropdown';
        this.autocompleteDropdown.style.display = 'none';
        document.body.appendChild(this.autocompleteDropdown);

        // Hide autocomplete when clicking elsewhere
        document.addEventListener('click', (e) => {
            if (!this.inputWrapper.contains(e.target) && !this.autocompleteDropdown.contains(e.target)) {
                this.hideAutocomplete();
            }
        });
    }

    async loadAvailableApps() {
        try {
            if (window.electronAPI?.apps?.getRunning) {
                const newApps = await window.electronAPI.apps.getRunning();
                // Only log if the app list actually changed
                if (JSON.stringify(newApps) !== JSON.stringify(this.availableApps)) {
                    console.log('📱 Updated available apps:', newApps);
                }
                this.availableApps = newApps;
            }
        } catch (e) {
            console.error('Failed to load apps:', e);
            this.availableApps = [];
        }
    }

    handleAutocompleteInput(e) {
        const text = this.messageInput.value;
        const cursorPos = this.messageInput.selectionStart;
        
        // Look for @ symbol before cursor
        const beforeCursor = text.substring(0, cursorPos);
        const atMatch = beforeCursor.match(/@(\w*)$/);
        
        if (atMatch) {
            const searchTerm = atMatch[1];
            this.autocompleteStartPos = cursorPos - searchTerm.length;
            this.showAutocomplete(searchTerm);
        } else {
            this.hideAutocomplete();
        }
    }

    async showAutocomplete(searchTerm) {
        // Always refresh app list when opening autocomplete to get current running apps
        await this.loadAvailableApps();

        // Filter apps based on search term
        this.filteredApps = this.availableApps.filter(app => 
            app.tag.toLowerCase().includes(searchTerm.toLowerCase()) ||
            app.name.toLowerCase().includes(searchTerm.toLowerCase())
        );

        if (this.filteredApps.length === 0) {
            this.hideAutocomplete();
            return;
        }

        this.selectedAppIndex = 0;
        this.renderAutocomplete();
        this.positionAutocomplete();
        this.autocompleteVisible = true;
    }

    hideAutocomplete() {
        this.autocompleteDropdown.style.display = 'none';
        this.autocompleteVisible = false;
    }

    renderAutocomplete() {
        this.autocompleteDropdown.innerHTML = this.filteredApps.map((app, index) => `
            <div class="app-autocomplete-item ${index === this.selectedAppIndex ? 'selected' : ''}" 
                 data-index="${index}">
                <span class="app-tag">@${app.tag}</span>
                <span class="app-name">${app.name}</span>
            </div>
        `).join('');

        // Add click handlers
        this.autocompleteDropdown.querySelectorAll('.app-autocomplete-item').forEach((item, index) => {
            item.addEventListener('click', () => {
                this.selectedAppIndex = index;
                this.insertSelectedApp();
            });
        });

        this.autocompleteDropdown.style.display = 'block';
    }

    positionAutocomplete() {
        const inputRect = this.messageInput.getBoundingClientRect();
        const dropdownHeight = Math.min(this.filteredApps.length * 40, 200); // Max 200px height
        
        this.autocompleteDropdown.style.left = inputRect.left + 'px';
        this.autocompleteDropdown.style.top = (inputRect.top - dropdownHeight - 5) + 'px';
        this.autocompleteDropdown.style.width = Math.max(250, inputRect.width) + 'px';
        this.autocompleteDropdown.style.maxHeight = '200px';
    }

    selectNextApp() {
        this.selectedAppIndex = (this.selectedAppIndex + 1) % this.filteredApps.length;
        this.renderAutocomplete();
    }

    selectPrevApp() {
        this.selectedAppIndex = this.selectedAppIndex === 0 ? 
            this.filteredApps.length - 1 : this.selectedAppIndex - 1;
        this.renderAutocomplete();
    }

    insertSelectedApp() {
        if (this.filteredApps.length === 0) return;

        const selectedApp = this.filteredApps[this.selectedAppIndex];
        const text = this.messageInput.value;
        const cursorPos = this.messageInput.selectionStart;
        
        // Find the @ symbol position
        const beforeCursor = text.substring(0, cursorPos);
        const atPos = beforeCursor.lastIndexOf('@');
        
        if (atPos !== -1) {
            const newText = text.substring(0, atPos) + `@${selectedApp.tag} ` + text.substring(cursorPos);
            this.messageInput.value = newText;
            
            // Position cursor after the inserted tag
            const newCursorPos = atPos + selectedApp.tag.length + 2; // +2 for @ and space
            this.messageInput.setSelectionRange(newCursorPos, newCursorPos);
            
            this.hideAutocomplete();
            this.updateSendButton();
        }
    }

    // Update sendMessage to handle app tags
    async sendMessage() {
        const text = this.messageInput.value.trim();
        if (!text) return;

        // Parse app tags from the message
        const appTags = this.parseAppTags(text);

        const message = {
            id: Date.now(),
            text,
            type: 'user',
            timestamp: new Date()
        };

        this.addMessage(message);
        this.messageInput.value = '';
        this.updateSendButton();

        // Refresh app list if we have app tags to ensure we have current running apps
        if (appTags.length > 0) {
            await this.loadAvailableApps();
        }

        // Collect OCR text from tagged apps
        let appOcrText = '';
        console.log('🔍 Processing app tags:', appTags);
        
        for (const tag of appTags) {
            const app = this.availableApps.find(a => a.tag === tag);
            console.log(`🔍 Looking for tag "${tag}"`);
            console.log(`🔍 Found app:`, app);
            
            if (app) {
                try {
                    console.log(`📸 Attempting to capture OCR from "${app.name}" (tag: ${tag})...`);
                    const res = await window.electronAPI?.ocr?.extractApp(app.name);
                    console.log(`📸 OCR result for ${app.name}:`, res);
                    
                    if (res?.text) {
                        appOcrText += `\n--- OCR from @${tag} (${app.name}) ---\n${res.text}\n`;
                        console.log(`✅ Successfully captured OCR from ${app.name}`);
                    } else {
                        console.log(`⚠️ No OCR text returned for ${app.name}:`, res);
                    }
                } catch (e) {
                    console.error(`❌ Failed to capture OCR from ${app.name}:`, e);
                }
            } else {
                console.log(`❌ No app found for tag "${tag}"`);
                console.log(`❌ Available tags: [${this.availableApps.map(a => a.tag).join(', ')}]`);
            }
        }

        // Optional regular OCR auto-context
        let ocrText = '';
        try {
            const ocrState = await window.electronAPI?.ocr?.getState();
            if (ocrState?.enabled) {
                const res = await window.electronAPI?.ocr?.extract();
                if (res?.text) ocrText = String(res.text);
            }
        } catch (_) {}

        // Combine OCR texts
        const combinedOcrText = (ocrText + appOcrText).trim();

        // Get AI response from Inkeep API
        const formatted = this.buildFormattedUserMessage(text, { ocrText: combinedOcrText });
        this.getInkeepResponse(formatted);
    }

    parseAppTags(text) {
        const appTagRegex = /@(\w+)/g;
        const tags = [];
        let match;
        while ((match = appTagRegex.exec(text)) !== null) {
            tags.push(match[1]);
        }
        return [...new Set(tags)]; // Remove duplicates
    }

    // === Text Field Tracking for Insert Feature ===

    setupTextFieldTracking() {
        // Track clicks on Friend's own text inputs for internal insertion
        document.addEventListener('focusin', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
                this.lastActiveTextElement = e.target;
                this.lastActiveApp = 'Friend';
                console.log('📝 Tracked internal text field:', e.target);
            }
        });

        // Track when user switches away from Friend (indicates external app usage)
        window.addEventListener('blur', () => {
            // Small delay to let the system settle, then check what app is now active
            setTimeout(async () => {
                try {
                    const activeApp = await this.getActiveAppName();
                    if (activeApp && activeApp !== 'Friend' && activeApp !== 'Electron') {
                        this.insertTargetApp = activeApp; // Set insertion target
                        console.log('📝 User switched to external app:', activeApp);
                        console.log('📝 Set as insertion target for Insert button');
                    }
                } catch (e) {
                    console.error('Error tracking external app:', e);
                }
            }, 100);
        });

        // Also track via active app monitoring system
        if (window.electronAPI?.onActiveApp) {
            window.electronAPI.onActiveApp((appName) => {
                if (appName && appName !== 'Friend' && appName !== 'Electron') {
                    // Only update insertion target if we're not currently using Friend
                    const friendWindow = document.hasFocus();
                    if (!friendWindow) {
                        this.insertTargetApp = appName;
                        console.log('📝 Active app changed (external):', appName);
                        console.log('📝 Updated insertion target');
                    }
                }
            });
        }
    }

    async getActiveAppName() {
        // Get current active app name from the status bar
        try {
            const activeAppLabel = document.getElementById('active-app-label');
            if (activeAppLabel && activeAppLabel.textContent) {
                const appName = activeAppLabel.textContent.replace(/^Active:\s*/, '').trim();
                return appName || null;
            }
            return null;
        } catch (e) {
            console.error('Error getting active app name:', e);
            return null;
        }
    }

    async getCurrentActiveApp() {
        // Helper to get current active app
        return new Promise((resolve) => {
            if (window.electronAPI?.onActiveApp) {
                // Listen for one active app update
                const handler = (appName) => {
                    window.electronAPI.removeActiveAppListener();
                    resolve(appName);
                };
                window.electronAPI.onActiveApp(handler);
            } else {
                resolve(null);
            }
        });
    }

    // Copy text to clipboard
    async copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            console.log('📋 Copied to clipboard');
            return true;
        } catch (e) {
            console.error('Failed to copy to clipboard:', e);
            return false;
        }
    }

    // Insert text into the last active text field
    async insertText(text) {
        try {
            console.log(`🎯 Insert target: ${this.insertTargetApp || 'none'}`);
            console.log(`🎯 Last Friend text field: ${this.lastActiveTextElement ? 'yes' : 'no'}`);
            
            // Priority 1: External app if we have a target
            if (this.insertTargetApp && this.insertTargetApp !== 'Friend') {
                console.log(`📝 Inserting into external app: ${this.insertTargetApp}`);
                return await this.insertTextIntoExternalApp(text, this.insertTargetApp);
            }
            // Priority 2: Friend's own text field if focused
            else if (this.lastActiveTextElement && this.lastActiveApp === 'Friend') {
                console.log('📝 Inserting into Friend text field');
                const element = this.lastActiveTextElement;
                const start = element.selectionStart || 0;
                const end = element.selectionEnd || 0;
                const currentValue = element.value || '';
                
                const newValue = currentValue.slice(0, start) + text + currentValue.slice(end);
                element.value = newValue;
                
                // Set cursor position after inserted text
                const newCursorPos = start + text.length;
                element.setSelectionRange(newCursorPos, newCursorPos);
                element.focus();
                
                console.log('✅ Inserted text into Friend text field');
                return true;
            } else {
                console.log('❌ No insertion target available');
                return false;
            }
        } catch (e) {
            console.error('Error inserting text:', e);
            return false;
        }
    }

    async insertTextIntoExternalApp(text, targetApp) {
        try {
            console.log(`📝 Attempting to insert into external app: "${targetApp}"`);
            
            // First copy to clipboard
            await this.copyToClipboard(text);
            
            // Then use AppleScript to focus app and paste
            if (window.electronAPI?.runAppleScript && targetApp) {
                const script = `
                tell application "${targetApp}"
                    activate
                end tell
                
                delay 0.3
                
                tell application "System Events"
                    keystroke "v" using command down
                end tell
                `;
                
                const result = await window.electronAPI.runAppleScript(script);
                if (result.success) {
                    console.log(`✅ Successfully inserted text into ${targetApp}`);
                    return true;
                } else {
                    console.error(`❌ AppleScript failed:`, result.error);
                    console.log('📋 Text is copied to clipboard, you can paste manually');
                    return true; // Still return true since text is in clipboard
                }
            } else {
                // Fallback: just copy to clipboard
                console.log('📋 Copied to clipboard (no AppleScript support or no target app)');
                return true;
            }
        } catch (e) {
            console.error('Error inserting into external app:', e);
            return false;
        }
    }
}
