import { describe, it, expect } from 'vitest';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '../lib/phone';

describe('Egyptian Mobile Phone Validation & Normalization', () => {
  it('validates authentic Egyptian mobile numbers', () => {
    expect(isValidEgyptianPhone('01012345678')).toBe(true); // Vodafone
    expect(isValidEgyptianPhone('01198765432')).toBe(true); // Etisalat
    expect(isValidEgyptianPhone('01234567890')).toBe(true); // Orange
    expect(isValidEgyptianPhone('01555555555')).toBe(true); // WE
    expect(isValidEgyptianPhone('+201012345678')).toBe(true);
    expect(isValidEgyptianPhone('00201198765432')).toBe(true);
    expect(isValidEgyptianPhone('010 1234 5678')).toBe(true);
  });

  it('rejects invalid or non-Egyptian telephone numbers', () => {
    expect(isValidEgyptianPhone('01312345678')).toBe(false); // 013 is landline (Banha)
    expect(isValidEgyptianPhone('0223456789')).toBe(false);  // 02 is Cairo landline
    expect(isValidEgyptianPhone('123456789')).toBe(false);   // too short
    expect(isValidEgyptianPhone('+14155552671')).toBe(false); // US phone
    expect(isValidEgyptianPhone('0101234567899')).toBe(false); // too long
  });

  it('normalizes various input formats to standard 11-digit local format', () => {
    expect(normalizeEgyptianPhone('+201012345678')).toBe('01012345678');
    expect(normalizeEgyptianPhone('00201198765432')).toBe('01198765432');
    expect(normalizeEgyptianPhone('012-3456-7890')).toBe('01234567890');
    expect(normalizeEgyptianPhone('015 (555) 55555')).toBe('01555555555');
  });
});
