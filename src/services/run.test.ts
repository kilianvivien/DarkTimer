import { expect, it, vi } from 'vitest';
import { createBackup, restoreBackup } from './backup';
import { matchesDeveloper } from './chemTypes';
import { applyDeveloperCompensation } from '../lib/utils';
import { normalizeRecipe, type Session } from './recipe';
import { phaseClock, nextAgitation } from './timerClock';
import {
  clearAllData, commitRun, deleteStoredChem, getStoredActiveTimerSession,
  getStoredChems, getStoredSessions, saveStoredActiveTimerSession, saveStoredChem,
} from './storage';

const recipe = normalizeRecipe({ developer: ' ID-11 ', phases: [{ name: 'Developer', duration: 600 }] });
const timerPhases = applyDeveloperCompensation(recipe.phases, 10);
const chem = {
  name: 'id-11', type: 'developer', processMode: 'bw', mixDate: 100, expirationDate: null,
  rollCount: 1, maxRolls: 10, notes: '',
} as const;
async function setup() {
  const first = await saveStoredChem(chem);
  const second = await saveStoredChem(chem);
  const run = { timerPhases, compensationAddedSeconds: 60, batch: { id: second.id, label: 'Second' }, outcomes: [] };
  const session: Session = { id: 'test-run', recipe, run, startTime: 1000, endTime: 701000, status: 'completed', phasesCompleted: 1 };
  const active = {
    ...run, runId: session.id, recipe, currentPhaseIndex: 0, timeLeft: 630, isActive: false,
    countdownRemaining: null, countdownEndsAt: null, phaseStartedAt: null, startedAt: 1000,
    agitationOverride: null, updatedAt: 31000,
  };
  await saveStoredActiveTimerSession(active);
  return { first, second, session, active };
}

it('rolls back a failing history write, then serializes duplicate completions and restores a v2 backup', async () => {
  const { session, active, first, second } = await setup();
  const fail = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(() => {
    throw new Error('injected failure');
  });
  await expect(commitRun(session, true)).rejects.toThrow('injected failure');
  fail.mockRestore();
  expect(await getStoredSessions()).toHaveLength(0);
  expect(await getStoredActiveTimerSession()).toMatchObject(active);
  expect((await getStoredChems()).map(c => c.rollCount)).toEqual([1, 1]);
  await Promise.all([commitRun(session, true), commitRun(session, true)]);
  expect(await getStoredActiveTimerSession()).toBeNull();
  await expect(saveStoredActiveTimerSession(active)).rejects.toThrow(/ended/);
  const backup = await createBackup();
  expect(backup.formatVersion).toBe(2);
  await clearAllData();
  await restoreBackup(JSON.stringify(backup));
  const history = await getStoredSessions();
  expect(history).toHaveLength(1);
  expect(history[0].recipe.phases[0].duration).toBe(600);
  expect(history[0].run?.timerPhases[0].duration).toBe(660);
  expect(history[0].run?.batch?.id).toBe(second.id);
  const batches = await getStoredChems();
  expect(batches.find(c => c.id === first.id)?.rollCount).toBe(1);
  expect(batches.find(c => c.id === second.id)?.rollCount).toBe(2);
});

it('preserves another run and never falls back to a different batch', async () => {
  const { session, active, second } = await setup();
  await expect(saveStoredActiveTimerSession({ ...active, runId: 'other' })).rejects.toThrow(/another/i);
  await deleteStoredChem(second.id);
  const saved = await commitRun({ ...session, id: 'other' }, true);
  expect(saved.run?.trackingWarning).toMatch(/missing/);
  expect(await getStoredActiveTimerSession()).toMatchObject(active);
  expect((await getStoredChems())[0].rollCount).toBe(1);
});

it('requires compatible chemistry, completed status, tracking and explicit skipped developer approval', async () => {
  const { session, second } = await setup();
  expect(matchesDeveloper(second, recipe)).toBe(true);
  expect(matchesDeveloper({ ...second, processMode: 'color' }, recipe)).toBe(false);
  await commitRun({ ...session, id: 'partial', status: 'partial' }, true);
  await commitRun({ ...session, id: 'aborted', status: 'aborted' }, true);
  await commitRun({ ...session, id: 'off' }, false);
  session.run!.outcomes.push({ action: 'skipped', index: 0, elapsed: 9 });
  await commitRun({ ...session, id: 'skip' }, true);
  expect((await getStoredChems()).map(c => c.rollCount)).toEqual([1, 1]);
  await commitRun(session, true, true);
  expect((await getStoredChems()).find(c => c.id === second.id)?.rollCount).toBe(2);
});

it('reads v1 history without inventing run details', async () => {
  await restoreBackup(JSON.stringify({ app: 'darktimer', formatVersion: 1, sessions: [{ id: 'legacy', recipe }] }));
  expect((await getStoredSessions())[0].run).toBeUndefined();
});

it('distinguishes delayed ticks from interrupted boundaries', () => {
  expect(phaseClock(1000, 60, 31500, false).left).toBe(30);
  expect(phaseClock(1000, 60, 61100, false).transition).toBe('advance');
  expect(phaseClock(1000, 60, 61100, true).transition).toBe('review');
  expect(phaseClock(1000, 60, 68000, false).transition).toBe('review');
  expect(nextAgitation(60, 40, 30)).toBe(10);
  expect(nextAgitation(60, 30, 30)).toBeNull();
});
