import { RecipeDial } from './components/RecipeDial';
import React, { Suspense, lazy, startTransition, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ManualTimerForm, type ManualFormState } from './components/ManualTimerForm';
import { GithubIcon } from './components/GithubIcon';
import { SafelightIcon } from './components/SafelightIcon';
import { DevRecipe, type Session } from './services/recipe';
import { deletePreset, savePreset, updatePreset } from './services/presets';
import type { Preset } from './services/presets';
import {
  Sparkles,
  CircleQuestionMark,
  Library,
  Settings,
  Sliders,
  FlaskConical,
  Ellipsis,
  Share,
  Plus,
  ToggleRight,
  House,
  Menu,
  RotateCcw,
  Download,
  X,
  Check,
  CircleAlert,
  WifiOff,
} from 'lucide-react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { cn } from './lib/utils';
import { SETTLE, SLIDE, pageVariants, reveal } from './lib/motion';
import { PageHeader } from './components/PageHeader';
import { shareRecipe, takeSharedRecipe, type SharedRecipe } from './services/shareRecipe';
import { Sheet } from './components/Sheet';
import { RunDialog } from './components/RunDialog';
import { DEFAULT_SETTINGS, saveAiProvider, saveSettings } from './services/settings';
import {
  useStorageReady,
  useStoredActiveTimerSession,
  useStoredPresets,
  useStoredSessions,
  useStoredSettings,
  useStoredChems,
} from './hooks/useStoredData';
import { useApiKeySession } from './hooks/useApiKeySession';
import { requestPersistentStorage } from './services/backup';
import {
  clearStoredActiveTimerSession,
  clearStoredSessions,
  commitRun,
  updateStoredSessionLog,
  saveStoredChem,
  updateStoredChem,
  deleteStoredChem,
  incrementChemRollCount,
  clearAllData,
} from './services/storage';
import type { AIProvider, UserSettings } from './services/userSettings';
import {
  clearEncryptedApiKeys,
  dismissApiKeyMigrationNotice,
  saveEncryptedApiKeys,
  setSessionApiKeys,
  unlockEncryptedApiKeys,
} from './services/secretStorage';
import type { SettingsSaveRequest } from './components/SettingsMenu';
import type { StoredChem } from './services/chemTypes';
import {
  applyPwaUpdate,
  dismissPwaOfflineReady,
  dismissPwaUpdatePrompt,
  getPwaUpdateSnapshot,
  dismissPwaInstallPrompt,
  getInstallInstructions,
  requestPwaInstall,
  subscribeToPwaUpdates,
} from './services/pwa';
import type { ActiveTimerSession } from './services/recipe';

type View = 'manual' | 'ai' | 'library' | 'chems' | 'settings' | 'timer';
type ToastTone = 'success' | 'error';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

const loadFilmSearch = () => import('./components/FilmSearch');
const loadLibraryView = () => import('./components/LibraryView');
const loadChemsView = () => import('./components/ChemsView');
const loadSettingsMenu = () => import('./components/SettingsMenu');
const loadSessionView = () => import('./components/SessionView');

const FilmSearch = lazy(() => loadFilmSearch().then((module) => ({ default: module.FilmSearch })));
const LibraryView = lazy(() => loadLibraryView().then((module) => ({ default: module.LibraryView })));
const ChemsView = lazy(() => loadChemsView().then((module) => ({ default: module.ChemsView })));
const SettingsMenu = lazy(() => loadSettingsMenu().then((module) => ({ default: module.SettingsMenu })));
const SessionView = lazy(() => loadSessionView().then((module) => ({ default: module.SessionView })));

const NAV_ITEMS: { view: View; label: string; Icon: React.FC<{ size?: number; className?: string }> }[] = [
  { view: 'manual',   label: 'Manual',   Icon: Sliders },
  { view: 'ai',       label: 'Find',       Icon: Sparkles },
  { view: 'library',  label: 'Library',  Icon: Library },
  { view: 'chems',    label: 'Chems',    Icon: FlaskConical },
  { view: 'settings', label: 'Settings', Icon: Settings },
];
const SWIPEABLE_VIEWS: View[] = ['manual', 'ai', 'library', 'chems', 'settings'];

function getViewIndex(view: View): number {
  return SWIPEABLE_VIEWS.indexOf(view);
}

// Read once at load, before anything else can see or act on the address.
const LAUNCH = {
  shared: takeSharedRecipe(),
  repeat: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('action') === 'repeat',
};

