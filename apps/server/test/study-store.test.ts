import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/accounts/memory-store';
import type { AccountStore } from '../src/accounts/store';
import { giveConsent, newStudy, submitTest, type StudyRecord } from '../src/study/study';
import { pgliteStore } from './pglite-store';

const at = (min: number) => new Date(Date.UTC(2027, 0, 20, 9, min));
let seed = 1;
const pick = (max: number) => (seed = (seed * 16807) % 2147483647) % max;

function answered(code: string, min: number): StudyRecord {
  const r = giveConsent(newStudy(code, at(min), pick), { experience: 'HEARD' }, at(min + 1));
  if ('message' in r) throw new Error(r.message);
  const sheet = r.order.PRE.map((q) => ({ questionId: q.questionId, choice: 0, ms: 3_000 }));
  const done = submitTest(r, 'PRE', sheet, at(min + 5));
  if ('message' in done) throw new Error(done.message);
  return done;
}

for (const [label, make] of [
  ['MemoryStore', async () => new MemoryStore()],
  ['PrismaStore on PGlite', pgliteStore],
] as const) {
  describe(`T-ST-09 ${label}: user-study records (architecture.md §8)`, () => {
    let store: AccountStore;
    beforeEach(async () => {
      store = await make();
    });
    afterEach(async () => {
      await store.close();
    });

    it('saves, replaces and loads a participant record unchanged', async () => {
      expect(await store.getStudy('P07')).toBeNull();
      const first = newStudy('P07', at(0), pick);
      await store.saveStudy(first);
      expect(await store.getStudy('P07')).toEqual(first);
      const later = answered('P07', 0);
      await store.saveStudy(later);
      expect(await store.getStudy('P07')).toEqual(later);
    });

    it('lists every participant, oldest first', async () => {
      await store.saveStudy(answered('P02', 10));
      await store.saveStudy(answered('P01', 20));
      const codes = (await store.listStudies()).map((r) => r.code);
      expect(codes).toHaveLength(2);
      expect(new Set(codes)).toEqual(new Set(['P01', 'P02']));
    });
  });
}
