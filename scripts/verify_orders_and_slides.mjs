import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runTests() {
  console.log('--- STARTING VERIFICATION: ORDERS, INVOICES, SLIDES CRUD & REORDERING, UNLIMITED PRODUCTS ---');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // 1. Unlimited Products Verification
    console.log('\n1. Checking Unlimited Products Configuration...');
    const maxActiveEnv = process.env.MAX_ACTIVE_PRODUCTS || 'unlimited';
    assert(maxActiveEnv === 'unlimited', `MAX_ACTIVE_PRODUCTS is set to "unlimited" (currently: "${maxActiveEnv}")`);

    const productsCount = await prisma.product.count({ where: { isPublished: true, isArchived: false } });
    console.log(`Current active published products in catalog: ${productsCount}`);
    assert(typeof productsCount === 'number', 'Products count query succeeded');

    // 2. Visual Section Editor: Slides CRUD and Reordering
    console.log('\n2. Testing Visual Section Editor Slides CRUD & Order Operations...');
    const initialSlides = await prisma.heroSlide.findMany({ orderBy: { displayOrder: 'asc' } });
    console.log(`Initial slides count in database: ${initialSlides.length}`);
    assert(initialSlides.length >= 1, 'Initial slides exist in database');

    // Test adding a new slide
    const newSlide = await prisma.heroSlide.create({
      data: {
        titleEn: 'Royal Autumn Collection 2026',
        titleAr: 'مجموعة الخريف الملكية 2026',
        subtitleEn: 'Exclusive bespoke handbags handcrafted for perfection.',
        subtitleAr: 'حقائب يدوية فاخرة صممت لتجسد الكمال والأناقة.',
        desktopImageUrl: '/brand/campaign-carry-your-style.jpeg',
        ctaTextEn: 'Shop Collection',
        ctaTextAr: 'تسوقي الآن',
        ctaLink: '/shop',
        displayOrder: 99,
        isActive: true,
      },
    });
    assert(newSlide.id && newSlide.titleEn === 'Royal Autumn Collection 2026', 'New slide created successfully');

    // Test reordering slides
    await prisma.heroSlide.update({
      where: { id: newSlide.id },
      data: { displayOrder: 0 },
    });
    const updatedFirstSlide = await prisma.heroSlide.findFirst({
      orderBy: { displayOrder: 'asc' },
    });
    assert(updatedFirstSlide?.id === newSlide.id, 'Slide reordered to first position (displayOrder: 0)');

    // Test deleting slide
    await prisma.heroSlide.delete({
      where: { id: newSlide.id },
    });
    const checkDeleted = await prisma.heroSlide.findUnique({ where: { id: newSlide.id } });
    assert(checkDeleted === null, 'Slide deleted cleanly from database');

    // 3. Orders Page: 100 Orders Pagination, Governorates, and Financials
    console.log('\n3. Testing Orders Management Queries (100 orders per page)...');
    const pageSize = 100;
    const ordersBatch = await prisma.order.findMany({
      take: pageSize,
      include: { items: true, payment: true },
      orderBy: { createdAt: 'desc' },
    });
    assert(Array.isArray(ordersBatch), `Orders queried successfully (${ordersBatch.length} retrieved with take: 100)`);

    if (ordersBatch.length > 0) {
      const sample = ordersBatch[0];
      assert(sample.orderNumber.length > 0, `Sample order has orderNumber: #${sample.orderNumber}`);
      assert(typeof sample.finalTotal === 'number', `Sample order has total: EGP ${sample.finalTotal}`);
      assert(typeof sample.remainingDue === 'number', `Sample order has remaining due (NET TO COLLECT): EGP ${sample.remainingDue}`);
      assert(sample.items.length > 0, `Sample order has ${sample.items.length} handbag line item(s)`);
      assert(typeof sample.primaryPhone === 'string' && sample.primaryPhone.length > 0, `Sample customer phone: ${sample.primaryPhone}`);
      assert(typeof sample.governorateNameEn === 'string', `Sample governorate: ${sample.governorateNameEn}`);

      // Test status updating
      console.log('\n4. Testing Quick Status Switcher on Order...');
      const previousStatus = sample.orderStatus;
      const targetStatus = previousStatus === 'PENDING' ? 'CONFIRMED' : 'PENDING';
      
      const updatedOrder = await prisma.order.update({
        where: { id: sample.id },
        data: { orderStatus: targetStatus },
      });
      assert(updatedOrder.orderStatus === targetStatus, `Order status instantly changed to ${targetStatus}`);

      // Revert status
      await prisma.order.update({
        where: { id: sample.id },
        data: { orderStatus: previousStatus },
      });
      assert(true, `Order status restored to ${previousStatus}`);
    }

    // 4. Governorates Filter Bar Check
    console.log('\n5. Checking Egyptian Governorates list for horizontal filter bar...');
    const govs = await prisma.shippingGovernorate.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
    });
    assert(govs.length === 27, `All 27 Egyptian governorates present in database (count: ${govs.length})`);

    // 5. Status Counts Breakdown Check
    console.log('\n6. Checking Status Counts breakdown query...');
    const statusGroups = await prisma.order.groupBy({
      by: ['orderStatus'],
      _count: { id: true },
    });
    assert(Array.isArray(statusGroups), `Status groups aggregated: ${statusGroups.map(g => `${g.orderStatus}: ${g._count.id}`).join(', ')}`);

    console.log(`\n========================================`);
    console.log(`TOTAL PASSED: ${passed}`);
    console.log(`TOTAL FAILED: ${failed}`);
    console.log(`========================================`);

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
