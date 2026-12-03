#!/usr/bin/env node
/**
 * Credential rotation helper. Run it in your own terminal after generating the new value in the
 * provider's dashboard. It asks for the new value with hidden typing, checks it against the real
 * service, and only then updates .env, pushes it to Vercel Production (as a sensitive variable)
 * and redeploys. No value is ever printed.
 *
 *   node scripts/rotate-secret.mjs db           new Supabase database password (updates DATABASE_URL + DIRECT_URL)
 *   node scripts/rotate-secret.mjs cloudinary   new Cloudinary API key + API secret
 *   node scripts/rotate-secret.mjs whatsapp     new WhatsApp system-user token (+ optional template name)
 *   node scripts/rotate-secret.mjs capi         Meta Conversions API token (Vercel Production only, never .env)
 *
 * Options: --no-deploy (rotate several, deploy once at the end with `vercel deploy --prod`)
 *          --dry-run   (check and report only; nothing is written, pushed or deployed)
 *          --env <file> (default: .env)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import readline from 'node:readline';

const args = process.argv.slice(2);
const target = args.find((arg) => !arg.startsWith('--'));
const dryRun = args.includes('--dry-run');
const noDeploy = args.includes('--no-deploy');
const envFile = args.includes('--env') ? args[args.indexOf('--env') + 1] : '.env';

// ---------------------------------------------------------------- .env helpers (exported for tests)
export function readEnvValue(text, key) {
  const line = text.split(/\r?\n/).find((entry) => entry.startsWith(`${key}=`));
  if (!line) return undefined;
  const raw = line.slice(key.length + 1).trim();
  if (raw.startsWith('"') && raw.endsWith('"')) return raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1);
  return raw;
}

export function setEnvValue(text, key, value) {
  const line = `${key}="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  return pattern.test(text) ? text.replace(pattern, () => line) : `${text.replace(/\s*$/, '')}\n${line}\n`;
}

/** Swap only the password inside a postgres URL, keeping user, host, port and parameters. */
export function withPassword(databaseUrl, password) {
  const url = new URL(databaseUrl);
  url.password = encodeURIComponent(password);
  return url.toString();
}

// ---------------------------------------------------------------- prompts and shell
function ask(question, { hidden = true } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (text) => { if (text.includes(question)) rl.output.write(text); else if (text.includes('\n')) rl.output.write('\n'); };
    }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

function vercel(argsList, input) {
  return spawnSync('vercel', argsList, { input, encoding: 'utf8', shell: process.platform === 'win32' });
}

function pushToVercel(key, value) {
  const result = vercel(['env', 'add', key, '--environment', 'production', '--sensitive', '--force', '--yes'], value);
  const ok = result.status === 0 || /added|overrid|updated|success/i.test(`${result.stdout}${result.stderr}`);
  console.log(ok ? `  pushed ${key} to Vercel Production (sensitive)` : `  FAILED to push ${key}: ${(result.stderr || '').split('\n').find((l) => /error/i.test(l)) || 'unknown error'}`);
  return ok;
}

// ---------------------------------------------------------------- checks against the real services
async function checkDatabase(url) {
  const { PrismaClient } = await import('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url } } });
  try { await db.$queryRawUnsafe('SELECT 1'); return true; } catch (error) { console.log(`  database check failed: ${error.code || error.name}`); return false; } finally { await db.$disconnect().catch(() => {}); }
}

async function checkCloudinary(cloud, key, secret) {
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/usage`, { headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` } });
  if (!response.ok) console.log(`  Cloudinary check failed: HTTP ${response.status}`);
  return response.ok;
}

