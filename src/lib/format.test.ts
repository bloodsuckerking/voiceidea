import { describe, expect, it } from 'vitest';
import {
  buildApiEndpoint,
  extractFeishuFolderToken,
  extractOriginFromUrl,
  formatDuration,
  isLocalEndpoint,
  normalizeBaseUrl,
  normalizeFeishuDomain,
  sanitizeTitle,
} from './format';

describe('format helpers', () => {
  it('extracts folder token from raw token and URLs', () => {
    expect(extractFeishuFolderToken('fldcnABC123')).toBe('fldcnABC123');
    expect(
      extractFeishuFolderToken('https://myteam.feishu.cn/drive/folder/fldcnXYZ999?from=from_copylink'),
    ).toBe('fldcnXYZ999');
    expect(extractFeishuFolderToken('https://myteam.larksuite.com/drive/folder/fldcnLark_01/')).toBe(
      'fldcnLark_01',
    );
    expect(extractFeishuFolderToken('https://myteam.feishu.cn/folder/fldcnAlt?x=1')).toBe('fldcnAlt');
    expect(extractFeishuFolderToken('')).toBe('');
  });

  it('rejects docx URLs with helpful message', () => {
    expect(() => extractFeishuFolderToken('https://myteam.feishu.cn/docx/doxcnDOC123')).toThrow(
      /文档.*不是.*文件夹/,
    );
  });

  it('builds API endpoints without duplicating suffix', () => {
    expect(buildApiEndpoint('https://api.openai.com/v1/', '/audio/transcriptions')).toBe(
      'https://api.openai.com/v1/audio/transcriptions',
    );
    expect(buildApiEndpoint('https://api.deepseek.com', 'chat/completions')).toBe(
      'https://api.deepseek.com/chat/completions',
    );
    expect(
      buildApiEndpoint('https://api.openai.com/v1/audio/transcriptions', '/audio/transcriptions'),
    ).toBe('https://api.openai.com/v1/audio/transcriptions');
  });

  it('detects local endpoints', () => {
    expect(isLocalEndpoint('http://127.0.0.1:8000/v1')).toBe(true);
    expect(isLocalEndpoint('http://localhost:11434/v1')).toBe(true);
    expect(isLocalEndpoint('https://api.deepseek.com')).toBe(false);
  });

  it('sanitizes title and normalizes domains', () => {
    expect(sanitizeTitle('## **AI 灵感**\n记录')).toBe('AI 灵感 记录');
    expect(sanitizeTitle('   ')).toBe('未命名灵感');
    expect(normalizeBaseUrl('https://api.deepseek.com///')).toBe('https://api.deepseek.com');
    expect(normalizeFeishuDomain('team.feishu.cn')).toBe('https://team.feishu.cn');
    expect(extractOriginFromUrl('https://team.feishu.cn/drive/folder/fld1')).toBe(
      'https://team.feishu.cn',
    );
  });

  it('formats duration', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(3661)).toBe('61:01');
  });
});
