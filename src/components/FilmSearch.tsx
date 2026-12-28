import React, { useMemo, useRef, useEffect, useState } from 'react';
import { ArrowRightLeft, CircleAlert, ExternalLink, Loader2, RotateCcw, Search, Settings, Sparkles, Play } from 'lucide-react';
import { getDevTimes, type DevResponse } from '../services/ai';
import { AIRecipeError, type AIErrorCode } from '../services/aiErrors';
import { motion, useReducedMotion } from 'motion/react';
import { DevRecipe, ProcessMode, formatTemperature, getProcessLabel } from '../services/recipe';
import { getDefaultTemperatureForMode } from '../services/settings';
import { ENTER } from '../lib/motion';
import { formatTime } from '../lib/utils';
import { PhaseBar } from './PhaseBar';
import { Segmented } from './Segmented';
import { ProcessModeSwitch } from './ProcessModeSwitch';
import { TemperatureInput } from './TemperatureInput';
import { EmptyState } from './EmptyState';
import type { AIProvider, UserSettings } from '../services/userSettings';
import {
  DEVELOPER_OPTIONS,
  DILUTION_OPTIONS,
  FILM_STOCK_OPTIONS,
  ISO_OPTIONS,
  filterCatalogByProcessMode,
} from '../services/searchCatalog';
import { SearchableField } from './SearchableField';
import { saveCachedAiRecipe } from '../services/storage';
import { findLocal, normalizeQuery, sourced, buildAiCacheKey, type SearchQuery } from '../services/lookup';
import { ThemedSelectField } from './ThemedSelectField';

interface FilmSearchProps {
  apiKeys: Record<AIProvider, string>;
  hasEncryptedApiKeys: boolean;
  isVaultLocked: boolean;
  onManual?: (query: SearchQuery) => void;
  onRecipeFound: (recipe: DevRecipe) => void;
  onOpenSettings: () => void;
  onProviderChange: (provider: AIProvider) => Promise<void>;
  onSavePreset: (recipe: DevRecipe) => Promise<void>;
  settings: UserSettings;
}

interface SearchErrorState {
  code: AIErrorCode | 'validation';
  provider: AIProvider;
  retryable: boolean;
  title: string;
  message: string;
}

const MOBILE_BREAKPOINT = 768;
const REFRESH_THRESHOLD_PX = 72;
const MAX_PULL_DISTANCE_PX = 108;
const ISO_SELECT_OPTIONS = ISO_OPTIONS.map(String);

const PROVIDER_LABELS: Record<AIProvider, string> = {
  gemini: 'Gemini',
  mistral: 'Mistral',
};

function getTotalRecipeDuration(recipe: DevRecipe): number {
  return recipe.phases.reduce((total, phase) => total + phase.duration, 0);
}

function buildSearchError(provider: AIProvider, error: unknown): SearchErrorState {
  const normalized = error instanceof AIRecipeError ? error : new AIRecipeError('unknown', provider);

  switch (normalized.code) {
    case 'auth':
      return {
        code: normalized.code,
        provider,
        retryable: false,
        title: `${PROVIDER_LABELS[provider]} needs a valid API key`,
        message: 'Open Settings to update or unlock the saved key for this provider.',
      };
    case 'bad_request':
      return {
        code: normalized.code,
        provider,
        retryable: false,
        title: `${PROVIDER_LABELS[provider]} rejected this request`,
        message: normalized.message,
      };
    case 'rate_limit':
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: `${PROVIDER_LABELS[provider]} is rate limiting requests`,
        message: 'Wait a moment and retry, or switch providers if you have another key available.',
      };
    case 'unavailable':
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: `${PROVIDER_LABELS[provider]} is temporarily unavailable`,
        message: normalized.message,
      };
    case 'network':
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: `${PROVIDER_LABELS[provider]} could not be reached`,
        message: 'Check your connection and retry. Manual recipes and saved presets still work offline.',
      };
    case 'offline':
      return {
        code: normalized.code,
        provider,
        retryable: false,
        title: 'AI lookup is offline',
        message: 'Reconnect to the internet to fetch development recipes.',
      };
    case 'invalid_response':
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: `${PROVIDER_LABELS[provider]} returned unusable recipe data`,
        message: 'Retry the lookup or try the other provider for a cleaner result.',
      };
    case 'no_results':
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: 'No recipe candidates found',
        message: 'Try a different dilution, ISO, or provider to widen the search.',
      };
    default:
      return {
        code: normalized.code,
        provider,
        retryable: true,
        title: `${PROVIDER_LABELS[provider]} lookup failed`,
        message: normalized.message || 'Please retry, or switch providers if the problem persists.',
      };
  }
}

