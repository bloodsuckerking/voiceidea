import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * macOS 源码运行模式使用 node_modules/electron 自带的 Electron.app，
 * 其 Info.plist 默认没有麦克风用途说明，会导致 getUserMedia 无法正常申请权限。
 * 这里自动补写 NSMicrophoneUsageDescription 并重新做 ad-hoc 签名（macOS arm64 要求有效签名才能启动）。
 * 打包后的 .app 已在 electron-builder.yml 的 extendInfo 中写入该字段，无需此步骤。
 */
export function ensureMacDevMicrophonePermission() {
  if (process.platform !== 'darwin') return;

  const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
  const electronApp = path.join(electronDistDir, 'Electron.app');
  const plistPath = path.join(electronApp, 'Contents', 'Info.plist');
  if (!fs.existsSync(plistPath)) return;

  const plistBuddy = '/usr/libexec/PlistBuddy';
  const key = 'NSMicrophoneUsageDescription';
  // 不含空格，避免 PlistBuddy 解析参数问题
  const usageDescription = 'VoiceIdea语音灵感记录需要使用麦克风进行录音与语音转写。';

  let needsPatch = false;
  try {
    const existing = execFileSync(plistBuddy, ['-c', `Print :${key}`, plistPath], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf8')
      .trim();
    needsPatch = existing.length === 0;
  } catch {
    needsPatch = true;
  }

  if (!needsPatch) return;

  try {
    execFileSync(plistBuddy, ['-c', `Add :${key} string ${usageDescription}`, plistPath], {
      stdio: 'ignore',
    });
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', electronApp], {
      stdio: 'ignore',
    });
    console.log('[macOS] 已为开发模式 Electron 写入麦克风权限说明并重新签名。');
  } catch (err) {
    console.warn(
      '[macOS] 写入开发模式麦克风权限说明失败（如无法弹出麦克风授权，请检查 系统设置 → 隐私与安全性 → 麦克风）：',
      err instanceof Error ? err.message : err,
    );
  }
}
