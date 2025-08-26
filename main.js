const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

let mainWindow;
let pythonProcess;

const PYTHON_PORT = 8765;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    icon: path.join(__dirname, 'assets', 'icon.png'), // Optional
    titleBarStyle: 'default'
  });

  mainWindow.loadFile('index.html');

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

function startPythonBackend() {
  return new Promise((resolve, reject) => {
    console.log('Starting Python backend...');
    
    pythonProcess = spawn('python', ['-u', 'backend.py'], {
      cwd: __dirname,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let startupComplete = false;

    pythonProcess.stdout.on('data', (data) => {
      const message = data.toString();
      console.log('Python stdout:', message);
      
      if (message.includes('Flask development server is running') && !startupComplete) {
        startupComplete = true;
        resolve();
      }
    });

    pythonProcess.stderr.on('data', (data) => {
      const message = data.toString();
      console.log('Python stderr:', message);
      
      if (message.includes('Address already in use')) {
        console.log('Python backend already running or port in use');
        resolve(); // Continue anyway
      }
    });

    pythonProcess.on('close', (code) => {
      console.log(`Python process exited with code ${code}`);
      pythonProcess = null;
    });

    pythonProcess.on('error', (err) => {
      console.error('Failed to start Python process:', err);
      reject(err);
    });

    // Fallback timeout
    setTimeout(() => {
      if (!startupComplete) {
        console.log('Python backend startup timeout - continuing anyway');
        resolve();
      }
    }, 5000);
  });
}

function stopPythonBackend() {
  if (pythonProcess) {
    console.log('Stopping Python backend...');
    pythonProcess.kill('SIGTERM');
    pythonProcess = null;
  }
}

app.whenReady().then(async () => {
  try {
    await startPythonBackend();
    createWindow();
  } catch (error) {
    console.error('Failed to start Python backend:', error);
    dialog.showErrorBox('Startup Error', 'Failed to start the backend server. Please check if Python is installed.');
    app.quit();
  }
});

app.on('window-all-closed', () => {
  stopPythonBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  stopPythonBackend();
});

// IPC handlers
ipcMain.handle('get-backend-url', () => {
  return `http://localhost:${PYTHON_PORT}`;
});
