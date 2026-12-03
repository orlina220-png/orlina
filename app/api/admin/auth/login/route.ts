import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateAdmin, setAdminSessionCookie } from '@/lib/auth';

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64).optional(),
  email: z.string().trim().min(1).max(64).optional(),
  password: z.string().min(1).max(72),
}).strict();

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid login request' }, { status: 400 });
    }

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    const username = parsed.data.username ?? parsed.data.email;
    const { password } = parsed.data;

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    const sessionPayload = await authenticateAdmin(username, password);
    if (!sessionPayload) {
      return NextResponse.json({ error: 'Invalid administrator username or password' }, { status: 401 });
    }

    await setAdminSessionCookie(sessionPayload);

    return NextResponse.json({
      success: true,
      admin: {
        email: sessionPayload.email,
        name: sessionPayload.name,
      },
    });
  } catch (err: unknown) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Authentication service error' }, { status: 500 });
  }
}
