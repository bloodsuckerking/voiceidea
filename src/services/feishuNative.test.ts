import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockRequest = vi.fn();
const mockIsNativePlatform = vi.fn(() => true);

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNativePlatform(),
  },
  CapacitorHttp: {
    request: (...args: unknown[]) => mockRequest(...args),
  },
}));

import { getTenantAccessToken } from './feishu';

describe('Feishu native CapacitorHttp routing', () => {
  beforeEach(() => {
    mockRequest.mockReset();
    mockIsNativePlatform.mockReturnValue(true);
    vi.stubGlobal('window', undefined);
  });

  it('sends Feishu auth request via CapacitorHttp on Android/iOS', async () => {
    mockRequest.mockResolvedValueOnce({
      data: { code: 0, msg: 'ok', tenant_access_token: 't-native', expire: 7200 },
      status: 200,
      headers: { 'content-type': 'application/json' },
      url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
    });

    const { token } = await getTenantAccessToken('cli_app', 'secret_app');
    expect(token).toBe('t-native');
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
        method: 'POST',
        data: { app_id: 'cli_app', app_secret: 'secret_app' },
      }),
    );
  });
});
