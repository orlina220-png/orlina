import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminSession, setAdminSessionCookie } from '@/lib/auth';
import { hashAdminPassword, verifyAdminPassword } from '@/lib/admin-password';
import { prisma } from '@/lib/prisma';

const credentialsSchema = z.object({
  currentPassword: z.string().min(1),
  username: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9._-]+$/),
  newPassword: z.union([z.literal(''), z.string().min(8).max(72).refine((password) => !password.includes('\0'))]),
}).strict();

export async function PUT(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Enter a valid username and a new password with at least 8 characters, or leave it blank to keep your current password.',
    }, { status: 400 });
  }

  const { currentPassword, newPassword } = parsed.data;
  const username = parsed.data.username.toLowerCase();

  try {
    const admin = await prisma.adminUser.findUnique({ where: { id: session.userId } });
    if (!admin || !(await verifyAdminPassword(currentPassword, admin.passwordHash))) {
      return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
    }

    const passwordHash = newPassword ? await hashAdminPassword(newPassword) : admin.passwordHash;
    await prisma.$transaction(async (tx) => {
      await tx.adminUser.update({
        where: { id: admin.id },
        data: { email: username, passwordHash },
      });
      await tx.adminAuditLog.create({
        data: {
          adminEmail: username,
          action: 'ADMIN_CREDENTIALS_UPDATED',
          entityType: 'AdminUser',
          entityId: admin.id,
          detailsJson: JSON.stringify({
            usernameChanged: admin.email !== username,
            passwordChanged: Boolean(newPassword),
          }),
        },
      });
    });

    await setAdminSessionCookie({ ...session, email: username });
    return NextResponse.json({ success: true, username });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'That username is already in use.' }, { status: 409 });
    }
    console.error('Admin credentials update failed:', error);
    return NextResponse.json({ error: 'Could not update your account credentials.' }, { status: 500 });
  }
}
