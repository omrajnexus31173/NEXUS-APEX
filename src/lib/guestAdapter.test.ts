import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGuestSupabaseAdapter } from './guestAdapter';
import { GUEST_DB_KEY, createDemoData } from './guestDemo';
function memoryStorage() {
 const values = new Map<string, string>();
 return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
}
afterEach(() => vi.unstubAllGlobals());
describe('guest Supabase-compatible data adapter', () => {
 it('reads seeded demo rows and supports filtered module queries locally', async () => {
  const storage = memoryStorage(); storage.setItem(GUEST_DB_KEY, JSON.stringify(createDemoData())); vi.stubGlobal('localStorage', storage);
  const { data, error } = await createGuestSupabaseAdapter().from('transactions').select('*').eq('kind', 'expense').order('amount', { ascending: false });
  const rows = data as Record<string, unknown>[]; expect(error).toBeNull(); expect(rows).toHaveLength(3); expect(rows[0].amount).toBe(1850);
 });
 it('creates, edits, and removes rows without a network client', async () => {
  const storage = memoryStorage(); storage.setItem(GUEST_DB_KEY, JSON.stringify(createDemoData())); vi.stubGlobal('localStorage', storage); const db = createGuestSupabaseAdapter();
  const created = await db.from('automation_rules').insert({ name: 'Demo rule', enabled: true }).select().single(); const saved = created.data as Record<string, unknown>; expect(saved.name).toBe('Demo rule');
  await db.from('automation_rules').update({ enabled: false }).eq('id', saved.id); const edited = await db.from('automation_rules').select('*').eq('id', saved.id).single(); expect((edited.data as Record<string, unknown>).enabled).toBe(false);
  await db.from('automation_rules').delete().eq('id', saved.id); expect((await db.from('automation_rules').select('*').eq('id', saved.id)).data).toEqual([]);
 });
 it('upserts on the requested conflict key and persists through reloads', async () => {
  const storage = memoryStorage(); storage.setItem(GUEST_DB_KEY, JSON.stringify(createDemoData())); vi.stubGlobal('localStorage', storage); const db = createGuestSupabaseAdapter();
  await db.from('challenge_checkins').upsert({ challenge_id: 'demo-challenge-1', checked_on: '2026-12-08', progress: 1 }, { onConflict: 'challenge_id,checked_on' });
  await db.from('challenge_checkins').upsert({ challenge_id: 'demo-challenge-1', checked_on: '2026-12-08', progress: 2 }, { onConflict: 'challenge_id,checked_on' });
  const result = await db.from('challenge_checkins').select('*').eq('checked_on', '2026-12-08'); const rows = result.data as Record<string, unknown>[];
  expect(rows).toHaveLength(1); expect(rows[0].progress).toBe(2); expect(JSON.parse(storage.getItem(GUEST_DB_KEY)!).challenge_checkins).toHaveLength(3);
 });
});
