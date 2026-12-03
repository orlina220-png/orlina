import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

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
    const settings = await prisma.siteSetting.findMany({
      where: { key: { in: publicSettingKeys } },
      select: { key: true, value: true },
    });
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
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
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
    });
  }
}

export const GET = withDatabaseDiagnostics('api.settings.GET', getPublicSettings);
