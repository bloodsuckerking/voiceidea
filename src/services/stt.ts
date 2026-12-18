import type { SttSettings } from '../types';
import { buildApiEndpoint, isLocalEndpoint, sleep } from '../lib/format';
import { ApiError, extractHttpErrorInfo } from './errors';

export interface TranscribeOptions {
  demoMode?: boolean;
  prompt?: string;
  fileName?: string;
  signal?: AbortSignal;
}

export const DEMO_TRANSCRIPT =
  '呃，我想做一个跨平台的语音灵感记录工具，平时脑子里经常冒出各种 idea，但是打开电脑打字太慢了。如果可以直接点一下说话，用 Whisper 自动转文字，再让 DeepSeek 帮我整理成有标题、要点和下一步行动的结构化笔记，然后自动存进我的飞书云盘私有文件夹里，以后随时搜索和回顾就方便多了。';

export function mapSttHttpError(status: number, message: string, code?: string | number): ApiError {
  if (status === 401 || status === 403) {
    return new ApiError(`Whisper 鉴权失败：${message}`, {
      status,
      code,
      hint: '请检查 API Key 是否填写正确，并确认该 Key 支持 /audio/transcriptions 接口',
    });
  }
  if (status === 413) {
    return new ApiError('音频文件过大，超出了 Whisper 接口限制。', {
      status,
      code,
      hint: '请尝试缩短单次录音时长后重试',
    });
  }
  if (status === 429) {
    return new ApiError('语音转文字服务请求过于频繁或额度不足。', {
      status,
      code,
      hint: '请稍等片刻重试，或检查 API 账户余额/速率限制',
    });
  }
  if (status === 404) {
    return new ApiError(`未找到语音转文字接口：${message}`, {
      status,
      code,
      hint: '请检查 Base URL 是否包含 /v1（例如 OpenAI 应为 https://api.openai.com/v1）以及模型名称是否正确',
    });
  }
  return new ApiError(`语音转文字失败：${message}`, { status, code });
}

export async function transcribeAudio(
  audio: Blob,
  settings: SttSettings,
  options: TranscribeOptions = {},
): Promise<string> {
  if (options.demoMode) {
    await sleep(900);
    return DEMO_TRANSCRIPT;
  }

  const baseUrl = settings.baseUrl.trim();
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim() || 'whisper-1';

  if (!baseUrl) {
    throw new ApiError('请先在设置中填写语音转文字 (Whisper) 的 Base URL。');
  }
  if (!apiKey && !isLocalEndpoint(baseUrl)) {
    throw new ApiError('请先在设置中填写语音转文字 (Whisper) 的 API Key。', {
      hint: '也可以开启顶部的「演示模式」先体验完整流程',
    });
  }
  if (!audio || audio.size === 0) {
    throw new ApiError('录音数据为空，请重新录制。');
  }

  const endpoint = buildApiEndpoint(baseUrl, '/audio/transcriptions');
  const formData = new FormData();
  const fileName = options.fileName || 'voiceidea-recording.webm';
  if (typeof File !== 'undefined') {
    const file = new File([audio], fileName, { type: audio.type || 'audio/webm' });
    formData.append('file', file);
  } else {
    formData.append('file', audio, fileName);
  }
  formData.append('model', model);
  formData.append('response_format', 'json');

  if (settings.language.trim()) {
    formData.append('language', settings.language.trim());
  }
  if (options.prompt?.trim()) {
    formData.append('prompt', options.prompt.trim());
  }

  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120_000);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      throw new ApiError('转写已取消。');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      const info = await extractHttpErrorInfo(response);
      throw mapSttHttpError(info.status, info.message, info.code);
    }

    const contentType = response.headers.get('content-type') || '';
    let text = '';
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as { text?: string; transcript?: string };
      text = data.text ?? data.transcript ?? '';
    } else {
      text = await response.text();
    }

    const cleaned = text.trim();
    if (!cleaned) {
      throw new ApiError('语音识别结果为空。', {
        hint: '请确认录音声音清晰、麦克风未静音，或检查识别语言设置（如 zh）',
      });
    }
    return cleaned;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('语音转文字请求超时或被取消。', {
        hint: '请检查网络连接，或缩短录音长度后重试',
      });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function testSttConnection(
  settings: SttSettings,
): Promise<{ ok: boolean; message: string }> {
  const baseUrl = settings.baseUrl.trim();
  const apiKey = settings.apiKey.trim();

  if (!baseUrl) {
    return { ok: false, message: '请先填写 Base URL。' };
  }
  if (!apiKey && !isLocalEndpoint(baseUrl)) {
    return { ok: false, message: '请先填写 API Key。' };
  }

  const endpoint = buildApiEndpoint(baseUrl, '/models');
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetch(endpoint, { method: 'GET', headers });
    if (response.ok) {
      return { ok: true, message: '连接成功，API Key 已通过认证。' };
    }
    if (response.status === 401 || response.status === 403) {
      const info = await extractHttpErrorInfo(response);
      return { ok: false, message: `API Key 无效或无权限：${info.message}` };
    }
    if (response.status === 404 || response.status === 405) {
      return {
        ok: true,
        message: '服务地址可达（该服务未开放 /models 端点，请直接录音测试转写）。',
      };
    }
    const info = await extractHttpErrorInfo(response);
    return { ok: false, message: `服务返回错误 (HTTP ${info.status})：${info.message}` };
  } catch (err) {
    return {
      ok: false,
      message: `无法连接：${err instanceof Error ? err.message : String(err)}（请检查网络/CORS 或 Base URL）`,
    };
  }
}
