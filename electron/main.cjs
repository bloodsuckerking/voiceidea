const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  powerSaveBlocker,
  session,
  shell,
  systemPreferences,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createDocViaLarkCli, inspectFolderViaLarkCli } = require('./larkCli.cjs');

const isMac = process.platform === 'darwin';

let mainWindow = null;
let powerBlockerId = null;

function isMicrophonePermission(permission) {
  return permission === 'media' || permission === 'audioCapture' || permission === 'microphone';
}

function configureApplicationMenu() {
  if (!isMac) {
    // Windows / Linux 使用应用内自定义界面，不显示原生菜单栏
    Menu.setApplicationMenu(null);
    return;
  }

  // macOS 必须保留「编辑」菜单，否则 Cmd+C / Cmd+V / Cmd+X / Cmd+A / Cmd+Z 等快捷键不可用
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: `关于 ${app.name}` },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        { role: 'hide', label: `隐藏 ${app.name}` },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: `退出 ${app.name}` },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// 仅在 macOS 上统一应用名（开发模式下也显示为 VoiceIdea）；不修改 Windows 已有本地数据目录
if (isMac) {
  app.setName('VoiceIdea');
}

if (isMac) {
  app.setAboutPanelOptions({
    applicationName: 'VoiceIdea',
    applicationVersion: app.getVersion(),
    copyright: 'MIT License · VoiceIdea Contributors',
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 760,
    minHeight: 620,
    title: 'VoiceIdea · 语音灵感记录',
    backgroundColor: '#090f1d',
    autoHideMenuBar: !isMac,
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

app.whenReady().then(() => {
  configureApplicationMenu();

  if (isMac && app.dock) {
    // 开发模式下替换 Dock 栏默认的 Electron 图标；打包后使用应用包内置 icns 图标
    if (!app.isPackaged) {
      const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
      if (fs.existsSync(iconPath)) {
        app.dock.setIcon(iconPath);
      }
    }
  }

  // Allow microphone access for voice recording in the desktop app
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    if (!isMicrophonePermission(permission)) {
      callback(false);
      return;
    }

    // 仅允许音频采集，拒绝纯摄像头请求
    const mediaTypes = details && Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
    if (mediaTypes.includes('video') && !mediaTypes.includes('audio')) {
      callback(false);
      return;
    }

    // macOS 需要触发系统麦克风授权弹窗（依赖 Info.plist 中的 NSMicrophoneUsageDescription）
    if (isMac && typeof systemPreferences.askForMediaAccess === 'function') {
      systemPreferences
        .askForMediaAccess('microphone')
        .then((granted) => callback(Boolean(granted)))
        .catch(() => callback(false));
      return;
    }

    callback(true);
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return isMicrophonePermission(permission);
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
