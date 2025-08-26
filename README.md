# EduTech by INFINITYone22

A desktop educational application built with Electron and Python that generates AI-powered lessons and quizzes for kids. Supports both local LM Studio and cloud-based Google Gemini AI providers.

## Features

- 🎓 **AI-Powered Lessons**: Generate comprehensive educational content with explanations, quizzes, and activities
- 🔄 **Multiple AI Providers**: Support for LM Studio (local) and Google Gemini (cloud)
- 💬 **Interactive Chat Interface**: Real-time streaming responses with markdown rendering
- 📚 **Lesson History**: Save and replay previous lessons
- 🎨 **Dark/Light Theme**: Automatic theme detection with manual toggle
- ⚙️ **Dynamic Model Discovery**: Automatically detect available models from your AI provider
- 📱 **Responsive Design**: Clean, minimal interface that works on different screen sizes

## Prerequisites

- **Node.js** (v16 or higher)
- **Python** (v3.8 or higher)
- **LM Studio** (if using local AI) - Download from [lmstudio.ai](https://lmstudio.ai)
- **Google Gemini API Key** (if using cloud AI) - Get from [Google AI Studio](https://makersuite.google.com)

## Installation

1. **Clone or download** this repository to a folder
2. **Install Node.js dependencies**:
   ```
   npm install
   ```
3. **Install Python dependencies**:
   ```
   pip install -r requirements.txt
   ```

## Setup

### For LM Studio (Local AI)
1. Install and run LM Studio
2. Download a model (e.g., Llama 2, Mistral, etc.)
3. Start the local server in LM Studio (usually runs on port 1234)
4. In the app settings, select "LM Studio" and verify the base URL is `http://127.0.0.1:1234`

### For Google Gemini (Cloud AI)
1. Get your API key from Google AI Studio
2. In the app settings, select "Google Gemini" and enter your API key (not persisted; cleared each time)
3. Choose your preferred model and click "Test Gemini"

## Running the App

### Development Mode
```
npm run dev
```

### Production Mode
```
npm start
```

The app will:
1. Start the Python backend server on port 8765
2. Launch the Electron frontend
3. Automatically connect the frontend to the backend

## Testing

### Run Python Tests
```
npm run test:python
```

### Run JavaScript Tests
```
npm test
```

### Run All Tests
```
npm test && npm run test:python
```

## Usage

1. **Configure AI Provider**: Click the settings button (⚙️) to configure your AI provider
2. **Start a Lesson**: Fill in the lesson form with subject, topic, grade level, etc.
3. **Generate Content**: Click "Generate Lesson & Quiz" to create educational content
4. **Interactive Features**: 
   - Copy messages with the 📋 button
   - Regenerate responses with the 🔄 button
   - Toggle answer key visibility
   - Stop generation with the ⏹️ button
5. **View History**: Access previous lessons via the history button (📚)

## Project Structure

```
├── package.json          # Node.js dependencies and scripts
├── main.js              # Electron main process
├── preload.js           # Electron preload script
├── index.html           # Main UI
├── styles.css           # Styling with dark/light theme
├── renderer.js          # Frontend logic
├── backend.py           # Python Flask server
├── requirements.txt     # Python dependencies
├── test_backend.py      # Python tests
├── renderer.test.js     # JavaScript tests
└── README.md           # This file
```

## API Endpoints

The Python backend provides:
- `GET /ping` - Health check
- `POST /models` - List available models
- `POST /generate` - Generate AI responses (streaming and non-streaming)

## Troubleshooting

### Backend Won't Start
- Ensure Python is installed and accessible via `python` command
- Check if port 8765 is already in use
- Verify all Python dependencies are installed

### LM Studio Connection Issues  
- Ensure LM Studio is running with the server enabled
- Check the base URL in settings (default: `http://127.0.0.1:1234`)
- Verify a model is loaded in LM Studio

### Gemini API Issues
- Verify your API key is correct
- Check your API quota and billing status
- Ensure you have access to the selected model

### No Models Found
- For LM Studio: Ensure models are downloaded and the server is running
- For Gemini: Check your API key and internet connection
- Use the refresh button (🔄) next to model selection

## Development

The app uses:
- **Frontend**: Vanilla JavaScript (no React), HTML5, CSS3
- **Backend**: Python Flask with minimal dependencies
- **AI Integration**: Official Google Gemini SDK and OpenAI-compatible endpoints for LM Studio
- **Testing**: Jest for JavaScript, pytest for Python
- **Architecture**: Clean separation between frontend and backend via HTTP API

## Copyright

© INFINITYone22 (Rohith Garapati)
