import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHIPPING_POLICY,
  parseShippingPolicy,
  shippingPolicySchema,
} from '../lib/shipping-policy';

describe('shipping policy content', () => {
  it('provides bilingual default copy with matching section IDs', () => {
    expect(shippingPolicySchema.safeParse(DEFAULT_SHIPPING_POLICY).success).toBe(true);
    expect(DEFAULT_SHIPPING_POLICY.en.sections.map((section) => section.id))
      .toEqual(DEFAULT_SHIPPING_POLICY.ar.sections.map((section) => section.id));
    const englishTransfers = DEFAULT_SHIPPING_POLICY.en.sections.find((section) => section.id === 'transfers')!;
    const arabicTransfers = DEFAULT_SHIPPING_POLICY.ar.sections.find((section) => section.id === 'transfers')!;
    expect(englishTransfers.body).toContain('full order total');
    expect(arabicTransfers.body).toContain('إجمالي الطلب');
  });

  it('loads a saved policy revision', () => {
    const savedPolicy = {
      ...DEFAULT_SHIPPING_POLICY,
      en: { ...DEFAULT_SHIPPING_POLICY.en, title: 'Updated delivery policy' },
    };
    expect(parseShippingPolicy(JSON.stringify({ policy: savedPolicy, revision: 'revision-1' })))
      .toEqual({ policy: savedPolicy, revision: 'revision-1' });
  });

  it('falls back to the default content for invalid or legacy settings', () => {
    expect(parseShippingPolicy('not-json')).toEqual({ policy: DEFAULT_SHIPPING_POLICY, revision: null });
    expect(parseShippingPolicy(JSON.stringify({ title: 'Legacy' })))
      .toEqual({ policy: DEFAULT_SHIPPING_POLICY, revision: null });
  });

  it('requires matching section order in English and Arabic', () => {
    const mismatched = {
      ...DEFAULT_SHIPPING_POLICY,
      ar: {
        ...DEFAULT_SHIPPING_POLICY.ar,
        sections: [...DEFAULT_SHIPPING_POLICY.ar.sections].reverse(),
      },
    };
    expect(shippingPolicySchema.safeParse(mismatched).success).toBe(false);
  });
});
