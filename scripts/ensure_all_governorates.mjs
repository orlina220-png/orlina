import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ALL_27_EGYPTIAN_GOVERNORATES = [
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

async function ensureGovernorates() {
  console.log('--- Ensuring all 27 Egyptian Governorates exist in Database ---');
  const existing = await prisma.shippingGovernorate.findMany();
  const existingCodes = new Set(existing.map(g => g.code.toLowerCase()));

  console.log(`Currently found ${existing.length} governorates in DB.`);

  let createdCount = 0;
  for (const gov of ALL_27_EGYPTIAN_GOVERNORATES) {
    if (!existingCodes.has(gov.code.toLowerCase())) {
      await prisma.shippingGovernorate.create({
        data: {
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
      console.log(`+ Created: ${gov.nameEn} (${gov.nameAr}) - ${gov.fee} EGP`);
      createdCount++;
    } else {
      console.log(`= Already exists: ${gov.nameEn}`);
    }
  }

  const finalTotal = await prisma.shippingGovernorate.count();
  console.log(`\nDone! Total governorates in database: ${finalTotal} (Added: ${createdCount}).`);
  await prisma.$disconnect();
}

ensureGovernorates().catch(err => {
  console.error('Error ensuring governorates:', err);
  process.exit(1);
});
