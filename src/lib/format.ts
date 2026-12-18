export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function formatDateStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'idea';
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeTitle(title: string, fallback = '未命名灵感'): string {
  const cleaned = title
    .replace(/[#*`~\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.length > 80 ? cleaned.slice(0, 80).trim() : cleaned;
}

export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(normalizeBaseUrl(baseUrl));
    return (
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '[::1]' ||
      url.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function buildApiEndpoint(baseUrl: string, suffix: string): string {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const normalizedSuffix = suffix.startsWith('/') ? suffix : `/${suffix}`;
  if (normalizedBase.endsWith(normalizedSuffix)) {
    return normalizedBase;
  }
  return `${normalizedBase}${normalizedSuffix}`;
}

/**
 * Accepts either a raw Feishu folder token (e.g. fldcnXXXX) or a full folder URL
 * (e.g. https://xxx.feishu.cn/drive/folder/fldcnXXXX?from=xxx).
 * Throws a descriptive error if a document URL was pasted instead of a folder URL.
 */
export function extractFeishuFolderToken(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    return '';
  }

  if (/^https?:\/\//i.test(trimmed)) {
    if (/\/docx\/|\/docs\/|\/doc\//i.test(trimmed)) {
      throw new Error('检测到的是飞书「文档」链接，不是「文件夹」链接。请打开目标云盘文件夹后复制文件夹地址。');
    }
    const folderMatch = trimmed.match(/\/folder\/([A-Za-z0-9_-]+)/i);
    if (folderMatch?.[1]) {
      return folderMatch[1];
    }
    const tokenQueryMatch = trimmed.match(/[?&]folder_token=([A-Za-z0-9_-]+)/i);
    if (tokenQueryMatch?.[1]) {
      return tokenQueryMatch[1];
    }
    throw new Error('无法从链接中解析出飞书文件夹 token，请检查是否复制错了链接。');
  }

  // Strip accidental query/hash/trailing slash if a path-like string was pasted
  return trimmed.replace(/[/?#].*$/, '');
}

export function extractOriginFromUrl(input: string): string {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return '';
  }
  try {
    return new URL(trimmed).origin;
  } catch {
    return '';
  }
}

export function normalizeFeishuDomain(domain: string): string {
  const trimmed = domain.trim();
  if (!trimmed) {
    return '';
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withProtocol).origin;
  } catch {
    return '';
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
