/**
 * Flossy Chat Widget - VPS Deployment Version
 * Host this file on your VPS at: https://your-domain.com/widget.js
 * 
 * Optimized for shared VPS environments running n8n
 */
(function() {
    'use strict';
    
    // Prevent multiple loads
    if (window.flossyWidgetLoaded) return;
    window.flossyWidgetLoaded = true;
    
    // Get botId and optional API base from embed script
    const embedConfig = window.flossyConfig || {};
    const botId = embedConfig.botId;

    // IMPORTANT: this widget can be embedded on *any* domain.
    // Any relative fetch('/api/...') would go to the host website, not to the widget server.
    // Therefore we always use an absolute API base.
    // Override for staging/self-hosting via window.flossyConfig.apiBase.
    const API_BASE = (embedConfig.apiBase || 'https://widget.flossly.ai').replace(/\/+$/, '');
    
    if (!botId) {
        console.error('Flossy Widget: botId is required');
        return;
    }
    
    // Default configuration
    const defaultConfig = {
        botId: 'default-bot',
        name: 'Assistant',
        companyName: 'Your Company',
        avatar: 'https://ui-avatars.com/api/?name=Bot&background=8FE3A8&color=fff&size=40&bold=true',
        themeColor: '#8FE3A8',
        position: 'right',
        sideSpacing: 25,
        bottomSpacing: 25,
        showDesktop: true,
        showMobile: true,
        openingMessages: [
            { text: 'Hi! How can I help you today?', showAvatar: true }
        ],
        appointmentGreeting: 'Hello! 👋 I can help you book an appointment at our clinic.\nWhat\'s your full name?',
        privacyPolicyUrl: '',
        companyOwnerEmail: '',
        companyPhone: '',
        companyWebsite: '',
        webhookUrl: 'https://n8n.flossly.ai/webhook/appointment-booking',
        gmailBrochureUrl: 'https://n8n.flossly.ai/webhook/gmail-brochure',
        gmailCallbackUrl: 'https://n8n.flossly.ai/webhook/gmail-callback',
        
        appointmentFlow: {
            fields: [
                { name: 'fullName', type: 'text', label: 'Full Name', required: true },
                { name: 'contact', type: 'email', label: 'Email Address', required: true },
                { name: 'phone', type: 'tel', label: 'Phone Number', required: true },
                { name: 'preferredDate', type: 'date', label: 'Preferred Date', required: true },
                { name: 'preferredTime', type: 'time', label: 'Preferred Time', required: true }
            ]
        },
        
        treatmentFlow: {
            options: [
                { name: 'INVISALIGN®', description: 'Custom-made transparent removable clear aligners for straightening teeth discreetly', brochureUrl: '' },
                { name: 'DENTAL IMPLANTS', description: 'Permanent tooth replacement solutions', brochureUrl: '' },
                { name: 'ORTHODONTICS', description: 'Teeth straightening and bite correction treatments', brochureUrl: '' },
                { name: 'COSMETIC DENTISTRY', description: 'Aesthetic dental treatments for a beautiful smile', brochureUrl: '' },
                { name: 'OTHER', description: 'Other dental treatments or services', brochureUrl: '' }
            ],
            webhookUrl: 'https://n8n.flossly.ai/webhook/gmail-brochure'
        },
        
        callbackFlow: {
            fields: [
                { name: 'name', type: 'text', label: 'Full Name', required: true },
                { name: 'email', type: 'email', label: 'Email Address', required: true },
                { name: 'phone', type: 'tel', label: 'Phone Number', required: true },
                { name: 'reason', type: 'text', label: 'Reason for Callback', required: true },
                { name: 'timing', type: 'text', label: 'Preferred Time', required: true }
            ]
        }
    };
    
    // Load configuration from API
    let botConfig = { ...defaultConfig };
    
    // AI Mode state (auto-enabled if website is present)
    let aiMode = false;
    let aiConversationHistory = [];
    let chatHistory = [];
    
    // Fetch bot configuration from VPS API
    async function loadBotConfig() {
        try {
            console.log(`Flossy Widget: Loading config for botId: ${botId}`);
            // Add cache-busting parameter to ensure fresh config
            const cacheBuster = `?t=${Date.now()}&v=${Math.random()}`;
            const response = await fetch(`${API_BASE}/api/bot-config/${botId}${cacheBuster}`, {
                method: 'GET',
                headers: {
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Pragma': 'no-cache',
                    'Expires': '0'
                }
            });
            const data = await response.json();
            
            if (data.success && data.data) {
                console.log('Flossy Widget: Config loaded successfully');
                botConfig = { ...defaultConfig, ...data.data };
                
                // Automatically enable AI mode if website URL is present (compulsory)
                if (botConfig.companyWebsite && botConfig.companyWebsite.trim() !== '') {
                    console.log('Flossy Widget: AI Mode enabled (website present)');
                    aiMode = true;
                } else {
                    console.log('Flossy Widget: Traditional mode (no website configured)');
                    aiMode = false;
                }
                
                initializeWidget();
            } else {
                console.error('Flossy Widget: Failed to load config:', data.error);
                initializeWidget(); // Initialize with default config
            }
        } catch (error) {
            console.error('Flossy Widget: Error loading config:', error);
            initializeWidget(); // Initialize with default config
        }
    }
    
    // Initialize widget with loaded config
    function initializeWidget() {
        // Widget state
    let isOpen = false;
    let initialized = false;
    let currentFormStep = -1;
    let formData = {};
    let isTyping = false;
    
    // New workflow states
    let currentWorkflow = null;
    let selectedTreatment = null;
    let showTreatmentOptions = false;
    let showCallbackForm = false;
    let callbackData = {};
    let currentCallbackField = -1;
    let showCallbackInput = false;
    let callbackInput = '';
    let isInSuggestionFlow = false; // Flag to prevent infinite loops when selecting suggestions
    
    // Treatment chat states
    let showTreatmentChat = false;
    let treatmentChatInput = '';
    let treatmentChatMessages = [];
    let treatmentUserEmail = '';
    let selectedTreatmentOption = null;
    
    // Lightweight CSS (minified for performance)
    const styles = `
        @keyframes flossySlideIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes flossyFadeIn{from{opacity:0}to{opacity:1}}
        @keyframes flossyTyping{0%,60%{opacity:1}30%{opacity:0.3}}
        @keyframes flossyPulse{0%,100%{opacity:1}50%{opacity:0.5}}
        .flossy-widget *{box-sizing:border-box}
        .flossy-widget{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
        .flossy-slide-in{animation:flossySlideIn 0.6s ease-out}
        .flossy-fade-in{animation:flossyFadeIn 0.3s ease-out}
        .flossy-typing{animation:flossyTyping 1.5s infinite}
        .flossy-pulse{animation:flossyPulse 2s infinite}
        .flossy-widget::-webkit-scrollbar{width:6px}
        .flossy-widget::-webkit-scrollbar-track{background:#f1f1f1}
        .flossy-widget::-webkit-scrollbar-thumb{background:#c1c1c1;border-radius:3px}
        .flossy-form-field{margin:10px 0;padding:10px 12px;border:2px solid #e5e7eb;border-radius:12px;font-size:14px;transition:all 0.2s ease;width:100%;background:white;outline:none;color:#374151;min-width:200px}
        .flossy-form-field:focus{outline:none;border-color:${botConfig.themeColor};box-shadow:0 0 0 2px ${botConfig.themeColor}20;transform:scale(1.01)}
        .flossy-form-container{display:flex;gap:8px;align-items:center;width:100%;max-width:100%}
        .flossy-form-field-wrapper{flex:1;min-width:0}
        .flossy-form-send-btn{width:40px;height:40px;border-radius:12px;background:${botConfig.themeColor};color:white;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;transform:scale(1);box-shadow:0 1px 3px rgba(0,0,0,0.1);flex-shrink:0}
        .flossy-form-send-btn:hover{transform:scale(1.05);box-shadow:0 2px 6px rgba(0,0,0,0.15)}
        .flossy-submit-btn{background:${botConfig.themeColor};color:white;border:none;padding:10px 20px;border-radius:12px;cursor:pointer;font-weight:bold;transition:all 0.3s ease}
        .flossy-submit-btn:hover{opacity:0.9;transform:translateY(-1px)}
        .flossy-submit-btn:disabled{opacity:0.6;cursor:not-allowed;transform:none}
        .flossy-close-btn:hover{background:rgba(255,255,255,0.3) !important}
        .flossy-send-btn:hover{transform:scale(1.05);box-shadow:0 4px 8px rgba(0,0,0,0.15) !important}
        .flossy-input-field:focus-within{border-color:${botConfig.themeColor} !important;box-shadow:0 0 0 2px ${botConfig.themeColor}20 !important}
        .flossy-field-icon:hover{color:${botConfig.themeColor} !important;background:#f3f4f6 !important}
        .flossy-send-btn:hover{transform:scale(1.05) !important;box-shadow:0 2px 6px rgba(0,0,0,0.15) !important}
    `;
    
    // Inject styles efficiently
    if (!document.getElementById('flossy-styles')) {
        const styleSheet = document.createElement('style');
        styleSheet.id = 'flossy-styles';
        styleSheet.textContent = styles;
        document.head.appendChild(styleSheet);
    }
    
    // Create widget container
    const widget = document.createElement('div');
    widget.className = 'flossy-widget';
    widget.id = `flossy-chat-widget-${botConfig.botId}`;
    widget.style.cssText = `
        position:fixed;
        bottom:${botConfig.bottomSpacing}px;
        ${botConfig.position === 'left' ? 'left' : 'right'}:${botConfig.sideSpacing}px;
        z-index:10000;
    `;
    
    // Create chat bubble (optimized HTML)
    const bubble = document.createElement('div');
    bubble.style.cssText = `
        width:64px;height:64px;background:${botConfig.themeColor};border-radius:50%;
        cursor:pointer;display:flex;align-items:center;justify-content:center;
        box-shadow:0 4px 12px rgba(0,0,0,0.15);transition:transform 0.3s ease;position:relative;
    `;
    bubble.innerHTML = `
        <svg width="32" height="32" fill="none" stroke="white" viewBox="0 0 24 24" style="stroke-width:2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
        </svg>
        <div style="position:absolute;top:-4px;right:-4px;width:16px;height:16px;background:#ef4444;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;animation:flossyPulse 2s infinite;">
            <span style="color:white;font-size:10px;font-weight:bold;">1</span>
        </div>
    `;
    
    // Create chat window
    const chatWindow = document.createElement('div');
    chatWindow.style.cssText = `
        position:absolute;bottom:80px;${botConfig.position === 'left' ? 'left' : 'right'}:0;
        width:350px;height:500px;background:white;border-radius:20px;
        box-shadow:0 20px 25px rgba(0,0,0,0.15),0 10px 10px rgba(0,0,0,0.04);display:none;flex-direction:column;overflow:hidden;border:1px solid #f3f4f6;
    `;
    
    // Create header
    const header = document.createElement('div');
    header.style.cssText = `background:${botConfig.themeColor};color:white;padding:24px;display:flex;align-items:center;gap:12px;border-bottom:1px solid rgba(255,255,255,0.1);`;
    header.innerHTML = `
        <div style="position:relative;">
            <img src="${botConfig.avatar}" alt="Bot" style="width:40px;height:40px;border-radius:50%;border:2px solid rgba(255,255,255,0.3);">
            <div style="position:absolute;bottom:-2px;right:-2px;width:12px;height:12px;background:#10b981;border-radius:50%;border:2px solid white;"></div>
        </div>
        <div style="flex:1;">
            <div style="font-weight:600;font-size:18px;color:white;margin-bottom:2px;">${botConfig.name}</div>
            <div style="font-size:14px;color:rgba(255,255,255,0.8);">Online now</div>
        </div>
        <button class="flossy-close-btn" style="background:rgba(255,255,255,0.2);border:none;color:white;font-size:16px;cursor:pointer;padding:8px;border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;transition:background-color 0.2s;">×</button>
    `;
    
    // Create messages container
    const messagesContainer = document.createElement('div');
    messagesContainer.className = 'flossy-messages';
    messagesContainer.style.cssText = `flex:1;padding:24px;overflow-y:auto;background:rgba(249,250,251,0.3);`;
    
    // Create input area (visible by default for AI mode)
    const inputArea = document.createElement('div');
    inputArea.style.cssText = `padding:16px;border-top:1px solid #f3f4f6;background:white;display:flex;width:100%;box-sizing:border-box;position:relative;`;
    inputArea.innerHTML = `
        <div class="flossy-emoji-panel" style="display:none;position:absolute;left:12px;right:12px;bottom:calc(100% + 6px);background:white;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,0.12);padding:8px;max-height:200px;overflow-y:auto;z-index:5;"></div>
        <input class="flossy-file-input" type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.mp4,.mov,.webm,.mp3,.m4a" style="display:none;">
        <div style="display:flex;gap:8px;align-items:center;width:100%;">
            <div class="flossy-input-field" style="flex:1;min-width:0;display:flex;align-items:center;gap:2px;border:2px solid #e5e7eb;border-radius:12px;background:white;padding:0 6px 0 0;min-height:42px;box-sizing:border-box;transition:all 0.2s ease;">
                <input class="flossy-input" type="text" placeholder="Type your question and I’ll assist you instantly…" 
                       style="flex:1;min-width:0;padding:10px 6px 10px 14px;border:none;border-radius:12px;font-size:14px;color:#374151;background:transparent;outline:none;width:100%;box-shadow:none;" />
                <button type="button" class="flossy-emoji-btn flossy-field-icon" aria-label="Add emoji" title="Emoji" style="width:26px;height:26px;border:none;background:transparent;color:#9ca3af;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:6px;flex-shrink:0;padding:0;">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
                </button>
                <button type="button" class="flossy-attach-btn flossy-field-icon" aria-label="Attach a file or picture" title="Attach a file or picture" style="display:none;width:26px;height:26px;border:none;background:transparent;color:#9ca3af;cursor:pointer;align-items:center;justify-content:center;border-radius:6px;flex-shrink:0;padding:0;">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                </button>
            </div>
            <button class="flossy-send-btn" style="width:42px;height:42px;border-radius:12px;background:${botConfig.themeColor};color:white;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;transform:scale(1);box-shadow:0 2px 4px rgba(0,0,0,0.1);flex-shrink:0;">
                <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" style="stroke-width:2.5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" transform="rotate(90 12 12)"/>
                </svg>
            </button>
        </div>
    `;
    
    // Assemble widget
    chatWindow.appendChild(header);
    chatWindow.appendChild(messagesContainer);
    chatWindow.appendChild(inputArea);
    widget.appendChild(bubble);
    widget.appendChild(chatWindow);
    
    // Core functions
    function toggleChat() {
        isOpen = !isOpen;
        chatWindow.style.display = isOpen ? 'flex' : 'none';
        if (isOpen && !initialized) {
            setTimeout(initializeChat, 100);
            initialized = true;
        }
    }
    
    function initializeChat() {
        messagesContainer.innerHTML = '';
        currentFormStep = -1;
        formData = {};
        currentWorkflow = null;
        selectedTreatment = null;
        showTreatmentOptions = false;
        showCallbackForm = false;
        callbackData = {};
        currentCallbackField = -1;
        showCallbackInput = false;
        callbackInput = '';
        showTreatmentChat = false;
        treatmentChatInput = '';
        treatmentChatMessages = [];
        treatmentUserEmail = '';
        selectedTreatmentOption = null;
        isInSuggestionFlow = false;

        // A visitor with a live chat in progress goes straight back into it.
        const savedLiveChat = botConfig.liveChatEnabled === true ? readSavedLiveChat() : null;
        if (savedLiveChat) {
            resumeLiveChat(savedLiveChat, showOpeningMessages).then((resumed) => {
                if (resumed) addLiveChatNotice('Welcome back. Your chat with our team continues below.');
            });
            return;
        }
        showOpeningMessages();
    }

    function showOpeningMessages() {
        botConfig.openingMessages.forEach((msg, index) => {
            setTimeout(() => {
                addBotMessage(msg.text, msg.showAvatar);
                if (index === botConfig.openingMessages.length - 1) {
                    setTimeout(showAppointmentOptions, 1000);
                }
            }, index * 1200);
        });
    }
    
    // Simple markdown parser for bot messages
    function parseMarkdown(text) {
        if (!text) return '';
        
        // Convert markdown to HTML
        let html = text;
        
        // Bold: **text** or __text__
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
        
        // Italic: *text* or _text_
        html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
        html = html.replace(/_(.+?)_/g, '<em>$1</em>');
        
        // Line breaks
        html = html.replace(/\n/g, '<br>');
        
        // Numbered lists: 1. item
        html = html.replace(/^(\d+\.\s+)(.+)$/gm, '<div style="margin-left:16px;margin-bottom:4px;">$1$2</div>');
        
        // Bullet lists: - item or * item
        html = html.replace(/^[-*]\s+(.+)$/gm, '<div style="margin-left:16px;margin-bottom:4px;">• $1</div>');
        
        // Links: [text](url)
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" style="color:' + botConfig.themeColor + ';text-decoration:underline;">$1</a>');
        
        return html;
    }
    
    function addBotMessage(text, showAvatar = true) {
        chatHistory.push({ role: 'bot', message: text });
        const messageDiv = document.createElement('div');
        messageDiv.className = 'flossy-slide-in';
        messageDiv.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;align-items:flex-start;';
        
        // Parse markdown
        const formattedText = parseMarkdown(text);
        
        messageDiv.innerHTML = `
            ${showAvatar ? `<img src="${botConfig.avatar}" alt="Bot" style="width:32px;height:32px;border-radius:50%;flex-shrink:0;">` : '<div style="width:32px;"></div>'}
            <div style="flex:1;">
                <div style="background:white;color:#374151;padding:12px 16px;border-radius:20px;border-radius-top-left:6px;box-shadow:0 1px 2px rgba(0,0,0,0.05);border:1px solid #f3f4f6;margin-bottom:4px;max-width:280px;font-size:14px;line-height:1.5;">${formattedText}</div>
                <div style="font-size:11px;color:#9ca3af;margin-left:4px;">Just now</div>
            </div>
        `;
        messagesContainer.appendChild(messageDiv);
        scrollToBottom();
    }
    
    function addUserMessage(text, attachmentsHtml = '') {
        chatHistory.push({ role: 'user', message: text });
        const messageDiv = document.createElement('div');
        messageDiv.className = 'flossy-slide-in';
        messageDiv.style.cssText = 'display:flex;justify-content:flex-end;margin-bottom:16px;';
        messageDiv.innerHTML = `
            <div style="max-width:80%;display:flex;flex-direction:column;align-items:flex-end;">
                ${attachmentsHtml}
                ${text ? `<div style="background:${botConfig.themeColor};color:white;padding:12px 16px;border-radius:20px;border-radius-top-right:6px;margin-bottom:4px;box-shadow:0 1px 2px rgba(0,0,0,0.1);font-size:14px;white-space:pre-wrap;word-break:break-word;">${text}</div>` : ''}
                <div style="font-size:11px;color:#9ca3af;text-align:right;margin-right:4px;">Just now</div>
            </div>
        `;
        messagesContainer.appendChild(messageDiv);
        scrollToBottom();
    }
    
    function showTypingIndicator() {
        if (isTyping) return;
        isTyping = true;
        
        const typingDiv = document.createElement('div');
        typingDiv.className = 'flossy-typing-indicator flossy-slide-in';
        typingDiv.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;align-items:flex-start;';
        typingDiv.innerHTML = `
            <img src="${botConfig.avatar}" alt="Bot" style="width:32px;height:32px;border-radius:50%;flex-shrink:0;">
            <div style="background:white;padding:12px 16px;border-radius:20px;border-radius-top-left:6px;box-shadow:0 1px 2px rgba(0,0,0,0.05);border:1px solid #f3f4f6;">
                <div style="display:flex;gap:4px;">
                    <div class="flossy-typing" style="width:6px;height:6px;background:#9ca3af;border-radius:50%;display:inline-block;"></div>
                    <div class="flossy-typing" style="width:6px;height:6px;background:#9ca3af;border-radius:50%;display:inline-block;animation-delay:0.2s;"></div>
                    <div class="flossy-typing" style="width:6px;height:6px;background:#9ca3af;border-radius:50%;display:inline-block;animation-delay:0.4s;"></div>
                </div>
            </div>
        `;
        messagesContainer.appendChild(typingDiv);
        scrollToBottom();
        
        return typingDiv;
    }
    
    function hideTypingIndicator() {
        const typingDiv = messagesContainer.querySelector('.flossy-typing-indicator');
        if (typingDiv) {
            typingDiv.remove();
        }
        isTyping = false;
    }
    
    function scrollToBottom() {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
    
    // Optional "Chat on WhatsApp" option, shown under the main menu when the bot has a
    // WhatsApp number (botConfig.whatsappNumber). wa.me takes the international number as
    // digits only, so strip spaces/+/dashes and a leading 00. It is a plain link, not a
    // menu option, so clicking it opens WhatsApp in a new tab and leaves the menu in place.
    function getWhatsAppLink() {
        const digits = String(botConfig.whatsappNumber || '').replace(/\D/g, '').replace(/^00/, '');
        return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : '';
    }

    function whatsAppOptionHTML() {
        const link = getWhatsAppLink();
        if (!link) return '';
        return `
            <a href="${link}" target="_blank" rel="noopener noreferrer" class="flossy-whatsapp-option"
               style="display:flex;align-items:center;justify-content:center;gap:8px;background:#25D366;color:white;padding:12px;border-radius:12px;margin-top:4px;margin-bottom:8px;font-size:14px;font-weight:600;text-decoration:none;transition:opacity 0.2s;"
               onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex-shrink:0;"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                Chat on WhatsApp
            </a>
        `;
    }

    // ─── Website live chat ("Talk to an agent") ─────────────────────────────
    // Shown when the bot has liveChatEnabled. The visitor gives name, email and phone, the
    // chat starts (which also adds a lead in Flossly and notifies the practice's team), and
    // from then on the input box sends to the team instead of the bot. Team replies come
    // from the Bot Builder's Live Chat tab and are picked up by polling. The conversation id
    // and its secret token are kept in localStorage so a returning visitor continues it.
    let liveChat = null; // { conversationId, token, lastId, renderedIds:Set, timer }
    const LIVE_CHAT_STORAGE_KEY = `flossy_livechat_${botId}`;

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    // Files and pictures in the live chat: pictures show as a preview, other files as a
    // card with the name and size. Both open in a new tab.
    const LIVE_CHAT_MAX_FILE_BYTES = 10 * 1024 * 1024;
    const LIVE_CHAT_MAX_FILES = 5;

    function formatFileSize(bytes) {
        const n = Number(bytes) || 0;
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
        return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }

    function liveChatAttachmentsHTML(attachments) {
        if (!Array.isArray(attachments) || !attachments.length) return '';
        return attachments.map(a => {
            const url = String(a && a.url || '');
            if (!/^https?:\/\//i.test(url)) return '';
            const href = escapeHtml(url);
            const name = escapeHtml(a.name || 'File');
            if (a.category === 'image') {
                return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="display:block;margin-bottom:4px;"><img src="${href}" alt="${name}" style="display:block;max-width:220px;max-height:220px;border-radius:14px;border:1px solid #e5e7eb;object-fit:cover;"></a>`;
            }
            return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:10px;width:fit-content;max-width:240px;background:white;border:1px solid #e5e7eb;border-radius:12px;padding:10px 12px;margin-bottom:4px;text-decoration:none;color:#374151;">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${botConfig.themeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0;"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
                <span style="min-width:0;"><span style="display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${name}</span><span style="display:block;font-size:11px;color:#9ca3af;">${formatFileSize(a.size)}</span></span>
            </a>`;
        }).join('');
    }

    async function sendLiveChatFiles(fileList) {
        if (!liveChat) return;
        const files = Array.from(fileList || []);
        if (!files.length) return;
        if (files.length > LIVE_CHAT_MAX_FILES) {
            addLiveChatNotice(`You can send up to ${LIVE_CHAT_MAX_FILES} files at a time.`);
            return;
        }
        const tooBig = files.find(f => f.size > LIVE_CHAT_MAX_FILE_BYTES);
        if (tooBig) {
            addLiveChatNotice(`${escapeHtml(tooBig.name)} is larger than 10 MB.`);
            return;
        }
        const form = new FormData();
        form.append('botId', botId);
        form.append('conversationId', String(liveChat.conversationId));
        form.append('token', liveChat.token);
        files.forEach(f => form.append('file', f, f.name));

        const pending = document.createElement('div');
        pending.style.cssText = 'text-align:right;font-size:12px;color:#6b7280;margin:0 4px 12px;';
        pending.textContent = files.length === 1 ? `Sending ${files[0].name}…` : `Sending ${files.length} files…`;
        messagesContainer.appendChild(pending);
        scrollToBottom();
        try {
            const response = await fetch(`${API_BASE}/api/livechat/upload/${encodeURIComponent(botId)}`, { method: 'POST', body: form });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data.success === false || (data.code !== undefined && data.code !== 0)) {
                throw new Error(data.message || 'Upload failed');
            }
            pending.remove();
            renderLiveChatMessage(data.data);
        } catch (err) {
            pending.remove();
            addLiveChatNotice(escapeHtml(err.message && err.message !== 'Failed to fetch' ? err.message : "Your file didn't send. Please try again."));
            console.error('Live chat upload failed:', err);
        }
    }

    function setLiveChatInputMode(active) {
        attachBtn.style.display = active ? 'flex' : 'none';
    }

    function readSavedLiveChat() {
        try {
            const saved = JSON.parse(localStorage.getItem(LIVE_CHAT_STORAGE_KEY) || 'null');
            return saved && saved.conversationId && saved.token ? saved : null;
        } catch (e) { return null; }
    }

    function saveLiveChat(session) {
        try {
            if (session) localStorage.setItem(LIVE_CHAT_STORAGE_KEY, JSON.stringify(session));
            else localStorage.removeItem(LIVE_CHAT_STORAGE_KEY);
        } catch (e) { /* storage blocked: chat still works for this page view */ }
    }

    async function liveChatRequest(path, body) {
        const response = await fetch(`${API_BASE}/api/livechat/${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ botId, ...body })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false || (data.code !== undefined && data.code !== 0)) {
            throw new Error(data.message || data.error || 'Request failed');
        }
        return data.data;
    }

    function liveChatOptionHTML() {
        if (botConfig.liveChatEnabled !== true) return '';
        return `
            <div class="flossy-livechat-option"
                 style="display:flex;align-items:center;justify-content:center;gap:8px;background:white;color:${botConfig.themeColor};border:1.5px solid ${botConfig.themeColor};padding:12px;border-radius:12px;margin-top:4px;margin-bottom:8px;font-size:14px;font-weight:600;cursor:pointer;transition:opacity 0.2s;"
                 onmouseover="this.style.opacity='0.85'" onmouseout="this.style.opacity='1'">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0;"><path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/></svg>
                Talk to an agent
            </div>
        `;
    }

    function bindLiveChatOption(optionsDiv) {
        const el = optionsDiv.querySelector('.flossy-livechat-option');
        if (!el) return;
        el.addEventListener('click', () => {
            optionsDiv.remove();
            addUserMessage('Talk to an agent');
            const saved = readSavedLiveChat();
            if (saved) {
                resumeLiveChat(saved);
            } else {
                showLiveChatForm();
            }
        });
    }

    function addAgentMessage(text, senderName, attachments = []) {
        chatHistory.push({ role: 'agent', message: text });
        const messageDiv = document.createElement('div');
        messageDiv.className = 'flossy-slide-in';
        messageDiv.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;align-items:flex-start;';
        messageDiv.innerHTML = `
            <img src="${botConfig.avatar}" alt="Team" style="width:32px;height:32px;border-radius:50%;flex-shrink:0;">
            <div style="flex:1;">
                <div style="font-size:11px;color:#6b7280;margin:0 0 4px 4px;font-weight:600;">${escapeHtml(senderName || botConfig.companyName || 'Team')}</div>
                ${liveChatAttachmentsHTML(attachments)}
                ${text ? `<div style="display:inline-block;width:fit-content;background:white;color:#374151;padding:12px 16px;border-radius:20px;box-shadow:0 1px 2px rgba(0,0,0,0.05);border:1px solid #f3f4f6;margin-bottom:4px;max-width:280px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(text)}</div>` : ''}
                <div style="font-size:11px;color:#9ca3af;margin-left:4px;">Just now</div>
            </div>
        `;
        messagesContainer.appendChild(messageDiv);
        scrollToBottom();
    }

    function addLiveChatNotice(html) {
        const div = document.createElement('div');
        div.className = 'flossy-slide-in flossy-livechat-notice';
        div.style.cssText = 'text-align:center;font-size:12px;color:#6b7280;margin:4px 0 16px;';
        div.innerHTML = html;
        messagesContainer.appendChild(div);
        const endLink = div.querySelector('.flossy-livechat-end');
        if (endLink) endLink.addEventListener('click', endLiveChat);
        scrollToBottom();
    }

    function showLiveChatForm() {
        const formDiv = document.createElement('div');
        formDiv.className = 'flossy-slide-in';
        formDiv.style.cssText = 'margin-bottom:16px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:12px;padding:14px;';
        const inputStyle = 'width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;margin-bottom:8px;font-family:inherit;outline:none;';
        formDiv.innerHTML = `
            <div style="font-size:14px;font-weight:600;color:#374151;margin-bottom:10px;">Chat with our team</div>
            <input class="flossy-lc-name" type="text" placeholder="Your name *" style="${inputStyle}">
            <input class="flossy-lc-email" type="email" placeholder="Email *" style="${inputStyle}">
            <input class="flossy-lc-phone" type="tel" placeholder="Phone number *" style="${inputStyle}">
            <textarea class="flossy-lc-message" rows="2" placeholder="How can we help?" style="${inputStyle}resize:none;"></textarea>
            <div class="flossy-lc-error" style="display:none;color:#dc2626;font-size:12px;margin-bottom:8px;"></div>
            <button type="button" class="flossy-lc-start" style="width:100%;background:${botConfig.themeColor};color:white;border:none;padding:11px;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;">Start chat</button>
        `;
        messagesContainer.appendChild(formDiv);
        scrollToBottom();

        const field = (cls) => formDiv.querySelector(cls);
        const errorEl = field('.flossy-lc-error');
        const startBtn = field('.flossy-lc-start');
        const showError = (msg) => { errorEl.textContent = msg; errorEl.style.display = 'block'; };

        startBtn.addEventListener('click', async () => {
            const name = field('.flossy-lc-name').value.trim();
            const email = field('.flossy-lc-email').value.trim();
            const phone = field('.flossy-lc-phone').value.trim();
            const message = field('.flossy-lc-message').value.trim();
            if (!name || !email || !phone) return showError('Please enter your name, email and phone number.');
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError('Please enter a valid email address.');
            errorEl.style.display = 'none';
            startBtn.disabled = true;
            startBtn.textContent = 'Connecting…';
            try {
                const data = await liveChatRequest('start', { name, email, phone, message, pageUrl: window.location.href });
                formDiv.remove();
                const session = { conversationId: data.conversationId, token: data.token };
                saveLiveChat(session);
                if (message) addUserMessage(message);
                beginLiveChat(session, data.messages || []);
                addBotMessage(`Thanks ${name}! You're now chatting with our team. Someone will reply here shortly.`);
            } catch (err) {
                startBtn.disabled = false;
                startBtn.textContent = 'Start chat';
                showError("Sorry, we couldn't start the chat. Please try again.");
                console.error('Live chat start failed:', err);
            }
        });
    }

    function beginLiveChat(session, initialMessages) {
        stopLiveChatPolling();
        liveChat = { ...session, lastId: 0, renderedIds: new Set(), timer: null };
        initialMessages.forEach(m => { liveChat.renderedIds.add(m.id); liveChat.lastId = Math.max(liveChat.lastId, m.id); });
        addLiveChatNotice(`You're chatting with our team · <a href="#" class="flossy-livechat-end" style="color:${botConfig.themeColor};">End chat</a>`);
        input.placeholder = 'Type a message to our team…';
        setLiveChatInputMode(true);
        scheduleLiveChatPoll();
    }

    async function resumeLiveChat(session, onFail = showLiveChatForm) {
        try {
            const data = await liveChatRequest('messages', { conversationId: session.conversationId, token: session.token, afterId: 0 });
            beginLiveChat(session, []);
            (data.messages || []).forEach(renderLiveChatMessage);
            return true;
        } catch (err) {
            // Conversation gone or token no longer valid: start fresh.
            saveLiveChat(null);
            liveChat = null;
            setLiveChatInputMode(false);
            onFail();
            return false;
        }
    }

    function renderLiveChatMessage(m) {
        if (!liveChat || liveChat.renderedIds.has(m.id)) return;
        liveChat.renderedIds.add(m.id);
        liveChat.lastId = Math.max(liveChat.lastId, m.id);
        if (m.senderType === 'agent') addAgentMessage(m.message, m.senderName, m.attachments);
        else if (m.senderType === 'system') addLiveChatNotice(escapeHtml(m.message));
        else addUserMessage(escapeHtml(m.message), liveChatAttachmentsHTML(m.attachments));
    }

    function scheduleLiveChatPoll() {
        if (!liveChat) return;
        clearTimeout(liveChat.timer);
        liveChat.timer = setTimeout(pollLiveChat, isOpen ? 4000 : 15000);
    }

    async function pollLiveChat() {
        if (!liveChat) return;
        try {
            const data = await liveChatRequest('messages', { conversationId: liveChat.conversationId, token: liveChat.token, afterId: liveChat.lastId });
            (data.messages || []).forEach(renderLiveChatMessage);
        } catch (err) {
            console.warn('Live chat poll failed:', err.message);
        }
        scheduleLiveChatPoll();
    }

    function stopLiveChatPolling() {
        if (liveChat && liveChat.timer) clearTimeout(liveChat.timer);
    }

    async function sendLiveChatMessage(text) {
        try {
            const created = await liveChatRequest('send', { conversationId: liveChat.conversationId, token: liveChat.token, message: text });
            if (created && created.id) {
                liveChat.renderedIds.add(created.id);
                liveChat.lastId = Math.max(liveChat.lastId, created.id);
            }
        } catch (err) {
            addLiveChatNotice("Your message didn't send. Please try again.");
            console.error('Live chat send failed:', err);
        }
    }

    function endLiveChat(e) {
        if (e) e.preventDefault();
        stopLiveChatPolling();
        // Tell the team the visitor left (best effort; the chat ends here either way).
        if (liveChat) {
            liveChatRequest('end', { conversationId: liveChat.conversationId, token: liveChat.token })
                .catch(err => console.warn('Live chat end failed:', err.message));
        }
        liveChat = null;
        saveLiveChat(null);
        setLiveChatInputMode(false);
        input.placeholder = "Type your question and I'll assist you…";
        addBotMessage('Chat ended. You can start a new one any time.');
        setTimeout(showAppointmentOptions, 800);
    }

    function showAppointmentOptions() {
        // General Business mode — show pain points
        if (botConfig.useCase === 'general') {
            showPainPointOptions();
            return;
        }

        // Dental mode — original flow
        const optionsDiv = document.createElement('div');
        optionsDiv.className = 'flossy-slide-in';
        optionsDiv.style.cssText = 'margin-bottom:16px;';

        let optionsHTML = '<div style="margin-bottom:12px;font-weight:bold;color:#374151;">Please select an option:</div>';

        const dentalMenuButtons = botConfig.dentalMenuButtons || {};
        const appointmentOptions = [
            { text: dentalMenuButtons.newPatient || 'I am a NEW PATIENT and would like to send an ENQUIRY', type: 'callback' }
        ];

        if (botConfig.treatmentFlow && botConfig.treatmentFlow.options && botConfig.treatmentFlow.options.length > 0) {
            botConfig.treatmentFlow.options.forEach(option => {
                appointmentOptions.push({
                    text: `I am interested in ${option.name}${option.description ? ` (${option.description.substring(0, 50)}${option.description.length > 50 ? '...' : ''})` : ''}`,
                    type: 'treatment',
                    treatmentName: option.name
                });
            });
        } else {
            appointmentOptions.push(
                { text: 'I am interested in INVISALIGN®', type: 'treatment', treatmentName: 'INVISALIGN®' },
                { text: 'I am interested in DENTAL IMPLANTS', type: 'treatment', treatmentName: 'DENTAL IMPLANTS' },
                { text: 'I am interested in ORTHODONTICS', type: 'treatment', treatmentName: 'ORTHODONTICS' },
                { text: 'I am interested in COSMETIC DENTISTRY', type: 'treatment', treatmentName: 'COSMETIC DENTISTRY' },
                { text: 'I would like to enquire about an OTHER dental treatment or service', type: 'treatment', treatmentName: 'OTHER' }
            );
        }

        appointmentOptions.push(
            { text: dentalMenuButtons.emergency || 'I need an emergency dental appointment', type: 'appointment', isEmergency: true },
            { text: dentalMenuButtons.existingPatient || 'I am an existing patient (book / amend / cancel an appointment, update your details or send an enquiry)', type: 'appointment', isExisting: true }
        );

        appointmentOptions.forEach(option => {
            const treatmentAttr = option.treatmentName ? `data-treatment="${option.treatmentName}"` : '';
            const emergencyAttr = option.isEmergency ? `data-emergency="true"` : '';
            const existingAttr = option.isExisting ? `data-existing="true"` : '';
            optionsHTML += `
                <div class="flossy-option" data-type="${option.type}" data-text="${option.text}"
                     ${treatmentAttr} ${emergencyAttr} ${existingAttr}
                     style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:center;gap:12px;">
                    <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                        <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                    </div>
                    <span style="font-size:14px;color:#374151;font-weight:500;">${option.text}</span>
                </div>
            `;
        });
        optionsHTML += liveChatOptionHTML();
        optionsHTML += whatsAppOptionHTML();
        optionsDiv.innerHTML = optionsHTML;
        messagesContainer.appendChild(optionsDiv);
        bindLiveChatOption(optionsDiv);
        scrollToBottom();

        optionsDiv.querySelectorAll('.flossy-option').forEach(option => {
            option.addEventListener('click', function() {
                const type = this.getAttribute('data-type');
                const text = this.getAttribute('data-text');
                const treatmentName = this.getAttribute('data-treatment');
                const isEmergency = this.getAttribute('data-emergency') === 'true';
                const isExisting = this.getAttribute('data-existing') === 'true';
                selectOption(type, text, treatmentName, isEmergency, isExisting);
            });
            option.addEventListener('mouseenter', function() {
                this.style.borderColor = '#d1d5db';
                this.style.transform = 'scale(1.02)';
                this.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.opacity = '1';
                innerCircle.style.transform = 'scale(1)';
            });
            option.addEventListener('mouseleave', function() {
                this.style.borderColor = '#e5e7eb';
                this.style.transform = 'scale(1)';
                this.style.boxShadow = 'none';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.opacity = '0';
                innerCircle.style.transform = 'scale(0)';
            });
        });
    }

    function showPainPointOptions() {
        const points = (botConfig.painPoints || []).filter(p => p.name && p.name.trim());
        if (points.length === 0) return;

        const optionsDiv = document.createElement('div');
        optionsDiv.className = 'flossy-slide-in';
        optionsDiv.style.cssText = 'margin-bottom:16px;';

        let optionsHTML = `<div style="margin-bottom:12px;font-weight:bold;color:#374151;">Which of these sounds most like your practice right now?</div>`;
        points.forEach((point, i) => {
            optionsHTML += `
                <div class="flossy-painpoint-option" data-index="${i}"
                     style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:center;gap:12px;">
                    <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                        <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                    </div>
                    <span style="font-size:14px;color:#374151;font-weight:500;">${point.name}</span>
                </div>
            `;
        });
        optionsHTML += liveChatOptionHTML();
        optionsHTML += whatsAppOptionHTML();
        optionsDiv.innerHTML = optionsHTML;
        messagesContainer.appendChild(optionsDiv);
        bindLiveChatOption(optionsDiv);
        scrollToBottom();

        optionsDiv.querySelectorAll('.flossy-painpoint-option').forEach(el => {
            el.addEventListener('click', function() {
                const index = parseInt(this.getAttribute('data-index'));
                const point = points[index];
                optionsDiv.remove();
                addUserMessage(point.name);
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage(point.botResponse || "Thanks for sharing that! Let me show you how we can help.");
                    if (botConfig.meetingLink) {
                        setTimeout(() => {
                            showDemoLinkButton();
                        }, 1000);
                    }
                }, 1500);
            });
            el.addEventListener('mouseenter', function() {
                this.style.borderColor = '#d1d5db';
                this.style.transform = 'scale(1.02)';
                this.style.boxShadow = '0 4px 6px -1px rgba(0,0,0,0.1)';
                const inner = this.querySelector('div div');
                inner.style.opacity = '1';
                inner.style.transform = 'scale(1)';
            });
            el.addEventListener('mouseleave', function() {
                this.style.borderColor = '#e5e7eb';
                this.style.transform = 'scale(1)';
                this.style.boxShadow = 'none';
                const inner = this.querySelector('div div');
                inner.style.opacity = '0';
                inner.style.transform = 'scale(0)';
            });
        });
    }

    function showDemoLinkButton() {
        const ctaDiv = document.createElement('div');
        ctaDiv.className = 'flossy-slide-in';
        ctaDiv.style.cssText = 'margin-bottom:16px;display:flex;gap:12px;align-items:flex-start;';
        ctaDiv.innerHTML = `
            <div style="width:32px;flex-shrink:0;"></div>
            <div>
                <a href="${botConfig.meetingLink}" target="_blank" rel="noopener noreferrer"
                   style="display:inline-block;background:${botConfig.themeColor};color:white;font-size:14px;font-weight:600;padding:10px 20px;border-radius:12px;text-decoration:none;transition:opacity 0.2s;"
                   onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
                    📅 Book a Demo
                </a>
                <div style="font-size:11px;color:#9ca3af;margin-top:4px;margin-left:4px;">Just now</div>
            </div>
        `;
        messagesContainer.appendChild(ctaDiv);
        scrollToBottom();
    }
    
    function selectOption(type, text, treatmentName, isEmergency, isExisting) {
        // Remove options
        const optionsDiv = messagesContainer.querySelector('.flossy-slide-in:last-child');
        if (optionsDiv) optionsDiv.remove();
        
        addUserMessage(text);
        
        if (type === 'appointment') {
            currentWorkflow = 'appointment';
            const typingDiv = showTypingIndicator();
            setTimeout(() => {
                hideTypingIndicator();
                addBotMessage(botConfig.appointmentGreeting);
                setTimeout(() => {
                    startAppointmentFlow();
                }, 1000);
            }, 1500);
        } else if (type === 'treatment') {
            currentWorkflow = 'treatment';
            
            // If a specific treatment was selected, skip to showing that treatment directly
            if (treatmentName) {
                // Find the treatment in the config
                const treatment = botConfig.treatmentFlow.options.find(opt => opt.name === treatmentName);
                if (treatment) {
                    selectedTreatment = treatment;
                    const typingDiv = showTypingIndicator();
                    setTimeout(() => {
                        hideTypingIndicator();
                        setTimeout(() => {
                            showTreatmentActions();
                        }, 500);
                    }, 1000);
                } else {
                    // Fallback to showing all treatment options if not found
                    const typingDiv = showTypingIndicator();
                    setTimeout(() => {
                        hideTypingIndicator();
                        addBotMessage('Hi! I\'m here to answer questions about our dental treatments. What treatment are you interested in learning more about?');
                        setTimeout(() => {
                            showTreatmentOptionsUI();
                        }, 1000);
                    }, 1500);
                }
            } else {
                // No specific treatment, show all options
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage('Hi! I\'m here to answer questions about our dental treatments. What treatment are you interested in learning more about?');
                    setTimeout(() => {
                        showTreatmentOptionsUI();
                    }, 1000);
                }, 1500);
            }
        } else if (type === 'callback') {
            currentWorkflow = 'callback';
            const typingDiv = showTypingIndicator();
            setTimeout(() => {
                hideTypingIndicator();
                addBotMessage('You\'d like a callback from our team—happy to arrange that! Let me collect a few details from you.');
                setTimeout(() => {
                    startCallbackFlow();
                }, 1000);
            }, 1500);
        }
    }
    
    function showTreatmentActions() {
        // Show treatment-specific action options directly
        const typingDiv = showTypingIndicator();
        setTimeout(() => {
            hideTypingIndicator();
            const treatmentName = selectedTreatment ? selectedTreatment.name : 'this treatment';
            addBotMessage(`Great! You're interested in ${treatmentName}. How can I help you with this?`);
            setTimeout(() => {
                showTreatmentActionOptions();
            }, 1000);
        }, 1500);
    }
    
    function startAppointmentFlow() {
        // Don't reset formData if it already has data from previous flows
        // Only reset if starting fresh
        if (Object.keys(formData).length === 0) {
            formData = {};
        }
        
        // Find the first field that doesn't have data
        let startFieldIndex = 0;
        for (let i = 0; i < botConfig.appointmentFlow.fields.length; i++) {
            const field = botConfig.appointmentFlow.fields[i];
            if (!formData[field.name]) {
                startFieldIndex = i;
                break;
            }
        }
        
        currentFormStep = startFieldIndex;
        
        // Hide input field during appointment flow
        inputArea.style.display = 'none';
        
        // If we have some data, show a message
        if (formData.fullName || formData.contact || formData.phone) {
            addBotMessage('Great! I have some of your details already. Let me collect the remaining information.');
        }
        
        showNextFormField();
    }
    
    function showNextFormField() {
        if (currentFormStep >= botConfig.appointmentFlow.fields.length) {
            if (currentWorkflow === 'treatment') {
                completeTreatment();
            } else {
                completeAppointment();
            }
            return;
        }
        
        const field = botConfig.appointmentFlow.fields[currentFormStep];
        
        // Check if we already have this field's data
        if (formData[field.name]) {
            // Skip this field and move to next
            currentFormStep++;
            showNextFormField();
            return;
        }
        
        // Add friendly question before showing the field
        let question = '';
        if (field.name === 'fullName') {
            // Skip question for first field since it's already asked in appointmentGreeting
            question = '';
        } else if (field.name === 'contact') {
            question = 'Great! What\'s your email address?';
        } else if (field.name === 'phone') {
            question = 'Perfect! And what\'s the best phone number to reach you?';
        } else if (field.name === 'preferredDate') {
            question = 'Excellent! What date would work best for your appointment?';
        } else if (field.name === 'preferredTime') {
            question = 'Perfect! What time would you prefer?';
        }
        
        // Show the question first
        if (question) {
            addBotMessage(question);
        }
        
        // Then show the field after a short delay
        setTimeout(() => {
            const fieldDiv = document.createElement('div');
            fieldDiv.className = 'flossy-form-container flossy-slide-in';
            fieldDiv.style.cssText = 'margin-bottom:16px;';
            
            let inputType = field.type;
            let placeholder = `Enter your ${field.label.toLowerCase()}`;
            
            if (field.type === 'email') {
                placeholder = 'example@email.com';
            } else if (field.type === 'tel') {
                placeholder = '+1 (555) 123-4567';
            } else if (field.type === 'date') {
                placeholder = 'Select date';
            } else if (field.type === 'time') {
                placeholder = 'Select time';
            }
            
            fieldDiv.innerHTML = `
                <div class="flossy-form-container">
                    <div class="flossy-form-field-wrapper">
                        <input class="flossy-form-field" type="${inputType}" placeholder="${placeholder}" 
                               ${field.required ? 'required' : ''}>
                    </div>
                    <button class="flossy-form-send-btn" type="button">
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style="stroke-width:2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" transform="rotate(90 12 12)"/>
                        </svg>
                    </button>
                </div>
            `;
            
            messagesContainer.appendChild(fieldDiv);
            scrollToBottom();
            
            const input = fieldDiv.querySelector('.flossy-form-field');
            const sendBtn = fieldDiv.querySelector('.flossy-form-send-btn');
            
            // Focus the input
            setTimeout(() => input.focus(), 100);
            
            // Add event listeners and submit logic here
            setupFieldEventListeners(input, sendBtn, field, fieldDiv);
        }, 1000);
    }
    
    function setupFieldEventListeners(input, sendBtn, field, fieldDiv) {
        
        function submitField() {
            const value = input.value.trim();
            if (!value && field.required) {
                input.style.borderColor = '#ef4444';
                input.focus();
                return;
            }
            
            // Store the value
            formData[field.name] = value;
            
            // Remove the form field
            fieldDiv.remove();
            
            // Add user message
            addUserMessage(value);
            
            // Show bot response
            const typingDiv = showTypingIndicator();
            setTimeout(() => {
                hideTypingIndicator();
                
                let response = '';
                if (field.name === 'fullName') {
                    if (currentWorkflow === 'treatment') {
                        response = `Thanks ${value}! 😊`;
                    } else {
                        response = `Thanks ${value}! 😊`;
                    }
                } else if (field.name === 'contact') {
                    if (currentWorkflow === 'treatment') {
                        response = `Perfect! I've got your contact info.`;
                        if (botConfig.privacyPolicyUrl) {
                            response += `\n\nWe take privacy and your data very seriously and do not share it. See our <a href="${botConfig.privacyPolicyUrl}" target="_blank" style="color:${botConfig.themeColor};">privacy policy</a>.`;
                        }
                        response += `\n\nI'll also need your phone number for follow-up.`;
                    } else {
                        response = `Perfect! I have your email as ${value}.`;
                        if (botConfig.privacyPolicyUrl) {
                            response += `\n\nWe take privacy and your data very seriously and do not share it. See our <a href="${botConfig.privacyPolicyUrl}" target="_blank" style="color:${botConfig.themeColor};">privacy policy</a>.`;
                        }
                    }
                } else if (field.name === 'phone') {
                    if (currentWorkflow === 'treatment') {
                        response = `Thank you! We'll send the details shortly. If you'd like a call from our team, just type 'callback.'`;
                    } else {
                        response = `Great! I have your phone number.`;
                    }
                } else if (field.name === 'preferredDate') {
                    response = `Excellent! You'd like to book for ${value}.`;
                } else if (field.name === 'preferredTime') {
                    response = `Perfect! Let me check availability for ${value}.`;
                    
                    // Lead creation is handled in completeAppointment() so that a lead is attempted
                    // even if the appointment booking API/webhook fails.
                }
                
                addBotMessage(response);
                
                // Move to next field
                currentFormStep++;
                
                // For treatment flow, after phone field, complete treatment first
                if (currentWorkflow === 'treatment' && field.name === 'phone') {
                    setTimeout(() => {
                        completeTreatment();
                    }, 1000);
                } else {
                    setTimeout(() => {
                        showNextFormField();
                    }, 1000);
                }
            }, 800);
        }
        
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && e.target.value.trim()) {
                submitField();
            }
        });
        
        sendBtn.addEventListener('click', () => {
            if (input.value.trim()) {
                submitField();
            }
        });
    }
    
    function completeAppointment() {
        const typingDiv = showTypingIndicator();
        
        // Get user's timezone
        const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        
        // Format date to YYYY-MM-DD if needed
        let formattedDate = formData.preferredDate;
        if (formData.preferredDate && !formData.preferredDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
            // Convert from other formats to YYYY-MM-DD
            const dateObj = new Date(formData.preferredDate);
            formattedDate = dateObj.toISOString().split('T')[0];
        }
        
        // Format time to HH:mm if needed (24-hour format)
        let formattedTime = formData.preferredTime;
        if (formData.preferredTime && !formData.preferredTime.match(/^\d{2}:\d{2}$/)) {
            // Handle various time formats
            const timeMatch = formData.preferredTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
            if (timeMatch) {
                let hours = parseInt(timeMatch[1]);
                const minutes = timeMatch[2];
                const ampm = timeMatch[3];
                
                if (ampm) {
                    if (ampm.toUpperCase() === 'PM' && hours !== 12) {
                        hours += 12;
                    } else if (ampm.toUpperCase() === 'AM' && hours === 12) {
                        hours = 0;
                    }
                }
                formattedTime = `${String(hours).padStart(2, '0')}:${minutes}`;
            }
        }
        
        // Split patient name into firstName and lastName
        const patientName = formData.fullName || '';
        const nameParts = patientName.trim().split(/\s+/);
        const firstName = nameParts[0] || '-';
        const lastName = nameParts.slice(1).join(' ') || '-';
        
        // Get treatment information if available
        // Default to "Checkup" if no treatment was selected
        const treatmentName = selectedTreatment ? selectedTreatment.name : 'Checkup';
        const treatmentDuration = selectedTreatment ? (selectedTreatment.defaultDuration || 30) : 30;
        
        // Prepare appointment data in Flossly API format
        const appointmentData = {
            type: 'appointment_booking',
            botId: botConfig.botId,
            // Patient information
            patient: {
                firstName: firstName,
                lastName: lastName,
                email: formData.contact || '',
                mobile: formData.phone || ''
            },
            // Appointment information
            appointment: {
                date: formattedDate,
                time: formattedTime,
                duration: treatmentDuration, // in minutes
                treatmentName: treatmentName,
                notes: `Appointment booked via chatbot`
            },
            // Additional metadata
            formData: formData, // Keep original for backward compatibility
            userTimezone: userTimezone,
            timestamp: new Date().toISOString()
        };
        
        // Send to both n8n webhook (for Google Calendar) AND Flossly API
        // First, send to n8n webhook (non-blocking)
        if (botConfig.webhookUrl) {
            sendToWebhook(appointmentData, (n8nResponse) => {
                // Log n8n response but don't block on it
                console.log('n8n webhook response:', n8nResponse);
            });
        }
        
        // Create lead data for Flossly Lead API (always attempt to create lead, independent of appointment API)
        const leadData = {
            botId: botConfig.botId,
            botName: botConfig.name,
            type: 'appointment_booking',
            comments: 'Appointment Booking',
            chatHistory: chatHistory,
            appointment: {
                date: formattedDate,
                time: formattedTime,
                duration: treatmentDuration,
                treatmentName: treatmentName,
                notes: `Appointment booking request via chatbot`
            },
            customer: {
                email: formData.contact || '',
                name: formData.fullName || '',
                phone: formData.phone || ''
            },
            company: {
                name: botConfig.companyName,
                ownerEmail: botConfig.companyOwnerEmail,
                phone: botConfig.companyPhone || '',
                website: botConfig.companyWebsite || '',
                address: '',
                tagline: '',
                logo: ''
            }
        };
        
        // Send to Flossly Lead API (non-blocking - lead creation should not block appointment flow)
        sendToFlosslyLeadAPI(leadData, (leadResponse) => {
            console.log('Lead creation attempt in appointment flow:', leadResponse);
        });
        
        // Send to Flossly API endpoint
        sendToFlosslyAPI(appointmentData, (response) => {
            hideTypingIndicator();
            
            if (response.success) {
                // Show confirmation message
                const dateDisplay = new Date(formattedDate).toLocaleDateString('en-US', { 
                    month: 'short', 
                    day: 'numeric', 
                    year: 'numeric' 
                });
                const timeDisplay = formattedTime;
                
                const confirmationMessage = `✅ I've reserved your appointment for ${dateDisplay} at ${timeDisplay}.\n\nYou'll receive a confirmation email shortly.`;
                
                addBotMessage(confirmationMessage);
                
                setTimeout(() => {
                    addBotMessage("Is there anything else I can help you with today? 😊");
                    setTimeout(() => {
                        showAppointmentOptions();
                    }, 1000);
                }, 2000);
            } else if (response.conflict || response.statusCode === 409) {
                // Handle time slot conflict (409 error)
                const dateDisplay = new Date(formattedDate).toLocaleDateString('en-US', { 
                    month: 'short', 
                    day: 'numeric', 
                    year: 'numeric' 
                });
                const timeDisplay = formattedTime;
                
                const conflictMessage = `⚠️ This time slot is already booked. Please select a different time.\n\nThe selected time (${timeDisplay} on ${dateDisplay}) is not available.\n\nWould you like to try another time?`;
                
                addBotMessage(conflictMessage);
                
                // Don't show suggestions if we're already in a suggestion flow (prevents loops)
                if (!isInSuggestionFlow) {
                    setTimeout(() => {
                        // Show suggestions if available (only if not already in suggestion flow)
                        if (response.suggestions && response.suggestions.length > 0) {
                            showAppointmentSuggestions(response.suggestions, response.availableSlots);
                        } else if (response.availableSlots && response.availableSlots.length > 0) {
                            showAppointmentSuggestions([], response.availableSlots);
                        } else {
                            // Ask for time again instead of going back to options
                            addBotMessage("Please select a different date and time for your appointment.");
                            setTimeout(() => {
                                // Clear the old date/time values from formData so user can re-enter
                                delete formData.preferredDate;
                                delete formData.preferredTime;
                                
                                // Go back to asking for preferred date
                                currentFormStep = botConfig.appointmentFlow.fields.findIndex(f => f.name === 'preferredDate');
                                if (currentFormStep === -1) {
                                    currentFormStep = 0; // Fallback to first field
                                }
                                showNextFormField();
                            }, 1000);
                        }
                    }, 1500);
                } else {
                    // If we're in suggestion flow and got conflict, just ask for different time
                    setTimeout(() => {
                        addBotMessage("Please select a different date and time for your appointment.");
                        
                        // Remove the suggestions div to prevent confusion
                        const suggestionsDiv = messagesContainer.querySelector('.flossy-suggestions');
                        if (suggestionsDiv) {
                            suggestionsDiv.remove();
                        }
                        
                        setTimeout(() => {
                            // Clear the old date/time values from formData so user can re-enter
                            delete formData.preferredDate;
                            delete formData.preferredTime;
                            
                            // Reset the suggestion flow flag
                            isInSuggestionFlow = false;
                            
                            // Go back to asking for preferred date
                            currentFormStep = botConfig.appointmentFlow.fields.findIndex(f => f.name === 'preferredDate');
                            if (currentFormStep === -1) {
                                currentFormStep = 0; // Fallback to first field
                            }
                            showNextFormField();
                        }, 1000);
                    }, 1500);
                }
            } else {
                // Show error message
                const errorMessage = response.message || "Sorry, there was an error booking your appointment. Please try again.";
                addBotMessage("❌ " + errorMessage);
                
                setTimeout(() => {
                    addBotMessage("Would you like to try booking again?");
                    showAppointmentOptions();
                }, 2000);
            }
        });
    }
    
    function completeTreatment() {
        const typingDiv = showTypingIndicator();
        
        // Prepare treatment enquiry data
        const treatmentData = {
            botId: botConfig.botId,
            botName: botConfig.name,
            type: 'brochure_request',
            comments: `Treatment Enquiry - ${selectedTreatment.name}`,
            treatment: {
                name: selectedTreatment.name,
                description: selectedTreatment.description,
                brochureUrl: selectedTreatment.brochureUrl || '',
                hasBrochureUrl: !!(selectedTreatment.brochureUrl && selectedTreatment.brochureUrl.trim())
            },
            customer: {
                email: formData.contact,
                name: formData.fullName,
                phone: formData.phone
            },
            company: {
                name: botConfig.companyName,
                ownerEmail: botConfig.companyOwnerEmail,
                phone: botConfig.companyPhone || '',
                website: botConfig.companyWebsite || '',
                address: '',
                tagline: '',
                logo: ''
            }
        };
        
        // Send to both n8n webhook (for Gmail brochure) AND Flossly Lead API
        // First, send to n8n webhook (non-blocking)
        if (botConfig.gmailBrochureUrl) {
            sendToTreatmentWebhook(treatmentData, (n8nResponse) => {
                // Log n8n response but don't block on it
                console.log('n8n treatment webhook response:', n8nResponse);
            });
        }
        
        // Send to Flossly Lead API endpoint (non-blocking - continue flow regardless of lead API result)
        treatmentData.chatHistory = chatHistory;
        sendToFlosslyLeadAPI(treatmentData, (leadResponse) => {
            console.log('Lead creation attempt in treatment flow:', leadResponse);
        });
        
        // Show success message to user (independent of lead creation)
        hideTypingIndicator();
        addBotMessage("✅ Perfect! I've sent you the brochure details. Our team will contact you shortly with more information.");
        
        setTimeout(() => {
            addBotMessage("If you'd like a call from our team, just type 'callback.'");
            setTimeout(() => {
                showCallbackInputField();
            }, 1000);
        }, 2000);
    }
    
    // Treatment workflow functions
    function showTreatmentOptionsUI() {
        const optionsDiv = document.createElement('div');
        optionsDiv.className = 'flossy-slide-in';
        optionsDiv.style.cssText = 'margin-bottom:16px;';
        
        let optionsHTML = '<div style="margin-bottom:12px;font-weight:bold;color:#374151;">Please select a treatment:</div>';
        botConfig.treatmentFlow.options.forEach((option, index) => {
            optionsHTML += `
                <div class="flossy-treatment-option" data-treatment='${JSON.stringify(option)}' 
                     style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:flex-start;gap:12px;">
                    <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:2px;">
                        <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                    </div>
                    <div style="flex:1;">
                        <div style="font-size:14px;color:#374151;font-weight:500;margin-bottom:2px;">${option.name}</div>
                        <div style="font-size:12px;color:#6b7280;">${option.description}</div>
                    </div>
                </div>
            `;
        });
        optionsDiv.innerHTML = optionsHTML;
        messagesContainer.appendChild(optionsDiv);
        scrollToBottom();
        
        // Add event listeners
        optionsDiv.querySelectorAll('.flossy-treatment-option').forEach(option => {
            option.addEventListener('click', function() {
                const treatment = JSON.parse(this.getAttribute('data-treatment'));
                selectTreatment(treatment);
            });
            option.addEventListener('mouseenter', function() {
                this.style.borderColor = '#d1d5db';
                this.style.transform = 'scale(1.02)';
                this.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.opacity = '1';
                innerCircle.style.transform = 'scale(1)';
            });
            option.addEventListener('mouseleave', function() {
                this.style.borderColor = '#e5e7eb';
                this.style.transform = 'scale(1)';
                this.style.boxShadow = 'none';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.opacity = '0';
                innerCircle.style.transform = 'scale(0)';
            });
        });
    }
    
    function selectTreatment(treatment) {
        selectedTreatment = treatment;
        
        // Remove treatment options
        const optionsDiv = messagesContainer.querySelector('.flossy-slide-in:last-child');
        if (optionsDiv) optionsDiv.remove();
        
        addUserMessage(treatment.name);
        
        // Show treatment info and options
        const typingDiv = showTypingIndicator();
        setTimeout(() => {
            hideTypingIndicator();
            addBotMessage(`${treatment.description}. Would you like me to send you a detailed brochure via email or help you schedule a free consultation with our dentist?`);
            
            setTimeout(() => {
                showTreatmentActionOptions();
            }, 1000);
        }, 1500);
    }
    
    function showTreatmentActionOptions() {
        const optionsDiv = document.createElement('div');
        optionsDiv.className = 'flossy-slide-in';
        optionsDiv.style.cssText = 'margin-bottom:16px;';
        
        const treatmentName = selectedTreatment ? selectedTreatment.name : 'this treatment';
        
        let optionsHTML = '<div style="margin-bottom:12px;font-weight:bold;color:#374151;">What would you like to do?</div>';
        optionsHTML += `
            <div class="flossy-treatment-action" data-action="brochure" 
                 style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:center;gap:12px;">
                <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                </div>
                <span style="font-size:14px;color:#374151;font-weight:500;">Send me information about ${treatmentName}</span>
            </div>
            <div class="flossy-treatment-action" data-action="consultation" 
                 style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:center;gap:12px;">
                <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                </div>
                <span style="font-size:14px;color:#374151;font-weight:500;">Book an appointment for ${treatmentName}</span>
            </div>
        `;
        optionsDiv.innerHTML = optionsHTML;
        messagesContainer.appendChild(optionsDiv);
        scrollToBottom();
        
        // Add event listeners
        optionsDiv.querySelectorAll('.flossy-treatment-action').forEach(option => {
            option.addEventListener('click', function() {
                const action = this.getAttribute('data-action');
                handleTreatmentAction(action);
            });
            option.addEventListener('mouseenter', function() {
                this.style.borderColor = '#d1d5db';
                this.style.transform = 'scale(1.02)';
                this.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.opacity = '1';
                innerCircle.style.transform = 'scale(1)';
            });
            option.addEventListener('mouseleave', function() {
                this.style.borderColor = '#e5e7eb';
                this.style.transform = 'scale(1)';
                this.style.boxShadow = 'none';
                const innerCircle = this.querySelector('div div');
                innerCircle.style.transform = 'scale(0)';
            });
        });
    }
    
    function handleTreatmentAction(action) {
        // Remove action options
        const optionsDiv = messagesContainer.querySelector('.flossy-slide-in:last-child');
        if (optionsDiv) optionsDiv.remove();
        
        addUserMessage(action === 'brochure' ? 'Send me the brochure' : 'Schedule a consultation');
        
        if (action === 'brochure') {
            // Use existing form data if available, otherwise collect it
            if (formData.fullName && formData.contact && formData.phone) {
                // We already have the details, proceed directly
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage('Perfect! I have your details. Let me send you the brochure information.');
                    setTimeout(() => {
                        completeTreatment();
                    }, 1000);
                }, 1500);
            } else {
                // Collect missing details
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage('Please share your name and preferred contact method so we can follow up with information tailored to your needs.');
                    setTimeout(() => {
                        startTreatmentFormFlow();
                    }, 1000);
                }, 1500);
            }
        } else if (action === 'consultation') {
            // Switch to appointment booking
            const typingDiv = showTypingIndicator();
            setTimeout(() => {
                hideTypingIndicator();
                addBotMessage(`Great! I'll help you schedule a consultation for ${selectedTreatment.name}. Let me switch you to our appointment booking system.`);
                setTimeout(() => {
                    currentWorkflow = 'appointment';
                    addBotMessage(botConfig.appointmentGreeting);
                    setTimeout(() => {
                        startAppointmentFlow();
                    }, 1000);
                }, 1000);
            }, 1500);
        }
    }
    
    function startTreatmentFormFlow() {
        // Don't reset formData if it already has data from previous flows
        // Only reset if starting fresh
        if (Object.keys(formData).length === 0) {
            formData = {};
        }
        
        // Find the first field that doesn't have data
        let startFieldIndex = 0;
        for (let i = 0; i < botConfig.appointmentFlow.fields.length; i++) {
            const field = botConfig.appointmentFlow.fields[i];
            // For treatment flow, we only need name, email, phone
            if (field.name === 'fullName' || field.name === 'contact' || field.name === 'phone') {
                if (!formData[field.name]) {
                    startFieldIndex = i;
                    break;
                }
            }
        }
        
        currentFormStep = startFieldIndex;
        
        // Hide input field during form flow
        inputArea.style.display = 'none';
        
        // If we have some data, show a message
        if (formData.fullName || formData.contact || formData.phone) {
            addBotMessage('Great! I have some of your details already. Let me collect the remaining information.');
        }
        
        showNextFormField();
    }
    
    // Callback workflow functions
    function startCallbackFlow() {
        // Check if we have data from previous flows (appointment or treatment)
        callbackData = {};
        
        // Map from appointment/treatment formData to callbackData
        if (formData.fullName) {
            callbackData.name = formData.fullName;
        }
        if (formData.contact) {
            callbackData.email = formData.contact;
        }
        if (formData.phone) {
            callbackData.phone = formData.phone;
        }
        
        // Find the first field that doesn't have data
        let startFieldIndex = 0;
        for (let i = 0; i < botConfig.callbackFlow.fields.length; i++) {
            const field = botConfig.callbackFlow.fields[i];
            if (!callbackData[field.name]) {
                startFieldIndex = i;
                break;
            }
        }
        
        currentCallbackField = startFieldIndex;
        
        // Hide input field during callback flow
        inputArea.style.display = 'none';
        
        // If we have some data, show a message
        if (callbackData.name || callbackData.email || callbackData.phone) {
            addBotMessage('Perfect! I have some of your details already. Let me collect the remaining information.');
        }
        
        showNextCallbackField();
    }
    
    function showNextCallbackField() {
        if (currentCallbackField >= botConfig.callbackFlow.fields.length) {
            completeCallback();
            return;
        }
        
        const field = botConfig.callbackFlow.fields[currentCallbackField];
        
        // Check if we already have this field's data
        if (callbackData[field.name]) {
            // Skip this field and move to next
            currentCallbackField++;
            showNextCallbackField();
            return;
        }
        
        // Add friendly question before showing the field
        let question = '';
        if (field.name === 'name') {
            question = 'What\'s your full name?';
        } else if (field.name === 'email') {
            question = 'What\'s your email address?';
        } else if (field.name === 'phone') {
            question = 'What\'s the best phone number to reach you?';
        } else if (field.name === 'reason') {
            question = 'What\'s the reason for your callback request?';
        } else if (field.name === 'timing') {
            question = 'When would be the best time for us to call you?';
        }
        
        // Show the question first
        if (question) {
            addBotMessage(question);
        }
        
        // Then show the field after a short delay
        setTimeout(() => {
            const fieldDiv = document.createElement('div');
            fieldDiv.className = 'flossy-form-container flossy-slide-in';
            fieldDiv.style.cssText = 'margin-bottom:16px;';
            
            let inputType = field.type;
            let placeholder = `Enter your ${field.label.toLowerCase()}`;
            
            if (field.type === 'tel') {
                placeholder = '+1 (555) 123-4567';
            }
            
            fieldDiv.innerHTML = `
                <div class="flossy-form-container">
                    <div class="flossy-form-field-wrapper">
                        <input class="flossy-form-field" type="${inputType}" placeholder="${placeholder}" 
                               ${field.required ? 'required' : ''}>
                    </div>
                    <button class="flossy-form-send-btn" type="button">
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style="stroke-width:2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" transform="rotate(90 12 12)"/>
                        </svg>
                    </button>
                </div>
            `;
            
            messagesContainer.appendChild(fieldDiv);
            scrollToBottom();
            
            const input = fieldDiv.querySelector('.flossy-form-field');
            const sendBtn = fieldDiv.querySelector('.flossy-form-send-btn');
            
            // Focus the input
            setTimeout(() => input.focus(), 100);
            
            // Add event listeners and submit logic here
            setupCallbackFieldEventListeners(input, sendBtn, field, fieldDiv);
        }, 1000);
    }
    
    function setupCallbackFieldEventListeners(input, sendBtn, field, fieldDiv) {
        
        function submitCallbackField() {
            const value = input.value.trim();
            if (!value && field.required) {
                input.style.borderColor = '#ef4444';
                input.focus();
                return;
            }
            
            // Store the value
            callbackData[field.name] = value;
            
            // Remove the form field
            fieldDiv.remove();
            
            // Add user message
            addUserMessage(value);
            
            // Show bot response
            const typingDiv = showTypingIndicator();
            setTimeout(() => {
                hideTypingIndicator();
                
                let response = '';
                if (field.name === 'name') {
                    response = `Thanks ${value}! 😊`;
                } else if (field.name === 'email') {
                    response = `Great! I've got your email: ${value}`;
                } else if (field.name === 'phone') {
                    response = `Perfect! I've got your contact info.`;
                } else if (field.name === 'reason') {
                    response = `Got it! ${value} is a great reason to call.`;
                } else if (field.name === 'timing') {
                    response = `Excellent! We've scheduled your callback for ${value}.`;
                }
                
                addBotMessage(response);
                
                // Move to next field
                currentCallbackField++;
                setTimeout(() => {
                    showNextCallbackField();
                }, 1000);
            }, 800);
        }
        
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && e.target.value.trim()) {
                submitCallbackField();
            }
        });
        
        sendBtn.addEventListener('click', () => {
            if (input.value.trim()) {
                submitCallbackField();
            }
        });
    }
    
    function showCallbackInputField() {
        const inputDiv = document.createElement('div');
        inputDiv.className = 'flossy-callback-input flossy-slide-in';
        inputDiv.style.cssText = 'margin-bottom:16px;';
        
        inputDiv.innerHTML = `
            <div class="flossy-form-container">
                <div class="flossy-form-field-wrapper">
                    <input class="flossy-form-field" type="text" placeholder="Type 'callback' to request a call back" 
                           style="font-size:14px;padding:10px 12px;">
                </div>
                <button class="flossy-form-send-btn" type="button">
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style="stroke-width:2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" transform="rotate(90 12 12)"/>
                    </svg>
                </button>
            </div>
        `;
        
        messagesContainer.appendChild(inputDiv);
        scrollToBottom();
        
        const input = inputDiv.querySelector('.flossy-form-field');
        const sendBtn = inputDiv.querySelector('.flossy-form-send-btn');
        
        // Focus the input
        setTimeout(() => input.focus(), 100);
        
        function handleCallbackInput() {
            const value = input.value.trim();
            if (!value) return;
            
            // Remove the input field
            inputDiv.remove();
            
            // Add user message
            addUserMessage(value);
            
            const lowerMessage = value.toLowerCase();
            
            if (lowerMessage.includes('callback')) {
                // Switch to callback flow
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage('You\'d like a callback from our team—happy to arrange that! Let me collect a few details from you.');
                    setTimeout(() => {
                        currentWorkflow = 'callback';
                        startCallbackFlow();
                    }, 1000);
                }, 1000);
            } else {
                // Complete treatment flow
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage('Thank you for your interest! We\'ll be in touch soon with more information.');
                    setTimeout(() => {
                        addBotMessage('Is there anything else I can help you with today? 😊');
                        setTimeout(() => {
                            showAppointmentOptions();
                        }, 1000);
                    }, 2000);
                }, 1000);
            }
        }
        
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && e.target.value.trim()) {
                handleCallbackInput();
            }
        });
        
        sendBtn.addEventListener('click', () => {
            if (input.value.trim()) {
                handleCallbackInput();
            }
        });
    }
    
    function completeCallback() {
        const typingDiv = showTypingIndicator();
        
        // Prepare callback webhook data
        const callbackWebhookData = {
            botId: botConfig.botId,
            botName: botConfig.name,
            type: 'callback_request',
            customer: {
                name: callbackData.name,
                phone: callbackData.phone,
                email: callbackData.email
            },
            callback: {
                reason: callbackData.reason,
                preferredTime: callbackData.timing,
                urgency: 'Normal',
                status: 'pending'
            },
            company: {
                name: botConfig.companyName,
                ownerEmail: botConfig.companyOwnerEmail,
                phone: botConfig.companyPhone || '',
                website: botConfig.companyWebsite || '',
                address: '',
                tagline: '',
                logo: ''
            }
        };
        
        // Create lead data for Flossly Lead API (always attempt to create lead, independent of callback webhook)
        const leadData = {
            botId: botConfig.botId,
            botName: botConfig.name,
            type: 'callback_request',
            comments: 'Callback Request',
            callback: {
                reason: callbackData.reason,
                preferredTime: callbackData.timing,
                urgency: 'Normal',
                status: 'pending'
            },
            customer: {
                email: callbackData.email || '',
                name: callbackData.name || '',
                phone: callbackData.phone || ''
            },
            company: {
                name: botConfig.companyName,
                ownerEmail: botConfig.companyOwnerEmail,
                phone: botConfig.companyPhone || '',
                website: botConfig.companyWebsite || '',
                address: '',
                tagline: '',
                logo: ''
            }
        };

        leadData.chatHistory = chatHistory;
        sendToFlosslyLeadAPI(leadData, (leadResponse) => {
            console.log('Lead creation attempt in callback flow:', leadResponse);
        });
        
        // Send to callback webhook
        sendToCallbackWebhook(callbackWebhookData, (response) => {
            hideTypingIndicator();
            
            if (response.success) {
                addBotMessage('We\'ve scheduled your callback for [chosen time]. One of our team members will be in touch. Thank you for reaching out!'.replace('[chosen time]', callbackData.timing));
                
                setTimeout(() => {
                    addBotMessage("Is there anything else I can help you with today? 😊");
                    setTimeout(() => {
                        showAppointmentOptions();
                    }, 1000);
                }, 2000);
            } else {
                addBotMessage("❌ " + (response.message || "Sorry, there was an error scheduling your callback. Please try again."));
                
                setTimeout(() => {
                    addBotMessage("Would you like to try scheduling again?");
                    showAppointmentOptions();
                }, 2000);
            }
        });
    }
    
    function showAppointmentSuggestions(suggestions, availableSlots) {
        // Set flag to prevent infinite loops
        isInSuggestionFlow = true;
        
        const suggestionsDiv = document.createElement('div');
        suggestionsDiv.className = 'flossy-suggestions flossy-slide-in';
        suggestionsDiv.style.cssText = 'margin-bottom:16px;';
        
        let suggestionsHTML = '<div style="margin-bottom:12px;font-weight:bold;color:#374151;">Here are some available times:</div>';
        
        // Show smart suggestions first
        if (suggestions && suggestions.length > 0) {
            suggestions.forEach((suggestion, index) => {
                suggestionsHTML += `
                    <div class="flossy-suggestion" data-time="${suggestion.time}" data-date="${formData.preferredDate}"
                         style="background:#f8fafc;border:1px solid #e5e7eb;padding:12px;border-radius:12px;margin-bottom:8px;cursor:pointer;transition:all 0.3s ease;display:flex;align-items:center;gap:12px;">
                        <div style="width:20px;height:20px;border-radius:50%;border:2px solid ${botConfig.themeColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                            <div style="width:12px;height:12px;border-radius:50%;background:${botConfig.themeColor};opacity:0;transform:scale(0);transition:all 0.2s ease;"></div>
                        </div>
                        <div style="flex:1;">
                            <div style="font-size:14px;color:#374151;font-weight:500;margin-bottom:2px;">${suggestion.displayTime}</div>
                            <div style="font-size:12px;color:#6b7280;">${suggestion.message}</div>
                        </div>
                    </div>
                `;
            });
        }
        
        // Show available slots if we have them
        if (availableSlots && availableSlots.length > 0) {
            suggestionsHTML += '<div style="margin-top:16px;margin-bottom:8px;font-weight:bold;color:#374151;">Or choose from all available times:</div>';
            
            availableSlots.slice(0, 6).forEach(slot => {
                suggestionsHTML += `
                    <div class="flossy-slot" data-time="${slot.time}" data-date="${formData.preferredDate}"
                         style="background:#f0f9ff;border:1px solid #0ea5e9;padding:8px 12px;border-radius:8px;margin-bottom:6px;cursor:pointer;transition:all 0.3s ease;display:inline-block;margin-right:8px;font-size:12px;color:#0369a1;">
                        ${slot.displayTime}
                    </div>
                `;
            });
        }
        
        suggestionsDiv.innerHTML = suggestionsHTML;
        messagesContainer.appendChild(suggestionsDiv);
        scrollToBottom();
        
        // Add event listeners for suggestions
        suggestionsDiv.querySelectorAll('.flossy-suggestion, .flossy-slot').forEach(suggestion => {
            suggestion.addEventListener('click', function() {
                const selectedTime = this.getAttribute('data-time');
                const selectedDate = this.getAttribute('data-date');
                
                // Reset suggestion flow flag
                isInSuggestionFlow = false;
                
                // Update form data with selected time
                formData.preferredTime = selectedTime;
                formData.preferredDate = selectedDate;
                
                // Remove suggestions
                suggestionsDiv.remove();
                
                // Show confirmation
                addUserMessage(`I'd like to book for ${selectedDate} at ${selectedTime}`);
                
                // Book the appointment using the same format as completeAppointment
                const typingDiv = showTypingIndicator();
                
                // Get user's timezone
                const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
                
                // Format date and time
                let formattedDate = selectedDate;
                if (selectedDate && !selectedDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
                    const dateObj = new Date(selectedDate);
                    formattedDate = dateObj.toISOString().split('T')[0];
                }
                
                let formattedTime = selectedTime;
                if (selectedTime && !selectedTime.match(/^\d{2}:\d{2}$/)) {
                    const timeMatch = selectedTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                    if (timeMatch) {
                        let hours = parseInt(timeMatch[1]);
                        const minutes = timeMatch[2];
                        const ampm = timeMatch[3];
                        
                        if (ampm) {
                            if (ampm.toUpperCase() === 'PM' && hours !== 12) {
                                hours += 12;
                            } else if (ampm.toUpperCase() === 'AM' && hours === 12) {
                                hours = 0;
                            }
                        }
                        formattedTime = `${String(hours).padStart(2, '0')}:${minutes}`;
                    }
                }
                
                // Split patient name
                const patientName = formData.fullName || '';
                const nameParts = patientName.trim().split(/\s+/);
                const firstName = nameParts[0] || '-';
                const lastName = nameParts.slice(1).join(' ') || '-';
                
                // Get treatment information if available
                // Default to "Checkup" if no treatment was selected
                const treatmentName = selectedTreatment ? selectedTreatment.name : 'Checkup';
                const treatmentDuration = selectedTreatment ? (selectedTreatment.defaultDuration || 30) : 30;
                
                // Prepare appointment data
                const appointmentData = {
                    type: 'appointment_booking',
                    botId: botConfig.botId,
                    patient: {
                        firstName: firstName,
                        lastName: lastName,
                        email: formData.contact || '',
                        mobile: formData.phone || ''
                    },
                    appointment: {
                        date: formattedDate,
                        time: formattedTime,
                        duration: treatmentDuration,
                        treatmentName: treatmentName,
                        notes: `Appointment booked via chatbot`
                    },
                    formData: formData,
                    userTimezone: userTimezone,
                    timestamp: new Date().toISOString()
                };
                
                // Send to both n8n webhook (for Google Calendar) AND Flossly API
                // First, send to n8n webhook (non-blocking)
                if (botConfig.webhookUrl) {
                    sendToWebhook(appointmentData, (n8nResponse) => {
                        // Log n8n response but don't block on it
                        console.log('n8n webhook response:', n8nResponse);
                    });
                }
                
                // Note: Lead is already created when user first provided date/time
                // So we don't create it again here to avoid duplicates
                
                // Then, send to Flossly API endpoint
                sendToFlosslyAPI(appointmentData, (response) => {
                    hideTypingIndicator();
                    
                    if (response.success) {
                        const dateDisplay = new Date(formattedDate).toLocaleDateString('en-US', { 
                            month: 'short', 
                            day: 'numeric', 
                            year: 'numeric' 
                        });
                        addBotMessage(`✅ Perfect! Your appointment has been booked successfully for ${dateDisplay} at ${formattedTime}. You'll receive a confirmation email shortly.`);
                        
                        setTimeout(() => {
                            addBotMessage("Is there anything else I can help you with today? 😊");
                            setTimeout(() => {
                                showAppointmentOptions();
                            }, 1000);
                        }, 2000);
                    } else if (response.conflict || response.statusCode === 409) {
                        // If we're already in suggestion flow or got conflict from a suggestion, don't show suggestions again
                        // Instead, ask user to manually select a different time
                        const dateDisplay = new Date(formattedDate).toLocaleDateString('en-US', { 
                            month: 'short', 
                            day: 'numeric', 
                            year: 'numeric' 
                        });
                        addBotMessage(`⚠️ This time slot (${formattedTime} on ${dateDisplay}) is already booked. Please select a different date and time.`);
                        
                        // Remove the suggestions div to prevent confusion
                        const suggestionsDiv = messagesContainer.querySelector('.flossy-suggestions');
                        if (suggestionsDiv) {
                            suggestionsDiv.remove();
                        }
                        
                        setTimeout(() => {
                            // Clear the old date/time values from formData so user can re-enter
                            delete formData.preferredDate;
                            delete formData.preferredTime;
                            
                            // Reset the suggestion flow flag
                            isInSuggestionFlow = false;
                            
                            // Go back to asking for preferred date
                            currentFormStep = botConfig.appointmentFlow.fields.findIndex(f => f.name === 'preferredDate');
                            if (currentFormStep === -1) {
                                currentFormStep = 0; // Fallback to first field
                            }
                            showNextFormField();
                        }, 1500);
                    } else {
                        addBotMessage("❌ Sorry, there was an error booking your appointment. Please try again.");
                        setTimeout(() => {
                            addBotMessage("Would you like to try booking again?");
                            showAppointmentOptions();
                        }, 2000);
                    }
                });
            });
            
            // Add hover effects
            suggestion.addEventListener('mouseenter', function() {
                this.style.borderColor = '#d1d5db';
                this.style.transform = 'scale(1.02)';
                this.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
                const innerCircle = this.querySelector('div div');
                if (innerCircle) {
                    innerCircle.style.opacity = '1';
                    innerCircle.style.transform = 'scale(1)';
                }
            });
            
            suggestion.addEventListener('mouseleave', function() {
                this.style.borderColor = this.classList.contains('flossy-slot') ? '#0ea5e9' : '#e5e7eb';
                this.style.transform = 'scale(1)';
                this.style.boxShadow = 'none';
                const innerCircle = this.querySelector('div div');
                if (innerCircle) {
                    innerCircle.style.opacity = '0';
                    innerCircle.style.transform = 'scale(0)';
                }
            });
        });
    }
    
    function sendToWebhook(data, callback) {
        if (!botConfig.webhookUrl) return;
        
        fetch(botConfig.webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        })
        .then(async response => {
            const result = await response.json();
            
            // Include HTTP status code in response for conflict detection
            // Check if error is a string before calling includes
            const errorMessage = typeof result.error === 'string' ? result.error : 
                                (typeof result.message === 'string' ? result.message : '');
            const isConflict = response.status === 409 || 
                              (errorMessage && errorMessage.includes('already has an appointment'));
            
            return {
                ...result,
                statusCode: response.status,
                conflict: isConflict
            };
        })
        .then(result => {
            if (callback) callback(result);
        })
        .catch(err => {
            console.log('Webhook error:', err);
            if (callback) {
                callback({
                    success: false,
                    message: 'Network error. Please try again.',
                    statusCode: 0
                });
            }
        });
    }
    
    function sendToFlosslyAPI(data, callback) {
        // Send to server endpoint that will handle Flossly API calls
        const flosslyApiUrl = `${API_BASE}/api/flossly/appointment`;
        
        fetch(flosslyApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        })
        .then(async response => {
            const result = await response.json();
            
            // Include HTTP status code in response for conflict detection
            // Check if error is a string before calling includes
            const errorMessage = typeof result.error === 'string' ? result.error : 
                                (typeof result.message === 'string' ? result.message : '');
            const isConflict = response.status === 409 || 
                              (errorMessage && errorMessage.includes('already has an appointment'));
            
            return {
                ...result,
                statusCode: response.status,
                conflict: isConflict
            };
        })
        .then(result => {
            if (callback) callback(result);
        })
        .catch(err => {
            console.log('Flossly API error:', err);
            if (callback) {
                callback({
                    success: false,
                    message: 'Network error. Please try again.',
                    statusCode: 0
                });
            }
        });
    }
    
    function sendToFlosslyLeadAPI(data, callback) {
        // Send to server endpoint that will handle Flossly Lead API calls
        const flosslyLeadApiUrl = `${API_BASE}/api/flossly/lead`;
        
        fetch(flosslyLeadApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        })
        .then(async response => {
            const result = await response.json();
            
            return {
                ...result,
                statusCode: response.status
            };
        })
        .then(result => {
            if (callback) callback(result);
        })
        .catch(err => {
            console.log('Flossly Lead API error:', err);
            if (callback) {
                callback({
                    success: false,
                    error: 'Network error: ' + err.message
                });
            }
        });
    }
    
    function sendToTreatmentWebhook(data, callback) {
        if (!botConfig.gmailBrochureUrl) {
            console.log('No treatment webhook URL configured');
            return;
        }
        
        console.log('Sending treatment webhook:', data);
        
        fetch(botConfig.gmailBrochureUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data),
            mode: 'cors'
        })
        .then(response => {
            console.log('Treatment webhook response status:', response.status);
            console.log('Treatment webhook response headers:', response.headers);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.text().then(text => {
                if (!text || !text.trim()) {
                    return { success: true, message: 'Request processed successfully' };
                }
                try {
                    return JSON.parse(text);
                } catch (e) {
                    console.warn('Response was not valid JSON:', text);
                    return { success: true, message: text };
                }
            });
        })
        .then(result => {
            console.log('Treatment webhook result:', result);
            if (callback) callback(result);
        })
        .catch(err => {
            console.error('Treatment webhook error details:', err);
            console.error('Error name:', err.name);
            console.error('Error message:', err.message);
            console.error('Error stack:', err.stack);
            if (callback) {
                callback({
                    success: false,
                    message: 'Network error: ' + err.message
                });
            }
        });
    }
    
    function sendToCallbackWebhook(data, callback) {
        if (!botConfig.gmailCallbackUrl) {
            console.log('No callback webhook URL configured');
            if (callback) {
                callback({ success: false, message: 'No callback webhook URL configured' });
            }
            return;
        }
        
        console.log('Sending callback webhook:', data);
        
        fetch(botConfig.gmailCallbackUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data),
            mode: 'cors'
        })
        .then(response => {
            console.log('Callback webhook response status:', response.status);
            console.log('Callback webhook response headers:', response.headers);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.text().then(text => {
                if (!text || !text.trim()) {
                    return { success: true, message: 'Request processed successfully' };
                }
                try {
                    return JSON.parse(text);
                } catch (e) {
                    console.warn('Response was not valid JSON:', text);
                    return { success: true, message: text };
                }
            });
        })
        .then(result => {
            console.log('Callback webhook result:', result);
            if (callback) callback(result);
        })
        .catch(err => {
            console.error('Callback webhook error details:', err);
            console.error('Error name:', err.name);
            console.error('Error message:', err.message);
            console.error('Error stack:', err.stack);
            if (callback) {
                callback({
                    success: false,
                    message: 'Network error: ' + err.message
                });
            }
        });
    }
    
    // Event listeners
    bubble.addEventListener('click', toggleChat);
    bubble.addEventListener('mouseenter', () => {
        bubble.style.transform = 'scale(1.1)';
        bubble.style.boxShadow = '0 8px 25px rgba(0,0,0,0.25)';
    });
    bubble.addEventListener('mouseleave', () => {
        bubble.style.transform = 'scale(1)';
        bubble.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
    });
    
    header.querySelector('.flossy-close-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        toggleChat();
    });
    
    // Input handling
    const input = inputArea.querySelector('.flossy-input');
    const sendBtn = inputArea.querySelector('.flossy-send-btn');
    const attachBtn = inputArea.querySelector('.flossy-attach-btn');
    const fileInput = inputArea.querySelector('.flossy-file-input');
    const emojiBtn = inputArea.querySelector('.flossy-emoji-btn');
    const emojiPanel = inputArea.querySelector('.flossy-emoji-panel');

    attachBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
        const files = Array.from(fileInput.files || []);
        fileInput.value = '';
        sendLiveChatFiles(files);
    });

    // Emoji picker: a built-in set (no third-party script, so it works under any site's
    // content security policy). Clicking one inserts it at the cursor.
    const WIDGET_EMOJIS = ['😀','😃','😄','😁','😆','😅','😂','🙂','😊','😇','🥰','😍','😘','😋','😜','🤗','🤔','🤭','😐','😏','🙄','😌','😔','😴','😷','🤒','🤕','😎','🥲','😢','😭','😤','😡','😱','😳','🥺','😬','🙃','😉','🤩','👍','👎','👌','✌️','🤞','👏','🙌','🙏','💪','👋','🤝','✋','☝️','👀','🦷','🪥','😁','💬','❤️','🧡','💛','💚','💙','💜','🤍','💔','✨','⭐','🔥','🎉','🎂','🎁','✅','❌','❓','❗','⚠️','📅','⏰','📞','📧','📍','💷','💳','🏥','💊','🩺','☀️','🌸','☕'];
    emojiPanel.innerHTML = `<div style="display:grid;grid-template-columns:repeat(8,1fr);gap:2px;">${[...new Set(WIDGET_EMOJIS)].map(e => `<button type="button" class="flossy-emoji" style="border:none;background:transparent;font-size:20px;line-height:1;padding:6px 0;cursor:pointer;border-radius:6px;">${e}</button>`).join('')}</div>`;
    emojiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        emojiPanel.style.display = emojiPanel.style.display === 'none' ? 'block' : 'none';
    });
    emojiPanel.addEventListener('click', (e) => {
        e.stopPropagation();
        const btn = e.target.closest('.flossy-emoji');
        if (!btn) return;
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        input.value = input.value.slice(0, start) + btn.textContent + input.value.slice(end);
        const caret = start + btn.textContent.length;
        input.focus();
        input.setSelectionRange(caret, caret);
        emojiPanel.style.display = 'none';
    });
    chatWindow.addEventListener('click', (e) => {
        if (emojiPanel.style.display !== 'none' && !emojiPanel.contains(e.target) && e.target !== emojiBtn) emojiPanel.style.display = 'none';
    });
    
    function sendMessage() {
        const message = input.value.trim();
        if (message) {
            addUserMessage(liveChat ? escapeHtml(message) : message);
            input.value = '';

            if (liveChat) {
                sendLiveChatMessage(message);
                return;
            }
            
            // If AI mode is enabled and NOT in a form flow, use AI chat
            if (aiMode && currentFormStep === -1 && currentCallbackField === -1 && !showTreatmentChat) {
                handleAIChat(message);
            } else if (aiMode && (currentFormStep >= 0 || currentCallbackField >= 0 || showTreatmentChat)) {
                // In form flow - let the form handle it (don't use AI)
                // This is handled by existing form logic
                const typingDiv = showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addBotMessage(`Thanks for your message: "${message}". How else can I help?`);
                }, 1000);
            } else {
                // Legacy flow handling (non-AI mode)
                // Check if user typed "callback" during treatment flow
                if (currentWorkflow === 'treatment' && message.toLowerCase().includes('callback')) {
                    const typingDiv = showTypingIndicator();
                    setTimeout(() => {
                        hideTypingIndicator();
                        addBotMessage('You\'d like a callback from our team—happy to arrange that! Let me collect a few details from you.');
                        setTimeout(() => {
                            currentWorkflow = 'callback';
                            startCallbackFlow();
                        }, 1000);
                    }, 1000);
                } else {
                    const typingDiv = showTypingIndicator();
                    setTimeout(() => {
                        hideTypingIndicator();
                        addBotMessage(`Thanks for your message: "${message}". How else can I help?`);
                    }, 1000);
                }
            }
        }
    }
    
    /**
     * Handle AI-powered conversation
     */
    async function handleAIChat(userMessage) {
        showTypingIndicator();
        
        try {
            // Get user's timezone (same as traditional flow)
            const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            
            const response = await fetch(`${API_BASE}/api/ai/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    botId: botId,
                    message: userMessage,
                    conversationHistory: aiConversationHistory,
                    userTimezone: userTimezone  // Pass timezone to AI agent
                })
            });
            
            hideTypingIndicator();
            
            const data = await response.json();
            
            if (data.success && data.content) {
                // Add bot message
                addBotMessage(data.content);
                
                // Update conversation history
                aiConversationHistory.push(
                    { role: 'user', content: userMessage },
                    { role: 'assistant', content: data.content }
                );
                aiConversationHistory = aiConversationHistory.slice(-10);
            } else {
                addBotMessage("I apologize, but I'm having trouble right now. Please try again or contact us directly.");
            }
        } catch (error) {
            hideTypingIndicator();
            addBotMessage("I'm having connection issues. Please try again in a moment.");
            console.error('AI Chat request failed:', error);
        }
    }
    
    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keypress', (e) => e.key === 'Enter' && sendMessage());
    
    // Device visibility
    function checkDeviceVisibility() {
        const isMobile = window.innerWidth <= 768;
        const shouldShow = isMobile ? botConfig.showMobile : botConfig.showDesktop;
        widget.style.display = shouldShow ? 'block' : 'none';
    }
    
    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(checkDeviceVisibility, 100);
    });
    
    checkDeviceVisibility();
    document.body.appendChild(widget);
    
        // Expose minimal API
        window.flossyWidget = {
            open: () => !isOpen && toggleChat(),
            close: () => isOpen && toggleChat(),
            toggle: toggleChat
        };
    }
    
    // Start loading the bot configuration
    loadBotConfig();
})();