const { app, BrowserWindow, Menu, ipcMain, powerSaveBlocker, session, shell } = require('electron');
const path = require('node:path');
const { createDocViaLarkCli, inspectFolderViaLarkCli } = require('./larkCli.cjs');

let mainWindow = null;
let powerBlockerId = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 760,
    minHeight: 620,
    title: 'VoiceIdea · 语音灵感记录',
    backgroundColor: '#090f1d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const devUrl =
    process.env.VITE_DEV_SERVER_URL || (process.env.VOICEIDEA_DEV === '1' ? 'http://127.0.0.1:5173' : '');
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

Menu.setApplicationMenu(null);

app.whenReady().then(() => {
  // Allow microphone access for voice recording in the desktop app
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'audioCapture' || permission === 'microphone') {
      callback(true);
      return;
    }
    callback(false);
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media' || permission === 'audioCapture' || permission === 'microphone';
  });

  ipcMain.handle('app:set-recording-active', async (_event, active) => {
    if (active && powerBlockerId === null) {
      powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
    } else if (!active && powerBlockerId !== null) {
      powerSaveBlocker.stop(powerBlockerId);
      powerBlockerId = null;
    }
    return { active: powerBlockerId !== null };
  });

  ipcMain.handle('feishu:proxy-fetch', async (_event, payload) => {
    const { url, method = 'GET', headers = {}, body } = payload || {};
    if (typeof url !== 'string' || !url.startsWith('https://open.feishu.cn/')) {
      return { error: '仅允许代理请求飞书官方接口 (open.feishu.cn)。' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: typeof body === 'string' ? body : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      const responseHeaders = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      return {
        ok: response.ok,
        status: response.status,
        headers: responseHeaders,
        text,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    } finally {
      clearTimeout(timer);
    }
  });

  ipcMain.handle('feishu:lark-cli-create', async (_event, payload) => {
    return createDocViaLarkCli(payload || {});
  });

  ipcMain.handle('feishu:lark-cli-inspect', async (_event, payload) => {
    try {
      const data = await inspectFolderViaLarkCli(payload || {});
      const label = data.title ? `「${data.title}」` : '';
      return {
        ok: true,
        message: `lark-cli 认证成功，目标文件夹${label}可访问。`,
        data,
      };
    } catch (err) {
      return {
        ok: false,
        message: `lark-cli 检查失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
