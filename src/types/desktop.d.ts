export interface FeishuProxyResponse {
  ok?: boolean;
  status?: number;
  headers?: Record<string, string>;
  text?: string;
  error?: string;
}

export interface VoiceIdeaDesktopBridge {
  platform: string;
  isDesktop: true;
  setRecordingActive?: (active: boolean) => Promise<{ active: boolean }>;
  feishuFetch?: (payload: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<FeishuProxyResponse>;
  feishuLarkCliCreate?: (payload: {
    title: string;
    markdown: string;
    folderToken: string;
  }) => Promise<{ documentId: string; docUrl: string }>;
  feishuLarkCliInspect?: (payload: {
    folderUrl: string;
    folderToken?: string;
  }) => Promise<{
    ok: boolean;
    message: string;
    data?: { token?: string; title?: string; url?: string };
  }>;
}

declare global {
  interface Window {
    voiceideaDesktop?: VoiceIdeaDesktopBridge;
  }
}

export {};
