const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function findLarkCliEntry() {
  if (process.env.LARK_CLI_ENTRY && fs.existsSync(process.env.LARK_CLI_ENTRY)) {
    return process.env.LARK_CLI_ENTRY;
  }

  const candidates = [];
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);

  for (const dir of pathDirs) {
    candidates.push(path.join(dir, 'node_modules', '@larksuite', 'cli', 'scripts', 'run.js'));
    candidates.push(
      path.join(dir, '..', 'lib', 'node_modules', '@larksuite', 'cli', 'scripts', 'run.js'),
    );
  }

  if (process.env.APPDATA) {
    candidates.push(
      path.join(
        process.env.APPDATA,
        'npm',
        'node_modules',
        '@larksuite',
        'cli',
        'scripts',
        'run.js',
      ),
    );
  }

  const home = os.homedir();
  candidates.push(
    path.join(
      home,
      '.npm-global',
      'lib',
      'node_modules',
      '@larksuite',
      'cli',
      'scripts',
      'run.js',
    ),
    '/usr/local/lib/node_modules/@larksuite/cli/scripts/run.js',
    '/opt/homebrew/lib/node_modules/@larksuite/cli/scripts/run.js',
    path.join(
      home,
      '.local',
      'lib',
      'node_modules',
      '@larksuite',
      'cli',
      'scripts',
      'run.js',
    ),
  );

  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function parseJsonOutput(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through
  }
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      return JSON.parse(trimmed.slice(first, last + 1));
    } catch {
      // ignore
    }
  }
  return null;
}

function runLarkCli(args, stdinText = '') {
  const entry = findLarkCliEntry();
  if (!entry) {
    return Promise.reject(
      new Error('未找到本机 lark-cli。请先安装并登录 lark-cli（npm i -g @larksuite/cli）。'),
    );
  }

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, ...args], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        LARKSUITE_CLI_NO_UPDATE_NOTIFIER: '1',
        LARKSUITE_CLI_NO_SKILLS_NOTIFIER: '1',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('lark-cli 执行超时（120 秒）。'));
    }, 120_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const parsed = parseJsonOutput(stdout);
      if (parsed && parsed.ok === true) {
        resolve(parsed);
        return;
      }
      const parsedMsg =
        (parsed && parsed.error && parsed.error.message) ||
        (parsed && (parsed.message || parsed.msg)) ||
        (parsed ? JSON.stringify(parsed).slice(0, 400) : '');
      const fallback = stderr.trim() || stdout.trim() || `lark-cli 退出码 ${code}`;
      reject(new Error(parsedMsg || fallback));
    });

    child.stdin.on('error', () => {
      // Ignore EPIPE if child exits before consuming stdin
    });
    if (stdinText) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

async function createDocViaLarkCli({ title, markdown, folderToken, identity = 'user', dryRun = false }) {
  if (!title || !markdown || !folderToken) {
    throw new Error('缺少 title / markdown / folderToken 参数。');
  }
  const args = [
    'docs',
    '+create',
    '--doc-format',
    'markdown',
    '--title',
    title,
    '--parent-token',
    folderToken,
    '--as',
    identity,
    '--content',
    '-',
  ];
  if (dryRun) {
    args.push('--dry-run');
  }
  const result = await runLarkCli(args, markdown);
  if (dryRun) {
    return { raw: result };
  }
  const doc = result && result.data && result.data.document;
  if (!doc || (!doc.url && !doc.document_id)) {
    throw new Error('lark-cli 未返回文档链接或 document_id。');
  }
  return {
    documentId: doc.document_id || '',
    docUrl: doc.url || '',
  };
}

async function inspectFolderViaLarkCli({ folderUrl, folderToken, identity = 'user' }) {
  const input = String(folderUrl || '').trim();
  const token = String(folderToken || '').trim();
  const args = ['drive', '+inspect'];
  if (/^https?:\/\//i.test(input)) {
    args.push('--url', input);
  } else {
    const t = token || input;
    if (!t) {
      throw new Error('缺少飞书文件夹链接或 folder_token。');
    }
    args.push('--url', t, '--type', 'folder');
  }
  args.push('--as', identity);
  const result = await runLarkCli(args);
  const data = (result && result.data) || {};
  return {
    token: data.token || token,
    title: data.title || '',
    url: data.url || '',
  };
}

module.exports = {
  findLarkCliEntry,
  parseJsonOutput,
  runLarkCli,
  createDocViaLarkCli,
  inspectFolderViaLarkCli,
};
