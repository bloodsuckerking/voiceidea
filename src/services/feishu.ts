import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { FeishuSettings, OrganizedIdea } from '../types';
import {
  extractFeishuFolderToken,
  extractOriginFromUrl,
  formatDateTime,
  normalizeBaseUrl,
  normalizeFeishuDomain,
  sanitizeTitle,
  sleep,
} from '../lib/format';
import { markdownToFeishuBlocks } from '../lib/markdownBlocks';
import { ApiError, extractHttpErrorInfo } from './errors';

export const FEISHU_API_BASE = 'https://open.feishu.cn/open-apis';
const MAX_BLOCKS_PER_REQUEST = 40;

function headersToRecord(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    const out: Record<string, string> = {};
    headers.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

/**
 * Routes Feishu OpenAPI requests without being blocked by browser CORS:
 * - Electron desktop: proxies through main-process IPC (Node fetch).
 * - Capacitor Android/iOS: uses native CapacitorHttp (bypasses WebView CORS).
 * - Local browser (Vite dev/preview): proxies through /__feishu -> open.feishu.cn/open-apis.
 * - Fallback (tests / custom deployment): direct fetch to FEISHU_API_BASE.
 */
export async function feishuRequest(apiPath: string, init: RequestInit = {}): Promise<Response> {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const bridge =
    typeof window !== 'undefined' && window.voiceideaDesktop?.feishuFetch
      ? window.voiceideaDesktop
      : undefined;

  if (bridge?.feishuFetch) {
    const result = await bridge.feishuFetch({
      url: `${FEISHU_API_BASE}${normalizedPath}`,
      method: init.method || 'GET',
      headers: headersToRecord(init.headers),
      body: typeof init.body === 'string' ? init.body : undefined,
    });
    if (result.error) {
      throw new ApiError(`飞书接口请求失败：${result.error}`);
    }
    const status = result.status ?? 500;
    const nullBodyStatus = status === 204 || status === 205 || status === 304;
    return new Response(nullBodyStatus ? null : result.text ?? '', {
      status,
      headers: result.headers,
    });
  }

  if (Capacitor.isNativePlatform()) {
    let parsedData: unknown = undefined;
    if (typeof init.body === 'string') {
      try {
        parsedData = JSON.parse(init.body);
      } catch {
        parsedData = init.body;
      }
    }
    const res = await CapacitorHttp.request({
      url: `${FEISHU_API_BASE}${normalizedPath}`,
      method: init.method || 'GET',
      headers: headersToRecord(init.headers),
      ...(parsedData !== undefined ? { data: parsedData } : {}),
    });
    const responseText = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    const nullBodyStatus = res.status === 204 || res.status === 205 || res.status === 304;
    return new Response(nullBodyStatus ? null : responseText, {
      status: res.status,
      headers: res.headers,
    });
  }

  const isLocalWeb =
    typeof window !== 'undefined' &&
    typeof window.location !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const base = isLocalWeb ? `${window.location.origin}/__feishu` : FEISHU_API_BASE;
  return fetch(`${base}${normalizedPath}`, init);
}

export interface FeishuPublishResult {
  documentId: string;
  docUrl: string;
  title: string;
  blocksCount: number;
  demo?: boolean;
}

export class FeishuApiError extends ApiError {
  documentId?: string;
  docUrl?: string;

  constructor(
    message: string,
    options: { status?: number; code?: string | number; hint?: string; documentId?: string; docUrl?: string } = {},
  ) {
    super(message, options);
    this.name = 'FeishuApiError';
    this.documentId = options.documentId;
    this.docUrl = options.docUrl;
  }
}

export function mapFeishuErrorCode(code: number | string | undefined, msg: string): string {
  const numericCode = typeof code === 'string' ? Number(code) : code;
  if (numericCode === 10003 || numericCode === 10014) {
    return 'App ID 或 App Secret 不正确，请核对飞书开放平台凭证。';
  }
  if (
    numericCode === 99991672 ||
    numericCode === 99991679 ||
    numericCode === 99991663 ||
    numericCode === 99991668
  ) {
    const raw = String(msg || '');
    const urlMatch = raw.match(/https:\/\/open\.feishu\.cn\/[^\s"'<>]+/);
    const base =
      '飞书应用权限不足或凭证类型不匹配。请在飞书开放平台「权限管理」开通 docx:document、drive:drive 权限，并创建版本发布生效。';
    return urlMatch ? `${base} 权限开通链接：${urlMatch[0]}` : `${base}（${raw || '缺少对应权限'}）`;
  }
  if (numericCode === 1770032 || numericCode === 1061004 || numericCode === 1061005 || numericCode === 1254302) {
    return '应用没有目标文件夹的编辑权限。请在飞书云盘打开该文件夹 → 分享 → 添加你的自建应用（或应用机器人）为「可编辑」成员。';
  }
  if (numericCode === 1770002 || numericCode === 1254040 || numericCode === 1254000) {
    return '目标文件夹不存在或 folder_token 无效，请确认填的是云盘「文件夹」链接（含 /drive/folder/fld...）。';
  }
  if (numericCode === 1770001) {
    return '参数无效，请检查标题、文件夹 token 及文档块内容。';
  }
  if (numericCode === 99991400) {
    return '飞书接口调用频率超限，请稍后再试。';
  }
  return `飞书接口返回错误（code: ${code ?? 'unknown'}）：${msg || '未知错误'}`;
}

export async function getTenantAccessToken(
  appId: string,
  appSecret: string,
): Promise<{ token: string; expireSec: number }> {
  const trimmedAppId = appId.trim();
  const trimmedSecret = appSecret.trim();
  if (!trimmedAppId || !trimmedSecret) {
    throw new FeishuApiError('请先在设置中填写飞书应用的 App ID 和 App Secret。');
  }

  const response = await feishuRequest('/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      app_id: trimmedAppId,
      app_secret: trimmedSecret,
    }),
  });

  if (!response.ok) {
    const info = await extractHttpErrorInfo(response);
    throw new FeishuApiError(mapFeishuErrorCode(info.code, info.message), {
      status: info.status,
      code: info.code,
    });
  }

  const data = (await response.json()) as {
    code: number;
    msg: string;
    tenant_access_token?: string;
    expire?: number;
  };

  if (data.code !== 0 || !data.tenant_access_token) {
    throw new FeishuApiError(mapFeishuErrorCode(data.code, data.msg), {
      status: response.status,
      code: data.code,
    });
  }

  return {
    token: data.tenant_access_token,
    expireSec: data.expire ?? 7200,
  };
}