function getInitialView(): View {
  if (typeof window === 'undefined') {
    return 'manual';
  }

  // App-shortcut launches (manifest `shortcuts`) land on /?view=<view>.
  const param = new URLSearchParams(window.location.search).get('view');
  return param && (SWIPEABLE_VIEWS as string[]).includes(param) ? (param as View) : 'manual';
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(target.closest('button, a, input, select, textarea, label, [role="button"]'));
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }

  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

const INSTALL_STEP_ICONS = {
  ellipsis: Ellipsis,
  share: Share,
  plus: Plus,
  toggle: ToggleRight,
  home: House,
  menu: Menu,
  download: Download,
} as const;

const HELP_TOPICS = [
  {
    title: 'Manual',
    body: 'Build a recipe from scratch: choose the process, film, developer, dilution, ISO, and temperature. Set the duration and agitation for each bath, then save it or start immediately.',
  },
  {
    title: 'Find',
    body: 'Enter your film and developer to look for a starting point. Find times checks the chart and cache locally. Only Ask Gemini or Ask Mistral sends a query online.',
  },
  {
    title: 'Run the Timer',
    body: 'Review the recipe and developer compensation before starting. The dial empties as the bath runs, and the marks around it show when to agitate. An interrupted session can be resumed.',
  },
  {
    title: 'Library',
    body: 'Recipes holds reusable presets saved from Manual or Find. History records completed and interrupted sessions so you can inspect what was run and quickly reuse a proven setup.',
  },
  {
    title: 'Chemistry',
    body: 'Track developer and fixer batches by mix date, expiry, and roll count. Capacity and age warnings help you decide when chemistry should be checked or replaced.',
  },
  {
    title: 'Settings',
    body: 'Set development defaults and display mode, manage local API keys, choose alerts and cues, configure chemistry tracking, and control saved history and app data.',
  },
];