function buildOfflineDatabaseMissError(
  provider: AIProvider,
  query: SearchQuery,
  reason: 'missing-key' | 'offline',
): SearchErrorState {
  const combination = `${query.film} + ${query.developer}`;

  return {
    code: reason === 'offline' ? 'offline' : 'validation',
    provider,
    retryable: false,
    title: 'Combination not in offline database',
    message: reason === 'offline'
      ? `${combination} is not included in DarkTimer's built-in offline database. Reconnect to search for it with AI.`
      : `${combination} is not included in DarkTimer's built-in offline database. Add or unlock an API key to search for it with AI.`,
  };
}

export const FilmSearch: React.FC<FilmSearchProps> = ({
  apiKeys,
  hasEncryptedApiKeys,
  isVaultLocked,
  onOpenSettings,
  onProviderChange,
  onManual,
  onRecipeFound,
  onSavePreset,
  settings,
}) => {
  const [film, setFilm] = useState('');
  const [developer, setDeveloper] = useState('');
  const [dilution, setDilution] = useState('');
  const [iso, setIso] = useState(400);
  const [processMode, setProcessMode] = useState<ProcessMode>('bw');
  const [tempC, setTempC] = useState(() => getDefaultTemperatureForMode('bw', settings));
  const [provider, setProvider] = useState<AIProvider>(settings.aiProvider);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<DevResponse | null>(null);
  const [resultProvider, setResultProvider] = useState<AIProvider | null>(null);
  const [resultSource, setResultSource] = useState<'ai' | 'cache' | 'chart' | null>(null);
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);
  const [chartCount, setChartCount] = useState(0);
  const [hasSearched, setHasSearched] = useState(false);
  const [savingRecipeIndex, setSavingRecipeIndex] = useState<number | null>(null);
  const [lastSubmittedQuery, setLastSubmittedQuery] = useState<SearchQuery | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const pullActiveRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const latestRequestIdRef = useRef(0);

  useEffect(() => {
    setProvider(settings.aiProvider);
  }, [settings.aiProvider]);

  useEffect(() => {
    const syncConnectivity = () => {
      setIsOffline(!navigator.onLine);
    };

    window.addEventListener('online', syncConnectivity);
    window.addEventListener('offline', syncConnectivity);

    return () => {
      window.removeEventListener('online', syncConnectivity);
      window.removeEventListener('offline', syncConnectivity);
    };
  }, []);

  const filmOptions = useMemo(
    () => filterCatalogByProcessMode(FILM_STOCK_OPTIONS, processMode),
    [processMode],
  );
  const developerOptions = useMemo(
    () => filterCatalogByProcessMode(DEVELOPER_OPTIONS, processMode),
    [processMode],
  );

  const alternateProvider: AIProvider = provider === 'gemini' ? 'mistral' : 'gemini';
  const alternateProviderHasKey = Boolean(apiKeys[alternateProvider]?.trim());

  const handleProcessModeChange = (nextMode: ProcessMode) => {
    setProcessMode(nextMode);
    setTempC(getDefaultTemperatureForMode(nextMode, settings));
  };

  const handleProviderChange = (nextProvider: AIProvider) => {
    ++latestRequestIdRef.current;
    setLoading(false);
    setProvider(nextProvider);
    void onProviderChange(nextProvider);
  };

  const resetSearchUi = (preserveSearchedState = true) => {
    setSearchError(null);
    setResults(null);
    setResultProvider(null);
    setResultSource(null);
    setChartCount(0);

    if (!preserveSearchedState) {
      setLastSubmittedQuery(null);
      setHasSearched(false);
    }
  };

  useEffect(() => {
    // Editing an input immediately invalidates pending responses and retries.
    ++latestRequestIdRef.current;
    setLoading(false);
    resetSearchUi(false);
  }, [film, developer, dilution, processMode, iso, tempC]);

  const currentQuery = { film, developer, dilution, iso, tempC, processMode };
  const canAsk = !isOffline && !!apiKeys[provider]?.trim();

  const executeSearch = async (input: SearchQuery, live?: AIProvider) => {
    const query = normalizeQuery(input);
    const id = ++latestRequestIdRef.current;
    resetSearchUi();
    setLoading(false);
    setLastSubmittedQuery(live ? query : null);
    if (!query.film || !query.developer) return;
    if (live && (!navigator.onLine || !apiKeys[live]?.trim())) return;
    setLoading(true);
    setHasSearched(true);
    try {
      if (!live) {
        const local = await findLocal(query, settings);
        if (id !== latestRequestIdRef.current) return;
        if (!local.options.length) {
          const miss = buildOfflineDatabaseMissError(provider, query, isOffline ? 'offline' : 'missing-key');
          if (canAsk) miss.message = 'No chart or cache match. Try Manual or request a live lookup.';
          setSearchError(miss);
          return;
        }
        setChartCount(local.chartCount);
        setResults(local);
        setResultSource(local.chartCount ? 'chart' : 'cache');
        return;
      }
      const response = await getDevTimes(live, apiKeys[live].trim(), query.film, query.developer,
        String(query.iso), query.tempC, query.dilution, query.processMode);
      if (id !== latestRequestIdRef.current) return;
      setResults(sourced(response, 'Live ' + PROVIDER_LABELS[live]));
      setResultProvider(live);
      setResultSource('ai');
      // Ready for gestures as soon as the result is visible. A slow cache write
      // cannot block a clear, resurrect results or turn a success into an error.
      void saveCachedAiRecipe(buildAiCacheKey(live, query), response).catch(() => {});
    } catch (error) {
      if (id === latestRequestIdRef.current) setSearchError(buildSearchError(live ?? provider, error));
    } finally {
      if (id === latestRequestIdRef.current) setLoading(false);
    }
  };

  const resetPullState = () => {
    touchStartRef.current = null;
    pullActiveRef.current = false;
    pullDistanceRef.current = 0;
    setPullDistance(0);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (
      loading ||
      isRefreshing ||
      event.touches.length !== 1 ||
      window.innerWidth >= MOBILE_BREAKPOINT ||
      window.scrollY !== 0
    ) {
      resetPullState();
      return;
    }

    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    pullActiveRef.current = false;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    if (!touchStartRef.current || loading || isRefreshing || window.innerWidth >= MOBILE_BREAKPOINT) {
      return;
    }

    const touch = event.touches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;

    if (deltaY <= 0 || window.scrollY !== 0) {
      resetPullState();
      return;
    }

    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      resetPullState();
      return;
    }

    pullActiveRef.current = true;
    const nextDistance = Math.min(MAX_PULL_DISTANCE_PX, deltaY * 0.5);
    pullDistanceRef.current = nextDistance;
    setPullDistance(nextDistance);
    event.preventDefault();
  };

  const handleTouchEnd = async () => {
    if (!pullActiveRef.current) {
      resetPullState();
      return;
    }

    const shouldRefresh = pullDistanceRef.current >= REFRESH_THRESHOLD_PX;
    resetPullState();

    if (!shouldRefresh || loading || isRefreshing) {
      return;
    }

    resetSearchUi(false);

    if (!lastSubmittedQuery || !canAsk) {
      return;
    }

    setIsRefreshing(true);

    try {
      await executeSearch(lastSubmittedQuery, provider);
    } finally {
      setIsRefreshing(false);
    }
  };

  const outcomeRef = useRef<HTMLDivElement | null>(null);
  const reduceMotion = useReducedMotion();
  const pullRefreshLabel = useMemo(() => {
    if (isRefreshing) {
      return `Retrying with ${PROVIDER_LABELS[provider]}`;
    }

    if (pullDistance >= REFRESH_THRESHOLD_PX) {
      return lastSubmittedQuery && canAsk ? `Release to retry with ${PROVIDER_LABELS[provider]}` : 'Release to clear';
    }

    return lastSubmittedQuery && canAsk ? `Pull to retry with ${PROVIDER_LABELS[provider]}` : 'Pull to clear';
  }, [isRefreshing, canAsk, lastSubmittedQuery, provider, pullDistance]);

  // Results land below the form, off-screen on phones.
  useEffect(() => {
    if (!results && !searchError) return;
    outcomeRef.current?.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }, [results, searchError, reduceMotion]);

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();

    await executeSearch(currentQuery);
  };

  const handleRetry = () => {
    if (lastSubmittedQuery && !loading && canAsk) void executeSearch(lastSubmittedQuery, provider);
  };

  const handleAlternateProvider = () => {
    if (!lastSubmittedQuery || loading) {
      return;
    }

    handleProviderChange(alternateProvider);

    if (!alternateProviderHasKey) {
      onOpenSettings();
      return;
    }

    void executeSearch(lastSubmittedQuery, alternateProvider);
  };

  return (
    <div
      className="w-full space-y-5 md:max-w-5xl xl:max-w-none"
      aria-label="Recipe search"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => {
        void handleTouchEnd();
      }}
      onTouchCancel={resetPullState}
    >
      <div
        className={`overflow-hidden transition-[height,opacity] duration-200 ${
          pullDistance > 0 || isRefreshing ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ height: pullDistance > 0 || isRefreshing ? Math.max(40, pullDistance) : 0 }}
        aria-live="polite"
      >
        <div
          className={`flex h-full items-end justify-center pb-2 text-sm font-medium ${
            pullDistance >= REFRESH_THRESHOLD_PX && !isRefreshing ? 'text-white' : 'text-ui-gray'
          }`}
        >
          {pullRefreshLabel}
        </div>
      </div>

      <form onSubmit={handleSearch} className="space-y-4">
        <div className="panel grid grid-cols-2 gap-4 p-4 md:p-5 lg:grid-cols-4">
          <div className="col-span-2">
            <SearchableField
              label="Film Stock"
              options={filmOptions}
              placeholder={processMode === 'bw' ? 'e.g. Tri-X 400' : 'e.g. Portra 400'}
              value={film}
              onChange={(value) => {
                setFilm(value);
                const match = FILM_STOCK_OPTIONS.find((o) => o.value === value);
                if (match?.iso != null && ISO_OPTIONS.includes(match.iso)) {
                  setIso(match.iso);
                }
              }}
            />
          </div>
          <div className="col-span-2">
            <SearchableField
              label="Developer"
              options={developerOptions}
              placeholder={processMode === 'bw' ? 'e.g. Rodinal' : 'e.g. C-41'}
              value={developer}
              onChange={setDeveloper}
            />
          </div>
          <SearchableField
              label="Dilution"
              options={DILUTION_OPTIONS}
              placeholder="e.g. 1+25"
              value={dilution}
              onChange={setDilution}
            />
          <ThemedSelectField
            label="ISO"
            options={ISO_SELECT_OPTIONS}
            value={String(iso)}
            onChange={(value) => setIso(Number(value))}
          />
          <ProcessModeSwitch value={processMode} onChange={handleProcessModeChange} />
          <div className="space-y-1.5">
            <span className="field-label block">Temperature (°C)</span>
            <TemperatureInput value={tempC} onChange={setTempC} />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !film.trim() || !developer.trim()}
          className="btn btn-primary min-h-14 w-full text-base"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />}
          <span>Find times</span>
        </button>

        <div className="panel space-y-3 p-4 md:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">Ask an AI provider</h2>
              <p className="mt-0.5 text-sm text-ui-gray">Optional, for combinations the chart does not cover.</p>
            </div>
            <Segmented<AIProvider>
              label="AI provider"
              className="md:w-64"
              value={provider}
              onChange={handleProviderChange}
              options={(['gemini', 'mistral'] as AIProvider[]).map((value) => ({ value, label: PROVIDER_LABELS[value] }))}
            />
            {canAsk ? (
              <button
                type="button"
                className="btn min-h-12"
                disabled={loading || !film.trim() || !developer.trim()}
                onClick={() => void executeSearch(currentQuery, provider)}
              >
                <Sparkles size={18} />
                Ask {PROVIDER_LABELS[provider]}
              </button>
            ) : null}
          </div>
          <p className="text-sm leading-relaxed text-ui-gray">
            Find times stays on this device. Ask sends film, developer, dilution, ISO, process and temperature to {PROVIDER_LABELS[provider]} with chart references. The provider may search the web.
          </p>
          {isOffline ? (
            <p className="text-sm font-medium">
              You&apos;re offline. Search uses cached AI results and the built-in development chart instead of a live lookup.
            </p>
          ) : null}
        </div>
      </form>

      <div ref={outcomeRef} className="scroll-mt-20 space-y-4 empty:hidden">
      {loading ? (
        <div role="status" className="space-y-3">
          <p className="font-semibold">
            {lastSubmittedQuery ? `Asking ${PROVIDER_LABELS[provider]}` : 'Checking chart and local cache'}
            <span className="font-normal text-ui-gray"> for {film.trim() || 'film'} in {developer.trim() || 'developer'}</span>
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
            {[0, 1].map((card) => (
              <div key={card} className="panel space-y-4 p-5">
                <div className="flex justify-between gap-4">
                  <div className="skeleton h-6 w-36" />
                  <div className="skeleton h-8 w-20" />
                </div>
                <div className="skeleton h-4 w-28" />
                <div className="skeleton h-1.5 w-full" />
                <div className="skeleton h-12 w-full" />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {!loading && !results && !searchError && !hasSearched ? (
        <EmptyState
          icon={Search}
          title="Find a darkroom starting point"
          subtitle="Enter a film and developer to search offline. No key required."
        />
      ) : null}

      {!loading && !results && searchError ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ENTER}
          className="panel space-y-5 p-5 md:p-6"
        >
          <div className="flex items-start gap-3">
            <CircleAlert size={22} className="mt-0.5 shrink-0 text-accent-red" />
            <div className="min-w-0">
              <h3 className="text-lg font-bold leading-snug">{searchError.title}</h3>
              <p className="mt-1 leading-relaxed text-ui-gray">{searchError.message}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {onManual && <button className="btn" onClick={() => onManual(currentQuery)}>Use these details in Manual</button>}
            {!canAsk && !isOffline && <button className="btn" onClick={onOpenSettings}>
              {hasEncryptedApiKeys && isVaultLocked ? 'Unlock in Settings' : 'Add a Gemini or Mistral API key in Settings'}
            </button>}
            {lastSubmittedQuery && !isOffline && <>
            <button
              type="button"
              onClick={handleRetry}
              disabled={!canAsk || loading}
              className="btn btn-primary min-h-12"
            >
              <RotateCcw size={14} />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={handleAlternateProvider}
              disabled={!lastSubmittedQuery || loading}
              className="btn min-h-12"
            >
              {alternateProviderHasKey ? <ArrowRightLeft size={14} /> : <Settings size={14} />}
              <span>{alternateProviderHasKey ? `Try ${PROVIDER_LABELS[alternateProvider]} Instead` : 'Open Settings'}</span>
            </button>
            </>}
          </div>
        </motion.div>
      ) : null}

      {results ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ENTER}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight">
                {resultSource === 'chart'
                  ? `Built-in chart found ${chartCount} starting point${chartCount === 1 ? '' : 's'}.`
                  : resultSource === 'cache' ? 'Cached recipes'
                  : `${PROVIDER_LABELS[resultProvider ?? provider]} found ${results.options.length} option${results.options.length === 1 ? '' : 's'}.`}
              </h2>
              <p className="mt-1 text-sm text-ui-gray">
                Verify times with current manufacturer data before processing.
                {resultSource !== 'chart' && results.confidence ? ` Confidence: ${results.confidence}.` : ''}
              </p>
              {results.options.length > chartCount && resultSource !== 'ai' ? (
                <p className="mt-1 text-sm font-medium text-accent-red">From cache, may be stale</p>
              ) : null}
            </div>
            <button type="button" className="btn btn-quiet -mr-2" onClick={() => resetSearchUi(false)}>Clear results</button>
          </div>

          {resultSource !== 'chart' && results.webSources && results.webSources.length > 0 ? (
            <div>
              <p className="field-label">Web sources checked</p>
              <ul className="mt-1">
                {results.webSources.map((webSource) => (
                  <li key={webSource.url} className="min-w-0">
                    <a
                      href={webSource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 py-1.5 text-sm underline decoration-dark-border underline-offset-4 hover:decoration-accent-red"
                    >
                      <span className="truncate">{webSource.title}</span>
                      <ExternalLink size={14} className="shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-start">
            {results.options.map((option, index) => {
              const totalDuration = getTotalRecipeDuration(option);

              return (
                <article key={`${option.film}-${option.developer}-${index}`} className="panel p-4 md:p-5">
                  <p className="text-sm font-medium text-accent-red">
                    {index < chartCount
                      ? option.notes.includes('Rough estimate') ? 'Chart estimate' : 'Chart reference'
                      : resultSource === 'ai' ? 'Live result' : 'Cached result'}
                  </p>
                  <div className="mt-1 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{option.film}</h3>
                      <p className="mt-1 text-ui-gray [overflow-wrap:anywhere]">
                        {option.developer}{option.dilution !== 'N/A' ? ` ${option.dilution}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="display-nums text-2xl">{Math.floor(totalDuration / 60)}m {totalDuration % 60}s</p>
                      <p className="mt-1 text-sm text-ui-gray">Total</p>
                    </div>
                  </div>

                  <PhaseBar phases={option.phases} className="mt-5" />
                  <ol className="nums mt-3 space-y-1 text-sm">
                    {option.phases.map((phase, phaseIndex) => (
                      <li key={`${phase.name}-${phaseIndex}`} className="flex justify-between gap-3">
                        <span className="min-w-0 [overflow-wrap:anywhere]">{phase.name}</span>
                        <span className="shrink-0 text-ui-gray">{formatTime(phase.duration)}</span>
                      </li>
                    ))}
                  </ol>

                  <p className="nums mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ui-gray">
                    <span>ISO {option.iso}</span>
                    <span>{formatTemperature(option.tempC)}</span>
                    <span>{getProcessLabel(option.processMode)}</span>
                  </p>
                  {option.notes ? <p className="mt-3 text-sm leading-relaxed">{option.notes}</p> : null}
                  <p className="mt-2 text-sm text-ui-gray [overflow-wrap:anywhere]">Source: {option.source || 'Unknown'}</p>

                  <div className="mt-5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onRecipeFound(option)}
                      className="btn btn-primary min-h-12 flex-1"
                      aria-label="Start timer"
                    >
                      <Play size={18} fill="currentColor" />
                      Start
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setSavingRecipeIndex(index);
                        try {
                          await onSavePreset(option);
                        } finally {
                          setSavingRecipeIndex((current) => (current === index ? null : current));
                        }
                      }}
                      disabled={savingRecipeIndex === index}
                      className="btn min-h-12 flex-1"
                    >
                      {savingRecipeIndex === index ? 'Saving…' : 'Save to Library'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </motion.div>
      ) : null}
      </div>
    </div>
  );
};
