import type { LlmSettings, OrganizedIdea } from '../types';
import { buildApiEndpoint, isLocalEndpoint, sanitizeTitle, sleep } from '../lib/format';
import { ApiError, extractHttpErrorInfo } from './errors';

export const DEFAULT_SYSTEM_PROMPT = `你是一个敏锐、高效的个人灵感整理助手。用户会通过语音口述记录灵感，语音转文字结果可能包含口语表达、重复词、语气词（如“呃、那个、就是”）或同音错别字。

请理解用户的真实意图，将其整理成清晰、有逻辑、适合存入飞书文档的中文笔记。请严格遵守以下规则：
1. 修正明显的同音错别字和口语冗余，保留原意与个人风格，不要凭空编造用户没说的内容。
2. 提炼简洁有力的标题（12~28字左右，不加书名号或末尾句号）。
3. 写出一句话核心摘要。
4. 提取 2~4 个简短标签（如：产品、AI、技术、自媒体、生活等），不要带 # 号。
5. 生成结构化 Markdown 正文：根据内容合理使用二级标题（如 ## 核心想法、## 关键要点、## 延伸思考、## 应用场景等，不要写空洞小标题）、无序/有序列表和加粗重点。不要在 markdown 里重复大标题（# 标题）。
6. 提取可执行的下一步行动（如有；没有则返回空数组）。
7. 如果口述内容较长（例如多人头脑风暴、会议记录），请按主题分模块归纳，明确关键结论、待定问题与下一步行动，避免流水账式逐句复述。

只返回一个合法的 JSON 对象，不要用 Markdown 代码块或任何额外说明包裹，结构如下：
{
  "title": "简洁标题",
  "summary": "一句话核心摘要",
  "tags": ["标签1", "标签2"],
  "markdown": "## 核心想法\\n...\\n\\n## 关键要点\\n- ...",
  "nextActions": ["下一步行动1"]
}`;

export interface OrganizeOptions {
  demoMode?: boolean;
  customInstruction?: string;
  signal?: AbortSignal;
}

