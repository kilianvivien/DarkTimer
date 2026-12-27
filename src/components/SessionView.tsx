import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { DevRecipe, formatTemperature, getProcessLabel, type ActiveTimerSession, type Session } from '../services/recipe';
import { Timer, type TimerSessionResult } from './Timer';
import type { UserSettings } from '../services/userSettings';
import { useStoredChems } from '../hooks/useStoredData';
import { batchLabel, matchesDeveloper } from '../services/chemTypes';
import { SessionLogEditor, type SessionLog } from './HistoryView';
import { applyDeveloperCompensation, formatTime } from '../lib/utils';
import { DeveloperCompensationInput, type CompensationMode } from './DeveloperCompensationInput';

interface SessionViewProps {
  recipe: DevRecipe | null;
  initialSession?: ActiveTimerSession | null;
  onExit: () => void;
  repeat?: Session['run'];
  onUpdateLog?: (id: string, log: SessionLog) => Promise<void>;
  onSaveSession: (session: Session) => Promise<Session | void>;
  onToggleTheme?: () => void;
  settings: UserSettings;
}

export const SessionView: React.FC<SessionViewProps> = ({
  recipe,
  initialSession: resume = null,
  repeat,
  onUpdateLog,
  onExit,
  onSaveSession,
  onToggleTheme,
  settings,
}) => {
  const [sessionKey, setSessionKey] = React.useState(0);
  const [isComplete, setIsComplete] = React.useState(false);

  const [locked, setLocked] = React.useState(!!resume);
  const initialSession = sessionKey === 0 && locked ? resume : null;
  const [selected, setSelected] = React.useState<string>();
  const [saved, setSaved] = React.useState<Session>();
  const exitRef = React.useRef<{ exit: () => void }>(null);
  const [compMode, setCompMode] = React.useState<CompensationMode>('off');
  const [customPercent, setCustomPercent] = React.useState(0);
  const [perRollPercent, setPerRollPercent] = React.useState(2);

  const { data: chems, isLoading } = useStoredChems();

  const matches = recipe ? chems.filter(chem => matchesDeveloper(chem, recipe)) : [];
  const choice = selected ?? (matches.length === 1 ? matches[0].id : undefined);
  const matchedChem = matches.find(chem => chem.id === choice) ?? null;
  const needsSelection = !locked && ((matches.length > 1 && choice == null) || (!!choice && !matchedChem));

  const totalPercent =
    compMode === 'custom'
      ? customPercent
      : compMode === 'chems'
        ? perRollPercent * (matchedChem?.rollCount ?? 0)
        : 0;

  const developerPhase = recipe?.phases.find((p) => p.name.toLowerCase() === 'developer');
  const addedSeconds = developerPhase
    ? Math.round(developerPhase.duration * totalPercent / 100)
    : 0;

  const schedule = initialSession ?? repeat ?? (sessionKey > 0 ? saved?.run : undefined);
  const compensatedPhases = React.useMemo(
    () => schedule?.timerPhases ?? applyDeveloperCompensation(recipe?.phases ?? [], totalPercent),
    [schedule, recipe, totalPercent],
  );
  if (!recipe) return null;
  const effectiveCompensationAddedSeconds = schedule?.compensationAddedSeconds ?? addedSeconds;
  const showCompensationControls = !locked && !isComplete && developerPhase && !schedule;

  const handleSessionEnd = async (result: TimerSessionResult) => {
    const session = { ...result, recipe };
    const committed = await onSaveSession(session);
    setSaved(committed || session);
  };

  return (
    <div
      data-testid="session-layout"
      className="w-full flex flex-col gap-4 md:gap-5 xl:grid xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2.15fr)] xl:items-start xl:gap-6"
    >

      {/* Tablets use a compact metadata strip above the timer. True desktop
          widths move the same content into a narrow supporting rail. */}
      <div className="space-y-3 md:grid md:grid-cols-[auto_minmax(0,1fr)] md:items-stretch md:gap-3 md:space-y-0 xl:block xl:space-y-3">
        <button
          onClick={() => exitRef.current ? exitRef.current.exit() : onExit()}
          className="flex items-center space-x-2 mono-label hover:text-white transition-colors md:min-w-40 md:justify-center md:border md:border-dark-border md:bg-dark-panel md:px-5 xl:min-w-0 xl:justify-start xl:border-0 xl:bg-transparent xl:px-0"
        >
          <ChevronLeft size={12} />
          <span>Exit Session</span>
        </button>

        <div hidden={locked && !isComplete} className="bg-dark-panel p-4 md:px-5 utilitarian-border space-y-4">
          {/* Always-visible compact row */}
          <div className="flex justify-between items-center gap-4">
            <div className="min-w-0">
              <h2 className="text-base md:text-xl font-bold text-white uppercase tracking-tight truncate">
                {recipe.film}
              </h2>
              <p className="text-accent-red font-mono uppercase tracking-widest text-[10px]">
                {recipe.developer} • {recipe.dilution} • ISO {recipe.iso}
                <span className="text-ui-gray"> • {getProcessLabel(recipe.processMode)}</span>
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="mono-label">Temp</p>
              <p className="text-lg text-white font-bold font-mono">
                {formatTemperature(recipe.tempC)}
              </p>
            </div>
          </div>

          {recipe.notes && <p className="text-sm text-ui-gray [overflow-wrap:anywhere]">{recipe.notes}</p>}
          {recipe.source && (
            <div className="pt-3 border-t border-dark-border [overflow-wrap:anywhere]">
              <p className="mono-label mb-1">Source</p>
              <p className="text-xs text-ui-gray font-mono">{recipe.source}</p>
            </div>
          )}

          {!locked && !isComplete && <>
            {(matches.length > 0 || needsSelection) && <label className="block space-y-2">
              <span className="mono-label">Developer batch</span>
              <select aria-label="Developer batch" className="utilitarian-input w-full" value={choice ?? '?'}
                onChange={event => setSelected(event.target.value)}>
                <option disabled value="?">Select a batch or continue untracked</option>
                {matches.map(chem => <option key={chem.id} value={chem.id}>{batchLabel(chem)}</option>)}
                <option value="">Continue untracked</option>
              </select>
              <p className="text-xs text-ui-gray">{matchedChem ? batchLabel(matchedChem) : needsSelection ? 'Choose a batch or continue untracked before starting.' : 'Untracked'}</p>
              {!settings.autoTrackChemRolls && <p className="text-xs">Automatic counting off</p>}
            </label>}
            {developerPhase && <p className="text-sm font-mono">
              Developer · {formatTime(developerPhase.duration)} + {formatTime(effectiveCompensationAddedSeconds)} = {formatTime(developerPhase.duration + effectiveCompensationAddedSeconds)}
              {schedule && ' · compensation included'}
            </p>}
          </>}
          {/* Compensation panel — only show before session starts */}
          {showCompensationControls && (
            <div className="pt-3 border-t border-dark-border">
              <DeveloperCompensationInput
                developerName={recipe.developer}
                mode={compMode}
                customPercent={customPercent}
                perRollPercent={perRollPercent}
                matchedChem={matchedChem}
                totalPercent={totalPercent}
                addedSeconds={addedSeconds}
                onModeChange={setCompMode}
                onCustomPercentChange={setCustomPercent}
                onPerRollPercentChange={setPerRollPercent}
              />
            </div>
          )}
        </div>
      </div>

      {isComplete ? (
        <div className="w-full utilitarian-border bg-dark-panel p-6 md:p-8 space-y-5">
          <div className="space-y-2">
            <p className="mono-label text-accent-red">Session complete</p>
            <h3 className="text-2xl md:text-3xl font-bold uppercase tracking-tight text-white">
              {recipe.film} is done
            </h3>
            <p className="text-sm text-ui-gray leading-relaxed">
              Saved in History. Rate your negatives now or come back later.
            </p>
          </div>
          {saved?.run?.trackingWarning && <p role="alert">{saved.run.trackingWarning}</p>}
          {saved && onUpdateLog && <SessionLogEditor session={saved} onUpdateLog={async (id, log) => {
            await onUpdateLog(id, log);
            setSaved(current => current && { ...current, ...log });
          }} />}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => {
                setLocked(false);
                setSelected(undefined);
                setCompMode('off');
                setSessionKey((current) => current + 1);
                setIsComplete(false);
              }}
              className="utilitarian-button bg-white text-black font-bold py-4 px-5 hover:bg-accent-red hover:text-white hover:border-accent-red"
            >
              Run Again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="utilitarian-button py-4 px-5"
            >
              Exit Session
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full">
          <Timer
            key={sessionKey}
            exitRef={exitRef}
            onLock={value => {
              if (!value && initialSession) setSessionKey(key => key + 1);
              setLocked(value);
            }}
            needsSelection={needsSelection || isLoading}
            batch={matchedChem ? { id: matchedChem.id, label: batchLabel(matchedChem) } : undefined}
            recipeSnapshot={recipe}
            phases={compensatedPhases}
            compensationAddedSeconds={effectiveCompensationAddedSeconds}
            initialSession={initialSession}
            onComplete={() => setIsComplete(true)}
            onExitSession={onExit}
            onSessionEnd={handleSessionEnd}
            onToggleTheme={onToggleTheme}
            settings={settings}
          />
        </div>
      )}
    </div>
  );
};
