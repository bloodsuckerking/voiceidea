import { spawn } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureMacDevMicrophonePermission } from './ensure-mac-dev-mic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const host = '127.0.0.1';
const port = 5173;
const devUrl = `http://${host}:${port}`;

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`等待 Vite 开发服务器超时: ${url}`));
          return;
        }
        setTimeout(check, 350);
      });
    };
    check();
  });
}

async function main() {
  ensureMacDevMicrophonePermission();

  // 直接通过当前 Node 可执行文件启动本地 vite CLI，避免不同系统 / 包管理器下 pnpm.cmd、PATH 差异
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const vite = spawn(process.execPath, [viteBin, '--host', host, '--port', String(port)], {
    cwd: rootDir,
    stdio: 'inherit',
  });

  let desktop = null;
  let serverReady = false;
  let failStartup = () => {};

  const startupFailed = new Promise((_, reject) => {
    failStartup = reject;
  });
  vite.on('error', (err) => {
    failStartup(new Error(`启动 Vite 开发服务器失败：${err.message}`));
  });
  vite.on('exit', (code) => {
    if (!serverReady) {
      failStartup(new Error(`Vite 开发服务器提前退出（退出码 ${code ?? 'unknown'}）`));
    }
  });

  const cleanup = () => {
    if (!vite.killed) {
      vite.kill();
    }
    if (desktop && !desktop.killed) {
      desktop.kill();
    }
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  try {
    await Promise.race([waitForServer(devUrl), startupFailed]);
    serverReady = true;
    console.log(`\nVite 已启动 (${devUrl})，正在打开 Electron 桌面窗口...\n`);

    let electronBin;
    try {
      // electron 包在 Node 环境下导出 Electron 可执行文件的绝对路径（跨平台且兼容含空格路径）
      electronBin = require('electron');
    } catch (err) {
      throw new Error(
        `未找到 Electron 可执行文件，请先运行 pnpm install 并确认已允许 electron 构建脚本（pnpm approve-builds）。${
          err instanceof Error ? ` (${err.message})` : ''
        }`,
      );
    }

    desktop = spawn(electronBin, ['.'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        VOICEIDEA_DEV: '1',
        VITE_DEV_SERVER_URL: devUrl,
      },
    });

    desktop.on('error', (err) => {
      console.error('启动 Electron 桌面端失败：', err);
      cleanup();
      process.exit(1);
    });

    desktop.on('exit', (code) => {
      cleanup();
      process.exit(code ?? 0);
    });
  } catch (err) {
    console.error(err);
    cleanup();
    process.exit(1);
  }
}

main();
