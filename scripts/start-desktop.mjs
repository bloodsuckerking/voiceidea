import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const host = '127.0.0.1';
const port = 5173;
const devUrl = `http://${host}:${port}`;
const isWin = process.platform === 'win32';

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
  const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';
  const vite = spawn(pnpmCmd, ['exec', 'vite', '--host', host, '--port', String(port)], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });

  const cleanup = () => {
    if (!vite.killed) {
      vite.kill();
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
    await waitForServer(devUrl);
    console.log(`\nVite 已启动 (${devUrl})，正在打开 Electron 桌面窗口...\n`);
    const electronBin = path.join(
      rootDir,
      'node_modules',
      '.bin',
      isWin ? 'electron.cmd' : 'electron',
    );
    const desktop = spawn(electronBin, ['.'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWin,
      env: {
        ...process.env,
        VOICEIDEA_DEV: '1',
        VITE_DEV_SERVER_URL: devUrl,
      },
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
