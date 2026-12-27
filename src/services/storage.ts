import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  normalizeActiveTimerSession,
  normalizeRun,
  normalizeRecipe,
  type ActiveTimerSession,
  type DevRecipe,
  type Session,
  type SessionOutcome,
  type SessionStatus,
} from './recipe';
import type { Preset } from './presetTypes';
import type { DevResponse } from './aiShared';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type AIProvider,
  type UserSettings,
} from './userSettings';
import { matchesDeveloper } from './chemTypes';
import type { StoredChem, ChemType, ChemProcessMode } from './chemTypes';

const DB_NAME = 'darktimer-db';
const DB_VERSION = 5;
const SETTINGS_KEY = 'user';
const ENCRYPTED_API_VAULT_KEY = 'apiKeys';
const ACTIVE_TIMER_SESSION_KEY = 'active';

const LEGACY_SETTINGS_KEY = 'darktimer_settings';
const LEGACY_PRESETS_KEY = 'darktimer_presets';
const LEGACY_GEMINI_KEY = 'darktimer_gemini_key';
const LEGACY_MISTRAL_KEY = 'darktimer_mistral_key';

type StorageTopic = 'settings' | 'presets' | 'sessions' | 'chems' | 'activeTimer';

interface SettingsRecord {
  key: typeof SETTINGS_KEY;
  value: UserSettings;
}

interface ApiKeyRecord {
  provider: AIProvider;
  key: string;
}

interface ActiveTimerSessionRecord {
  key: typeof ACTIVE_TIMER_SESSION_KEY;
  value: ActiveTimerSession;
}

interface AiRecipeCacheRecord {
  key: string;
  response: DevResponse;
  updatedAt: number;
}

export interface EncryptedApiKeyVaultRecord {
  version: number;
  kdf: 'PBKDF2-SHA-256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

interface DarkTimerDB extends DBSchema {
  presets: {
    key: string;
    value: Preset;
    indexes: {
      film: string;
      developer: string;
      createdAt: number;
    };
  };
  settings: {
    key: string;
    value: SettingsRecord;
  };
  sessions: {
    key: string;
    value: Session;
    indexes: {
      startTime: number;
      film: string;
    };
  };
  apiKeys: {
    key: string;
    value: ApiKeyRecord;
  };
  secureVault: {
    key: string;
    value: EncryptedApiKeyVaultRecord;
  };
  chems: {
    key: string;
    value: StoredChem;
    indexes: {
      type: ChemType;
      processMode: ChemProcessMode;
      createdAt: number;
    };
  };
  activeTimer: {
    key: string;
    value: ActiveTimerSessionRecord;
  };
  aiRecipeCache: {
    key: string;
    value: AiRecipeCacheRecord;
    indexes: {
      updatedAt: number;
    };
  };
}

const listeners: Record<StorageTopic, Set<() => void>> = {
  settings: new Set(),
  presets: new Set(),
  sessions: new Set(),
  chems: new Set(),
  activeTimer: new Set(),
};

let dbPromise: Promise<IDBPDatabase<DarkTimerDB>> | null = null;
let initPromise: Promise<void> | null = null;

function getDb(): Promise<IDBPDatabase<DarkTimerDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DarkTimerDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains('presets')) {
          const presets = db.createObjectStore('presets', { keyPath: 'id' });
          presets.createIndex('film', 'film');
          presets.createIndex('developer', 'developer');
          presets.createIndex('createdAt', 'createdAt');
        }

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('sessions')) {
          const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
          sessions.createIndex('startTime', 'startTime');
          sessions.createIndex('film', 'recipe.film');
        } else if (oldVersion < 3) {
          const sessions = transaction.objectStore('sessions');
          if (sessions.indexNames.contains('film')) {
            sessions.deleteIndex('film');
          }
          sessions.createIndex('film', 'recipe.film');
        }

        if (!db.objectStoreNames.contains('apiKeys')) {
          db.createObjectStore('apiKeys', { keyPath: 'provider' });
        }

        if (!db.objectStoreNames.contains('secureVault')) {
          db.createObjectStore('secureVault');
        }

        if (!db.objectStoreNames.contains('chems')) {
          const chems = db.createObjectStore('chems', { keyPath: 'id' });
          chems.createIndex('type', 'type');
          chems.createIndex('processMode', 'processMode');
          chems.createIndex('createdAt', 'createdAt');
        }

        if (!db.objectStoreNames.contains('activeTimer')) {
          db.createObjectStore('activeTimer', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('aiRecipeCache')) {
          const cache = db.createObjectStore('aiRecipeCache', { keyPath: 'key' });
          cache.createIndex('updatedAt', 'updatedAt');
        }
      },
    });
  }

  return dbPromise;
}

