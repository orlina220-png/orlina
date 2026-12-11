import { Children, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import CheckoutPage from '../app/checkout/page';
import { CheckoutForm } from '@/components/checkout/CheckoutForm';
import { WHATSAPP_SETTINGS_KEY } from '@/lib/whatsapp-settings';

const db = vi.hoisted(() => ({ governorates: vi.fn(async () => []), settings: vi.fn<() => Promise<{ key: string; value: string }[]>>(async () => []) }));
vi.mock('@/lib/prisma', () => ({
  prisma: { shippingGovernorate: { findMany: db.governorates }, siteSetting: { findMany: db.settings } },
}));

describe('checkout settings privacy', () => {
  it('projects only payment settings and a WhatsApp enable flag into client props', async () => {
    db.settings.mockResolvedValue([{ key: 'wallet_name', value: 'Test' }, { key: WHATSAPP_SETTINGS_KEY, value: '{"enabled":true,"templateName":"test_template"}' }]);
    const result = await CheckoutPage();
    expect(db.settings).toHaveBeenCalledWith({
      where: { key: { in: ['instapay_account', 'instapay_name', 'instapay_payment_link', 'wallet_number', 'wallet_name', WHATSAPP_SETTINGS_KEY] } },
      select: { key: true, value: true },
    });
    const props = isValidElement<{ children: ReactNode }>(result) ? result.props : null;
    const form = Children.toArray(props?.children).find(child => isValidElement(child) && child.type === CheckoutForm);
    expect(form).toMatchObject({ props: { whatsAppEnabled: true, settings: { wallet_name: 'Test' } } });
    expect(JSON.stringify(form)).not.toContain('test_template');
  });
});
