/**
 * @jest-environment jsdom
 */

// Mock the Electron API
global.window = global;
window.electronAPI = {
  getBackendUrl: jest.fn().mockResolvedValue('http://localhost:8765')
};

// Mock fetch
global.fetch = jest.fn();

describe('EduTech Renderer Helpers', () => {
  beforeAll(() => {
    // Load the renderer helpers
    require('./renderer.js');
  });

  beforeEach(() => {
    fetch.mockClear();
  });

  test('validateLessonData validates topic requirement', () => {
    const { validateLessonData } = window.EduTechHelpers;
    
    expect(validateLessonData({ topic: 'Math' })).toBe(true);
    expect(validateLessonData({ topic: '   ' })).toBe(false);
    expect(validateLessonData({ topic: '' })).toBeFalsy();
    expect(validateLessonData({})).toBeFalsy();
    expect(validateLessonData({ topic: null })).toBeFalsy();
  });

  test('buildPrompt creates appropriate prompt', () => {
    const { buildPrompt } = window.EduTechHelpers;
    
    const lessonData = {
      topic: 'Fractions',
      tone: 'friendly'
    };
    
    const prompt = buildPrompt(lessonData);
    expect(prompt).toContain('Fractions');
    expect(prompt).toContain('friendly and encouraging');
  });

  test('renderMarkdown handles basic markdown', () => {
    const { renderMarkdown } = window.EduTechHelpers;
    
    expect(renderMarkdown('**bold**')).toBe('<p><strong>bold</strong></p>');
    expect(renderMarkdown('*italic*')).toBe('<p><em>italic</em></p>');
    expect(renderMarkdown('`code`')).toBe('<p><code>code</code></p>');
    expect(renderMarkdown('line1\nline2')).toBe('<p>line1<br>line2</p>');
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown(null)).toBe('');
  });

  test('renderMarkdown handles combined markdown', () => {
    const { renderMarkdown } = window.EduTechHelpers;
    
    const input = '**Bold** and *italic* with `code`\nNew line';
    const expected = '<p><strong>Bold</strong> and <em>italic</em> with <code>code</code><br>New line</p>';
    
    expect(renderMarkdown(input)).toBe(expected);
  });
});

describe('DOM Helpers', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  test('createElement helper', () => {
    const div = document.createElement('div');
    div.className = 'test-class';
    div.textContent = 'Test content';
    
    expect(div.className).toBe('test-class');
    expect(div.textContent).toBe('Test content');
  });

  test('modal functionality', () => {
    // Create modal structure
    document.body.innerHTML = `
      <div id="test-modal" class="modal hidden">
        <div class="modal-content">
          <button id="close-modal">Close</button>
        </div>
      </div>
    `;

    const modal = document.getElementById('test-modal');
    const closeBtn = document.getElementById('close-modal');

    // Test showing modal
    modal.classList.remove('hidden');
    expect(modal.classList.contains('hidden')).toBe(false);

    // Test hiding modal
    modal.classList.add('hidden');
    expect(modal.classList.contains('hidden')).toBe(true);
  });

  test('form data collection', () => {
    document.body.innerHTML = `
      <select id="subject"><option value="math" selected>Math</option></select>
      <input id="topic" value="Fractions">
      <select id="grade"><option value="elementary" selected>Elementary</option></select>
      <select id="language"><option value="english" selected>English</option></select>
      <select id="tone"><option value="friendly" selected>Friendly</option></select>
    `;

    const lessonData = {
      subject: document.getElementById('subject').value,
      topic: document.getElementById('topic').value,
      grade: document.getElementById('grade').value,
      language: document.getElementById('language').value,
      tone: document.getElementById('tone').value
    };

    expect(lessonData.subject).toBe('math');
    expect(lessonData.topic).toBe('Fractions');
    expect(lessonData.grade).toBe('elementary');
    expect(lessonData.language).toBe('english');
    expect(lessonData.tone).toBe('friendly');
  });
});

describe('Local Storage Helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('settings persistence', () => {
    const settings = {
      provider: 'lmstudio',
      lmstudio: { baseUrl: 'http://127.0.0.1:1234', model: 'test-model' }
    };

    localStorage.setItem('edutech-settings', JSON.stringify(settings));
    const loaded = JSON.parse(localStorage.getItem('edutech-settings'));

    expect(loaded.provider).toBe('lmstudio');
    expect(loaded.lmstudio.baseUrl).toBe('http://127.0.0.1:1234');
    expect(loaded.lmstudio.model).toBe('test-model');
  });

  test('history persistence', () => {
    const history = [
      { topic: 'Fractions', subject: 'math', timestamp: Date.now() },
      { topic: 'Solar System', subject: 'science', timestamp: Date.now() }
    ];

    localStorage.setItem('edutech-history', JSON.stringify(history));
    const loaded = JSON.parse(localStorage.getItem('edutech-history'));

    expect(loaded).toHaveLength(2);
    expect(loaded[0].topic).toBe('Fractions');
    expect(loaded[1].topic).toBe('Solar System');
  });
});
