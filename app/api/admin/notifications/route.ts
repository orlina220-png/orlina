import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession, requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

export const GET = withDatabaseDiagnostics('api.admin.notifications.GET', async function GET(request?: NextRequest) {
  let session;
  try {
    session = await getAdminSession();
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
    console.error('Admin notification authentication failed.', { code });
    return NextResponse.json({ error: 'Could not verify admin session.' }, { status: 500 });
  }
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHORIZED: Admin session required' }, { status: 401 });
  }

  try {
    if (request?.nextUrl.searchParams.get('summary') === '1') {
      const [summary] = await prisma.$queryRaw<{ unreadCount: number; latest: string | null }[]>`
        SELECT count(*)::int AS "unreadCount",
          (SELECT id FROM "Notification" ORDER BY "createdAt" DESC, id DESC LIMIT 1) AS latest
        FROM "Notification" WHERE NOT "isRead"`;
      return NextResponse.json(summary, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const [notifications, unreadCount] = await prisma.$transaction([
      prisma.notification.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 30,
        select: {
          id: true,
          type: true,
          titleEn: true,
          messageEn: true,
          orderId: true,
          isRead: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({
        where: { isRead: false },
      }),
    ] as const);

    return NextResponse.json(
      { notifications, unreadCount },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
    console.error('Admin notification query failed.', { code });
    return NextResponse.json({ error: 'Failed to load notifications.' }, { status: 500 });
  }
});

export const POST = withDatabaseDiagnostics('api.admin.notifications.POST', async function POST(req: NextRequest) {
  try {
    await requireAdminSession();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('UNAUTHORIZED:')) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }

    const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
    console.error('Admin notification authentication failed.', { code });
    return NextResponse.json({ error: 'Could not verify admin session.' }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid notification update.' }, { status: 400 });
  }

  const { id, markAll } = body as { id?: unknown; markAll?: unknown };
  if ((id !== undefined && typeof id !== 'string') || (markAll !== undefined && typeof markAll !== 'boolean')) {
    return NextResponse.json({ error: 'Invalid notification update.' }, { status: 400 });
  }

  try {
    if (markAll) {
      await prisma.notification.updateMany({
        where: { isRead: false },
        data: { isRead: true },
      });
    } else if (typeof id === 'string' && id) {
      await prisma.notification.update({
        where: { id },
        data: { isRead: true },
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update notifications' }, { status: 500 });
  }
});
