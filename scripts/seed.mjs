import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const EGYPTIAN_GOVERNORATES = [
  { code: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة', fee: 65, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 1 },
  { code: 'giza', nameEn: 'Giza', nameAr: 'الجيزة', fee: 65, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 2 },
  { code: 'alexandria', nameEn: 'Alexandria', nameAr: 'الإسكندرية', fee: 75, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 3 },
  { code: 'qalyubia', nameEn: 'Qalyubia', nameAr: 'القليوبية', fee: 75, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 4 },
  { code: 'sharqia', nameEn: 'Sharqia', nameAr: 'الشرقية', fee: 80, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 5 },
  { code: 'dakahlia', nameEn: 'Dakahlia', nameAr: 'الدقهلية', fee: 80, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 6 },
  { code: 'gharbia', nameEn: 'Gharbia', nameAr: 'الغربية', fee: 80, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 7 },
  { code: 'monufia', nameEn: 'Monufia', nameAr: 'المنوفية', fee: 80, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 8 },
  { code: 'beheira', nameEn: 'Beheira', nameAr: 'البحيرة', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 9 },
  { code: 'kafr_el_sheikh', nameEn: 'Kafr El Sheikh', nameAr: 'كفر الشيخ', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 10 },
  { code: 'damietta', nameEn: 'Damietta', nameAr: 'دمياط', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 11 },
  { code: 'port_said', nameEn: 'Port Said', nameAr: 'بورسعيد', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 12 },
  { code: 'ismailia', nameEn: 'Ismailia', nameAr: 'الإسماعيلية', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 13 },
  { code: 'suez', nameEn: 'Suez', nameAr: 'السويس', fee: 85, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 14 },
  { code: 'fayoum', nameEn: 'Fayoum', nameAr: 'الفيوم', fee: 90, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 15 },
  { code: 'beni_suef', nameEn: 'Beni Suef', nameAr: 'بني سويف', fee: 90, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 16 },
  { code: 'minya', nameEn: 'Minya', nameAr: 'المنيا', fee: 95, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 17 },
  { code: 'assiut', nameEn: 'Assiut', nameAr: 'أسيوط', fee: 95, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 18 },
  { code: 'sohag', nameEn: 'Sohag', nameAr: 'سوهاج', fee: 100, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 19 },
  { code: 'qena', nameEn: 'Qena', nameAr: 'قنا', fee: 100, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 20 },
  { code: 'luxor', nameEn: 'Luxor', nameAr: 'الأقصر', fee: 110, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 21 },
  { code: 'aswan', nameEn: 'Aswan', nameAr: 'أسوان', fee: 115, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 22 },
  { code: 'red_sea', nameEn: 'Red Sea', nameAr: 'البحر الأحمر', fee: 120, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 23 },
  { code: 'south_sinai', nameEn: 'South Sinai', nameAr: 'جنوب سيناء', fee: 125, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 24 },
  { code: 'north_sinai', nameEn: 'North Sinai', nameAr: 'شمال سيناء', fee: 125, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 25 },
  { code: 'matrouh', nameEn: 'Matrouh', nameAr: 'مطروح', fee: 120, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 26 },
  { code: 'new_valley', nameEn: 'New Valley', nameAr: 'الوادي الجديد', fee: 130, daysEn: '5–7 business days', daysAr: 'من ٥ إلى ٧ أيام عمل', order: 27 },
];

const CATEGORIES = [
  { slug: 'tote-bags', nameEn: 'Tote Bags', nameAr: 'حقائب التوت', descriptionEn: 'Spacious, elegant everyday luxury totes', descriptionAr: 'حقائب توت فسيحة وأنيقة للاستخدام اليومي الفاخر', displayOrder: 1 },
  { slug: 'shoulder-bags', nameEn: 'Shoulder Bags', nameAr: 'حقائب الكتف', descriptionEn: 'Refined silhouette shoulder pieces for modern elegance', descriptionAr: 'حقائب كتف راقية تجسد الأناقة العصرية', displayOrder: 2 },
  { slug: 'crossbody-bags', nameEn: 'Crossbody Bags', nameAr: 'حقائب كروس', descriptionEn: 'Hands-free luxury crafted for versatile occasions', descriptionAr: 'حقائب كروس فاخرة ومريحة لمختلف المناسبات', displayOrder: 3 },
  { slug: 'clutches-mini', nameEn: 'Clutches & Mini', nameAr: 'حقائب السهرة والميني', descriptionEn: 'Chic compact bags made to complement evening looks', descriptionAr: 'حقائب ميني وسهرة أنيقة تكمّل إطلالتك الفاخرة', displayOrder: 4 },
];

const INITIAL_SETTINGS = [
  { key: 'site_name', value: 'ORLINA' },
  { key: 'site_tagline_en', value: 'Affordable Luxury Women\'s Handbags' },
  { key: 'site_tagline_ar', value: 'حقائب نسائية فاخرة بأسعار مميزة' },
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

async function seed() {
  const target = process.env.ORLINA_DATABASE_TARGET;
  if (target !== 'development' && target !== 'preview') {
    throw new Error('Set ORLINA_DATABASE_TARGET to development or preview before seeding. Production seeding is blocked.');
  }

  const adminUsername = process.env.ADMIN_BOOTSTRAP_USERNAME?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!adminUsername || !adminPassword) {
    throw new Error('Set ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD in the server environment before seeding.');
  }
  if (!/^[a-z0-9._-]{3,64}$/.test(adminUsername)) {
    throw new Error('ADMIN_BOOTSTRAP_USERNAME must be 3-64 characters using letters, numbers, periods, underscores, or hyphens.');
  }
  if (adminPassword.length < 12 || Buffer.byteLength(adminPassword, 'utf8') > 72) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.');
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  console.log(`Starting ORLINA initialization for the explicitly selected ${target} database.`);

  await prisma.$transaction(async (tx) => {
    for (const gov of EGYPTIAN_GOVERNORATES) {
      await tx.shippingGovernorate.upsert({
        where: { code: gov.code },
        update: {},
        create: {
          code: gov.code,
          nameEn: gov.nameEn,
          nameAr: gov.nameAr,
          shippingFee: gov.fee,
          estimatedDaysEn: gov.daysEn,
          estimatedDaysAr: gov.daysAr,
          displayOrder: gov.order,
          isActive: true,
        },
      });
    }

    for (const category of CATEGORIES) {
      await tx.category.upsert({
        where: { slug: category.slug },
        update: {},
        create: category,
      });
    }

    for (const setting of INITIAL_SETTINGS) {
      await tx.siteSetting.upsert({
        where: { key: setting.key },
        update: {},
        create: setting,
      });
    }

    const adminCount = await tx.adminUser.count();
    if (adminCount === 0) {
      await tx.adminUser.create({
        data: {
          email: adminUsername,
          passwordHash,
          name: 'ORLINA Administrator',
          role: 'ADMIN',
        },
      });
      console.log('Created the initial administrator account.');
    } else {
      console.log('Administrator bootstrap skipped because an admin account already exists.');
    }
  });

  console.log(`Initialization complete. Ensured ${EGYPTIAN_GOVERNORATES.length} governorates, ${CATEGORIES.length} categories, and essential site settings without modifying existing records.`);
}

seed()
  .catch((e) => {
    console.error('Initialization failed:', e instanceof Error ? e.message : 'Unexpected error.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
