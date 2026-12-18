import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

function run(cmd, args, cwd = rootDir) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!process.env.JAVA_HOME) {
  console.warn('[提示] 未检测到 JAVA_HOME，Android 构建需要 JDK 17 或更高版本。');
}
if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) {
  console.warn(
    '[提示] 未检测到 ANDROID_HOME / ANDROID_SDK_ROOT，请先安装 Android SDK（或通过 Android Studio 打开 android/ 目录）。',
  );
}

run('pnpm', ['build']);
run('pnpm', ['exec', 'cap', 'sync', 'android']);
run(isWin ? 'gradlew.bat' : './gradlew', ['assembleDebug'], path.join(rootDir, 'android'));

console.log('\n✅ Android Debug APK 已生成：');
console.log('   android/app/build/outputs/apk/debug/app-debug.apk');