function emit(topic: StorageTopic): void {
  listeners[topic].forEach((listener) => listener());
}

export function subscribeToStorage(topic: StorageTopic, listener: () => void): () => void {
  listeners[topic].add(listener);

  return () => {
    listeners[topic].delete(listener);
  };
}

function normalizePreset(preset: unknown): Preset {
  const recipe = normalizeRecipe(preset);
  const raw = typeof preset === 'object' && preset !== null ? preset : {};
  const rawId = 'id' in raw ? raw.id : undefined;
  const rawCreatedAt = 'createdAt' in raw ? raw.createdAt : undefined;

  return {
    ...recipe,
    id: typeof rawId === 'string' && rawId.trim() ? rawId : crypto.randomUUID(),
    createdAt:
      typeof rawCreatedAt === 'number' && Number.isFinite(rawCreatedAt)
        ? rawCreatedAt
        : Date.now(),
  };
}

function normalizeSessionStatus(value: unknown): SessionStatus {
  if (value === 'completed' || value === 'partial' || value === 'aborted') {
    return value;
  }

  return 'aborted';
}

function normalizeSessionOutcome(value: unknown): SessionOutcome | undefined {
  return value === 'thin' || value === 'good' || value === 'dense' ? value : undefined;
}

function normalizeSession(session: unknown): Session {
  const raw = typeof session === 'object' && session !== null ? session : {};
  const rawId = 'id' in raw ? raw.id : undefined;
  const rawRecipe = 'recipe' in raw ? raw.recipe : undefined;
  const rawStartTime = 'startTime' in raw ? raw.startTime : undefined;
  const rawEndTime = 'endTime' in raw ? raw.endTime : undefined;
  const rawStatus = 'status' in raw ? raw.status : undefined;
  const rawPhasesCompleted = 'phasesCompleted' in raw ? raw.phasesCompleted : undefined;
  const outcome = normalizeSessionOutcome('outcome' in raw ? raw.outcome : undefined);
  const rawLogNotes = 'logNotes' in raw ? raw.logNotes : undefined;
  const logNotes = typeof rawLogNotes === 'string' ? rawLogNotes.trim() : '';
  const startTime =
    typeof rawStartTime === 'number' && Number.isFinite(rawStartTime) ? rawStartTime : Date.now();
  const endTime =
    typeof rawEndTime === 'number' && Number.isFinite(rawEndTime) ? rawEndTime : startTime;

  return {
    id: typeof rawId === 'string' && rawId.trim() ? rawId : crypto.randomUUID(),
    ...('run' in raw ? { run: normalizeRun(raw.run) } : {}),
    recipe: normalizeRecipe(rawRecipe),
    startTime,
    endTime,
    status: normalizeSessionStatus(rawStatus),
    phasesCompleted:
      typeof rawPhasesCompleted === 'number' && Number.isFinite(rawPhasesCompleted)
        ? Math.max(0, Math.round(rawPhasesCompleted))
        : 0,
    ...(outcome ? { outcome } : {}),
    ...(logNotes ? { logNotes } : {}),
  };
}

