import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SETTINGS = [
  { key: 'social_whatsapp_number', value: '01271188308' },
  { key: 'social_whatsapp_enabled', value: 'true' },
  { key: 'social_instagram_url', value: 'https://instagram.com/orlina_luxury' },
  { key: 'social_instagram_enabled', value: 'true' },
  { key: 'social_facebook_url', value: 'https://facebook.com/orlinaluxury' },
  { key: 'social_facebook_enabled', value: 'true' },
  { key: 'social_tiktok_url', value: 'https://tiktok.com/@orlina_eg' },
  { key: 'social_tiktok_enabled', value: 'true' },
  { key: 'concierge_phone', value: '01271188308' },
];

async function seedSettings() {
  const target = process.env.ORLINA_DATABASE_TARGET;
  if (target !== 'development' && target !== 'preview') {
    throw new Error('Set ORLINA_DATABASE_TARGET to development or preview before seeding. Production seeding is blocked.');
  }

  console.log(`Ensuring social and concierge settings for the explicitly selected ${target} database...`);
  for (const s of SETTINGS) {
    await prisma.siteSetting.upsert({
      where: { key: s.key },
      create: { key: s.key, value: s.value },
      update: {},
    });
  }
  console.log('Settings initialization complete; existing values were preserved.');
}

seedSettings()
  .catch((error) => {
    console.error('Settings initialization failed:', error instanceof Error ? error.message : 'Unexpected error.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
