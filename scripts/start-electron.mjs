import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureMacDevMicrophonePermission } from './ensure-mac-dev-mic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

ensureMacDevMicrophonePermission();

let electronBin;
try {
  // electron 包在 Node 环境下导出 Electron 可执行文件的绝对路径（跨平台且兼容含空格路径）
  electronBin = require('electron');
} catch (err) {
  console.error(
    '未找到 Electron 可执行文件。请先运行 pnpm install，并确认已允许 electron 构建脚本（pnpm approve-builds）。',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
}

const desktop = spawn(electronBin, ['.'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: process.env,
});

desktop.on('exit', (code) => {
  process.exit(code ?? 0);
});

desktop.on('error', (err) => {
  console.error('启动 Electron 桌面端失败：', err);
  process.exit(1);
});