async function migrateLegacyStorage(): Promise<void> {
  if (typeof localStorage === 'undefined') {
    return;
  }

  const legacySettings = localStorage.getItem(LEGACY_SETTINGS_KEY);
  const legacyPresets = localStorage.getItem(LEGACY_PRESETS_KEY);

  if (!legacySettings && !legacyPresets) {
    return;
  }

  try {
    const db = await getDb();
    const tx = db.transaction(['settings', 'presets'], 'readwrite');

    if (legacySettings) {
      tx.objectStore('settings').put({
        key: SETTINGS_KEY,
        value: normalizeSettings(JSON.parse(legacySettings)),
      });
    }

    if (legacyPresets) {
      const parsed = JSON.parse(legacyPresets);
      if (Array.isArray(parsed)) {
        for (const preset of parsed) {
          tx.objectStore('presets').put(normalizePreset(preset));
        }
      }
    }

    await tx.done;

    localStorage.removeItem(LEGACY_SETTINGS_KEY);
    localStorage.removeItem(LEGACY_PRESETS_KEY);
  } catch (error) {
    console.error('Failed to migrate legacy DarkTimer storage:', error);
  }
}

export function initStorage(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await getDb();
      await migrateLegacyStorage();
    })();
  }

  return initPromise;
}

export async function getStoredSettings(): Promise<UserSettings> {
  await initStorage();
  const db = await getDb();
  const record = await db.get('settings', SETTINGS_KEY);

  return record ? normalizeSettings(record.value) : DEFAULT_SETTINGS;
}

export async function saveStoredSettings(settings: UserSettings): Promise<UserSettings> {
  const normalized = normalizeSettings(settings);
  await initStorage();
  const db = await getDb();
  await db.put('settings', { key: SETTINGS_KEY, value: normalized });
  emit('settings');

  return normalized;
}

export async function getLegacyStoredApiKey(provider: AIProvider): Promise<string> {
  await initStorage();
  const db = await getDb();
  const record = await db.get('apiKeys', provider);
  const legacyKey = record?.key ?? '';

  if (legacyKey) {
    return legacyKey;
  }

  if (typeof localStorage === 'undefined') {
    return '';
  }

  const storageKey = provider === 'gemini' ? LEGACY_GEMINI_KEY : LEGACY_MISTRAL_KEY;
  return localStorage.getItem(storageKey) ?? '';
}

export async function getLegacyStoredApiKeys(): Promise<Record<AIProvider, string>> {
  const [gemini, mistral] = await Promise.all([
    getLegacyStoredApiKey('gemini'),
    getLegacyStoredApiKey('mistral'),
  ]);

  return { gemini, mistral };
}

export async function clearLegacyStoredApiKeys(): Promise<void> {
  await initStorage();
  const db = await getDb();

  await Promise.all([
    db.delete('apiKeys', 'gemini'),
    db.delete('apiKeys', 'mistral'),
  ]);

  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_GEMINI_KEY);
    localStorage.removeItem(LEGACY_MISTRAL_KEY);
  }
}

export async function getStoredEncryptedApiKeyVault(): Promise<EncryptedApiKeyVaultRecord | null> {
  await initStorage();
  const db = await getDb();
  const record = await db.get('secureVault', ENCRYPTED_API_VAULT_KEY);
  return record ?? null;
}

export async function saveStoredEncryptedApiKeyVault(
  record: EncryptedApiKeyVaultRecord,
): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.put('secureVault', record, ENCRYPTED_API_VAULT_KEY);
}

export async function clearStoredEncryptedApiKeyVault(): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.delete('secureVault', ENCRYPTED_API_VAULT_KEY);
}

export async function getStoredPresets(): Promise<Preset[]> {
  await initStorage();
  const db = await getDb();
  const presets = await db.getAll('presets');

  return presets
    .map((preset) => normalizePreset(preset))
    .sort((left, right) => right.createdAt - left.createdAt);
}

export async function saveStoredPreset(recipe: DevRecipe): Promise<Preset> {
  const preset: Preset = {
    ...normalizeRecipe(recipe),
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };

  await initStorage();
  const db = await getDb();
  await db.put('presets', preset);
  emit('presets');

  return preset;
}

export async function updateStoredPreset(id: string, recipe: DevRecipe): Promise<Preset> {
  await initStorage();
  const db = await getDb();
  const existing = await db.get('presets', id);
  const normalizedRecipe = normalizeRecipe(recipe);
  const preset: Preset = {
    ...normalizedRecipe,
    id,
    createdAt:
      typeof existing?.createdAt === 'number' && Number.isFinite(existing.createdAt)
        ? existing.createdAt
        : Date.now(),
  };

  await db.put('presets', preset);
  emit('presets');

  return preset;
}

