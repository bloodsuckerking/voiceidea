import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { DEMO_TRANSCRIPT, transcribeAudio } from './stt';
import { organizeTranscript, parseOrganizedResponse } from './llm';
import {
  FeishuApiError,
  composeFeishuMarkdown,
  getTenantAccessToken,
  publishIdeaToFeishu,
  testFeishuConnection,
} from './feishu';
import type { FeishuSettings, LlmSettings, OrganizedIdea, SttSettings } from '../types';

const mockFetch = vi.fn();

afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('stt service', () => {
  const sttSettings: SttSettings = {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-test',
    model: 'whisper-1',
    language: 'zh',
  };

  it('transcribes audio via OpenAI-compatible multipart endpoint', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(jsonResponse({ text: '  这是一段语音转写结果  ' }));

    const blob = new Blob(['fake-audio'], { type: 'audio/webm' });
    const text = await transcribeAudio(blob, sttSettings, {
      prompt: '中文口述',
      fileName: 'test.webm',
    });

    expect(text).toBe('这是一段语音转写结果');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer sk-test');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('language')).toBe('zh');
    expect(form.get('prompt')).toBe('中文口述');
  });

  it('supports demo mode without making network calls', async () => {
    vi.stubGlobal('fetch', mockFetch);
    const text = await transcribeAudio(new Blob(['x']), sttSettings, { demoMode: true });
    expect(text).toBe(DEMO_TRANSCRIPT);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('requires API key for non-local endpoints but allows local ones', async () => {
    vi.stubGlobal('fetch', mockFetch);
    await expect(
      transcribeAudio(new Blob(['x']), { ...sttSettings, apiKey: '' }),
    ).rejects.toThrow(/API Key/);

    mockFetch.mockResolvedValueOnce(jsonResponse({ text: '本地转写成功' }));
    const text = await transcribeAudio(new Blob(['x']), {
      ...sttSettings,
      baseUrl: 'http://127.0.0.1:8000/v1',
      apiKey: '',
    });
    expect(text).toBe('本地转写成功');
  });

  it('maps 401 errors with helpful hint', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: { message: 'Invalid API key' } }, 401),
    );
    await expect(transcribeAudio(new Blob(['x']), sttSettings)).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    });
  });
});

describe('llm service', () => {
  const llmSettings: LlmSettings = {
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    apiKey: 'sk-deepseek',
    model: 'deepseek-flash',
    customPrompt: '',
    thinkingEnabled: true,
  };

  it('parses structured JSON response and fenced JSON', () => {
    const idea = parseOrganizedResponse(
      '```json\n{"title":"测试标题","summary":"一句话摘要","tags":["#AI","产品"],"markdown":"## 核心想法\\n- 内容","nextActions":["行动1"]}\n```',
      '原始口述',
    );
    expect(idea.title).toBe('测试标题');
    expect(idea.tags).toEqual(['AI', '产品']);
    expect(idea.markdown).toContain('## 核心想法');
    expect(idea.nextActions).toEqual(['行动1']);
  });

  it('falls back gracefully for non-JSON model output', () => {
    const idea = parseOrganizedResponse('这是一段整理后的纯文本内容', '原始口述');
    expect(idea.markdown).toBe('这是一段整理后的纯文本内容');
    expect(idea.tags).toEqual([]);
  });

  it('calls DeepSeek chat completions and returns organized idea', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: '语音灵感工具',
                summary: '用语音和 AI 快速整理想法并存进飞书',
                tags: ['产品', '效率'],
                markdown: '## 核心想法\n- 语音转文字\n- AI 整理',
                nextActions: ['配置飞书文件夹'],
              }),
            },
          },
        ],
      }),
    );

    const result = await organizeTranscript('呃我想做一个语音记灵感的工具', llmSettings, {
      customInstruction: '偏产品角度',
    });
    expect(result.title).toBe('语音灵感工具');
    expect(result.tags).toEqual(['产品', '效率']);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    const payload = JSON.parse(init.body as string);
    expect(payload.model).toBe('deepseek-flash');
    expect(payload.response_format).toEqual({ type: 'json_object' });
    expect(payload.reasoning_effort).toBe('high');
    expect(payload.thinking).toEqual({ type: 'enabled' });
    expect(payload.messages[1].content).toContain('偏产品角度');
  });

  it('retries without thinking params when endpoint rejects them with 400', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: { message: 'unknown parameter: thinking' } }, 400),
    );
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: '降级成功',
                summary: '摘要',
                tags: [],
                markdown: '正文',
                nextActions: [],
              }),
            },
          },
        ],
      }),
    );

    const result = await organizeTranscript('测试内容', llmSettings);
    expect(result.title).toBe('降级成功');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const firstPayload = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    const secondPayload = JSON.parse(mockFetch.mock.calls[1][1].body as string);
    expect(firstPayload.thinking).toEqual({ type: 'enabled' });
    expect(secondPayload.thinking).toBeUndefined();
    expect(secondPayload.reasoning_effort).toBeUndefined();
    expect(secondPayload.response_format).toEqual({ type: 'json_object' });
  });

  it('retries without response_format when endpoint rejects it with 400', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: { message: 'response_format is not supported' } }, 400),
    );
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: '兼容模式标题',
                summary: '摘要',
                tags: [],
                markdown: '正文',
                nextActions: [],
              }),
            },
          },
        ],
      }),
    );

    const result = await organizeTranscript('测试内容', {
      ...llmSettings,
      thinkingEnabled: false,
    });
    expect(result.title).toBe('兼容模式标题');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(mockFetch.mock.calls[1][1].body as string);
    expect(secondPayload.response_format).toBeUndefined();
  });
});