export default function App() {
  const [recipe, setRecipe] = useState<DevRecipe | null>(null);
  const [draft, setDraft] = useState<Partial<ManualFormState>>();
  const [repeat, setRepeat] = useState<Session['run']>();
  const [editingPreset, setEditingPreset] = useState<Preset | null>(null);
  const [view, setView] = useState<View>(getInitialView);
  const [draftKey, setDraftKey] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [rollPrompt, setRollPrompt] = useState<{ label: string; answer: (count: boolean) => void } | null>(null);
  const [showIosSafelightAdvice, setShowIosSafelightAdvice] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [navDirection, setNavDirection] = useState(0);
  const appliedThemeRef = useRef<UserSettings['theme'] | null>(null);
  const storageReady = useStorageReady();
  const { data: settings, isLoading: settingsLoading } = useStoredSettings(DEFAULT_SETTINGS);
  const { data: presets, isLoading: presetsLoading } = useStoredPresets();
  const { data: sessions, isLoading: sessionsLoading } = useStoredSessions();
  const latest = sessions.reduce<Session | undefined>((last, session) =>
    session.status === 'completed' && session.run && (!last || session.endTime > last.endTime) ? session : last, undefined);
  const lastPhases = latest?.run?.timerPhases;
  const lastPhase = lastPhases?.find(phase => phase.name.toLowerCase() === 'developer') ?? lastPhases?.[0];
  const { data: chems } = useStoredChems();
  const { data: activeTimerSession, isLoading: activeTimerLoading } = useStoredActiveTimerSession();
  const {
    apiKeys,
    hasEncryptedApiKeys,
    isLocked: isApiKeyVaultLocked,
    isReady: apiKeysReady,
    migrationNotice,
  } = useApiKeySession();
  const pwaUpdate = useSyncExternalStore(
    subscribeToPwaUpdates,
    getPwaUpdateSnapshot,
    getPwaUpdateSnapshot,
  );
  const appReady =
    storageReady &&
    !settingsLoading &&
    !presetsLoading &&
    !sessionsLoading &&
    !activeTimerLoading &&
    apiKeysReady;
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [resumeSession, setResumeSession] = useState<ActiveTimerSession | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({
      id: Date.now(),
      message,
      tone,
    });
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 2600);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [toast]);

  useEffect(() => {
    if (!migrationNotice) {
      return;
    }

    notify(migrationNotice);
    dismissApiKeyMigrationNotice();
  }, [migrationNotice, notify]);

  useEffect(() => {
    if (!pwaUpdate.offlineReady) {
      return;
    }

    notify('DarkTimer is ready to work offline.');
    dismissPwaOfflineReady();
  }, [pwaUpdate.offlineReady, notify]);

  useEffect(() => {
    const root = document.documentElement;

    if (settings.theme === 'safelight') {
      root.dataset.theme = 'safelight';
    } else {
      delete root.dataset.theme;
    }

    // The first run applies the stored theme; only later flips crossfade.
    const previousTheme = appliedThemeRef.current;
    appliedThemeRef.current = settingsLoading ? null : settings.theme;
    if (settingsLoading || previousTheme === null || previousTheme === settings.theme) {
      return;
    }

    root.classList.add('theme-fade');
    const timeout = window.setTimeout(() => root.classList.remove('theme-fade'), 360);
    return () => {
      window.clearTimeout(timeout);
      root.classList.remove('theme-fade');
    };
  }, [settings.theme, settingsLoading]);

  // Fetch the other views once idle so the first visit to each has no loader.
  useEffect(() => {
    if (!appReady) {
      return;
    }

    const timeout = window.setTimeout(() => {
      void Promise.allSettled([
        loadLibraryView(),
        loadSessionView(),
        loadFilmSearch(),
        loadChemsView(),
        loadSettingsMenu(),
      ]);
    }, 1200);

    return () => window.clearTimeout(timeout);
  }, [appReady]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  useEffect(() => {
    if (!activeTimerSession || view === 'timer' || recipe) {
      return;
    }

    setResumeSession(activeTimerSession);
  }, [activeTimerSession, recipe, view]);

  const openSharedRecipe = (shared: SharedRecipe | 'invalid') => {
    if (shared === 'invalid') {
      notify('That recipe link is damaged. Ask for it again.', 'error');
      return;
    }
    setEditingPreset(null);
    setDraft(shared);
    setDraftKey((key) => key + 1);
    if (view !== 'timer') setView('manual');
    notify('Recipe opened. Check it before you start.');
  };

  // Links tapped while the app is already open only change the address.
  useEffect(() => {
    const handleHash = () => {
      const shared = takeSharedRecipe();
      if (shared) openSharedRecipe(shared);
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  });

  // An interrupted run always comes before anything the launch asked for.
  useEffect(() => {
    if (!appReady) return;
    if (LAUNCH.shared) {
      openSharedRecipe(LAUNCH.shared);
      LAUNCH.shared = null;
    }
    if (LAUNCH.repeat) {
      LAUNCH.repeat = false;
      window.history.replaceState(null, '', '/');
      if (activeTimerSession) return;
      if (latest) handleStartTimer(latest.recipe, latest.run);
      else notify('No completed run to repeat yet.');
    }
  }, [appReady]);

  const handleSharePreset = async (preset: Preset) => {
    try {
      if (await shareRecipe(preset) === 'copied') notify('Recipe copied. Paste it anywhere.');
    } catch {
      notify('This browser could not share the recipe.', 'error');
    }
  };

  const handleStartTimer = (newRecipe: DevRecipe, schedule?: Session['run']) => {
    setRepeat(schedule);
    setResumeSession(null);
    setEditingPreset(null);
    setRecipe(newRecipe);
    setNavDirection(1);
    startTransition(() => setView('timer'));
  };

  const reset = () => {
    setResumeSession(null);
    setEditingPreset(null);
    setRecipe(null);
    setNavDirection(-1);
    startTransition(() => setView('manual'));
  };

  const changeView = (nextView: View) => {
    if (view === 'timer' || view === nextView) {
      return;
    }

    const currentIndex = getViewIndex(view);
    const nextIndex = getViewIndex(nextView);
    setNavDirection(nextIndex > currentIndex ? 1 : -1);
    startTransition(() => setView(nextView));
  };

  const handlePanEnd = (_event: PointerEvent, info: { offset: { x: number; y: number }; velocity: { x: number } }) => {
    if (view === 'timer' || window.innerWidth >= 768) {
      return;
    }

    // A slanted scroll is still a scroll, not a page change.
    if (Math.abs(info.offset.x) < Math.abs(info.offset.y) * 1.5) {
      return;
    }

    if (Math.abs(info.offset.x) < 60 && Math.abs(info.velocity.x) < 500) {
      return;
    }

    const direction = info.offset.x < 0 ? 1 : -1;
    const currentIndex = getViewIndex(view);
    const nextIndex = currentIndex + direction;
    const nextView = SWIPEABLE_VIEWS[nextIndex];

    if (!nextView) {
      return;
    }

    changeView(nextView);
  };

  const handleSavePreset = async (nextRecipe: DevRecipe) => {
    await savePreset(nextRecipe);
    setEditingPreset(null);
    notify('Recipe saved to library.');
  };

  const handleUpdatePreset = async (id: string, nextRecipe: DevRecipe) => {
    await updatePreset(id, nextRecipe);
    setEditingPreset(null);
    notify('Preset updated.');
    if (view !== 'manual') {
      setNavDirection(-1);
      startTransition(() => setView('manual'));
    }
  };

  const handleDeletePreset = async (id: string) => {
    await deletePreset(id);
    if (editingPreset?.id === id) {
      setEditingPreset(null);
    }
    notify('Preset removed from library.');
  };

  const handleEditPreset = (preset: Preset) => {
    setEditingPreset(preset);
    const currentIndex = getViewIndex(view === 'timer' ? 'library' : view);
    const nextIndex = getViewIndex('manual');
    setNavDirection(nextIndex > currentIndex ? 1 : -1);
    startTransition(() => setView('manual'));
  };

  const handleSaveSettings = async ({
    settings: nextSettings,
    apiKeys: nextApiKeys,
    apiKeysChanged,
    passphrase,
  }: SettingsSaveRequest) => {
    const normalizedApiKeys = {
      gemini: nextApiKeys.gemini.trim(),
      mistral: nextApiKeys.mistral.trim(),
    };

    await saveSettings(nextSettings);

    if (nextSettings.apiKeyPersistenceMode === 'session') {
      await clearEncryptedApiKeys();
      await setSessionApiKeys(normalizedApiKeys);
    } else if (apiKeysChanged || !hasEncryptedApiKeys) {
      if (!passphrase && (normalizedApiKeys.gemini || normalizedApiKeys.mistral)) {
        throw new Error('Enter your passphrase to securely remember updated API keys.');
      }

      await saveEncryptedApiKeys(passphrase, normalizedApiKeys);
    }

    notify('API key settings saved.');
  };

  const handleUpdateSettings = async (nextSettings: UserSettings) => {
    await saveSettings(nextSettings);
  };

  const handleToggleSafelight = () => {
    const enablingSafelight = settings.theme !== 'safelight';
    const isPortrait = typeof window !== 'undefined'
      && window.matchMedia('(orientation: portrait)').matches;

    if (enablingSafelight && isIOSDevice() && isPortrait) {
      setShowIosSafelightAdvice(true);
    } else if (!enablingSafelight) {
      setShowIosSafelightAdvice(false);
    }

    void saveSettings({
      ...settings,
      theme: enablingSafelight ? 'safelight' : 'dark',
    });
  };

  const handleUnlockSavedKeys = async (passphrase: string) => {
    await unlockEncryptedApiKeys(passphrase);
    notify('Saved API keys unlocked for this session.');
  };

  const handleForgetSavedKeys = async (nextSettings: UserSettings) => {
    await Promise.all([
      saveSettings(nextSettings),
      clearEncryptedApiKeys(),
    ]);
    notify('Saved API keys were removed from this device.');
  };

  const handleProviderChange = async (provider: AIProvider) => {
    await saveAiProvider(provider);
  };

  // Asked in-app: a native confirm would flash a white box in the darkroom.
  const askToCountRoll = (label: string) => new Promise<boolean>((resolve) => {
    setRollPrompt({
      label,
      answer: (count) => {
        setRollPrompt(null);
        resolve(count);
      },
    });
  });

  const handleSaveSession = async (session: Session) => {
    const skipped = session.run?.outcomes.some(event => event.action === 'skipped' &&
      session.run?.timerPhases[event.index]?.name.toLowerCase() === 'developer');
    const confirmed = !!(skipped && session.status === 'completed' && settings.autoTrackChemRolls &&
      session.run?.batch && await askToCountRoll(session.run.batch.label));
    const saved = await commitRun(session, settings.autoTrackChemRolls, confirmed);
    void requestPersistentStorage();
    return saved;
  };

  const handleUpdateSessionLog = async (
    id: string,
    log: { outcome?: Session['outcome']; logNotes?: string },
  ) => {
    await updateStoredSessionLog(id, log);
  };

  const handleClearHistory = async () => {
    try {
      await clearStoredSessions();
      notify('Session history cleared.');
    } catch (error) {
      console.error('Failed to clear session history:', error);
      throw error;
    }
  };

  const handleClearAllData = async () => {
    await clearAllData();
  };

  const handleAddChem = async (data: Omit<StoredChem, 'id' | 'createdAt'>) => {
    await saveStoredChem(data);
    notify('Chemistry added.');
  };

  const handleUpdateChem = async (id: string, patch: Partial<Omit<StoredChem, 'id' | 'createdAt'>>) => {
    await updateStoredChem(id, patch);
  };

  const handleDeleteChem = async (id: string) => {
    await deleteStoredChem(id);
    notify('Chemistry removed.');
  };

  const handleIncrementChem = async (id: string) => {
    await incrementChemRollCount(id);
  };

  const handleApplyUpdate = async () => {
    try {
      await applyPwaUpdate();
    } catch (error) {
      console.error('Failed to apply DarkTimer update:', error);
      notify('Update could not be applied. Close and reopen DarkTimer to try again.', 'error');
    }
  };

  const handleResumeStoredSession = () => {
    if (!resumeSession) {
      return;
    }

    setRepeat(undefined);
    setRecipe(resumeSession.recipe);
    setNavDirection(1);
    startTransition(() => setView('timer'));
  };

  const handleDiscardStoredSession = async () => {
    try {
      await clearStoredActiveTimerSession(resumeSession?.runId);
      setResumeSession(null);
      notify('Discarded the interrupted timer session.');
    } catch (error) {
      console.error('Failed to discard the interrupted timer session:', error);
      notify('Could not discard the interrupted timer session.', 'error');
    }
  };

  const handleInstallAction = async () => {
    const outcome = await requestPwaInstall();
    if (outcome === 'accepted') {
      notify('DarkTimer is being installed.');
      return;
    }

    if (outcome === 'dismissed') {
      return;
    }

    setShowInstallHelp(true);
  };

  const installInstructions = getInstallInstructions(pwaUpdate.installPlatform);
  // Prompt after the app has proven useful, not on arrival: at least one finished
  // session in history or a small preset library.
  const hasProvenValue = sessions.length >= 1 || presets.length >= 2;
  const showInstallBanner = view === 'manual' &&
    pwaUpdate.isOnline && !activeTimerSession && !activeTimerLoading && !pwaUpdate.isStandalone &&
    !pwaUpdate.isInstallDismissed &&
    !pwaUpdate.needRefresh &&
    hasProvenValue &&
    (pwaUpdate.isInstallPromptAvailable || installInstructions);
  // Never interrupt a running development session with an update prompt —
  // reloading mid-development would ruin the film even with session resumption.
  const showUpdateBanner = pwaUpdate.needRefresh && !activeTimerLoading && !activeTimerSession && view !== 'timer';

  const activeView = view === 'timer' ? 'manual' : view;
  const isSafelight = settings.theme === 'safelight';
  const themeLabel = isSafelight ? 'Switch to standard theme' : 'Switch to safelight theme';

  const renderView = () => {
    switch (view) {
      case 'manual':
        return (
          <>
            <PageHeader
              title={editingPreset ? 'Edit recipe' : 'New timer'}
              subtitle={
                editingPreset
                  ? 'Changes replace the saved recipe in your library.'
                  : 'Set the film, chemistry and baths, then start.'
              }
            />
            {latest && lastPhase && !editingPreset ? (
              <button
                type="button"
                className="press-feedback panel flex w-full items-center gap-4 p-4 text-left [overflow-wrap:anywhere]"
                onClick={() => handleStartTimer(latest.recipe, latest.run)}
              >
                <RotateCcw size={20} className="shrink-0 text-accent-red" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Repeat last completed run</span>
                  <span className="mt-0.5 block text-sm text-ui-gray">
                    {latest.recipe.film}, {latest.recipe.developer}, {latest.recipe.tempC}°C
                  </span>
                </span>
                <RecipeDial phases={latest.run!.timerPhases} className="-my-1" />
              </button>
            ) : null}
            <ManualTimerForm
              key={editingPreset?.id ?? `draft-${draftKey}`}
              draft={draft}
              onDraft={setDraft}
              editingPreset={editingPreset}
              onCancelEdit={() => setEditingPreset(null)}
              onStart={handleStartTimer}
              onSavePreset={handleSavePreset}
              onUpdatePreset={handleUpdatePreset}
              settings={settings}
            />
          </>
        );
      case 'ai':
        return (
          <>
            <PageHeader title="Find times" subtitle="Search the offline chart and cached recipes. No key needed." />
            <FilmSearch
              onManual={(query) => {
                setEditingPreset(null);
                setDraft(query);
                changeView('manual');
              }}
              apiKeys={apiKeys}
              hasEncryptedApiKeys={hasEncryptedApiKeys}
              isVaultLocked={isApiKeyVaultLocked}
              onOpenSettings={() => changeView('settings')}
              onProviderChange={handleProviderChange}
              onRecipeFound={handleStartTimer}
              onSavePreset={handleSavePreset}
              settings={settings}
            />
          </>
        );
      case 'library':
        return (
          <>
            <PageHeader title="Library" subtitle="Saved recipes and every roll you have run." />
            <LibraryView
              presets={presets}
              sessions={sessions}
              onSelect={handleStartTimer}
              onDelete={handleDeletePreset}
              onEdit={handleEditPreset}
              onShare={(preset) => void handleSharePreset(preset)}
              onUpdateSessionLog={handleUpdateSessionLog}
              onRunSessionAgain={handleStartTimer}
              onSaveSessionPreset={handleSavePreset}
            />
          </>
        );
      case 'chems':
        return (
          <ChemsView
            chems={chems}
            onAdd={handleAddChem}
            onUpdate={handleUpdateChem}
            onDelete={handleDeleteChem}
            onIncrement={handleIncrementChem}
          />
        );
      case 'settings':
        return (
          <SettingsMenu
            apiKeys={apiKeys}
            hasEncryptedApiKeys={hasEncryptedApiKeys}
            isVaultLocked={isApiKeyVaultLocked}
            onClearHistory={handleClearHistory}
            onClearAllData={handleClearAllData}
            onForgetSavedKeys={handleForgetSavedKeys}
            onSettingsChange={handleUpdateSettings}
            onSave={handleSaveSettings}
            onUnlockSavedKeys={handleUnlockSavedKeys}
            sessionCount={sessions.length}
            settings={settings}
          />
        );
      case 'timer':
        return (
          <SessionView
            recipe={recipe}
            initialSession={resumeSession}
            repeat={repeat}
            onUpdateLog={handleUpdateSessionLog}
            onExit={reset}
            onSaveSession={handleSaveSession}
            onToggleTheme={handleToggleSafelight}
            settings={settings}
          />
        );
    }
  };

  const renderActions = () => (
    <>
      <button
        type="button"
        onClick={handleToggleSafelight}
        className={cn('header-btn', isSafelight ? 'bg-accent-red text-black' : 'bg-dark-raised text-white')}
        aria-label={themeLabel}
        aria-pressed={isSafelight}
      >
        <SafelightIcon size={20} lit={isSafelight} />
        <span className="header-btn-label">Safelight</span>
      </button>
      <button
        type="button"
        onClick={() => setShowHelp(true)}
        className="header-btn bg-dark-raised text-white"
        aria-label="How to use"
      >
        <CircleQuestionMark size={20} />
      </button>
    </>
  );

  const renderNavItems = (thumbId: string) =>
    NAV_ITEMS.map(({ view: itemView, label, Icon }) => {
      const active = activeView === itemView;

      return (
        <button
          key={itemView}
          type="button"
          onClick={() => changeView(itemView)}
          disabled={view === 'timer'}
          className={cn(
            'press-feedback relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-[1.2rem] px-1 py-2.5 md:w-full md:flex-none md:py-3',
            active ? 'text-accent-red' : 'text-ui-gray hover:text-white',
            view === 'timer' && 'cursor-not-allowed opacity-30',
          )}
          aria-current={active ? 'page' : undefined}
        >
          {active ? (
            <motion.span
              layoutId={thumbId}
              layoutDependency={activeView}
              transition={SLIDE}
              className="absolute inset-0 rounded-[1.2rem] bg-dark-raised"
            />
          ) : null}
          <Icon size={21} className="relative z-10" />
          <span className="nav-label relative z-10 text-xs font-semibold leading-none">{label}</span>
        </button>
      );
    });

  return (
    <MotionConfig reducedMotion="user">
    <div className="app-shell flex min-h-screen min-h-[100dvh] flex-col bg-dark-bg font-sans text-white md:pl-24">
      <header className="tablet-landscape-hide sticky top-0 z-50 bg-dark-bg pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 md:px-6 xl:max-w-6xl">
          <button
            type="button"
            className="press-feedback flex items-center text-left"
            onClick={reset}
            disabled={view === 'timer'}
            aria-label="Return to manual timer"
          >
            <span className="text-lg font-extrabold tracking-tight [font-stretch:112%]">DARK<span className="text-accent-red">TIMER</span></span>
          </button>
          <div className="flex items-center gap-2">{renderActions()}</div>
        </div>
      </header>

      {/* Tablet and desktop navigation rail. Phones use the bottom bar. */}
      <nav
        aria-label="Primary"
        className="tablet-landscape-nav hidden md:flex fixed left-[calc(env(safe-area-inset-left)+0.75rem)] top-1/2 z-40 w-[4.75rem] flex-col items-center gap-0.5 rounded-[1.75rem] border border-dark-border bg-dark-panel p-1.5 backdrop-blur-2xl"
      >
        <div className="tablet-landscape-rail-brand hidden w-full flex-col items-center">
          <button
            type="button"
            className="press-feedback flex min-h-16 w-full flex-col items-center justify-center py-2 text-[15px] font-extrabold leading-none tracking-tight [font-stretch:112%]"
            onClick={reset}
            disabled={view === 'timer'}
            aria-label="Return to manual timer"
          >
            <span>DARK</span>
            <span className="text-accent-red">TIMER</span>
          </button>
        </div>
        <div className="tablet-landscape-main-rail contents">{renderNavItems('rail-thumb')}</div>
        <div className="tablet-landscape-rail-actions hidden w-full flex-col items-center gap-2">
          {renderActions()}
        </div>
      </nav>

      <motion.main
        className="app-main mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 xl:max-w-6xl pt-4 pb-36 md:px-6 md:pt-8 md:pb-10"
        onPanEnd={(event, info) => {
          if (isInteractiveTarget(event.target)) {
            return;
          }

          handlePanEnd(event as PointerEvent, info);
        }}
      >
        <AnimatePresence initial={false}>
          {!pwaUpdate.isOnline && view !== 'timer' ? (
            <Notice key="offline">
              <WifiOff size={20} className="mt-0.5 shrink-0 text-accent-red" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Offline</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ui-gray">
                  Manual recipes, your saved presets, chemistry, and timers still work. Find times checks the chart and cached recipes.
                </p>
              </div>
            </Notice>
          ) : null}

          {showUpdateBanner ? (
            <Notice key="update">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold">Update Ready</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ui-gray">
                  Reload for the latest version. Your recipes, history, chemistry, and settings stay on this device.
                  {pwaUpdate.installPlatform === 'ios-safari' && pwaUpdate.isStandalone
                    ? ' On iOS, fully close and relaunch DarkTimer afterwards to finish the update.'
                    : null}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button type="button" onClick={dismissPwaUpdatePrompt} className="btn btn-quiet">Later</button>
                <button
                  type="button"
                  onClick={() => void handleApplyUpdate()}
                  disabled={pwaUpdate.isUpdating}
                  className="btn btn-primary"
                >
                  {pwaUpdate.isUpdating ? 'Updating…' : 'Update App'}
                </button>
              </div>
            </Notice>
          ) : null}

          {showInstallBanner ? (
            <Notice key="install">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold">Install DarkTimer</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ui-gray">
                  Opens from your home screen, with cleaner fullscreen timing.
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button type="button" onClick={() => void dismissPwaInstallPrompt()} className="btn btn-quiet">Dismiss</button>
                <button type="button" onClick={() => void handleInstallAction()} className="btn">
                  {pwaUpdate.isInstallPromptAvailable ? 'Install App' : 'Install Steps'}
                </button>
              </div>
            </Notice>
          ) : null}
        </AnimatePresence>

        {!appReady ? (
          <ViewLoader label="Loading DarkTimer" />
        ) : (
          <AnimatePresence mode="wait" initial={false} custom={navDirection}>
            <motion.div
              key={view}
              custom={navDirection}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex w-full flex-col gap-5 md:gap-6"
            >
              <Suspense fallback={<ViewLoader label="Loading" />}>{renderView()}</Suspense>
            </motion.div>
          </AnimatePresence>
        )}
      </motion.main>

      <nav
        hidden={view === 'timer'}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 bg-linear-to-t from-dark-bg via-dark-bg/85 to-transparent px-3 pt-8 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:hidden"
      >
        <div className="pointer-events-auto mx-auto flex max-w-md gap-0.5 rounded-[1.6rem] border border-dark-border bg-dark-panel p-1">
          {renderNavItems('bar-thumb')}
        </div>
      </nav>

      {rollPrompt ? (
        <RunDialog label="Count this roll" close={() => rollPrompt.answer(false)}>
          <p className="text-lg font-bold">Count a roll?</p>
          <p className="pb-2 leading-relaxed text-ui-gray [overflow-wrap:anywhere]">
            The developer bath was skipped. Count this roll against {rollPrompt.label}?
          </p>
          <button type="button" className="btn btn-primary min-h-14 text-base" onClick={() => rollPrompt.answer(true)}>Count roll</button>
          <button type="button" className="btn min-h-12" onClick={() => rollPrompt.answer(false)}>Do not count</button>
        </RunDialog>
      ) : null}

      <AnimatePresence>
        {showHelp ? (
          <Sheet
            key="help"
            label="How to use DarkTimer"
            onClose={() => setShowHelp(false)}
            className="help-modal-panel"
          >
            <div className="help-modal-header flex items-center justify-between bg-dark-panel">
              <h2 className="text-xl font-bold">How to use DarkTimer</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="icon-btn -mr-2"
                aria-label="Close help"
              >
                <X size={20} />
              </button>
            </div>
            <p className="leading-relaxed text-ui-gray">
              Choose a workflow, prepare the recipe, then review every phase before starting. Recipes, chemistry, and session history stay on this device.
            </p>
            <dl className="help-modal-grid mt-6 grid grid-cols-1 gap-x-8 gap-y-5">
              {HELP_TOPICS.map(({ title, body }) => (
                <div key={title}>
                  <dt className="font-semibold">{title}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-ui-gray">{body}</dd>
                </div>
              ))}
            </dl>
            <a
              href="https://github.com/kilianvivien/DarkTimer"
              target="_blank"
              rel="noopener noreferrer"
              className="btn mt-7 min-h-12 w-full"
            >
              <GithubIcon size={18} />
              Source code on GitHub
            </a>
          </Sheet>
        ) : null}

        {resumeSession && view !== 'timer' ? (
          <Sheet key="resume" label="Resume session" className="p-6">
            <h2 className="text-2xl font-bold [overflow-wrap:anywhere]">Resume {resumeSession.recipe.film}?</h2>
            <p className="mt-2 leading-relaxed text-ui-gray">
              This session was interrupted. Pick up where you left off, or discard it and start fresh.
            </p>
            <div className="mt-6 grid gap-2">
              <button type="button" onClick={handleResumeStoredSession} className="btn btn-primary min-h-14 text-base">
                Resume Timer
              </button>
              <button type="button" onClick={() => void handleDiscardStoredSession()} className="btn btn-quiet min-h-12">
                Discard
              </button>
            </div>
          </Sheet>
        ) : null}

        {showInstallHelp && installInstructions ? (
          <Sheet
            key="install-help"
            label={installInstructions.title}
            onClose={() => setShowInstallHelp(false)}
            className="flex max-h-[min(80dvh,42rem)] flex-col overflow-hidden"
          >
            <div className="overflow-y-auto p-6 pb-2">
              <h2 className="text-xl font-bold">{installInstructions.title}</h2>
              {installInstructions.steps ? (
                <ol className="mt-5 space-y-5">
                  {installInstructions.steps.map((step, index) => {
                    const Icon = INSTALL_STEP_ICONS[step.icon];
                    return (
                      <li key={`${step.cue}-${index}`} className="flex items-start gap-4">
                        <Icon size={20} className="mt-0.5 shrink-0 text-accent-red" />
                        <div>
                          <p className="font-semibold">{index + 1}. {step.cue}</p>
                          <p className="mt-0.5 text-sm leading-relaxed text-ui-gray">{step.detail}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : installInstructions.body ? (
                <p className="mt-3 whitespace-pre-line leading-relaxed text-ui-gray">{installInstructions.body}</p>
              ) : null}
            </div>
            <div className="p-6 pt-4">
              <button type="button" onClick={() => setShowInstallHelp(false)} className="btn min-h-12 w-full">
                Close
              </button>
            </div>
          </Sheet>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {showIosSafelightAdvice ? (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.14 } }}
            transition={SETTLE}
            className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+4rem)] z-[65] landscape:hidden"
            role="status"
          >
            <div className="mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-dark-border bg-dark-panel p-4">
              <SafelightIcon lit size={20} className="mt-0.5 shrink-0 text-accent-red" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">iPhone safelight tip</p>
                <p className="mt-1 text-sm leading-relaxed text-ui-gray">
                  Rotate to landscape so iOS hides its bright status bar. For the safest setup, also enable iOS Color Tint and lower display brightness.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosSafelightAdvice(false)}
                className="icon-btn -mr-2 -mt-2"
                aria-label="Dismiss iPhone safelight tip"
              >
                <X size={18} />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[80] flex justify-center"
      >
        <AnimatePresence mode="popLayout">
          {toast ? (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, transition: { duration: 0.14 } }}
              transition={SETTLE}
              className="flex max-w-md items-center gap-3 rounded-2xl border border-dark-border bg-dark-raised px-4 py-3 text-sm font-medium"
            >
              {toast.tone === 'error'
                ? <CircleAlert size={18} className="shrink-0 text-accent-red" />
                : <Check size={18} className="shrink-0 text-accent-red" />}
              {toast.message}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
    </MotionConfig>
  );
}

/** In-flow message at the top of a page: it moves content down, never covers it. */
function Notice({ children }: { children: React.ReactNode }) {
  return (
    <motion.div {...reveal} className="shrink-0" aria-live="polite">
      <div className="panel mb-5 flex flex-wrap items-start gap-x-4 gap-y-3 p-4">{children}</div>
    </motion.div>
  );
}

function ViewLoader({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="w-full space-y-5">
      <div className="skeleton h-9 w-44" />
      <div className="skeleton h-40 w-full" />
      <div className="skeleton h-24 w-full" />
    </div>
  );
}
