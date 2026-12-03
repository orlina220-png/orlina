import { describe, expect, it } from 'vitest';
import { DEFAULT_RETURNS_POLICY, parseReturnsPolicy, returnsPolicySchema } from '../lib/returns-policy';

describe('Customer-facing returns policy', () => {
  it('uses the current policy when no saved copy exists', () => {
    expect(parseReturnsPolicy(null)).toEqual({ policy: DEFAULT_RETURNS_POLICY, revision: null });
    expect(parseReturnsPolicy('{broken json').policy).toEqual(DEFAULT_RETURNS_POLICY);
  });
  it('preserves saved English and Arabic messages and line breaks', () => {
    const policy = structuredClone(DEFAULT_RETURNS_POLICY);
    policy.en.message = 'Custom returns message.\nA second paragraph.';
    policy.ar.message = 'رسالة مخصصة للاستبدال والاسترجاع.\nفقرة ثانية.';
    const saved = parseReturnsPolicy(JSON.stringify({ revision: 'revision-one', policy }));
    expect(saved.policy.en.message).toBe(policy.en.message);
    expect(saved.policy.ar.message).toBe(policy.ar.message);
    expect(saved.revision).toBe('revision-one');
  });
  it('rejects a blank customer message in either language', () => {
    const policy = structuredClone(DEFAULT_RETURNS_POLICY);
    policy.ar.message = '  ';
    expect(returnsPolicySchema.safeParse(policy).success).toBe(false);
  });
  it('keeps the two languages aligned when sections are reordered', () => {
    const policy = structuredClone(DEFAULT_RETURNS_POLICY);
    policy.en.sections.reverse();
    expect(returnsPolicySchema.safeParse(policy).success).toBe(false);
    policy.ar.sections.reverse();
    expect(returnsPolicySchema.safeParse(policy).success).toBe(true);
  });
  it('rejects duplicate sections and an empty full policy', () => {
    const policy = structuredClone(DEFAULT_RETURNS_POLICY);
    policy.en.sections[1].id = policy.en.sections[0].id;
    expect(returnsPolicySchema.safeParse(policy).success).toBe(false);
    expect(returnsPolicySchema.safeParse({ en: { ...DEFAULT_RETURNS_POLICY.en, sections: [] }, ar: { ...DEFAULT_RETURNS_POLICY.ar, sections: [] } }).success).toBe(false);
  });
  it('rejects oversized content and unexpected fields', () => {
    const policy = structuredClone(DEFAULT_RETURNS_POLICY);
    policy.en.message = 'x'.repeat(2401);
    expect(returnsPolicySchema.safeParse(policy).success).toBe(false);
    expect(returnsPolicySchema.safeParse({ ...DEFAULT_RETURNS_POLICY, secret: 'not a policy field' }).success).toBe(false);
  });
});
