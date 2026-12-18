export interface ApiErrorOptions {
  status?: number;
  code?: string | number;
  hint?: string;
}

export class ApiError extends Error {
  status?: number;
  code?: string | number;
  hint?: string;

  constructor(message: string, options: ApiErrorOptions = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.hint = options.hint;
  }
}

export async function extractHttpErrorInfo(response: Response): Promise<{
  status: number;
  message: string;
  code?: string | number;
  rawText: string;
}> {
  const rawText = await response.text().catch(() => '');
  let message = '';
  let code: string | number | undefined;

  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as {
        error?: { message?: string; code?: string | number; type?: string };
        message?: string;
        msg?: string;
        code?: string | number;
      };
      if (parsed.error) {
        message = parsed.error.message || parsed.error.type || '';
        code = parsed.error.code;
      } else {
        message = parsed.message || parsed.msg || '';
        code = parsed.code;
      }
    } catch {
      message = rawText.slice(0, 300);
    }
  }

  return {
    status: response.status,
    message: message || `请求失败 (HTTP ${response.status})`,
    code,
    rawText,
  };
}

export function formatErrorForUser(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.hint) {
      return `${error.message}（${error.hint}）`;
    }
    return error.message;
  }
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) {
    return `网络请求失败：${error.message}。请检查网络连接、Base URL 是否正确，或在浏览器中是否触发了 CORS 跨域限制。`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