export async function deleteStoredPreset(id: string): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.delete('presets', id);
  emit('presets');
}

export async function getStoredSessions(): Promise<Session[]> {
  await initStorage();
  const db = await getDb();
  const sessions = await db.getAll('sessions');

  return sessions
    .map((session) => normalizeSession(session))
    .sort((left, right) => right.startTime - left.startTime);
}

export async function saveStoredSession(session: Session): Promise<Session> {
  const normalized = normalizeSession(session);
  await initStorage();
  const db = await getDb();
  await db.put('sessions', normalized);
  emit('sessions');

  return normalized;
}

export async function updateStoredSessionLog(
  id: string,
  log: { outcome?: SessionOutcome; logNotes?: string },
): Promise<Session> {
  await initStorage();
  const db = await getDb();
  const tx = db.transaction('sessions', 'readwrite');
  const existing = await tx.store.get(id);

  if (!existing) {
    throw new Error('Session not found.');
  }

  // Only the fields present in the patch change, so saving one never clears the other.
  const updated = normalizeSession({ ...existing, ...log });
  await tx.store.put(updated);
  await tx.done;
  emit('sessions');

  return updated;
}

export async function clearStoredSessions(): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.clear('sessions');
  emit('sessions');
}

// Pre-upgrade timers lack an ID. Both tabs must derive the same identity.
function activeId(value: ActiveTimerSession) {
  return value.runId ?? 'legacy-' + (value.startedAt ?? value.updatedAt);
}

export async function commitRun(session: Session, track: boolean, skippedConfirmed = false): Promise<Session> {
  const saved = normalizeSession(session);
  await initStorage();
  const db = await getDb();
  const tx = db.transaction(['activeTimer', 'sessions', 'chems'], 'readwrite');
  const history = tx.objectStore('sessions');
  const active = tx.objectStore('activeTimer');
  const chems = tx.objectStore('chems');
  let counted = false;
  let cleared = false;
  try {
    const existing = await history.get(saved.id);
    if (existing) {
      await tx.done;
      return existing;
    }
    const run = saved.run;
    if (track && saved.status === 'completed' && run?.batch) {
      const skipped = run.outcomes.some(event => event.action === 'skipped' &&
        run.timerPhases[event.index]?.name.toLowerCase() === 'developer');
      const chem = await chems.get(run.batch.id);
      if (!chem || !matchesDeveloper(chem, saved.recipe)) {
        run.trackingWarning = 'Selected batch missing or changed. Roll count unchanged.';
      } else if (skipped && !skippedConfirmed) {
        run.trackingWarning = 'Developer skipped. Roll count unchanged.';
      } else {
        await chems.put({ ...chem, rollCount: chem.rollCount + 1 });
        counted = true;
      }
    }
    await history.add(saved);
    const current = await active.get(ACTIVE_TIMER_SESSION_KEY);
    if (current && activeId(current.value) === saved.id) {
      await active.delete(ACTIVE_TIMER_SESSION_KEY);
      cleared = true;
    }
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch { /* already aborted */ }
    await tx.done.catch(() => {});
    throw error;
  }
  emit('sessions');
  if (counted) emit('chems');
  if (cleared) emit('activeTimer');
  return saved;
}

export async function getStoredActiveTimerSession(): Promise<ActiveTimerSession | null> {
  await initStorage();
  const db = await getDb();
  const record = await db.get('activeTimer', ACTIVE_TIMER_SESSION_KEY);
  return record ? normalizeActiveTimerSession({ ...record.value, runId: activeId(record.value) }) : null;
}

export async function saveStoredActiveTimerSession(
  session: ActiveTimerSession,
): Promise<ActiveTimerSession> {
  const normalized = normalizeActiveTimerSession(session);

  if (!normalized) {
    throw new Error('Active timer session is invalid.');
  }

  await initStorage();
  const db = await getDb();
  const tx = db.transaction(['activeTimer', 'sessions'], 'readwrite');
  const active = tx.objectStore('activeTimer');
  const current = await active.get(ACTIVE_TIMER_SESSION_KEY);
  if (current && activeId(current.value) !== activeId(normalized)) {
    throw new Error('Another timer owns recovery.');
  }
  if (await tx.objectStore('sessions').getKey(activeId(normalized))) {
    throw new Error('This run has already ended.');
  }
  await active.put({ key: ACTIVE_TIMER_SESSION_KEY, value: normalized });
  await tx.done;
  emit('activeTimer');
  return normalized;
}