describe('feishu service', () => {
  const feishuSettings: FeishuSettings = {
    authMode: 'tenant',
    appId: 'cli_test_app',
    appSecret: 'secret_test',
    userAccessToken: '',
    folderToken: 'https://myteam.feishu.cn/drive/folder/fldcnABC123?from=copy',
    domain: '',
    autoSave: false,
  };

  const sampleIdea: OrganizedIdea = {
    title: 'AI 语音灵感收集器',
    summary: '语音输入后自动整理并同步到飞书文档',
    tags: ['AI', '效率'],
    markdown: '## 核心想法\n- 语音转文字\n- **DeepSeek** 整理',
    nextActions: ['申请 DeepSeek API Key'],
  };

  it('composes full markdown with metadata, body, actions, and raw transcript', () => {
    const md = composeFeishuMarkdown(
      sampleIdea,
      '原始口述内容...',
      '2026-12-18T06:30:00.000Z',
      { includeRawTranscript: true },
    );
    expect(md).toContain('记录时间：');
    expect(md).toContain('#AI #效率');
    expect(md).toContain('**核心摘要**：语音输入后自动整理并同步到飞书文档');
    expect(md).toContain('## 核心想法');
    expect(md).toContain('## 下一步行动');
    expect(md).toContain('- [ ] 申请 DeepSeek API Key');
    expect(md).toContain('## 原始口述记录');
    expect(md).toContain('原始口述内容...');
  });

  it('publishes a new doc into folder and writes blocks', async () => {
    vi.stubGlobal('fetch', mockFetch);

    // 1. tenant_access_token
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 0, msg: 'ok', tenant_access_token: 't-abc', expire: 7200 }),
    );
    // 2. create document
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        code: 0,
        msg: 'ok',
        data: {
          document: {
            document_id: 'doxcnNEW123',
            revision_id: 1,
            title: sampleIdea.title,
          },
        },
      }),
    );
    // 3. insert children blocks
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        code: 0,
        msg: 'ok',
        data: { children: [] },
      }),
    );

    const result = await publishIdeaToFeishu(
      sampleIdea,
      '原始语音转写',
      '2026-12-18T06:30:00.000Z',
      feishuSettings,
      { includeRawTranscript: true },
    );

    expect(result.documentId).toBe('doxcnNEW123');
    expect(result.docUrl).toBe('https://myteam.feishu.cn/docx/doxcnNEW123');
    expect(result.blocksCount).toBeGreaterThan(5);

    // Verify auth call
    const [authUrl, authInit] = mockFetch.mock.calls[0];
    expect(authUrl).toBe('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal');
    expect(JSON.parse(authInit.body as string)).toEqual({
      app_id: 'cli_test_app',
      app_secret: 'secret_test',
    });

    // Verify create doc call
    const [createUrl, createInit] = mockFetch.mock.calls[1];
    expect(createUrl).toBe('https://open.feishu.cn/open-apis/docx/v1/documents');
    expect(JSON.parse(createInit.body as string)).toEqual({
      folder_token: 'fldcnABC123',
      title: 'AI 语音灵感收集器',
    });
    expect(createInit.headers.Authorization).toBe('Bearer t-abc');

    // Verify append blocks call
    const [childrenUrl, childrenInit] = mockFetch.mock.calls[2];
    expect(childrenUrl).toContain(
      '/docx/v1/documents/doxcnNEW123/blocks/doxcnNEW123/children',
    );
    const childrenPayload = JSON.parse(childrenInit.body as string);
    expect(childrenPayload.index).toBe(0);
    expect(Array.isArray(childrenPayload.children)).toBe(true);
    expect(childrenPayload.children.length).toBe(result.blocksCount);
  });

  it('chunks block insertion when document has more than 40 blocks', async () => {
    vi.stubGlobal('fetch', mockFetch);

    const longIdea: OrganizedIdea = {
      ...sampleIdea,
      markdown: Array.from({ length: 55 }, (_, i) => `- 要点 ${i + 1}`).join('\n'),
    };

    // 1. create doc (user_token mode skips auth endpoint)
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        code: 0,
        msg: 'ok',
        data: { document: { document_id: 'doxcnBIG', revision_id: 1, title: longIdea.title } },
      }),
    );
    // 2 & 3. two children batches
    mockFetch.mockResolvedValueOnce(jsonResponse({ code: 0, msg: 'ok' }));
    mockFetch.mockResolvedValueOnce(jsonResponse({ code: 0, msg: 'ok' }));

    const result = await publishIdeaToFeishu(longIdea, '原始文本', '2026-12-18T06:30:00.000Z', {
      ...feishuSettings,
      authMode: 'user_token',
      userAccessToken: 'u-user-token',
      domain: 'https://custom.feishu.cn',
    });

    expect(result.blocksCount).toBeGreaterThan(55);
    expect(result.docUrl).toBe('https://custom.feishu.cn/docx/doxcnBIG');
    const childCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/children'));
    expect(childCalls.length).toBe(2);
    expect(JSON.parse(childCalls[0][1].body as string).index).toBe(0);
    expect(JSON.parse(childCalls[1][1].body as string).index).toBe(40);
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer u-user-token');
  });

  it('throws FeishuApiError with docUrl if block insertion fails after doc creation', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 0, msg: 'ok', tenant_access_token: 't-abc', expire: 7200 }),
    );
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        code: 0,
        msg: 'ok',
        data: { document: { document_id: 'doxcnPARTIAL', revision_id: 1, title: '标题' } },
      }),
    );
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 1770032, msg: 'no permission' }),
    );

    let caught: unknown = null;
    try {
      await publishIdeaToFeishu(sampleIdea, '原始文本', '2026-12-18T06:30:00.000Z', feishuSettings);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(FeishuApiError);
    const feishuErr = caught as FeishuApiError;
    expect(feishuErr.documentId).toBe('doxcnPARTIAL');
    expect(feishuErr.docUrl).toBe('https://myteam.feishu.cn/docx/doxcnPARTIAL');
    expect(feishuErr.hint).toBeTruthy();
  });

  it('tests feishu connection including folder permission check', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 0, msg: 'ok', tenant_access_token: 't-abc', expire: 7200 }),
    );
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 0, msg: 'ok', data: { files: [] } }),
    );

    const result = await testFeishuConnection(feishuSettings);
    expect(result.ok).toBe(true);
    expect(result.message).toContain('https://myteam.feishu.cn');
    expect(String(mockFetch.mock.calls[1][0])).toContain('folder_token=fldcnABC123');
  });

  it('maps missing permission error codes to actionable Chinese hints', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValueOnce(jsonResponse({ code: 0, msg: 'ok', tenant_access_token: 't-abc' }));
    mockFetch.mockResolvedValueOnce(jsonResponse({ code: 1770032, msg: 'permission denied' }));

    const result = await testFeishuConnection(feishuSettings);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('文件夹');
    expect(result.message).toContain('编辑权限');
  });

  it('matches FeishuApiError correctly on ApiError base', () => {
    const err = new FeishuApiError('fail', { code: 99991672 });
    expect(err).toBeInstanceOf(ApiError);
  });

  it('publishes via local lark-cli desktop bridge in lark_cli auth mode', async () => {
    const bridgeCreate = vi.fn().mockResolvedValue({
      documentId: 'doxcnCLI123',
      docUrl: 'https://team-example.feishu.cn/docx/doxcnCLI123',
    });
    vi.stubGlobal('window', {
      voiceideaDesktop: {
        isDesktop: true,
        platform: 'win32',
        feishuLarkCliCreate: bridgeCreate,
      },
    });

    const result = await publishIdeaToFeishu(
      sampleIdea,
      '原始口述文本',
      '2026-12-18T06:30:00.000Z',
      {
        ...feishuSettings,
        authMode: 'lark_cli',
        appId: '',
        appSecret: '',
        folderToken: 'https://team-example.feishu.cn/drive/folder/fldcnTEST123',
      },
    );

    expect(result.docUrl).toBe('https://team-example.feishu.cn/docx/doxcnCLI123');
    expect(bridgeCreate).toHaveBeenCalledTimes(1);
    expect(bridgeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        title: sampleIdea.title,
        folderToken: 'fldcnTEST123',
        markdown: expect.stringContaining('## 原始口述记录'),
      }),
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('errors clearly when lark_cli mode is used outside desktop bridge', async () => {
    vi.stubGlobal('window', {});
    await expect(
      publishIdeaToFeishu(sampleIdea, '原始文本', '2026-12-18T06:30:00.000Z', {
        ...feishuSettings,
        authMode: 'lark_cli',
      }),
    ).rejects.toThrow(/桌面端/);

    const testResult = await testFeishuConnection({
      ...feishuSettings,
      authMode: 'lark_cli',
    });
    expect(testResult.ok).toBe(false);
    expect(testResult.message).toContain('桌面端');
  });

  it('tests lark_cli folder inspect via desktop bridge', async () => {
    const bridgeInspect = vi.fn().mockResolvedValue({
      ok: true,
      message: 'lark-cli 认证成功，目标文件夹「灵感收集」可访问。',
      data: { token: 'fldcnTEST123', title: '灵感收集' },
    });
    vi.stubGlobal('window', {
      voiceideaDesktop: {
        isDesktop: true,
        platform: 'win32',
        feishuLarkCliInspect: bridgeInspect,
      },
    });
    const result = await testFeishuConnection({
      ...feishuSettings,
      authMode: 'lark_cli',
      folderToken: 'https://team-example.feishu.cn/drive/folder/fldcnTEST123',
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain('灵感收集');
    expect(bridgeInspect).toHaveBeenCalledWith({
      folderUrl: 'https://team-example.feishu.cn/drive/folder/fldcnTEST123',
      folderToken: 'fldcnTEST123',
    });
  });

  it('routes Feishu OpenAPI calls through desktop IPC proxy to bypass CORS', async () => {
    const bridgeFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { 'content-type': 'application/json' },
      text: JSON.stringify({ code: 0, msg: 'ok', tenant_access_token: 't-bridge', expire: 7200 }),
    });
    vi.stubGlobal('window', {
      voiceideaDesktop: {
        isDesktop: true,
        platform: 'win32',
        feishuFetch: bridgeFetch,
      },
    });

    const { token } = await getTenantAccessToken('cli_app', 'secret_app');
    expect(token).toBe('t-bridge');
    expect(bridgeFetch).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
        method: 'POST',
      }),
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('routes Feishu OpenAPI calls through local Vite /__feishu proxy in localhost browser', async () => {
    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('window', {
      location: { hostname: 'localhost', origin: 'http://localhost:4173' },
    });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ code: 0, msg: 'ok', tenant_access_token: 't-local-proxy', expire: 7200 }),
    );

    const { token } = await getTenantAccessToken('cli_app', 'secret_app');
    expect(token).toBe('t-local-proxy');
    expect(mockFetch.mock.calls[0][0]).toBe(
      'http://localhost:4173/__feishu/auth/v3/tenant_access_token/internal',
    );
  });
});
