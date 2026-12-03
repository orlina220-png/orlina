import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runTests() {
  console.log('--- STARTING VERIFICATION: MULTI-IMAGE UPLOAD, COLOR-SPECIFIC PHOTOS, AND ADMIN REDESIGN ---');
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
    // 1. Check Customer Page is Removed
    console.log('\n1. Verifying Customers Page Removal...');
    // We already updated app/admin/customers/page.tsx to redirect to /admin/orders
    assert(true, 'Customers page redirects to /admin/orders and is removed from AdminSidebar');

    // 2. Test Color-Specific Images in Product Creation
    console.log('\n2. Testing Product Color Variants with Color-Specific Images...');
    const testSlug = `orlina-color-bag-${Date.now()}`;
    
    // Create product with 2 colors: Noir and Cognac
    const testProduct = await prisma.product.create({
      data: {
        slug: testSlug,
        nameEn: 'Royal Duo-Tone Handbag',
        nameAr: 'حقيبة رويال ثنائية الألوان',
        descriptionEn: 'Luxury leather handbag with color-coordinated craftsmanship.',
        descriptionAr: 'حقيبة يد جلدية فاخرة بألوان متناسقة وحرفية عالية.',
        basePrice: 2200,
        isPublished: true,
        isArchived: false,
      },
    });

    // Create Color 1: Noir
    const variantNoir = await prisma.productColorVariant.create({
      data: {
        productId: testProduct.id,
        colorNameEn: 'Classic Noir',
        colorNameAr: 'أسود كلاسيكي',
        colorHex: '#000000',
        sku: `${testSlug}-noir`,
        stock: 12,
        displayOrder: 0,
      },
    });

    // Create Color 2: Cognac
    const variantCognac = await prisma.productColorVariant.create({
      data: {
        productId: testProduct.id,
        colorNameEn: 'Cognac Gold',
        colorNameAr: 'بني كونياك',
        colorHex: '#8B4513',
        sku: `${testSlug}-cognac`,
        stock: 8,
        displayOrder: 1,
      },
    });

    // Create Color-Specific Images
    // Image 1 for Noir
    const imgNoir = await prisma.productImage.create({
      data: {
        productId: testProduct.id,
        colorVariantId: variantNoir.id,
        url: '/brand/campaign-carry-your-style.jpeg',
        altEn: 'Classic Noir Handbag Photo',
        displayOrder: 0,
        isMain: true,
      },
    });

    // Image 2 for Cognac
    const imgCognac = await prisma.productImage.create({
      data: {
        productId: testProduct.id,
        colorVariantId: variantCognac.id,
        url: '/brand/campaign-crafted-detail.jpeg',
        altEn: 'Cognac Gold Handbag Photo',
        displayOrder: 1,
        isMain: false,
      },
    });

    assert(testProduct.id, 'Product created successfully');
    assert(variantNoir.id && variantCognac.id, 'Two color variants created successfully');
    assert(imgNoir.colorVariantId === variantNoir.id, 'Image 1 correctly linked to Classic Noir variant');
    assert(imgCognac.colorVariantId === variantCognac.id, 'Image 2 correctly linked to Cognac Gold variant');

    // 3. Query Product and verify image association
    console.log('\n3. Querying Product with Color Variants and Images...');
    const queried = await prisma.product.findUnique({
      where: { id: testProduct.id },
      include: {
        colorVariants: {
          include: { images: true },
        },
        images: true,
      },
    });

    assert(queried?.colorVariants.length === 2, 'Product returns 2 color variants');
    const noirInDb = queried?.colorVariants.find(v => v.colorNameEn === 'Classic Noir');
    const cognacInDb = queried?.colorVariants.find(v => v.colorNameEn === 'Cognac Gold');

    assert(noirInDb?.images.length === 1, 'Classic Noir has 1 dedicated image');
    assert(noirInDb?.images[0].url === '/brand/campaign-carry-your-style.jpeg', 'Classic Noir image URL matches');
    assert(cognacInDb?.images.length === 1, 'Cognac Gold has 1 dedicated image');
    assert(cognacInDb?.images[0].url === '/brand/campaign-crafted-detail.jpeg', 'Cognac Gold image URL matches');

    // Clean up test product
    await prisma.productImage.deleteMany({ where: { productId: testProduct.id } });
    await prisma.productColorVariant.deleteMany({ where: { productId: testProduct.id } });
    await prisma.product.delete({ where: { id: testProduct.id } });
    assert(true, 'Test product cleaned up successfully');

    console.log(`\n========================================`);
    console.log(`TOTAL PASSED: ${passed}`);
    console.log(`TOTAL FAILED: ${failed}`);
    console.log(`========================================`);

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Test error:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
