import { describe, it, expect, vi } from 'vitest';
import {
  detectMimeFromBytes,
  getProofFileForAdmin,
  MAX_PAYMENT_PROOF_SIZE_BYTES,
  storePaymentProofScreenshot,
  validateAndConsumeProofToken,
} from '../lib/proof';

const mocks = vi.hoisted(() => ({
  createProof: vi.fn(),
  findProof: vi.fn(),
  countProof: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
  prisma: {
    paymentProof: {
      create: mocks.createProof,
      findUnique: mocks.findProof,
      count: mocks.countProof,
    },
  },
}));

describe('Payment Proof File Security & Magic Byte Validation', () => {
  it('allows payment screenshots up to 25MB', () => {
    expect(MAX_PAYMENT_PROOF_SIZE_BYTES).toBe(25 * 1024 * 1024);
  });

  it('correctly detects authentic JPEG magic bytes (FF D8 FF)', () => {
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectMimeFromBytes(jpegBuffer)).toBe('image/jpeg');
  });

  it('correctly detects authentic PNG magic bytes (89 50 4E 47 0D 0A 1A 0A)', () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(detectMimeFromBytes(pngBuffer)).toBe('image/png');
  });

  it('rejects spoofed file extensions that do not contain valid image magic bytes', async () => {
    const fakeFileBuffer = Buffer.from('<?php echo "malicious code"; ?>');
    expect(detectMimeFromBytes(fakeFileBuffer)).toBeNull();

    await expect(
      storePaymentProofScreenshot(fakeFileBuffer, 'receipt.jpg')
    ).rejects.toThrow(/Invalid file format/);
  });

  it('rejects files exceeding the 25MB maximum size limit', async () => {
    const largeBuffer = Buffer.alloc(26 * 1024 * 1024);
    largeBuffer[0] = 0xff;
    largeBuffer[1] = 0xd8;
    largeBuffer[2] = 0xff;

    await expect(
      storePaymentProofScreenshot(largeBuffer, 'large_receipt.jpg')
    ).rejects.toThrow(/exceeds maximum size limit/);
  });

  it('stores valid proof bytes in the database instead of the local filesystem', async () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    mocks.createProof.mockResolvedValue({});

    await storePaymentProofScreenshot(pngBuffer, 'receipt.png');

    expect(mocks.createProof).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fileData: Uint8Array.from(pngBuffer),
        mimeType: 'image/png',
        originalFileName: 'receipt.png',
      }),
    });
  });

  it('validates database-backed proof tokens without accessing local storage', async () => {
    mocks.countProof.mockResolvedValue(1);
    mocks.findProof.mockResolvedValue({
      id: 'proof-1',
      isUsed: false,
      expiresAt: new Date(Date.now() + 60_000),
      filePath: 'proof.png',
      fileData: Buffer.from([1, 2, 3]),
    });

    await expect(validateAndConsumeProofToken('valid-token')).resolves.toEqual({
      proofId: 'proof-1',
      filePath: 'proof.png',
    });
  });

  it('reads stored proof bytes for the admin viewer', async () => {
    const storedBytes = Buffer.from([1, 2, 3]);
    mocks.findProof.mockResolvedValue({
      filePath: 'proof.png',
      fileData: storedBytes,
      mimeType: 'image/png',
    });

    await expect(getProofFileForAdmin('proof-1')).resolves.toEqual({
      buffer: storedBytes,
      mimeType: 'image/png',
    });
  });
});
