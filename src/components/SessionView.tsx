import React from 'react';
import { motion } from 'motion/react';
import { Check, ChevronLeft } from 'lucide-react';
import { DevRecipe, formatTemperature, getProcessLabel, type ActiveTimerSession, type Session } from '../services/recipe';
import { Timer, type TimerSessionResult } from './Timer';
import type { UserSettings } from '../services/userSettings';
import { useStoredChems } from '../hooks/useStoredData';
import { batchLabel, matchesDeveloper } from '../services/chemTypes';
import { SessionLogEditor, type SessionLog } from './HistoryView';
import { applyDeveloperCompensation, cn, formatTime } from '../lib/utils';
import { ENTER, SETTLE } from '../lib/motion';
import { ThemedSelectField } from './ThemedSelectField';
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

  const setupVisible = !locked || isComplete;

  return (
    <div className="flex w-full flex-col gap-4">
      <button
        type="button"
        onClick={() => exitRef.current ? exitRef.current.exit() : onExit()}
        className="btn btn-quiet -ml-3 self-start"
      >
        <ChevronLeft size={18} />
        <span>Exit Session</span>
      </button>

      <div
        data-testid="session-layout"
        className={cn(
          'flex flex-col gap-4 md:gap-5',
          setupVisible && 'xl:grid xl:grid-cols-[minmax(18rem,0.9fr)_minmax(0,2fr)] xl:items-start',
        )}
      >
        <div hidden={!setupVisible} className="panel space-y-5 p-4 md:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-2xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{recipe.film}</h2>
              <p className="mt-1 text-ui-gray [overflow-wrap:anywhere]">
                {recipe.developer}{recipe.dilution !== 'N/A' ? ` ${recipe.dilution}` : ''}
              </p>
              <p className="nums mt-1 text-sm text-ui-gray">ISO {recipe.iso}, {getProcessLabel(recipe.processMode)}</p>
            </div>
            <p className="display-nums shrink-0 text-2xl">{formatTemperature(recipe.tempC)}</p>
          </div>

          {recipe.notes && recipe.notes !== 'Manual entry' ? (
            <p className="text-sm leading-relaxed text-ui-gray [overflow-wrap:anywhere]">{recipe.notes}</p>
          ) : null}
          {recipe.source ? (
            <p className="text-sm text-ui-gray [overflow-wrap:anywhere]">Source: {recipe.source}</p>
          ) : null}

          {!locked && !isComplete ? (
            <>
              {(matches.length > 0 || needsSelection) ? (
                <div className="space-y-1.5">
                  <ThemedSelectField
                    label="Developer batch"
                    selectedLabel={matchedChem?.name}
                    options={[...matches.map((chem) => chem.id), '']}
                    value={choice ?? '?'}
                    onChange={setSelected}
                    getOptionLabel={(id) => {
                      if (id === '') return 'Continue untracked';
                      const chem = matches.find((match) => match.id === id);
                      return chem ? batchLabel(chem) : 'Select a batch';
                    }}
                  />
                  <span className="block text-sm text-ui-gray">
                    {matchedChem ? batchLabel(matchedChem) : needsSelection ? 'Choose a batch or continue untracked before starting.' : 'Untracked'}
                  </span>
                  {!settings.autoTrackChemRolls ? <span className="block text-sm text-ui-gray">Automatic counting off</span> : null}
                </div>
              ) : null}
              {developerPhase && (schedule || effectiveCompensationAddedSeconds > 0) ? (
                <p className="nums text-sm font-medium">
                  Developer · {formatTime(developerPhase.duration)} + {formatTime(effectiveCompensationAddedSeconds)} = {formatTime(developerPhase.duration + effectiveCompensationAddedSeconds)}
                  {schedule && ' · compensation included'}
                </p>
              ) : null}
            </>
          ) : null}
          {showCompensationControls ? (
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
          ) : null}
        </div>

        {isComplete ? (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...ENTER, y: SETTLE }}
            className="panel w-full space-y-6 p-5 md:p-8"
          >
            <div>
              <motion.span
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SETTLE, delay: 0.12 }}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-red text-black"
              >
                <Check size={28} strokeWidth={3} />
              </motion.span>
              <p className="mt-5 text-ui-gray">Session complete</p>
              <h3 className="text-3xl font-bold tracking-tight md:text-4xl [overflow-wrap:anywhere]">{recipe.film} is done</h3>
              <p className="mt-2 leading-relaxed text-ui-gray">
                Saved in History. Rate your negatives now or come back later.
              </p>
            </div>
            {saved?.run?.trackingWarning && <p role="alert">{saved.run.trackingWarning}</p>}
            {saved && onUpdateLog && <SessionLogEditor session={saved} onUpdateLog={async (id, log) => {
              await onUpdateLog(id, log);
              setSaved(current => current && { ...current, ...log });
            }} />}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={onExit} className="btn btn-primary min-h-14 px-8 text-base">Done</button>
              <button
                type="button"
                onClick={() => {
                  setLocked(false);
                  setSelected(undefined);
                  setCompMode('off');
                  setSessionKey((current) => current + 1);
                  setIsComplete(false);
                }}
                className="btn min-h-14 px-6 text-base"
              >
                Run Again
              </button>
            </div>
          </motion.div>
        ) : (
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
        )}
      </div>
    </div>
  );
};
