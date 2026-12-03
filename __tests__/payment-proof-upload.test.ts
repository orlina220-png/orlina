// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PAYMENT_PROOF_FILE_SIZE_BYTES,
  MAX_PAYMENT_PROOF_UPLOAD_BYTES,
  preparePaymentProofFile,
} from '@/lib/payment-proof-upload';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('payment proof upload preparation', () => {
  it('accepts original files up to 25MB', () => {
    expect(MAX_PAYMENT_PROOF_FILE_SIZE_BYTES).toBe(25 * 1024 * 1024);
  });

  it('keeps files below the upload limit unchanged', async () => {
    const file = new File(['receipt'], 'receipt.png', { type: 'image/png' });

    await expect(preparePaymentProofFile(file)).resolves.toBe(file);
  });

  it('compresses large screenshots below the request limit', async () => {
    const bitmap = { width: 3000, height: 2000, close: vi.fn() };
    const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    const compressed = new Blob([new Uint8Array(MAX_PAYMENT_PROOF_UPLOAD_BYTES - 1)], { type: 'image/jpeg' });
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(compressed));
    const file = new File([new Uint8Array(MAX_PAYMENT_PROOF_UPLOAD_BYTES + 1)], 'receipt.png', {
      type: 'image/png',
      lastModified: 123,
    });

    const result = await preparePaymentProofFile(file);

    expect(result.name).toBe('receipt.jpg');
    expect(result.type).toBe('image/jpeg');
    expect(result.size).toBeLessThan(MAX_PAYMENT_PROOF_UPLOAD_BYTES);
    expect(context.drawImage).toHaveBeenCalledOnce();
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
