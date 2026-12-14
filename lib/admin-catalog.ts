import { Prisma } from '@prisma/client';
import { productCovers } from './product-cover';
import { prisma } from './prisma';
import { STOCK_RELEASED_STATUSES } from './order-stock-status';

export const ADMIN_CATALOG_PAGE_SIZE = 24;

const conditions = {
  active: Prisma.sql`"isPublished" AND NOT "isArchived"`,
  draft: Prisma.sql`NOT "isPublished" AND NOT "isArchived"`,
  archived: Prisma.sql`"isArchived"`,
  offer: Prisma.sql`"discountPrice" < "basePrice"`,
};
const stockConditions = {
  in_stock: Prisma.sql`stock > 5`, low_stock: Prisma.sql`stock > 0 AND stock <= 5`,
  out_of_stock: Prisma.sql`stock <= 0`, pending_restock: Prisma.sql`pending > 0`,
};
const orderBy = {
  newest: Prisma.sql`"createdAt" DESC`, oldest: Prisma.sql`"createdAt" ASC`,
  price_asc: Prisma.sql`COALESCE("discountPrice", "basePrice") ASC`, price_desc: Prisma.sql`COALESCE("discountPrice", "basePrice") DESC`,
  stock_asc: Prisma.sql`stock ASC`, stock_desc: Prisma.sql`stock DESC`, name_asc: Prisma.sql`lower("nameEn") ASC`,
};

type CountSummary = { total: number; active: number; draft: number; offer: number; archived: number; lowOrZeroStock: number; totalStockUnits: number };
type CatalogIndex = { ids: string[]; total: number; summary: CountSummary; categoryCounts: Record<string, number>; pending: Record<string, number> };

function option<T extends Record<string, Prisma.Sql>>(options: T, key: string | null, fallback: Prisma.Sql) {
  return key && Object.hasOwn(options, key) ? options[key] : fallback;
}

export async function getAdminCatalogIndex(params = new URLSearchParams(), onlyIds = false) {
  const q = params.get('q')?.trim().toLowerCase().slice(0, 120);
  const category = params.get('category')?.slice(0, 120);
  const page = Math.min(5000, Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1));
  const sort = option(orderBy, params.get('sort'), orderBy.newest);
  const stock = option(stockConditions, params.get('stock'), Prisma.sql`TRUE`);
  const status = option(conditions, params.get('status'), Prisma.sql`TRUE`);
  const [index] = await prisma.$queryRaw<CatalogIndex[]>`
    WITH variants AS (
      SELECT "productId", SUM(stock)::int AS stock,
        string_agg(lower(sku || ' ' || "colorNameEn" || ' ' || "colorNameAr"), E'\n') AS terms
      FROM "ProductColorVariant" WHERE "isAvailable" GROUP BY "productId"
    ), restock AS (
      SELECT i."productId", SUM(i.quantity)::int AS pending
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
      WHERE NOT i."stockRestocked" AND i."stockReserved" AND o."orderStatus" IN (${Prisma.join(STOCK_RELEASED_STATUSES)})
      GROUP BY i."productId"
    ), catalog AS (
      SELECT p.id, p."createdAt", p."nameEn", p."nameAr", p.slug, p."categoryId", p."isPublished", p."isArchived",
        p."basePrice", p."discountPrice", c."nameEn" AS category, c."nameAr" AS "categoryAr",
        COALESCE(v.stock, 0) AS stock, COALESCE(r.pending, 0) AS pending, v.terms
      FROM "Product" p LEFT JOIN "Category" c ON c.id = p."categoryId"
      LEFT JOIN variants v ON v."productId" = p.id LEFT JOIN restock r ON r."productId" = p.id
    ), filtered AS (
      SELECT id, pending, "createdAt", "nameEn", "basePrice", "discountPrice", stock FROM catalog WHERE (${status}) AND (${stock})
      ${category && category !== 'all' ? Prisma.sql`AND ("categoryId" = ${category} OR category = ${category})` : Prisma.empty}
      ${q ? Prisma.sql`AND (strpos(lower(concat_ws(E'\n', "nameEn", "nameAr", slug, category, "categoryAr", terms)), ${q}) > 0)` : Prisma.empty}
    ), page AS (
      SELECT id, pending, row_number() OVER (ORDER BY ${sort}, id) AS ordinal FROM filtered
      ORDER BY ${sort}, id LIMIT ${onlyIds ? 101 : ADMIN_CATALOG_PAGE_SIZE} OFFSET ${onlyIds ? 0 : (page - 1) * ADMIN_CATALOG_PAGE_SIZE}
    )
    SELECT
      COALESCE((SELECT json_agg(id ORDER BY ordinal) FROM page), '[]') AS ids,
      (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT json_object_agg(id, pending) FROM page), '{}') AS pending,
      (SELECT json_build_object('total', count(*),
        'active', count(*) FILTER (WHERE ${conditions.active}), 'draft', count(*) FILTER (WHERE ${conditions.draft}),
        'archived', count(*) FILTER (WHERE ${conditions.archived}), 'offer', count(*) FILTER (WHERE ${conditions.offer}),
        'lowOrZeroStock', count(*) FILTER (WHERE stock <= 5), 'totalStockUnits', COALESCE(sum(stock), 0)) FROM catalog) AS summary,
      COALESCE((SELECT json_object_agg("categoryId", n) FROM (
        SELECT "categoryId", count(*) AS n FROM catalog WHERE "categoryId" IS NOT NULL GROUP BY "categoryId"
      ) counts), '{}') AS "categoryCounts"`;
  return { ...index, page };
}

export async function getAdminCatalog(params?: URLSearchParams) {
  const index = await getAdminCatalogIndex(params);
  const rows = index.ids.length ? await prisma.product.findMany({
    where: { id: { in: index.ids } },
    select: {
      id: true, slug: true, nameEn: true, nameAr: true, basePrice: true, discountPrice: true,
      isPublished: true, isArchived: true, isNewArrival: true, isBestSeller: true,
      category: { select: { id: true, nameEn: true, nameAr: true, slug: true } },
      colorVariants: {
        where: { isAvailable: true }, orderBy: { displayOrder: 'asc' },
        select: { id: true, sku: true, colorHex: true, colorNameEn: true, colorNameAr: true, stock: true, restockedAt: true, priceOverride: true },
      },
      _count: { select: { orderItems: true } },
      createdAt: true, updatedAt: true,
    },
  }) : [];
  const covers = await productCovers(index.ids);
  const byId = new Map(rows.map(row => [row.id, {
    ...row, images: covers.get(row.id) ?? [], pendingRestock: index.pending[row.id] ?? 0,
  }]));
  const products = index.ids.flatMap(id => byId.get(id) ?? []);
  return { products, total: index.total, page: index.page, pageSize: ADMIN_CATALOG_PAGE_SIZE,
    summary: index.summary, categoryCounts: index.categoryCounts };
}

export type AdminCatalogResult = Awaited<ReturnType<typeof getAdminCatalog>>;