export async function resolveAccessToken(settings: FeishuSettings): Promise<string> {
  if (settings.authMode === 'user_token') {
    const token = settings.userAccessToken.trim();
    if (!token) {
      throw new FeishuApiError('当前选择了 User Access Token 模式，请填写有效的 user_access_token。', {
        hint: '推荐改用企业自建应用的 App ID / App Secret 模式',
      });
    }
    return token;
  }
  const { token } = await getTenantAccessToken(settings.appId, settings.appSecret);
  return token;
}

async function resolveFeishuDomain(settings: FeishuSettings, accessToken: string): Promise<string> {
  const configured = normalizeFeishuDomain(settings.domain);
  if (configured) {
    return configured;
  }
  const originFromFolderUrl = extractOriginFromUrl(settings.folderToken);
  if (originFromFolderUrl) {
    return originFromFolderUrl;
  }

  try {
    const response = await feishuRequest('/tenant/v2/tenant/query', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (response.ok) {
      const data = (await response.json()) as {
        code?: number;
        data?: { tenant?: { domain?: string } };
      };
      if (data.code === 0 && data.data?.tenant?.domain) {
        const domain = normalizeFeishuDomain(data.data.tenant.domain);
        if (domain) return domain;
      }
    }
  } catch {
    // Fallback to default domain if tenant query is unavailable
  }
  return 'https://feishu.cn';
}

export function composeFeishuMarkdown(
  idea: OrganizedIdea,
  rawTranscript: string,
  createdAt: string,
  options: { includeRawTranscript?: boolean } = {},
): string {
  const lines: string[] = [];
  lines.push(`> 记录时间：${formatDateTime(createdAt)}`);
  if (idea.tags.length > 0) {
    lines.push(`> 标签：${idea.tags.map((tag) => `#${tag}`).join(' ')}`);
  }
  lines.push('');

  if (idea.summary.trim()) {
    lines.push(`**核心摘要**：${idea.summary.trim()}`);
    lines.push('');
  }

  if (idea.summary.trim() || idea.tags.length > 0) {
    lines.push('---');
    lines.push('');
  }

  const body = idea.markdown.trim();
  if (body) {
    lines.push(body);
  }

  if (
    idea.nextActions.length > 0 &&
    !/(下一步|行动|待办)/.test(body)
  ) {
    lines.push('');
    lines.push('## 下一步行动');
    for (const action of idea.nextActions) {
      lines.push(`- [ ] ${action}`);
    }
  }

  if (options.includeRawTranscript !== false && rawTranscript.trim()) {
    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push('## 原始口述记录');
    lines.push(rawTranscript.trim());
  }

  return lines.join('\n').trim();
}

export interface PublishOptions {
  includeRawTranscript?: boolean;
  demoMode?: boolean;
}

export async function publishIdeaToFeishu(
  idea: OrganizedIdea,
  rawTranscript: string,
  createdAt: string,
  settings: FeishuSettings,
  options: PublishOptions = {},
): Promise<FeishuPublishResult> {
  const title = sanitizeTitle(idea.title);

  if (options.demoMode) {
    await sleep(900);
    const demoId = `doxcnDEMO${Date.now().toString(36).toUpperCase()}`;
    return {
      documentId: demoId,
      docUrl: `https://demo.feishu.cn/docx/${demoId}`,
      title,
      blocksCount: markdownToFeishuBlocks(composeFeishuMarkdown(idea, rawTranscript, createdAt, options)).length,
      demo: true,
    };
  }

  const folderToken = extractFeishuFolderToken(settings.folderToken);
  if (!folderToken) {
    throw new FeishuApiError('请先在设置中填写目标飞书云盘文件夹链接或 folder_token。');
  }

  if (settings.authMode === 'lark_cli') {
    const bridge = typeof window !== 'undefined' ? window.voiceideaDesktop : undefined;
    if (!bridge?.feishuLarkCliCreate) {
      throw new FeishuApiError(
        '「本机 lark-cli」模式仅支持 Windows / macOS 桌面端使用。请用 pnpm desktop:start 打开桌面端，或在设置中切换为自建应用凭证模式。',
      );
    }
    const fullMarkdown = composeFeishuMarkdown(idea, rawTranscript, createdAt, options);
    const res = await bridge.feishuLarkCliCreate({
      title,
      markdown: fullMarkdown,
      folderToken,
    });
    if (!res || (!res.docUrl && !res.documentId)) {
      throw new FeishuApiError('lark-cli 未返回飞书文档链接，请确认本机 lark-cli 已登录并有权访问该文件夹。');
    }
    const fallbackDomain = normalizeFeishuDomain(settings.domain) || 'https://feishu.cn';
    const docUrl = res.docUrl || `${fallbackDomain}/docx/${res.documentId}`;
    return {
      documentId: res.documentId || '',
      docUrl,
      title,
      blocksCount: markdownToFeishuBlocks(fullMarkdown).length,
    };
  }

  const accessToken = await resolveAccessToken(settings);
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=utf-8',
  };

  const domain = await resolveFeishuDomain(settings, accessToken);

  // Step 1: Create a new docx in the target folder
  const createResponse = await feishuRequest('/docx/v1/documents', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      folder_token: folderToken,
      title,
    }),
  });

  const createData = (await createResponse.json().catch(() => null)) as {
    code?: number;
    msg?: string;
    data?: { document?: { document_id?: string; revision_id?: number; title?: string } };
  } | null;

  if (!createResponse.ok || !createData || createData.code !== 0 || !createData.data?.document?.document_id) {
    const code = createData?.code;
    const msg = createData?.msg || `HTTP ${createResponse.status}`;
    throw new FeishuApiError(mapFeishuErrorCode(code, msg), {
      status: createResponse.status,
      code,
    });
  }

  const documentId = createData.data.document.document_id;
  const docUrl = `${normalizeBaseUrl(domain)}/docx/${documentId}`;

  // Step 2: Append structured blocks to the new docx
  const fullMarkdown = composeFeishuMarkdown(idea, rawTranscript, createdAt, options);
  const blocks = markdownToFeishuBlocks(fullMarkdown);

  let insertedCount = 0;
  for (let offset = 0; offset < blocks.length; offset += MAX_BLOCKS_PER_REQUEST) {
    const chunk = blocks.slice(offset, offset + MAX_BLOCKS_PER_REQUEST);
    const childrenPath = `/docx/v1/documents/${encodeURIComponent(
      documentId,
    )}/blocks/${encodeURIComponent(documentId)}/children?document_revision_id=-1`;

    const childResponse = await feishuRequest(childrenPath, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        children: chunk,
        index: offset,
      }),
    });

    const childData = (await childResponse.json().catch(() => null)) as {
      code?: number;
      msg?: string;
    } | null;

    if (!childResponse.ok || !childData || childData.code !== 0) {
      const code = childData?.code;
      const msg = childData?.msg || `HTTP ${childResponse.status}`;
      throw new FeishuApiError(
        `飞书文档已创建，但写入正文第 ${offset + 1} 个块时失败：${mapFeishuErrorCode(code, msg)}`,
        {
          status: childResponse.status,
          code,
          documentId,
          docUrl,
          hint: '文档已生成，可先打开文档查看；修复权限或网络问题后可重试写入',
        },
      );
    }

    insertedCount += chunk.length;
  }

  return {
    documentId,
    docUrl,
    title,
    blocksCount: insertedCount,
  };
}

