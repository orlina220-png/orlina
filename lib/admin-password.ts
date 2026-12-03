import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

export async function verifyAdminPassword(password: string, storedHash: string): Promise<boolean> {
  if (process.env.ORLINA_CLOUDFLARE !== '1') return bcrypt.compare(password, storedHash);
  if (password.includes('\0') || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(storedHash)) return false;

  // Supabase pgcrypto runs the existing bcrypt work factor outside the Worker CPU budget.
  const pgHash = `$2a$${storedHash.slice(4)}`;
  const [result] = await prisma.$queryRaw<{ valid: boolean }[]>`
    SELECT extensions.crypt(${password}, ${pgHash}) = ${pgHash} AS valid
  `;
  return result?.valid === true;
}

export async function hashAdminPassword(password: string): Promise<string> {
  if (process.env.ORLINA_CLOUDFLARE !== '1') return bcrypt.hash(password, 12);
  const [result] = await prisma.$queryRaw<{ hash: string }[]>`
    SELECT extensions.crypt(${password}, extensions.gen_salt('bf', 12)) AS hash
  `;
  if (!result?.hash) throw new Error('Password hashing did not return a result');
  return result.hash;
}