function deriveFallbackTitle(text: string): string {
  const clean = text
    .replace(/[“”"'《》【】（）()、，。！？,.!?：:；;\s]+/g, ' ')
    .trim();
  if (!clean) return '灵感记录';
  const firstSegment = clean.split(' ').slice(0, 10).join(' ');
  return sanitizeTitle(firstSegment.length > 24 ? `${firstSegment.slice(0, 24)}…` : firstSegment);
}

function normalizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().replace(/^#+/, '').trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 6) break;
  }
  return tags;
}

function normalizeActions(rawActions: unknown): string[] {
  if (!Array.isArray(rawActions)) return [];
  return rawActions
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.replace(/^[-*•\d.\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 8);
}

function extractJsonCandidate(content: string): string {
  const trimmed = content.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch?.[1]) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export function parseOrganizedResponse(
  content: string,
  fallbackTranscript = '',
): OrganizedIdea {
  const candidate = extractJsonCandidate(content);
  let parsed: Record<string, unknown> | null = null;

  const tryParse = (value: string): Record<string, unknown> | null => {
    try {
      const obj: unknown = JSON.parse(value);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
    return null;
  };

  parsed = tryParse(candidate);
  if (!parsed) {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = tryParse(candidate.slice(firstBrace, lastBrace + 1));
    }
  }

  if (!parsed) {
    const fallbackSource = fallbackTranscript || content;
    return {
      title: deriveFallbackTitle(fallbackSource),
      summary: fallbackSource.trim().slice(0, 100),
      tags: [],
      markdown: content.trim() || fallbackTranscript.trim(),
      nextActions: [],
    };
  }

  const title = sanitizeTitle(
    typeof parsed.title === 'string' ? parsed.title : '',
    deriveFallbackTitle(fallbackTranscript),
  );
  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : fallbackTranscript.trim().slice(0, 120);
  const markdown =
    typeof parsed.markdown === 'string' && parsed.markdown.trim()
      ? parsed.markdown.trim()
      : typeof parsed.content === 'string' && parsed.content.trim()
        ? parsed.content.trim()
        : fallbackTranscript.trim();

  return {
    title,
    summary,
    tags: normalizeTags(parsed.tags),
    markdown,
    nextActions: normalizeActions(parsed.nextActions),
  };
}

export function buildDemoOrganizedIdea(rawTranscript: string): OrganizedIdea {
  const clean = rawTranscript.trim() || '这是一条演示模式的语音灵感记录。';
  const title = deriveFallbackTitle(clean);
  return {
    title,
    summary: '一款通过语音快速捕捉灵感、由 AI 自动整理并归档到飞书文档的跨平台工具。',
    tags: ['产品灵感', 'AI', '效率工具'],
    markdown: `## 核心想法
基于原始口述内容，构想一款轻量、低打扰的语音灵感采集工具，解决“灵感来得快、打字跟不上”的痛点。

## 关键流程
- **语音输入**：点击/按住麦克风分段录音，跨 Windows / macOS / Android / Web 使用
- **语音转文字**：调用 OpenAI 兼容语音转文字接口（Whisper / GPT Transcribe / SenseVoice 等）完成中英文高准确率转写
- **AI 整理**：由 DeepSeek / OpenAI / 硅基流动 / Ollama 等大模型去除口语冗余、修正错别字，并提炼标题、摘要与要点
- **飞书归档**：自动在指定飞书云盘私有文件夹新建结构化文档，方便检索与分享

## 原始口述要点
> ${clean}`,
    nextActions: ['配置语音转文字（STT）与 AI 整理（LLM）的 API Key', '填好飞书自建应用凭证与文件夹链接', '完成首次真实录音联调测试'],
  };
}

export function mapLlmHttpError(status: number, message: string, code?: string | number): ApiError {
  if (status === 401 || status === 403) {
    return new ApiError(`AI 整理鉴权失败：${message}`, {
      status,
      code,
      hint: '请检查 AI 整理服务的 API Key 是否正确且账户有余额',
    });
  }
  if (status === 402) {
    return new ApiError('AI 整理服务账户余额不足。', {
      status,
      code,
      hint: '请先到对应的模型服务商平台充值',
    });
  }
  if (status === 429) {
    return new ApiError('AI 整理请求过于频繁或触发限流。', {
      status,
      code,
      hint: '请稍候几秒再试',
    });
  }
  if (status === 404) {
    return new ApiError(`未找到 AI 整理接口：${message}`, {
      status,
      code,
      hint: '请检查 Base URL（如 DeepSeek 默认 https://api.deepseek.com）与模型名称（如 deepseek-flash）',
    });
  }
  return new ApiError(`AI 整理失败：${message}`, { status, code });
}

function extractMessageContent(data: unknown): string {
  const obj = data as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = obj.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
  }
  return '';
}

export async function organizeTranscript(
  rawTranscript: string,
  settings: LlmSettings,
  options: OrganizeOptions = {},
): Promise<OrganizedIdea> {
  const transcript = rawTranscript.trim();
  if (!transcript) {
    throw new ApiError('原始文字为空，请先录音转写或输入想法内容。');
  }
  if (options.demoMode) {
    await sleep(1100);
    return buildDemoOrganizedIdea(transcript);
  }

  const baseUrl = settings.baseUrl.trim();
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim() || 'deepseek-flash';

  if (!baseUrl) {
    throw new ApiError('请先在设置中填写 AI 整理 (LLM) 的 Base URL。');
  }
  if (!apiKey && !isLocalEndpoint(baseUrl)) {
    throw new ApiError('请先在设置中填写 AI 整理 (LLM) 的 API Key。', {
      hint: '也可以开启顶部的「演示模式」先体验完整流程',
    });
  }

  const endpoint = buildApiEndpoint(baseUrl, '/chat/completions');
  const extraPreference = settings.customPrompt.trim();
  const systemPrompt = extraPreference
    ? `${DEFAULT_SYSTEM_PROMPT}\n\n用户附加整理偏好：\n${extraPreference}`
    : DEFAULT_SYSTEM_PROMPT;

  const userPromptParts = [`请整理下面这段语音口述的灵感记录：\n\n"""\n${transcript}\n"""`];
  if (options.customInstruction?.trim()) {
    userPromptParts.push(`本次额外整理要求：${options.customInstruction.trim()}`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const makeRequestBody = (useJsonFormat: boolean, useThinking: boolean) => ({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPromptParts.join('\n\n') },
    ],
    temperature: 0.4,
    stream: false,
    ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    ...(useThinking
      ? { reasoning_effort: 'high', thinking: { type: 'enabled' } }
      : {}),
  });

  const requestOnce = async (useJsonFormat: boolean, useThinking: boolean): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 180_000);
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timeoutId);
        throw new ApiError('AI 整理已取消。');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      return await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(makeRequestBody(useJsonFormat, useThinking)),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  let response: Response;
  let useJsonFormat = true;
  let useThinking = Boolean(settings.thinkingEnabled);
  try {
    response = await requestOnce(useJsonFormat, useThinking);
    for (let attempt = 0; attempt < 2 && response.status === 400; attempt += 1) {
      const rawCopy = await response.clone().text().catch(() => '');
      if (useThinking && /thinking|reasoning_effort/i.test(rawCopy)) {
        useThinking = false;
        response = await requestOnce(useJsonFormat, useThinking);
        continue;
      }
      if (useJsonFormat && /response_format|json_object/i.test(rawCopy)) {
        useJsonFormat = false;
        response = await requestOnce(useJsonFormat, useThinking);
        continue;
      }
      break;
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('AI 整理请求超时或被取消。', { hint: '请检查网络连接后重试' });
    }
    throw err;
  }

  if (!response.ok) {
    const info = await extractHttpErrorInfo(response);
    throw mapLlmHttpError(info.status, info.message, info.code);
  }

  const data: unknown = await response.json();
  const content = extractMessageContent(data);
  if (!content.trim()) {
    throw new ApiError('AI 整理返回内容为空，请重试。');
  }
  return parseOrganizedResponse(content, transcript);
}

export async function testLlmConnection(
  settings: LlmSettings,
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
      return { ok: true, message: `连接成功（当前模型：${settings.model || '未填写'}）。` };
    }
    if (response.status === 401 || response.status === 403) {
      const info = await extractHttpErrorInfo(response);
      return { ok: false, message: `API Key 无效或无权限：${info.message}` };
    }
    if (response.status === 404 || response.status === 405) {
      return { ok: true, message: '服务地址可达（该服务未提供 /models 列表，可直接尝试整理文字测试）。' };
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
