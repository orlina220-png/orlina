import { describe, expect, it } from 'vitest';
import { readEnvValue, setEnvValue, withPassword } from '../scripts/rotate-secret.mjs';

const env = 'NEXTAUTH_SECRET="abc"\nDATABASE_URL="postgresql://postgres.ref:old@aws-0-eu.pooler.supabase.com:6543/postgres?pgbouncer=true"\nPLAIN=value\n';

describe('credential rotation helper', () => {
  it('reads quoted and unquoted values', () => {
    expect(readEnvValue(env, 'NEXTAUTH_SECRET')).toBe('abc');
    expect(readEnvValue(env, 'PLAIN')).toBe('value');
    expect(readEnvValue(env, 'MISSING')).toBeUndefined();
  });

  it('replaces one line only and keeps every other line', () => {
    const next = setEnvValue(env, 'PLAIN', 'new"va\\lue');
    expect(readEnvValue(next, 'PLAIN')).toBe('new"va\\lue');
    expect(readEnvValue(next, 'NEXTAUTH_SECRET')).toBe('abc');
    expect(next.split('\n').length).toBe(env.split('\n').length);
  });

  it('swaps only the password in a database URL, encoding special characters', () => {
    const next = withPassword(readEnvValue(env, 'DATABASE_URL')!, 'p@ss:w/rd#1?');
    const url = new URL(next);
    expect(decodeURIComponent(url.password)).toBe('p@ss:w/rd#1?');
    expect(url.username).toBe('postgres.ref');
    expect(url.host).toBe('aws-0-eu.pooler.supabase.com:6543');
    expect(url.searchParams.get('pgbouncer')).toBe('true');
  });
});
