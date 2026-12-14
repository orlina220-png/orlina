import { it, expect, vi } from 'vitest';
import { runWhatsAppJobs } from '@/lib/whatsapp-delivery';
const db = vi.hoisted(() => ({ $queryRaw: vi.fn(), $executeRaw: vi.fn(), siteSetting: { findUnique: vi.fn() },
  whatsAppMessage: { updateMany: vi.fn(), findMany: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({ prisma: db }));

it('uses one read when idle and handles housekeeping without loading settings or dispatching', async () => {
  db.$queryRaw.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ interrupted: true, retention: true }]);
  expect(await runWhatsAppJobs()).toEqual(new Set());
  expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  expect(db.$executeRaw).not.toHaveBeenCalled();
  expect(db.whatsAppMessage.updateMany).not.toHaveBeenCalled();
  await runWhatsAppJobs();
  expect(db.siteSetting.findUnique).not.toHaveBeenCalled();
  expect(db.whatsAppMessage.findMany).not.toHaveBeenCalled();
  expect(db.$executeRaw).toHaveBeenCalledTimes(1);
  expect(db.whatsAppMessage.updateMany).toHaveBeenCalledTimes(1);
});
