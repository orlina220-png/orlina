import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminSession: vi.fn(),
  updateGovernorate: vi.fn(),
  findFirstGovernorate: vi.fn(),
  createGovernorate: vi.fn(),
  findGovernorate: vi.fn(),
  deleteGovernorate: vi.fn(),
  createAuditLog: vi.fn(),
  transaction: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.getAdminSession }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));

import { DELETE, POST, PUT } from '../app/api/admin/shipping/route';
import { DELIVERY_TIME_AR, DELIVERY_TIME_EN } from '../lib/delivery-time';

describe('admin shipping API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminSession.mockResolvedValue({ email: 'admin', userId: 'admin-1' });
    mocks.findFirstGovernorate.mockResolvedValue({ displayOrder: 27 });
    mocks.createGovernorate.mockResolvedValue({
      id: 'gov-new',
      code: 'new_cairo',
      nameEn: 'New Cairo',
      nameAr: 'القاهرة الجديدة',
      shippingFee: 70,
      isActive: true,
      displayOrder: 28,
    });
    mocks.findGovernorate.mockResolvedValue({
      id: 'gov-1',
      code: 'test',
      nameEn: 'Test',
      nameAr: 'اختبار',
    });
    mocks.transaction.mockImplementation(async (callback) => callback({
      shippingGovernorate: {
        update: mocks.updateGovernorate,
        findFirst: mocks.findFirstGovernorate,
        create: mocks.createGovernorate,
        findUnique: mocks.findGovernorate,
        delete: mocks.deleteGovernorate,
      },
      adminAuditLog: { create: mocks.createAuditLog },
    }));
  });

  it('creates a governorate with a unique code and next display order', async () => {
    const response = await POST(new NextRequest('http://localhost/api/admin/shipping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'new_cairo',
        nameEn: 'New Cairo',
        nameAr: 'القاهرة الجديدة',
        shippingFee: 70,
      }),
    }));

    expect(response.status).toBe(201);
    expect(mocks.createGovernorate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: 'new_cairo',
        shippingFee: 70,
        estimatedDaysEn: DELIVERY_TIME_EN,
        estimatedDaysAr: DELIVERY_TIME_AR,
        isActive: true,
        displayOrder: 28,
      }),
    });
    expect(mocks.createAuditLog).toHaveBeenCalled();
    expect(mocks.revalidateTag).toHaveBeenCalledWith('checkout-shipping', { expire: 0 });
  });

  it('rejects unauthenticated governorate updates', async () => {
    mocks.getAdminSession.mockResolvedValue(null);
    const response = await PUT(new NextRequest('http://localhost/api/admin/shipping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ governorates: [] }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('updates delivery fee and activity while keeping the delivery time fixed', async () => {
    const response = await PUT(new NextRequest('http://localhost/api/admin/shipping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        governorates: [{
          id: 'gov-1',
          shippingFee: 81.256,
          isActive: false,
        }],
      }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.updateGovernorate).toHaveBeenCalledWith({
      where: { id: 'gov-1' },
      data: {
        shippingFee: 81.26,
        isActive: false,
        estimatedDaysEn: DELIVERY_TIME_EN,
        estimatedDaysAr: DELIVERY_TIME_AR,
      },
    });
  });

  it('saves the delivery-fee-upfront switch for each governorate', async () => {
    const response = await PUT(new NextRequest('http://localhost/api/admin/shipping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        governorates: [
          { id: 'gov-1', shippingFee: 85, isActive: true, requiresShippingPrepayment: true },
          { id: 'gov-2', shippingFee: 65, isActive: true, requiresShippingPrepayment: false },
        ],
      }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.updateGovernorate).toHaveBeenNthCalledWith(1, {
      where: { id: 'gov-1' },
      data: expect.objectContaining({ shippingFee: 85, requiresShippingPrepayment: true }),
    });
    expect(mocks.updateGovernorate).toHaveBeenNthCalledWith(2, {
      where: { id: 'gov-2' },
      data: expect.objectContaining({ requiresShippingPrepayment: false }),
    });
  });

  it('rejects a non-boolean delivery-fee-upfront value', async () => {
    const response = await PUT(new NextRequest('http://localhost/api/admin/shipping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ governorates: [{ id: 'gov-1', shippingFee: 85, isActive: true, requiresShippingPrepayment: 'yes' }] }),
    }));

    expect(response.status).toBe(400);
    expect(mocks.updateGovernorate).not.toHaveBeenCalled();
  });

  it('deletes a governorate and records the administrative change', async () => {
    const response = await DELETE(new NextRequest('http://localhost/api/admin/shipping?id=gov-1', { method: 'DELETE' }));

    expect(response.status).toBe(200);
    expect(mocks.deleteGovernorate).toHaveBeenCalledWith({ where: { id: 'gov-1' } });
    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'SHIPPING_GOVERNORATE_DELETED', entityId: 'gov-1' }),
    });
  });
});
