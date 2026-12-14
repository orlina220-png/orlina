import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { PUBLIC_SETTINGS_TAG, readPublicData } from '@/lib/public-cache';

const publicSettingKeys = [
  'social_whatsapp_number',
  'social_whatsapp_enabled',
  'social_instagram_url',
  'social_instagram_enabled',
  'social_facebook_url',
  'social_facebook_enabled',
  'social_tiktok_url',
  'social_tiktok_enabled',
  'concierge_phone',
];

async function getPublicSettings() {
  try {
    const settings = await readPublicData('public-settings', [PUBLIC_SETTINGS_TAG], 1800, () => prisma.siteSetting.findMany({
      where: { key: { in: publicSettingKeys } },
      select: { key: true, value: true },
    }));
    const settingsMap = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {} as Record<string, string>);

    // Expose only public customer-facing settings (never secrets)
    const publicSettings = {
      social_whatsapp_number: settingsMap.social_whatsapp_number || '01271188308',
      social_whatsapp_enabled: settingsMap.social_whatsapp_enabled ?? 'true',
      social_instagram_url: settingsMap.social_instagram_url || '',
      social_instagram_enabled: settingsMap.social_instagram_enabled ?? 'true',
      social_facebook_url: settingsMap.social_facebook_url || '',
      social_facebook_enabled: settingsMap.social_facebook_enabled ?? 'true',
      social_tiktok_url: settingsMap.social_tiktok_url || '',
      social_tiktok_enabled: settingsMap.social_tiktok_enabled ?? 'true',
      concierge_phone: settingsMap.concierge_phone || '01271188308',
    };

    return NextResponse.json(publicSettings, {
      headers: {
        'Cache-Control': 'public, s-maxage=300',
      },
    });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
    console.error('Public settings query failed.', { code });
    return NextResponse.json({
      social_whatsapp_number: '01271188308',
      social_whatsapp_enabled: 'true',
      social_instagram_url: '',
      social_instagram_enabled: 'true',
      social_facebook_url: '',
      social_facebook_enabled: 'true',
      social_tiktok_url: '',
      social_tiktok_enabled: 'true',
      concierge_phone: '01271188308',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
}

export const GET = withDatabaseDiagnostics('api.settings.GET', getPublicSettings);