export async function testFeishuConnection(
  settings: FeishuSettings,
): Promise<{ ok: boolean; message: string }> {
  let folderToken = '';
  try {
    folderToken = extractFeishuFolderToken(settings.folderToken);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
  if (!folderToken) {
    return { ok: false, message: '请先填写目标飞书云盘文件夹链接或 folder_token。' };
  }

  if (settings.authMode === 'lark_cli') {
    const bridge = typeof window !== 'undefined' ? window.voiceideaDesktop : undefined;
    if (!bridge?.feishuLarkCliInspect) {
      return {
        ok: false,
        message: '当前不是 Electron 桌面端环境；本机 lark-cli 模式请在桌面端运行，或切换为自建应用模式。',
      };
    }
    try {
      const res = await bridge.feishuLarkCliInspect({
        folderUrl: settings.folderToken.trim(),
        folderToken,
      });
      return { ok: Boolean(res.ok), message: res.message || 'lark-cli 检查完成。' };
    } catch (err) {
      return {
        ok: false,
        message: `lark-cli 检查失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  try {
    const accessToken = await resolveAccessToken(settings);
    const domain = await resolveFeishuDomain(settings, accessToken);

    const response = await feishuRequest(
      `/drive/v1/files?folder_token=${encodeURIComponent(folderToken)}&page_size=1`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const data = (await response.json().catch(() => null)) as {
      code?: number;
      msg?: string;
    } | null;

    if (response.ok && data && data.code === 0) {
      return {
        ok: true,
        message: `认证成功，目标文件夹可访问（文档链接域名：${domain}）。`,
      };
    }

    const code = data?.code;
    const msg = data?.msg || `HTTP ${response.status}`;
    return {
      ok: false,
      message: mapFeishuErrorCode(code, msg),
    };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        message: err.hint ? `${err.message}（${err.hint}）` : err.message,
      };
    }
    return {
      ok: false,
      message: `飞书连接失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
