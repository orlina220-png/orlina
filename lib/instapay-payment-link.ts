const OFFICIAL_INSTAPAY_HOSTS = new Set([
  'ipn.eg',
  'www.ipn.eg',
  'instapay.eg',
  'www.instapay.eg',
]);

export function getOfficialInstaPayPaymentLink(value: string | undefined): string | null {
  if (!value?.trim()) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !OFFICIAL_INSTAPAY_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch {
    return null;
  }
}
