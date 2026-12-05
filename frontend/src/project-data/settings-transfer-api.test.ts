import { describe, expect, it, vi } from 'vitest';
import { readSettingsFile, settingsFileLimit, settingsTransferApi } from './settings-transfer-api';

function file(bytes: Uint8Array): File {
  return { size: bytes.length, arrayBuffer: async () => bytes.buffer } as File;
}

describe('settings file decoding', () => {
  it('reads UTF-8 JSON and rejects invalid UTF-8 and malformed JSON', async () => {
    await expect(readSettingsFile(file(new TextEncoder().encode('{"name":"字幕"}')))).resolves.toEqual({ name: '字幕' });
    await expect(readSettingsFile(file(new Uint8Array([0xff])))).rejects.toMatchObject({ descriptor: expect.anything() });
    await expect(readSettingsFile(file(new TextEncoder().encode('{')))).rejects.toBeInstanceOf(Error);
  });
  it('rejects oversized files before reading their bytes', async () => {
    const arrayBuffer = vi.fn();
    await expect(readSettingsFile({ size: settingsFileLimit + 1, arrayBuffer } as unknown as File)).rejects.toBeInstanceOf(Error);
    expect(arrayBuffer).not.toHaveBeenCalled();
  });
  it('uses the correct scoped endpoint and sends the original preview proof', async () => {
    const request = vi.fn().mockResolvedValue({});
    const api = settingsTransferApi(request, 'project', 12, 34);
    await api.apply({ version: 1 }, ['qc'], 'signed');
    expect(request).toHaveBeenCalledWith('/organizations/12/projects/34/settings-transfer/apply', 'POST', {
      bundle: { version: 1 }, sections: ['qc'], token: 'signed',
    });
  });
});
