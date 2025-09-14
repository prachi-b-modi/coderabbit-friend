class Chat {
    constructor() {
        this.messages = this.loadMessages();
        this.messagesContainer = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendBtn = document.getElementById('send-btn');
        this.memoryBtn = document.getElementById('memory-btn');
        this.inputWrapper = document.querySelector('.input-wrapper');
        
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

    init() {
        this.setupEventListeners();
        this.setupTextareaAutoResize();
        this.autoFocusInput();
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
                this.sendMessage();
            }
        });

        this.messageInput.addEventListener('input', () => {
            this.updateSendButton();
            this.autoResizeTextarea();
        });

        // Toggle memory panel
        if (this.memoryBtn) {
            this.memoryBtn.addEventListener('click', () => {
                this.memoryManager.toggleVisibility();
            });
        }
    }

    sendMessage() {
        const text = this.messageInput.value.trim();
        if (!text) return;

        const message = {
            id: Date.now(),
            text,
            type: 'user',
            timestamp: new Date()
        };

        this.addMessage(message);
        this.messageInput.value = '';
        this.updateSendButton();

        // Get AI response from Inkeep API
        const formatted = this.buildFormattedUserMessage(text);
        this.getInkeepResponse(formatted);
    }

    buildFormattedUserMessage(rawUserText) {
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

            // Static system prompt; userMessage carries Active app / Memory / Context sections when present
            const systemMessage = (
                'You are Friend, a concise macOS assistant. ' +
                'Use any sections the user includes ("Active app:", "Memory items:", "Context information:") to ground your answer. ' +
                'If an external action is needed (calendar/notes), briefly confirm intent then return an Action block; otherwise answer directly.'
            );

            // Call Inkeep API
            const response = await fetch(`${this.inkeepConfig.baseUrl}/api/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-inkeep-tenant-id": this.inkeepConfig.tenant,
                    "x-inkeep-project-id": this.inkeepConfig.project,
                    "x-inkeep-graph-id": this.inkeepConfig.graph
                },
                body: JSON.stringify({
                    "messages": [
                        {
                            "role": "system",
                            "content": systemMessage
                        },
                        {
                            "role": "user",
                            "content": userMessage
                        }
                    ]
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

    clearChat() {
        this.messages = [];
        this.saveMessages();
        this.messagesContainer.innerHTML = '';
        this.messagesContainer.style.display = 'none';
        
        // Reset window to larger default size
        if (window.electronAPI && window.electronAPI.resizeWindow) {
            window.electronAPI.resizeWindow(800, 160);
        }
    }
}
