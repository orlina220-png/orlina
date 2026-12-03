import { describe, it, expect, vi } from 'vitest';
import { restoreStockForOrder } from '../lib/inventory';
import { validateAndConsumeProofToken } from '../lib/proof';

describe('ORLINA Core Business Rules & Invariants', () => {
  it('RULE 19: Rejects missing or empty uploadToken for InstaPay/Wallet proof verification', async () => {
    await expect(validateAndConsumeProofToken('')).rejects.toThrow(
      /Payment screenshot upload token is required/
    );

    await expect(validateAndConsumeProofToken(undefined as unknown as string)).rejects.toThrow(
      /Payment screenshot upload token is required/
    );
  });

  it('RULE 19: Rejects un-indexed or forged upload token references', async () => {
    const mockTx = {
      paymentProof: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };

    await expect(
      validateAndConsumeProofToken('forged-token-reference-123', mockTx as unknown as Parameters<typeof validateAndConsumeProofToken>[1])
    ).rejects.toThrow(/reference is invalid or was not found/);
  });

  it('RULE 19: Rejects expired proof upload references (>30 minutes old)', async () => {
    const mockTx = {
      paymentProof: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'proof-1',
          uploadToken: 'expired-token',
          isUsed: false,
          expiresAt: new Date(Date.now() - 60000), // 1 minute in the past
          filePath: 'proof.jpg',
        }),
      },
    };

    await expect(
      validateAndConsumeProofToken('expired-token', mockTx as unknown as Parameters<typeof validateAndConsumeProofToken>[1])
    ).rejects.toThrow(/reference has expired/);
  });

  it('RULE 19: Rejects already-consumed proof references (anti-replay)', async () => {
    const mockTx = {
      paymentProof: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'proof-1',
          uploadToken: 'reused-token',
          isUsed: true, // already consumed by a previous order
          expiresAt: new Date(Date.now() + 60000),
          filePath: 'proof.jpg',
        }),
      },
    };

    await expect(
      validateAndConsumeProofToken('reused-token', mockTx as unknown as Parameters<typeof validateAndConsumeProofToken>[1])
    ).rejects.toThrow(/reference has already been used/);
  });

  it('RULE 6: Idempotent Stock Restoration — protects against double-restoration on multiple cancellations', async () => {
    const mockTx = {
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ord-123',
          orderStatus: 'CANCELLED',
          cancelledAt: new Date(), // Already cancelled
          items: [{ colorVariantId: 'var-1', quantity: 2 }],
        }),
        update: vi.fn(),
      },
      productColorVariant: {
        update: vi.fn(),
      },
    };

    // First call for an already-cancelled order
    const restored = await restoreStockForOrder('ord-123', 'Customer cancelled', mockTx as unknown as Parameters<typeof restoreStockForOrder>[2]);

    // Should return false and NOT call productColorVariant.update
    expect(restored).toBe(false);
    expect(mockTx.productColorVariant.update).not.toHaveBeenCalled();
  });
});
