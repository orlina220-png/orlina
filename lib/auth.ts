import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { prisma } from './prisma';
import { verifyAdminPassword } from './admin-password';

const SESSION_COOKIE_NAME = 'orlina_admin_session';
const PAGES_ADMIN_AUDIENCE = 'orlina-pages-admin';

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_SECRET or NEXTAUTH_SECRET must contain at least 32 characters.');
  }
  return new TextEncoder().encode(secret);
}

export interface AdminSessionPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export async function createSessionToken(payload: AdminSessionPayload): Promise<string> {
  const pagesProduction = process.env.ORLINA_PAGES_PRODUCTION === '1';
  const admin = pagesProduction
    ? await prisma.adminUser.findUnique({ where: { id: payload.userId }, select: { role: true, updatedAt: true } })
    : null;
  if (pagesProduction && admin?.role !== 'ADMIN') throw new Error('Administrator account required.');

  const token = new SignJWT({ ...payload, ...(admin && { revision: admin.updatedAt.toISOString() }) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(pagesProduction ? '8h' : '7d');
  if (pagesProduction) token.setAudience(PAGES_ADMIN_AUDIENCE);
  return token.sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<AdminSessionPayload | null> {
  const secretKey = getSecretKey();
  const pagesProduction = process.env.ORLINA_PAGES_PRODUCTION === '1';
  try {
    const { payload } = await jwtVerify(token, secretKey, pagesProduction ? { audience: PAGES_ADMIN_AUDIENCE } : undefined);
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.name !== 'string' ||
      payload.role !== 'ADMIN'
    ) {
      return null;
    }
    // Pages sessions are short-lived and revocable; the 7-day Vercel check must not accept them.
    if (!pagesProduction && payload.aud !== undefined) return null;
    if (pagesProduction) {
      const admin = await prisma.adminUser.findUnique({ where: { id: payload.userId }, select: { role: true, updatedAt: true } });
      if (admin?.role !== 'ADMIN' || admin.updatedAt.toISOString() !== payload.revision) return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  } catch {
    return null;
  }
}

export const getAdminSession = cache(async (): Promise<AdminSessionPayload | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return await verifySessionToken(token);
});

export async function setAdminSessionCookie(payload: AdminSessionPayload): Promise<void> {
  const token = await createSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * (process.env.ORLINA_PAGES_PRODUCTION === '1' ? 8 : 24 * 7),
    path: '/',
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function authenticateAdmin(username: string, passwordPlain: string): Promise<AdminSessionPayload | null> {
  const normalized = username.trim().toLowerCase();
  const user = await prisma.adminUser.findUnique({
    where: { email: normalized },
    select: { id: true, email: true, name: true, role: true, passwordHash: true },
  });

  if (!user || user.role !== 'ADMIN' || !(await verifyAdminPassword(passwordPlain, user.passwordHash))) return null;

  // Log successful login audit safely without blocking login on audit errors
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminEmail: user.email,
        action: 'LOGIN_SUCCESS',
        entityType: 'AdminUser',
        entityId: user.id,
        detailsJson: JSON.stringify({ timestamp: new Date().toISOString() }),
      },
    });
  } catch (auditErr) {
    console.error('Non-blocking admin audit log failure:', auditErr);
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export async function requireAdminSession(): Promise<AdminSessionPayload> {
  const session = await getAdminSession();
  if (!session) {
    throw new Error('UNAUTHORIZED: Admin session required');
  }
  return session;
}
