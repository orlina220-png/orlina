/**
 * Egyptian Mobile Phone Normalization & Validation Utility
 *
 * Egyptian mobile prefixes:
 * - 010 (Vodafone)
 * - 011 (Etisalat)
 * - 012 (Orange)
 * - 015 (WE)
 */

export function normalizeEgyptianPhone(phone: string): string {
  if (!phone) return '';
  // Remove spaces, dashes, parentheses
  let cleaned = phone.replace(/[\s\-\(\)\.]/g, '');

  // Handle +20 or 0020
  if (cleaned.startsWith('+20')) {
    cleaned = '0' + cleaned.substring(3);
  } else if (cleaned.startsWith('0020')) {
    cleaned = '0' + cleaned.substring(4);
  } else if (cleaned.startsWith('20') && cleaned.length === 12) {
    cleaned = '0' + cleaned.substring(2);
  }

  return cleaned;
}

export function isValidEgyptianPhone(phone: string): boolean {
  const normalized = normalizeEgyptianPhone(phone);
  // Must be 11 digits, starting with 010, 011, 012, or 015
  const regex = /^01[0125][0-9]{8}$/;
  return regex.test(normalized);
}
