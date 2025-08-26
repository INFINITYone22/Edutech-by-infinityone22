class EduTechApp {
  constructor() {
    this.backendUrl = null;
    this.currentAbortController = null;
    this.settings = this.loadSettings();
    this.history = this.loadHistory();
    this.debugMode = false;
    
    this.initializeApp();
  }

  async askFollowUpQuestion(question) {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
      this.showToast('Please enter a question', 'warning');
      return;
    }
    this.addMessage('user', cleanQuestion);
    const contextPrompt = this.buildContextualPrompt(cleanQuestion);
    await this.generateAIResponse(contextPrompt);
  }

  buildContextualPrompt(question) {
    return `You are a helpful AI tutor. The student has asked: "${question}"

Please provide a clear, helpful answer that is:
- Age-appropriate and easy to understand
- Directly addresses their question
- Includes examples when helpful
- Encouraging and supportive

If the question is about a specific topic, provide additional context and related information that might be useful.`;
  }

  setupChatInput() {
    const chatControls = document.querySelector('.chat-controls');
    if (chatControls && !document.getElementById('chat-input-container')) {
      const inputContainer = document.createElement('div');
      inputContainer.id = 'chat-input-container';
      inputContainer.innerHTML = `
        <div class="chat-input-wrapper">
          <input type="text" id="chat-input" placeholder="Ask a follow-up question..." />
          <button id="send-question" class="btn btn-primary">Send</button>
        </div>
      `;
      chatControls.insertBefore(inputContainer, chatControls.firstChild);
      const input = document.getElementById('chat-input');
      const sendBtn = document.getElementById('send-question');
      sendBtn.addEventListener('click', () => {
        this.askFollowUpQuestion(input.value);
        input.value = '';
      });
      input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          this.askFollowUpQuestion(input.value);
          input.value = '';
        }
      });
    }
  }

  async initializeApp() {
    try {
      this.backendUrl = await window.electronAPI.getBackendUrl();
      this.setupEventListeners();
      this.updateSettingsUI();
      this.loadFormState();
      // Always start with empty topic on fresh launch
      const topicInput = document.getElementById('topic');
      if (topicInput) topicInput.value = '';
      this.updateHistoryUI();
      
      // Test backend connection
      await this.testBackendConnection();
    } catch (error) {
      console.error('Failed to initialize app:', error);
      this.showToast('Failed to connect to backend', 'error');
    }
  }

  async testBackendConnection() {
    try {
      const response = await fetch(`${this.backendUrl}/ping`);
      if (response.ok) {
        this.showToast('Backend connected successfully', 'success');
      }
    } catch (error) {
      console.error('Backend connection test failed:', error);
      this.showToast('Backend connection failed', 'error');
    }
  }

  setupEventListeners() {
    // Settings
    document.getElementById('settings-btn').addEventListener('click', () => this.openSettings());
    document.getElementById('close-settings').addEventListener('click', () => this.closeSettings());
    document.getElementById('cancel-settings').addEventListener('click', () => this.closeSettings());
    document.getElementById('save-settings').addEventListener('click', () => this.saveSettings());
    document.getElementById('provider-select').addEventListener('change', () => this.updateProviderSettings());
    // API key visibility toggle
    const apiToggle = document.getElementById('toggle-api-visibility');
    if (apiToggle) {
      apiToggle.addEventListener('click', () => {
        const input = document.getElementById('gemini-api-key');
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
      });
    }
    
    // Model refresh buttons
    document.getElementById('refresh-lmstudio-models').addEventListener('click', () => this.refreshModels('lmstudio'));
    document.getElementById('refresh-gemini-models').addEventListener('click', () => this.refreshModels('gemini'));
    document.getElementById('test-gemini').addEventListener('click', (e) => this.testGemini(e.target));
    
    // History
    document.getElementById('history-btn').addEventListener('click', () => this.openHistory());
    document.getElementById('close-history').addEventListener('click', () => this.closeHistory());
    document.getElementById('clear-history').addEventListener('click', () => this.clearAllHistory());
    
    // Debug mode toggle (optional button)
    const debugBtn = document.getElementById('debug-toggle');
    if (debugBtn) {
      debugBtn.addEventListener('click', () => this.toggleDebugMode());
    }
    
    // Lesson controls
    document.getElementById('start-lesson').addEventListener('click', () => this.startLesson());
    document.getElementById('new-lesson-btn').addEventListener('click', () => this.newLesson());
    document.getElementById('abort-btn').addEventListener('click', () => this.abortGeneration());

    // Persist form selections (except topic) on change
    ['subject','grade','language','tone'].forEach((id) => {
      const el = document.getElementById(id);
      el?.addEventListener('change', () => this.saveFormState());
      el?.addEventListener('input', () => this.saveFormState());
    });
    
    // Modal clicks
    document.getElementById('settings-modal').addEventListener('click', (e) => {
      if (e.target.id === 'settings-modal') this.closeSettings();
    });
    document.getElementById('history-modal').addEventListener('click', (e) => {
      if (e.target.id === 'history-modal') this.closeHistory();
    });
  }

  async testGemini(buttonEl) {
    const prevProvider = this.settings.provider;
    try {
      // Basic validation
      const apiKey = (this.settings.gemini?.apiKey || '').trim();
      if (!apiKey) {
        this.showToast('Enter your Gemini API key in Settings first', 'warning');
        return;
      }
      const model = (this.settings.gemini?.model || '').trim();
      if (!model) {
        this.showToast('Select a Gemini model in Settings', 'warning');
        return;
      }

      // UI feedback
      if (buttonEl) {
        buttonEl.disabled = true;
        const prevText = buttonEl.textContent;
        buttonEl.dataset.prevText = prevText;
        buttonEl.textContent = 'Testing...';
      }

      // Fetch models first to validate selection and normalize model name
      const modelsResp = await fetch(`${this.backendUrl}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'gemini',
          settings: this.settings.gemini
        })
      });
      if (!modelsResp.ok) {
        const txt = await modelsResp.text();
        throw new Error(`Models HTTP ${modelsResp.status}: ${txt}`);
      }
      const modelsData = await modelsResp.json();
      if (!modelsData.success) {
        throw new Error(modelsData.error || 'Failed to list models');
      }

      // Normalize/validate model
      const availableIds = (modelsData.models || []).map(m => m.id);
      const current = this.settings.gemini.model;
      const existsExact = availableIds.includes(current);
      const existsPrefixed = availableIds.includes(`models/${current}`);
      if (!existsExact && !existsPrefixed) {
        // Prefer gemini-1.5-flash if present, else first available
        const preferred = availableIds.find(id => id.includes('gemini-1.5-flash')) || availableIds[0];
        if (preferred) {
          // Strip leading 'models/' if present for SDK compatibility
          const normalized = preferred.startsWith('models/') ? preferred.replace('models/', '') : preferred;
          this.settings.gemini.model = normalized;
          this.saveSettingsToStorage();
        }
      }

      // Try a minimal non-streaming generate call (more reliable)
      const genResponse = await fetch(`${this.backendUrl}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'ping',
          provider: 'gemini',
          settings: this.settings.gemini,
          stream: false
        })
      });
      if (genResponse.ok) {
        this.showToast('Gemini API connected successfully', 'success');
      } else {
        const errTxt = await genResponse.text();
        this.showToast(`Gemini connected, but generation failed: ${errTxt}`, 'warning');
      }
    } catch (err) {
      console.error('Gemini test failed:', err);
      this.showToast(`Gemini test failed: ${err.message}`, 'error');
    } finally {
      this.settings.provider = prevProvider;
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.textContent = buttonEl.dataset.prevText || 'Test Gemini';
      }
    }
  }

  // Save non-topic lesson form state
  saveFormState() {
    try {
      const state = {
        subject: document.getElementById('subject')?.value || '',
        grade: document.getElementById('grade')?.value || '',
        language: document.getElementById('language')?.value || '',
        tone: document.getElementById('tone')?.value || ''
      };
      localStorage.setItem('edutech-form', JSON.stringify(state));
    } catch (_) {}
  }

  // Load saved lesson form state (except topic)
  loadFormState() {
    try {
      const saved = localStorage.getItem('edutech-form');
      if (!saved) return;
      const state = JSON.parse(saved);
      if (state.subject) document.getElementById('subject').value = state.subject;
      if (state.grade) document.getElementById('grade').value = state.grade;
      if (state.language) document.getElementById('language').value = state.language;
      if (state.tone) document.getElementById('tone').value = state.tone;
    } catch (_) {}
  }

  clearAllHistory() {
    if (this.history.length === 0) return;
    this.history = [];
    this.saveHistoryToStorage();
    this.updateHistoryUI();
    this.showToast('All chats cleared', 'warning');
  }

  // Debug mode toggle
  toggleDebugMode() {
    this.debugMode = !this.debugMode;
    this.showToast(`Debug mode ${this.debugMode ? 'enabled' : 'disabled'}`, 'info');
  }

  // Raw API output tester
  async testRawOutput(prompt) {
    try {
      const response = await fetch(`${this.backendUrl}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          provider: this.settings.provider,
          settings: this.settings[this.settings.provider],
          stream: true
        })
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullResponse = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              console.log('=== RAW API OUTPUT ===');
              console.log(fullResponse);
              console.log('=== END RAW OUTPUT ===');
              return fullResponse;
            }
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                fullResponse += parsed.content;
                if (this.debugMode) console.log('Chunk:', parsed.content);
              }
            } catch (e) {
              if (data !== '') console.warn('Failed to parse:', data);
            }
          }
        }
      }
    } catch (error) {
      console.error('Test failed:', error);
    }
  }

  

  loadSettings() {
    const defaults = {
      provider: 'lmstudio',
      lmstudio: {
        baseUrl: 'http://127.0.0.1:1234',
        model: ''
      },
      gemini: {
        apiKey: '',
        model: 'gemini-1.5-flash'
      }
    };
    
    const saved = localStorage.getItem('edutech-settings');
    return saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
  }

  saveSettingsToStorage() {
    localStorage.setItem('edutech-settings', JSON.stringify(this.settings));
  }

  loadHistory() {
    const saved = localStorage.getItem('edutech-history');
    return saved ? JSON.parse(saved) : [];
  }

  saveHistoryToStorage() {
    localStorage.setItem('edutech-history', JSON.stringify(this.history));
  }

  openSettings() {
    document.getElementById('settings-modal').classList.remove('hidden');
    this.updateSettingsUI();
  }

  closeSettings() {
    document.getElementById('settings-modal').classList.add('hidden');
  }

  updateSettingsUI() {
    document.getElementById('provider-select').value = this.settings.provider;
    document.getElementById('lmstudio-url').value = this.settings.lmstudio.baseUrl;
    document.getElementById('lmstudio-model').value = this.settings.lmstudio.model;
    // Do not prefill API key for safety
    const apiEl = document.getElementById('gemini-api-key');
    if (apiEl) apiEl.value = '';
    document.getElementById('gemini-model').value = this.settings.gemini.model;
    this.updateProviderSettings();
  }

  updateProviderSettings() {
    const provider = document.getElementById('provider-select').value;
    document.getElementById('lmstudio-settings').classList.toggle('hidden', provider !== 'lmstudio');
    document.getElementById('gemini-settings').classList.toggle('hidden', provider !== 'gemini');
  }

  async saveSettings() {
    this.settings.provider = document.getElementById('provider-select').value;
    this.settings.lmstudio.baseUrl = document.getElementById('lmstudio-url').value;
    this.settings.lmstudio.model = document.getElementById('lmstudio-model').value;
    const enteredKey = document.getElementById('gemini-api-key').value;
    // Keep key in-memory only
    this.settings.gemini.apiKey = enteredKey || '';
    this.settings.gemini.model = document.getElementById('gemini-model').value;
    
    // Persist settings without API key
    const tmpKey = this.settings.gemini.apiKey;
    this.settings.gemini.apiKey = '';
    this.saveSettingsToStorage();
    this.settings.gemini.apiKey = tmpKey;
    this.closeSettings();
    this.showToast('Settings saved successfully', 'success');
  }

  async refreshModels(provider) {
    const button = document.getElementById(`refresh-${provider}-models`);
    const select = document.getElementById(`${provider}-model`);
    
    button.textContent = '⏳';
    button.disabled = true;
    
    try {
      const response = await fetch(`${this.backendUrl}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: provider,
          settings: this.settings[provider]
        })
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.success && data.models) {
        select.innerHTML = '<option value="">Select a model...</option>';
        data.models.forEach(model => {
          const option = document.createElement('option');
          option.value = typeof model === 'string' ? model : model.id;
          option.textContent = typeof model === 'string' ? model : (model.name || model.id);
          select.appendChild(option);
        });
        this.showToast(`Found ${data.models.length} models`, 'success');
      } else {
        throw new Error(data.error || 'No models found');
      }
    } catch (error) {
      console.error('Failed to refresh models:', error);
      this.showToast(`Failed to refresh models: ${error.message}`, 'error');
    } finally {
      button.textContent = '🔄';
      button.disabled = false;
    }
  }

  openHistory() {
    document.getElementById('history-modal').classList.remove('hidden');
    this.updateHistoryUI();
  }

  closeHistory() {
    document.getElementById('history-modal').classList.add('hidden');
  }

  updateHistoryUI() {
    // Ensure every history item has an id for reliable deletion
    this.normalizeHistoryIds();
    const historyList = document.getElementById('history-list');
    historyList.innerHTML = '';
    
    if (this.history.length === 0) {
      historyList.innerHTML = '<p class="empty-history">No lessons yet. Start your first lesson!</p>';
      return;
    }
    
    this.history.slice(-10).reverse().forEach((lesson) => {
      const item = document.createElement('div');
      item.className = 'history-item';
      item.dataset.id = lesson.id;
      
      const messageCount = lesson.conversation ? lesson.conversation.length : 0;
      const lastMessage = lesson.conversation && lesson.conversation.length > 0 
        ? lesson.conversation[lesson.conversation.length - 1].content.substring(0, 100) + '...'
        : 'No messages';
      
      item.innerHTML = `
        <div class="history-header-row">
          <div class="history-header-text">
            <h4>${lesson.subject} - ${lesson.topic}</h4>
            <p class="history-meta">Grade: ${lesson.grade} | Language: ${lesson.language} | ${new Date(lesson.timestamp).toLocaleDateString()}</p>
          </div>
          <div class="history-actions">
            <button class="btn btn-danger btn-sm delete-history" data-id="${lesson.id}">Delete</button>
          </div>
        </div>
        <p class="history-preview">${lastMessage}</p>
        <p class="history-count">${messageCount} messages</p>
      `;
      
      item.addEventListener('click', (e) => {
        // Ignore clicks on action buttons/areas
        if (e.target.closest('.history-actions') || e.target.closest('.delete-history')) return;
        const id = item.dataset.id;
        this.loadConversationById(id);
      });
      historyList.appendChild(item);
    });

    // Attach delete handlers without interfering with item click
    historyList.querySelectorAll('.delete-history').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-id');
        this.deleteHistoryItem(id);
      });
    });
  }

  deleteHistoryItem(id) {
    this.history = this.history.filter(h => String(h.id) !== String(id));
    this.saveHistoryToStorage();
    this.updateHistoryUI();
    this.showToast('Chat deleted', 'success');
  }

  normalizeHistoryIds() {
    let changed = false;
    this.history.forEach(h => {
      if (!h.id) {
        h.id = `${h.timestamp || Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        changed = true;
      }
    });
    if (changed) {
      this.saveHistoryToStorage();
    }
  }

  loadConversationById(id) {
    const item = this.history.find(h => String(h.id) === String(id));
    if (!item) {
      this.showToast('Conversation not found', 'error');
      return;
    }
    this.loadConversation(item);
  }

  loadConversation(historyItem) {
    document.getElementById('chat-messages').innerHTML = '';
    this.showChatInterface();
    
    if (historyItem.conversation && historyItem.conversation.length > 0) {
      historyItem.conversation.forEach(msg => {
        this.addMessage(msg.role, msg.content, msg.timestamp);
      });
    }
    
    this.closeHistory();
    this.showToast('Conversation loaded', 'success');
  }

  async startLesson() {
    const lessonData = this.getLessonData();
    if (!this.validateLessonData(lessonData)) return;
    
    this.addToHistory(lessonData);
    this.showChatInterface();
    
    const promptData = this.buildPrompt(lessonData);
    this.addMessage('user', promptData.displayMessage);
    await this.generateAIResponse(promptData.systemPrompt + '\n\n' + promptData.userMessage);
  }

  getLessonData() {
    return {
      subject: document.getElementById('subject').value,
      topic: document.getElementById('topic').value,
      grade: document.getElementById('grade').value,
      language: document.getElementById('language').value,
      tone: document.getElementById('tone').value,
      timestamp: Date.now()
    };
  }

  validateLessonData(data) {
    if (!data.topic.trim()) {
      this.showToast('Please enter a topic', 'warning');
      return false;
    }
    
    if (!this.settings[this.settings.provider].model) {
      this.showToast('Please select a model in settings', 'warning');
      return false;
    }
    
    if (this.settings.provider === 'gemini' && !this.settings.gemini.apiKey) {
      this.showToast('Please enter your Gemini API key in settings', 'warning');
      return false;
    }
    
    return true;
  }

  buildPrompt(lessonData) {
    const toneMap = {
      friendly: 'friendly and encouraging',
      playful: 'playful and fun',
      serious: 'serious and academic',
      creative: 'creative and imaginative'
    };
    
    const gradeMap = {
      elementary: 'elementary school (K-5)',
      middle: 'middle school (6-8)',
      high: 'high school (9-12)'
    };
    
    const systemPrompt = `You are a ${toneMap[lessonData.tone]} AI tutor creating educational content for ${gradeMap[lessonData.grade]} students in ${lessonData.language}.

Create a comprehensive lesson about the given topic. Structure your response with these sections:

**Explanation**
Provide a clear, age-appropriate explanation of the topic with examples and analogies.

**Quiz**
Create 5-7 multiple choice questions that test understanding of the key concepts.

**Answer Key**
Provide the correct answers with brief explanations.

**Try This!**
Suggest 2-3 fun activities or experiments students can do to explore the topic further.

Keep the language appropriate for the grade level and make it engaging for young learners! Use simple vocabulary and relatable examples.`;

    const userMessage = `Create a lesson about "${lessonData.topic}" in ${lessonData.subject}.`;
    
    return {
      systemPrompt,
      userMessage,
      displayMessage: `Course for "${lessonData.topic}" in ${lessonData.subject} for ${gradeMap[lessonData.grade]} students.`
    };
  }

  addToHistory(lessonData, conversation = []) {
    const historyItem = {
      ...lessonData,
      conversation: conversation,
      id: Date.now().toString()
    };
    this.history.push(historyItem);
    this.saveHistoryToStorage();
  }

  showChatInterface() {
    document.getElementById('lesson-starter').classList.add('hidden');
    document.getElementById('chat-interface').classList.remove('hidden');
    this.setupChatInput();
  }

  newLesson() {
    document.getElementById('chat-interface').classList.add('hidden');
    document.getElementById('lesson-starter').classList.remove('hidden');
    document.getElementById('chat-messages').innerHTML = '';
  }

  async generateAIResponse(fullPrompt) {
    this.showAbortButton();

    // Create ChatGPT-style assistant message container
    const messagesContainer = document.getElementById('chat-messages');
    const messageDiv = document.createElement('div');
    messageDiv.className = 'chat-message assistant';
    const time = new Date().toLocaleTimeString();
    messageDiv.innerHTML = `
      <div class="message-bubble assistant">
        <div class="message-header">
          <span class="avatar">AI</span>
          <span>AI Tutor</span>
          <span>${time}</span>
        </div>
        <div class="message-content">
          <div class="thinking-indicator ${this.debugMode ? 'debug-mode' : ''}">
            <span class="typing-dots"><span></span><span></span><span></span></span>
            <span class="thinking-text">Thinking...</span>
          </div>
          <div class="response-content hidden"></div>
        </div>
        ${this.getMessageActions()}
      </div>
    `;
    messagesContainer.appendChild(messageDiv);
    this.scrollToBottom();

    const responseContentDiv = messageDiv.querySelector('.response-content');
    const thinkingIndicator = messageDiv.querySelector('.thinking-indicator');

    this.currentAbortController = new AbortController();
    try {
      const response = await fetch(`${this.backendUrl}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: fullPrompt,
          provider: this.settings.provider,
          settings: this.settings[this.settings.provider],
          stream: true
        }),
        signal: this.currentAbortController.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }

      await this.processStreamingResponse(response, responseContentDiv, thinkingIndicator, messageDiv);
      this.saveCurrentConversation();
    } catch (error) {
      if (error.name === 'AbortError') {
        responseContentDiv.innerHTML = '<em>Generation stopped by user</em>';
      } else {
        console.error('Generation error:', error);
        responseContentDiv.innerHTML = `<em>Error: ${error.message}</em>`;
        this.showToast(`Generation failed: ${error.message}`, 'error');
      }
      thinkingIndicator.classList.add('hidden');
      responseContentDiv.classList.remove('hidden');
    } finally {
      this.hideAbortButton();
      this.currentAbortController = null;
    }
  }

  async generateResponse(prompt, isHistoryReload = false) {
    if (!isHistoryReload) {
      this.addMessage('user', prompt);
    }
    return this.generateAIResponse(prompt);
  }

  async processStreamingResponse(response, contentDiv, thinkingIndicator, messageDiv) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    let isThinking = true;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6);
        if (data === '[DONE]') {
          this.finalizeChatResponse(fullContent, contentDiv, thinkingIndicator, messageDiv);
          return;
        }
        try {
          const parsed = JSON.parse(data);
          if (parsed.content) {
            fullContent += parsed.content;
            if (isThinking && this.hasStructuredContent(fullContent)) {
              const { content } = this.separateThinkingFromContent(fullContent);
              isThinking = false;
              thinkingIndicator.classList.add('hidden');
              contentDiv.classList.remove('hidden');
              await this.typeWriterEffect(contentDiv, content, messageDiv);
            } else if (!isThinking) {
              const { content } = this.separateThinkingFromContent(fullContent);
              await this.updateTypeWriterContent(contentDiv, content, messageDiv);
            } else {
              this.updateThinkingIndicator(thinkingIndicator, fullContent);
            }
          }
        } catch (e) {
          if (data !== '') console.warn('Failed to parse SSE data:', data);
        }
      }
    }
  }

  hasStructuredContent(content) {
    const structuredPatterns = [
      /\*\*Explanation\*\*/i,
      /\*\*Quiz\*\*/i,
      /\*\*Answer Key\*\*/i,
      /\*\*Try This!\*\*/i
    ];
    return structuredPatterns.some(p => p.test(content));
  }

  separateThinkingFromContent(fullContent) {
    const m = fullContent.match(/\*\*(?:Explanation|Quiz|Answer Key|Try This!)\*\*/i);
    if (m) {
      const idx = fullContent.indexOf(m[0]);
      return {
        thinking: fullContent.substring(0, idx).trim(),
        content: fullContent.substring(idx).trim()
      };
    }
    return { thinking: fullContent, content: '' };
  }

  updateThinkingIndicator(indicator, content) {
    const thinkingText = indicator.querySelector('.thinking-text');
    if (this.debugMode) {
      thinkingText.textContent = `Thinking... (${content.length} chars)`;
    } else {
      thinkingText.textContent = 'Thinking...';
    }
  }

  async typeWriterEffect(contentDiv, text, messageDiv) {
    const formattedText = this.formatChatResponse(text);
    contentDiv.innerHTML = '';
    // Persist raw (unformatted) assistant content for history
    contentDiv.dataset.raw = text;
    let currentIndex = 0;
    const speed = 20;
    return new Promise(resolve => {
      const type = () => {
        if (currentIndex <= formattedText.length && !this.currentAbortController?.signal.aborted) {
          const currentText = formattedText.substring(0, currentIndex);
          contentDiv.innerHTML = currentText;
          this.scrollToBottom();
          currentIndex++;
          setTimeout(type, speed);
        } else {
          this.setupMessageActions(messageDiv);
          resolve();
        }
      };
      type();
    });
  }

  async updateTypeWriterContent(contentDiv, text, messageDiv) {
    const formattedText = this.formatChatResponse(text);
    // Update raw content as it streams
    contentDiv.dataset.raw = text;
    contentDiv.innerHTML = formattedText;
    this.scrollToBottom();
    this.setupMessageActions(messageDiv);
  }

  finalizeChatResponse(fullContent, contentDiv, thinkingIndicator, messageDiv) {
    const { thinking, content } = this.separateThinkingFromContent(fullContent);
    thinkingIndicator.classList.add('hidden');
    contentDiv.classList.remove('hidden');
    const raw = content || fullContent;
    // Save raw content for history persistence
    contentDiv.dataset.raw = raw;
    contentDiv.innerHTML = this.formatChatResponse(raw);
    this.setupMessageActions(messageDiv);
    this.scrollToBottom();
    this.saveCurrentConversation();
  }

  formatChatResponse(content) {
    if (!content) return '';
    // Strip any thinking/reasoning preamble or tags before formatting
    content = this.handleThinkingContent(content);
    let formatted = content
      .replace(/[\u{1F600}-\u{1F64F}]|[\u{1F300}-\u{1F5FF}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
      .replace(/[^\x00-\x7F]/g, '')
      .replace(/([A-D]\))/g, '\n$1')
      .replace(/(\d+\.)([A-Z])/g, '$1\n$2')
      .replace(/\n\s*\n\s*\n/g, '\n\n')
      .trim();

    let html = formatted
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code>$1</code>')
      .replace(/\n\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      .replace(/^/, '<p>')
      .replace(/$/, '</p>')
      .replace(/<p><\/p>/g, '');

    html = this.applySectionStyling(html);
    return html;
  }

  applySectionStyling(html) {
    html = html.replace(/(<p><strong>Explanation<\/strong>.*?<\/p>)/s, '<div class="section-explanation">$1</div>');
    html = html.replace(/(<p><strong>Quiz<\/strong>.*?<\/p>)/s, '<div class="section-quiz">$1</div>');
    html = html.replace(/(<p><strong>Answer Key<\/strong>)(.*?)(<\/p>)/s, '<div class="section-answer-key"><div class="answer-key-toggle">$1 <span class="toggle-icon">▼</span></div><div class="answer-key-content">$2$3</div></div>');
    html = html.replace(/(<p><strong>Try This!<\/strong>.*?<\/p>)/s, '<div class="section-try-this">$1</div>');
    html = html.replace(/(<br>)(\d+\.)/g, '</p><div class="quiz-question"><p><strong>$2</strong>');
    html = html.replace(/(<br>)([A-D]\))/g, '<br><span class="quiz-option">$2</span>');
    return html;
  }

  createThinkingSection(thinkingContent) {
    return `
      <div class="thinking-section">
        <div class="thinking-toggle-section">
          <div class="thinking-header">
            <span class="thinking-icon">🤔</span>
            <span>AI Reasoning</span>
          </div>
        </div>
        <div class="thinking-full-content">
          <div class="thinking-body">${this.formatThinkingContent(thinkingContent)}</div>
        </div>
      </div>
    `;
  }

  formatThinkingContent(content) {
    return content
      .replace(/\n\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      .replace(/^/, '<p>')
      .replace(/$/, '</p>');
  }

  addMessage(sender, content, timestamp = null) {
    const messagesContainer = document.getElementById('chat-messages');
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${sender}`;
    
    const time = timestamp || new Date().toLocaleTimeString();
    const avatar = sender === 'user' ? 'You' : 'AI';
    
    messageDiv.innerHTML = `
      <div class="message-bubble ${sender}">
        <div class="message-header">
          <span class="avatar">${avatar}</span>
          <span>${sender === 'user' ? 'You' : 'AI Tutor'}</span>
          <span>${time}</span>
        </div>
        <div class="message-content">${sender === 'assistant' ? this.formatChatResponse(content) : content}</div>
        ${sender === 'assistant' ? this.getMessageActions() : ''}
      </div>
    `;
    
    messagesContainer.appendChild(messageDiv);
    this.scrollToBottom();
    
    if (sender === 'assistant') {
      this.setupMessageActions(messageDiv);
    }
    
    return messageDiv;
  }

  saveCurrentConversation() {
    if (this.history.length > 0) {
      const messages = Array.from(document.querySelectorAll('.chat-message'));
      const conversation = messages.map(msg => {
        const isUser = msg.classList.contains('user');
        const contentEl = msg.querySelector('.message-content');
        let content;
        if (isUser) {
          content = contentEl.textContent.trim();
        } else {
          // Prefer raw assistant content if available for proper re-rendering later
          const responseContent = contentEl.querySelector('.response-content');
          const raw = responseContent?.dataset.raw || contentEl.dataset.raw || contentEl.textContent;
          content = (raw || '').trim();
        }
        return {
          role: isUser ? 'user' : 'assistant',
          content: content,
          timestamp: msg.querySelector('.message-header span:last-child').textContent
        };
      });
      this.history[this.history.length - 1].conversation = conversation;
      this.saveHistoryToStorage();
    }
  }

  appendToMessage(contentDiv, newContent) {
    const currentContent = contentDiv.textContent || '';
    const updatedContent = currentContent + newContent;
    
    // Process the content through markdown renderer
    const processedHTML = this.renderMarkdown(updatedContent);
    contentDiv.innerHTML = processedHTML;
    
    // Re-setup any new interactive elements that were added
    const messageDiv = contentDiv.closest('.chat-message');
    if (messageDiv) {
      this.setupMessageActions(messageDiv);
    }
    
    this.scrollToBottom();
  }

  renderMarkdown(content) {
    if (!content) return '';
    
    // Handle thinking tags first
    content = this.handleThinkingContent(content);
    
    // Pre-process quiz sections for better formatting
    content = this.formatQuizSections(content);
    
    let html = content
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code>$1</code>')
      // Better line break handling
      .replace(/\n\s*\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      // Wrap in paragraphs
      .replace(/^(?!<p>)/, '<p>')
      .replace(/(?!<\/p>)$/, '</p>')
      // Clean up empty paragraphs
      .replace(/<p><\/p>/g, '')
      .replace(/<p><br><\/p>/g, '');

    // Enhanced section rendering
    html = html.replace(/(<p>.*?\*\*Explanation\*\*.*?<\/p>)/s, '<div class="section-explanation">$1</div>');
    html = html.replace(/(<p>.*?\*\*Quiz\*\*.*?<\/p>)/s, '<div class="section-quiz">$1</div>');
    html = html.replace(/(<p>.*?\*\*Answer Key\*\*)(.*?)(<\/p>)/s, 
      '<div class="section-answer-key"><div class="answer-key-toggle">$1 <span class="toggle-icon">▼</span></div><div class="answer-key-content">$2$3</div></div>');
    html = html.replace(/(<p>.*?\*\*Try This!\*\*.*?<\/p>)/s, '<div class="section-try-this">$1</div>');
    
    // Handle numbered lists and bullet points
    html = html.replace(/(\d+\.\s*)/g, '<br><div class="question-number"><strong>$1</strong></div>');
    html = html.replace(/^(\s*)-\s/gm, '<br>• ');
    
    return html;
  }

  // New function to format quiz sections specifically
  formatQuizSections(content) {
    // Look for quiz sections and format the multiple choice options better
    const quizSectionRegex = /(\*\*Quiz\*\*[\s\S]*?)(?=\*\*Answer Key\*\*|\*\*Try This!\*\*|$)/g;
    
    return content.replace(quizSectionRegex, (match) => {
      // Format multiple choice options (A), B), C), D) to be on separate lines
      let formatted = match.replace(/([A-Z]\))/g, '\n$1');
      
      // Ensure question numbers are properly spaced
      formatted = formatted.replace(/(\d+\.)([A-Z])/g, '$1\n$2');
      
      // Clean up any double newlines
      formatted = formatted.replace(/\n\n+/g, '\n\n');
      
      return formatted;
    });
  }

  // Updated handleThinkingContent function to catch reasoning before structured content
  handleThinkingContent(content) {
    // Remove any preamble before the first structured section
    const structuredSectionPattern = /(\*\*(?:Explanation|Quiz|Answer Key|Try This!)\*\*)/i;
    const match = content.match(structuredSectionPattern);
    if (match) {
      const idx = content.indexOf(match[0]);
      if (idx > 0) {
        content = content.substring(idx);
      }
    }
    // Strip explicit thinking tags/blocks entirely
    const stripPatterns = [
      /<think>[\s\S]*?<\/think>/gi,
      /<thinking>[\s\S]*?<\/thinking>/gi,
      /(\*\*Thinking:\*\*[\s\S]*?)(?=\n\*\*|\n[A-Z]|$)/gi
    ];
    stripPatterns.forEach((p) => {
      content = content.replace(p, '');
    });
    return content;
  }

  // New helper function to detect if content looks like thinking/reasoning
  looksLikeThinking(content) {
    const thinkingKeywords = [
      'let me think', 'i need to', 'first,', 'now,', 'wait,', 'hmm,', 
      'let me check', 'i should', 'maybe', 'perhaps', 'alternatively',
      'let me figure out', 'i need to figure', 'let me tackle', 'okay,',
      'alright,', 'so i', 'i think', 'this means', 'so perhaps'
    ];
    
    const lowerContent = content.toLowerCase();
    return thinkingKeywords.some(keyword => lowerContent.includes(keyword));
  }

  // Updated createThinkingToggle function
  createThinkingToggle(thinkingContent) {
    const cleanContent = thinkingContent.trim();
    
    return `
      <div class="thinking-section">
        <div class="thinking-indicator">
          <span class="thinking-dots">🤔</span>
          <span class="thinking-text">AI reasoning</span>
        </div>
        <div class="thinking-content">
          <div class="thinking-text">${this.renderThinkingContent(cleanContent)}</div>
        </div>
      </div>
    `;
  }

  // New function to render thinking content with basic formatting
  renderThinkingContent(content) {
    return content
      .replace(/\n\s*\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      .replace(/^(?!<p>)/, '<p>')
      .replace(/(?!<\/p>)$/, '</p>')
      .replace(/<p><\/p>/g, '');
  }

  getMessageActions() {
    return `
      <div class="message-actions">
        <button class="copy-btn" title="Copy message">📋</button>
        <button class="regenerate-btn" title="Regenerate">🔄</button>
      </div>
    `;
  }

  setupMessageActions(messageDiv) {
    const copyBtn = messageDiv.querySelector('.copy-btn');
    const regenerateBtn = messageDiv.querySelector('.regenerate-btn');
    
    copyBtn?.addEventListener('click', () => {
      const content = messageDiv.querySelector('.message-content');
      const textContent = content.textContent || content.innerText;
      navigator.clipboard.writeText(textContent).then(() => {
        this.showToast('Message copied to clipboard', 'success');
      });
    });
    
    regenerateBtn?.addEventListener('click', () => {
      const messages = Array.from(document.querySelectorAll('.chat-message'));
      const currentIndex = messages.indexOf(messageDiv);
      
      if (currentIndex > 0) {
        const userMessage = messages[currentIndex - 1];
        if (userMessage && userMessage.classList.contains('user')) {
          const userContent = userMessage.querySelector('.message-content').textContent;
          
          messageDiv.remove();
          
          if (userContent.includes('Create a lesson about')) {
            const topicMatch = userContent.match(/Create a lesson about "([^"]+)"/);
            if (topicMatch) {
              const topic = topicMatch[1];
              const lessonData = {
                ...this.getLessonData(),
                topic: topic
              };
              const promptData = this.buildPrompt(lessonData);
              this.generateAIResponse(promptData.systemPrompt + '\n\n' + promptData.userMessage);
            }
          } else {
            const contextPrompt = this.buildContextualPrompt(userContent);
            this.generateAIResponse(contextPrompt);
          }
        }
      }
    });

    // Setup answer key toggle
    const answerKeyToggle = messageDiv.querySelector('.answer-key-toggle');
    if (answerKeyToggle) {
      answerKeyToggle.addEventListener('click', () => {
        const content = messageDiv.querySelector('.answer-key-content');
        const icon = messageDiv.querySelector('.toggle-icon');
        content.classList.toggle('collapsed');
        icon.textContent = content.classList.contains('collapsed') ? '▶' : '▼';
      });
    }

    // Setup thinking toggle
    const thinkingToggle = messageDiv.querySelector('.thinking-toggle');
    if (thinkingToggle) {
      thinkingToggle.addEventListener('click', () => {
        const content = messageDiv.querySelector('.thinking-content');
        const btn = messageDiv.querySelector('.thinking-expand-btn');
        const indicator = messageDiv.querySelector('.thinking-indicator');
        
        content.classList.toggle('hidden');
        if (content.classList.contains('hidden')) {
          btn.textContent = 'Show reasoning';
          indicator.style.opacity = '1';
        } else {
          btn.textContent = 'Hide reasoning';
          indicator.style.opacity = '0.5';
        }
      });
    }
  }

  showAbortButton() {
    document.getElementById('abort-btn').classList.remove('hidden');
  }

  hideAbortButton() {
    document.getElementById('abort-btn').classList.add('hidden');
  }

  abortGeneration() {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
      this.hideAbortButton();
      this.showToast('Generation stopped', 'warning');
    }
  }

  scrollToBottom() {
    const messagesContainer = document.getElementById('chat-messages');
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    // Make error toasts sticky with a close button
    if (type === 'error') {
      toast.innerHTML = `<span class="toast-message">${message}</span><button class="toast-close" title="Dismiss">×</button>`;
      const closeBtn = toast.querySelector('.toast-close');
      closeBtn.addEventListener('click', () => toast.remove());
    } else {
      toast.textContent = message;
    }
    
    container.appendChild(toast);
    
    if (type !== 'error') {
      setTimeout(() => {
        toast.remove();
      }, 5000);
    }
  }
}

// Helper functions for testing
window.EduTechHelpers = {
  validateLessonData: (data) => {
    return data.topic && data.topic.trim().length > 0;
  },
  
  buildPrompt: (lessonData) => {
    const toneMap = {
      friendly: 'friendly and encouraging',
      playful: 'playful and fun',
      serious: 'serious and academic',
      creative: 'creative and imaginative'
    };
    
    return `Creating lesson for ${lessonData.topic} with ${toneMap[lessonData.tone]} tone`;
  },
  
  renderMarkdown: (content) => {
    if (!content) return '';
    
    // Handle thinking tags first
    content = window.EduTechHelpers.handleThinkingContent(content);
    
    // Pre-process quiz sections for better formatting
    content = window.EduTechHelpers.formatQuizSections(content);
    
    let html = content
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code>$1</code>')
      // Better line break handling
      .replace(/\n\s*\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      // Wrap in paragraphs
      .replace(/^(?!<p>)/, '<p>')
      .replace(/(?!<\/p>)$/, '</p>')
      // Clean up empty paragraphs
      .replace(/<p><\/p>/g, '')
      .replace(/<p><br><\/p>/g, '');

    // Enhanced section rendering
    html = html.replace(/(<p>.*?\*\*Explanation\*\*.*?<\/p>)/s, '<div class="section-explanation">$1</div>');
    html = html.replace(/(<p>.*?\*\*Quiz\*\*.*?<\/p>)/s, '<div class="section-quiz">$1</div>');
    html = html.replace(/(<p>.*?\*\*Answer Key\*\*)(.*?)(<\/p>)/s, 
      '<div class="section-answer-key"><div class="answer-key-toggle">$1 <span class="toggle-icon">▼</span></div><div class="answer-key-content">$2$3</div></div>');
    html = html.replace(/(<p>.*?\*\*Try This!\*\*.*?<\/p>)/s, '<div class="section-try-this">$1</div>');
    
    // Handle numbered lists and bullet points
    html = html.replace(/(\d+\.\s*)/g, '<br><div class="question-number"><strong>$1</strong></div>');
    html = html.replace(/^(\s*)-\s/gm, '<br>• ');
    
    return html;
  },

  // New function to format quiz sections specifically
  formatQuizSections: (content) => {
    // Look for quiz sections and format the multiple choice options better
    const quizSectionRegex = /(\*\*Quiz\*\*[\s\S]*?)(?=\*\*Answer Key\*\*|\*\*Try This!\*\*|$)/g;
    
    return content.replace(quizSectionRegex, (match) => {
      // Format multiple choice options (A), B), C), D) to be on separate lines
      let formatted = match.replace(/([A-Z]\))/g, '\n$1');
      
      // Ensure question numbers are properly spaced
      formatted = formatted.replace(/(\d+\.)([A-Z])/g, '$1\n$2');
      
      // Clean up any double newlines
      formatted = formatted.replace(/\n\n+/g, '\n\n');
      
      return formatted;
    });
  },

  // Updated handleThinkingContent function to catch reasoning before structured content
  handleThinkingContent: (content) => {
    // Look for thinking content that appears before structured sections
    const structuredSectionPattern = /(\*\*(?:Explanation|Quiz|Answer Key|Try This!)\*\*)/i;
    const match = content.match(structuredSectionPattern);
    
    if (match) {
      const thinkingEndIndex = content.indexOf(match[0]);
      if (thinkingEndIndex > 0) {
        // Extract thinking content (everything before the first structured section)
        const thinkingContent = content.substring(0, thinkingEndIndex).trim();
        const actualContent = content.substring(thinkingEndIndex);
        
        // Only treat as thinking if it's substantial and looks like reasoning
        if (thinkingContent.length > 50 && window.EduTechHelpers.looksLikeThinking(thinkingContent)) {
          return window.EduTechHelpers.createThinkingToggle(thinkingContent) + '\n\n' + actualContent;
        }
      }
    }
    
    // Also handle explicit thinking tags
    const thinkingPatterns = [
      /(<think>[\s\S]*?<\/think>)/gi,
      /(<thinking>[\s\S]*?<\/thinking>)/gi,
      /(^|\n)(\*\*Thinking:\*\*[\s\S]*?)(\n\*\*[^*]|\n[A-Z]|$)/gi,
    ];
    
    let processedContent = content;
    thinkingPatterns.forEach(pattern => {
      if (pattern.test(content)) {
        processedContent = content.replace(pattern, (match, p1, p2, p3) => {
          const thinkingContent = p1 || (p2 + (p3 || ''));
          return window.EduTechHelpers.createThinkingToggle(thinkingContent);
        });
      }
    });
    
    return processedContent;
  },

  // New helper function to detect if content looks like thinking/reasoning
  looksLikeThinking: (content) => {
    const thinkingKeywords = [
      'let me think', 'i need to', 'first,', 'now,', 'wait,', 'hmm,', 
      'let me check', 'i should', 'maybe', 'perhaps', 'alternatively',
      'let me figure out', 'i need to figure', 'let me tackle', 'okay,',
      'alright,', 'so i', 'i think', 'this means', 'so perhaps'
    ];
    
    const lowerContent = content.toLowerCase();
    return thinkingKeywords.some(keyword => lowerContent.includes(keyword));
  },

  // Updated createThinkingToggle function
  createThinkingToggle: (thinkingContent) => {
    const cleanContent = thinkingContent.trim();
    
    return `
      <div class="thinking-section">
        <div class="thinking-toggle">
          <div class="thinking-indicator">
            <span class="thinking-dots">🤔</span>
            <span class="thinking-text">AI is thinking...</span>
          </div>
          <button class="thinking-expand-btn">Show reasoning</button>
        </div>
        <div class="thinking-content hidden">
          <div class="thinking-text">${window.EduTechHelpers.renderThinkingContent(cleanContent)}</div>
        </div>
      </div>
    `;
  },

  // New function to render thinking content with basic formatting
  renderThinkingContent: (content) => {
    return content
      .replace(/\n\s*\n/g, '</p><p>')
      .replace(/\n/g, '<br>')
      .replace(/^(?!<p>)/, '<p>')
      .replace(/(?!<\/p>)$/, '</p>')
      .replace(/<p><\/p>/g, '');
  }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new EduTechApp();
});