async function checkCapiToken(pixelId, token) {
  const response = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(pixelId)}?fields=id,name`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.id !== pixelId) { console.log(`  Meta check failed: HTTP ${response.status}${data.error ? ` (code ${data.error.code})` : ''}`); return false; }
  console.log(`  token has access to dataset ${data.id}${data.name ? ` (${data.name})` : ''}`);
  return true;
}

async function checkWhatsApp(token, phoneNumberId, wabaId, templateName) {
  const phone = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(phoneNumberId)}?fields=verified_name`, { headers: { Authorization: `Bearer ${token}` } });
  if (!phone.ok) { console.log(`  WhatsApp token check failed: HTTP ${phone.status}`); return false; }
  if (!templateName) return true;
  const list = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(templateName)}&fields=name,status,language`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await list.json().catch(() => ({}));
  const match = (data.data || []).find((entry) => entry.name === templateName);
  if (!match) { console.log('  template not found on the WhatsApp Business account'); return false; }
  console.log(`  template found: status ${match.status}, language ${match.language}`);
  return match.status === 'APPROVED';
}

// ---------------------------------------------------------------- main
async function main() {
  if (!['db', 'cloudinary', 'whatsapp', 'capi'].includes(target)) {
    console.log('Usage: node scripts/rotate-secret.mjs <db|cloudinary|whatsapp|capi> [--no-deploy] [--dry-run]');
    process.exit(1);
  }
  let text = readFileSync(envFile, 'utf8');
  const updates = {};

  if (target === 'db') {
    const password = await ask('New Supabase database password (hidden): ');
    if (!password) throw new Error('No password entered.');
    for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
      const current = readEnvValue(text, key);
      if (!current) throw new Error(`${key} is missing from ${envFile}.`);
      updates[key] = withPassword(current, password);
    }
    console.log('Checking the new password against the database...');
    if (!(await checkDatabase(updates.DIRECT_URL)) || !(await checkDatabase(updates.DATABASE_URL))) throw new Error('The database rejected the new password. Nothing was changed.');
    console.log('  database accepted the new password (pooled and direct connections)');
  }

  if (target === 'cloudinary') {
    const cloud = readEnvValue(text, 'CLOUDINARY_CLOUD_NAME');
    const key = await ask('New Cloudinary API key (hidden): ');
    const secret = await ask('New Cloudinary API secret (hidden): ');
    console.log('Checking the new key against Cloudinary...');
    if (!(await checkCloudinary(cloud, key, secret))) throw new Error('Cloudinary rejected the new key. Nothing was changed.');
    console.log('  Cloudinary accepted the new key');
    updates.CLOUDINARY_API_KEY = key;
    updates.CLOUDINARY_API_SECRET = secret;
  }

  if (target === 'whatsapp') {
    const token = await ask('New WhatsApp system-user token (hidden): ');
    const template = await ask('Approved template name, lowercase with underscores (Enter to keep current): ', { hidden: false });
    if (template && !/^[a-z0-9_]{1,512}$/.test(template)) throw new Error('Template names may only contain lowercase letters, digits and underscores.');
    console.log('Checking the new token against Meta...');
    const ok = await checkWhatsApp(token, readEnvValue(text, 'META_WHATSAPP_PHONE_NUMBER_ID'), readEnvValue(text, 'META_WHATSAPP_BUSINESS_ACCOUNT_ID'), template);
    if (!ok) throw new Error('Meta rejected the token or template. Nothing was changed.');
    console.log('  Meta accepted the new token');
    updates.META_WHATSAPP_TOKEN = token;
    if (template) updates.META_WHATSAPP_TEMPLATE_NAME = template;
  }

  let productionOnly = false;
  if (target === 'capi') {
    const pixelId = readEnvValue(text, 'NEXT_PUBLIC_META_PIXEL_ID');
    if (!pixelId) throw new Error('NEXT_PUBLIC_META_PIXEL_ID is missing from .env.');
    const token = await ask('Meta Conversions API access token (hidden): ');
    if (!token) throw new Error('No token entered.');
    console.log('Checking the token against your Meta dataset...');
    if (!(await checkCapiToken(pixelId, token))) throw new Error('Meta rejected the token for this dataset. Nothing was changed.');
    updates.META_ACCESS_TOKEN = token;
    // Production only: a local copy would let development traffic reach the real dataset.
    productionOnly = true;
  }

  if (dryRun) { console.log(`Dry run: would update ${Object.keys(updates).join(', ')}. Nothing written.`); return; }

  if (!productionOnly) {
    for (const [key, value] of Object.entries(updates)) text = setEnvValue(text, key, value);
    writeFileSync(envFile, text);
    console.log(`Updated ${Object.keys(updates).join(', ')} in ${envFile}`);
  } else {
    console.log('Not stored in .env (production only).');
  }

  let pushed = true;
  for (const [key, value] of Object.entries(updates)) pushed = pushToVercel(key, value) && pushed;
  if (!pushed) throw new Error('Not all values reached Vercel. Fix the error above and run this again.');

  if (noDeploy) { console.log('Skipped deploy (--no-deploy). Run `vercel deploy --prod` when all rotations are done.'); return; }
  console.log('Deploying to production so the new values take effect...');
  const deploy = vercel(['deploy', '--prod', '--yes']);
  console.log(deploy.status === 0 ? '  deployed. Production now uses the new values.' : '  deploy FAILED; run `vercel deploy --prod` and check the output.');
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) main().catch((error) => { console.error(`\nStopped: ${error.message}`); process.exitCode = 1; });
