import { describe, expect, it } from 'vitest';
import { getOfficialInstaPayPaymentLink } from '../lib/instapay-payment-link';

describe('official InstaPay payment links', () => {
  it('accepts HTTPS links from InstaPay domains', () => {
    expect(getOfficialInstaPayPaymentLink('https://ipn.eg/S/example')).toBe('https://ipn.eg/S/example');
    expect(getOfficialInstaPayPaymentLink('https://www.instapay.eg/pay')).toBe('https://www.instapay.eg/pay');
  });

  it('rejects insecure, malformed, and non-InstaPay links', () => {
    expect(getOfficialInstaPayPaymentLink('http://ipn.eg/S/example')).toBeNull();
    expect(getOfficialInstaPayPaymentLink('javascript:alert(1)')).toBeNull();
    expect(getOfficialInstaPayPaymentLink('https://example.com/pay')).toBeNull();
    expect(getOfficialInstaPayPaymentLink('')).toBeNull();
  });
});
