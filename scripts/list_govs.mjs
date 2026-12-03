import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.shippingGovernorate.updateMany({
    where: { code: 'cairo' },
    data: { nameAr: 'القاهرة' },
  });

  const govs = await prisma.shippingGovernorate.findMany({
    orderBy: { displayOrder: 'asc' },
  });

  console.log(`Total Governorates: ${govs.length}`);
  console.table(
    govs.map((g, i) => ({
      '#': i + 1,
      Code: g.code,
      English: g.nameEn,
      Arabic: g.nameAr,
      'Fee (EGP)': g.shippingFee,
      'Delivery Time': g.estimatedDaysEn,
      Active: g.isActive ? 'Active' : 'Disabled',
    }))
  );

  await prisma.$disconnect();
}

main().catch(console.error);