export async function clearStoredActiveTimerSession(runId?: string): Promise<void> {
  await initStorage();
  const db = await getDb();
  const tx = db.transaction('activeTimer', 'readwrite');
  const record = await tx.store.get(ACTIVE_TIMER_SESSION_KEY);
  if (runId && record && activeId(record.value) !== runId) return;
  await tx.store.delete(ACTIVE_TIMER_SESSION_KEY);
  await tx.done;
  emit('activeTimer');
}

function normalizeDevResponseCache(response: DevResponse): DevResponse {
  return {
    confidence: typeof response.confidence === 'string' ? response.confidence : '',
    options: Array.isArray(response.options)
      ? response.options.map((option) => normalizeRecipe(option))
      : [],
  };
}

export async function getCachedAiRecipe(key: string): Promise<(DevResponse & { cachedAt?: number }) | null> {
  await initStorage();
  const db = await getDb();
  const record = await db.get('aiRecipeCache', key);
  return record ? { ...normalizeDevResponseCache(record.response), cachedAt: record.updatedAt } : null;
}

export async function saveCachedAiRecipe(key: string, response: DevResponse): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.put('aiRecipeCache', {
    key,
    response: normalizeDevResponseCache(response),
    updatedAt: Date.now(),
  });
}

function normalizeChemType(value: unknown): ChemType {
  return value === 'fixer' ? 'fixer' : 'developer';
}

function normalizeChemProcessMode(value: unknown): ChemProcessMode {
  if (value === 'color' || value === 'neutral') return value;
  return 'bw';
}

function normalizeChem(raw: unknown): StoredChem {
  const r = typeof raw === 'object' && raw !== null ? raw : {};
  const getField = <T>(key: string, fallback: T): T =>
    (key in (r as Record<string, unknown>) ? (r as Record<string, unknown>)[key] : fallback) as T;

  const createdAt = getField<unknown>('createdAt', undefined);
  const mixDate = getField<unknown>('mixDate', undefined);
  const expirationDate = getField<unknown>('expirationDate', null);
  const rollCount = getField<unknown>('rollCount', 0);
  const maxRolls = getField<unknown>('maxRolls', null);

  return {
    id: typeof getField('id', '') === 'string' && (getField('id', '') as string).trim()
      ? (getField('id', '') as string)
      : crypto.randomUUID(),
    name: typeof getField('name', '') === 'string' ? (getField('name', '') as string) : '',
    type: normalizeChemType(getField('type', 'developer')),
    processMode: normalizeChemProcessMode(getField('processMode', 'bw')),
    mixDate: typeof mixDate === 'number' && Number.isFinite(mixDate) ? mixDate : Date.now(),
    expirationDate:
      typeof expirationDate === 'number' && Number.isFinite(expirationDate) ? expirationDate : null,
    rollCount: typeof rollCount === 'number' && Number.isFinite(rollCount) ? Math.max(0, Math.round(rollCount)) : 0,
    maxRolls: typeof maxRolls === 'number' && Number.isFinite(maxRolls) ? Math.max(1, Math.round(maxRolls)) : null,
    notes: typeof getField('notes', '') === 'string' ? (getField('notes', '') as string) : '',
    createdAt:
      typeof createdAt === 'number' && Number.isFinite(createdAt) ? createdAt : Date.now(),
  };
}

