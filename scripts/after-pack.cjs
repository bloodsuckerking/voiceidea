const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/**
 * electron-builder afterPack hook：
 * 在未配置 Apple Developer ID 证书（如 GitHub Actions 默认构建）时，
 * 对 macOS .app 做 ad-hoc 签名，保证 Apple Silicon (arm64) 可以正常启动。
 * 如果配置了真实签名证书（CSC_LINK / CSC_NAME），则跳过，交由 electron-builder 正式签名。
 */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return;

  const appName = `${context.packager.appInfo.productFilename}.app`;
  const appPath = path.join(context.appOutDir, appName);
  if (!fs.existsSync(appPath)) {
    console.warn(`[after-pack] 未找到 ${appPath}，跳过 ad-hoc 签名。`);
    return;
  }

  const entitlementsPath = path.join(
    context.packager.info.projectDir,
    'build',
    'entitlements.mac.plist',
  );
  const args = ['--force', '--deep', '--sign', '-'];
  if (fs.existsSync(entitlementsPath)) {
    args.push('--entitlements', entitlementsPath);
  }
  args.push(appPath);

  console.log(`[after-pack] 对 ${appName} 执行 ad-hoc 签名 (${context.arch})...`);
  execFileSync('/usr/bin/codesign', args, { stdio: 'inherit' });
};
