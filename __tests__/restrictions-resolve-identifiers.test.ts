import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ orderFindUnique: vi.fn(), customerFindUnique: vi.fn(), customerFindMany: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    order: { findUnique: mocks.orderFindUnique },
    customer: { findUnique: mocks.customerFindUnique, findMany: mocks.customerFindMany, findFirst: vi.fn(async () => null) },
  },
}));

import { createRestrictionSchema, resolveCreateIdentifiers } from '@/lib/restrictions/admin';
import { identifierHash, resetIdentifierKeyForTests } from '@/lib/restrictions/identifiers';

const base = { scope: 'ORDER', reasonCode: 'FAKE_ORDERS', duration: '24h' } as const;
const phoneHash = (phone: string) => identifierHash('PHONE', phone);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  resetIdentifierKeyForTests();
  mocks.orderFindUnique.mockResolvedValue({ orderNumber: 'ORL-1', customerId: null, customerName: 'Buyer', primaryPhone: '01011112222', secondaryPhone: '01233334444', clientDeviceHash: null });
  mocks.customerFindMany.mockResolvedValue([]);
});

describe('which phones a block from an order covers', () => {
  it('blocks only the primary phone by default, because the second phone is not verified', async () => {
    const { identifiers } = await resolveCreateIdentifiers(createRestrictionSchema.parse({ ...base, orderId: 'order-1' }));
    const hashes = identifiers.filter((identifier) => identifier.kind === 'PHONE').map((identifier) => identifier.hash);
    expect(hashes).toEqual([phoneHash('+201011112222')]);
  });

  it('adds the second phone only when the admin ticks it', async () => {
    const { identifiers } = await resolveCreateIdentifiers(createRestrictionSchema.parse({ ...base, orderId: 'order-1', includeSecondaryPhone: true }));
    const hashes = identifiers.filter((identifier) => identifier.kind === 'PHONE').map((identifier) => identifier.hash);
    expect(hashes).toEqual([phoneHash('+201011112222'), phoneHash('+201233334444')]);
  });

  it('uses the keyed IP hash recorded on the order when selected', async () => {
    const ipHash = identifierHash('IP', '41.33.12.7');
    mocks.orderFindUnique.mockResolvedValue({
      orderNumber: 'ORL-1',
      customerId: null,
      customerName: 'Buyer',
      primaryPhone: '01011112222',
      secondaryPhone: null,
      clientDeviceHash: null,
      clientIpHash: ipHash,
    });

    const { identifiers } = await resolveCreateIdentifiers(createRestrictionSchema.parse({
      ...base,
      orderId: 'order-1',
      includeOrderPhones: false,
      includeOrderIp: true,
    }));

    expect(identifiers).toEqual([{ kind: 'IP', hash: ipHash, hint: 'IP from order #ORL-1' }]);
  });

  it('rejects selecting an IP when the order has no recorded checkout IP', async () => {
    await expect(resolveCreateIdentifiers(createRestrictionSchema.parse({
      ...base,
      orderId: 'order-1',
      includeOrderPhones: false,
      includeOrderIp: true,
    }))).rejects.toThrow(/no recorded checkout IP/i);
  });
});