export async function getStoredChems(): Promise<StoredChem[]> {
  await initStorage();
  const db = await getDb();
  const chems = await db.getAll('chems');
  return chems
    .map((c) => normalizeChem(c))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveStoredChem(
  data: Omit<StoredChem, 'id' | 'createdAt'>,
): Promise<StoredChem> {
  const chem: StoredChem = normalizeChem({ ...data, id: crypto.randomUUID(), createdAt: Date.now() });
  await initStorage();
  const db = await getDb();
  await db.put('chems', chem);
  emit('chems');
  return chem;
}

export async function updateStoredChem(
  id: string,
  patch: Partial<Omit<StoredChem, 'id' | 'createdAt'>>,
): Promise<StoredChem> {
  await initStorage();
  const db = await getDb();
  const existing = await db.get('chems', id);
  const updated = normalizeChem({ ...existing, ...patch, id, createdAt: existing?.createdAt ?? Date.now() });
  await db.put('chems', updated);
  emit('chems');
  return updated;
}

export async function deleteStoredChem(id: string): Promise<void> {
  await initStorage();
  const db = await getDb();
  await db.delete('chems', id);
  emit('chems');
}

export async function incrementChemRollCount(id: string): Promise<StoredChem> {
  await initStorage();
  const db = await getDb();
  const existing = await db.get('chems', id);
  const updated = normalizeChem({
    ...existing,
    id,
    createdAt: existing?.createdAt ?? Date.now(),
    rollCount: ((existing?.rollCount ?? 0) as number) + 1,
  });
  await db.put('chems', updated);
  emit('chems');
  return updated;
}

export interface StoredDataSnapshot {
  settings: UserSettings;
  presets: Preset[];
  sessions: Session[];
  chems: StoredChem[];
}

export interface StoredDataImport {
  settings?: unknown;
  presets: unknown[];
  sessions: unknown[];
  chems: unknown[];
}

export interface StoredDataImportResult {
  presets: number;
  sessions: number;
  chems: number;
  settingsRestored: boolean;
}

// API keys and the encrypted vault are deliberately left out of snapshots.
export async function exportStoredData(): Promise<StoredDataSnapshot> {
  const [settings, presets, sessions, chems] = await Promise.all([
    getStoredSettings(),
    getStoredPresets(),
    getStoredSessions(),
    getStoredChems(),
  ]);

  return { settings, presets, sessions, chems };
}

// Merges into existing data: records sharing an id are overwritten, the rest are kept.
export async function importStoredData(data: StoredDataImport): Promise<StoredDataImportResult> {
  await initStorage();
  const db = await getDb();
  const currentSettings = await getStoredSettings();
  const tx = db.transaction(['settings', 'presets', 'sessions', 'chems'], 'readwrite');

  for (const preset of data.presets) {
    tx.objectStore('presets').put(normalizePreset(preset));
  }

  for (const session of data.sessions) {
    tx.objectStore('sessions').put(normalizeSession(session));
  }

  for (const chem of data.chems) {
    tx.objectStore('chems').put(normalizeChem(chem));
  }

  const settingsRestored = typeof data.settings === 'object' && data.settings !== null;

  if (settingsRestored) {
    tx.objectStore('settings').put({
      key: SETTINGS_KEY,
      value: {
        ...normalizeSettings(data.settings),
        // Key storage depends on the vault on this device, which backups never carry.
        apiKeyPersistenceMode: currentSettings.apiKeyPersistenceMode,
      },
    });
  }

  await tx.done;

  emit('presets');
  emit('sessions');
  emit('chems');
  if (settingsRestored) {
    emit('settings');
  }

  return {
    presets: data.presets.length,
    sessions: data.sessions.length,
    chems: data.chems.length,
    settingsRestored,
  };
}

export async function clearAllData(): Promise<void> {
  await initStorage();
  const db = await getDb();
  await Promise.all([
    db.clear('presets'),
    db.clear('sessions'),
    db.clear('chems'),
    db.clear('settings'),
    db.clear('secureVault'),
    db.clear('apiKeys'),
    db.clear('activeTimer'),
    db.clear('aiRecipeCache'),
  ]);
  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }
  emit('presets');
  emit('sessions');
  emit('chems');
  emit('settings');
  emit('activeTimer');
}

export async function __resetStorageForTests(): Promise<void> {
  listeners.settings.clear();
  listeners.presets.clear();
  listeners.sessions.clear();
  listeners.chems.clear();
  listeners.activeTimer.clear();

  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.close();
  }

  dbPromise = null;
  initPromise = null;

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
  });
}
