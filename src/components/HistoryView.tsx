import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDownIcon, ClockIcon, DoneIcon, StoppedIcon, WarningIcon } from './icons';
import { EmptyState } from './EmptyState';
import { ENTER, SETTLE, reveal } from '../lib/motion';
import { cn, formatTime } from '../lib/utils';
import { Segmented } from './Segmented';
import {
  formatTemperature,
  getProcessLabel,
  type DevRecipe,
  type Session,
  type SessionOutcome,
} from '../services/recipe';

export interface SessionLog {
  outcome?: SessionOutcome;
  logNotes?: string;
}

interface HistoryViewProps {
  sessions: Session[];
  onUpdateLog?: (id: string, log: SessionLog) => Promise<void>;
  onRunAgain?: (recipe: DevRecipe, schedule?: Session['run']) => void;
  onSavePreset?: (recipe: DevRecipe) => Promise<void>;
}

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const STATUS_META = {
  completed: {
    label: 'Completed',
    className: 'text-emerald-300',
    Icon: DoneIcon,
  },
  partial: {
    label: 'Partial',
    className: 'text-amber-300',
    Icon: WarningIcon,
  },
  aborted: {
    label: 'Aborted',
    className: 'text-accent-red',
    Icon: StoppedIcon,
  },
} as const;

const OUTCOME_OPTIONS: { value: SessionOutcome; label: string }[] = [
  { value: 'thin', label: 'Thin' },
  { value: 'good', label: 'Good' },
  { value: 'dense', label: 'Dense' },
];

const OUTCOME_LABELS: Record<SessionOutcome, string> = {
  thin: 'Thin',
  good: 'Good',
  dense: 'Dense',
};

interface SessionLogEditorProps {
  session: Session;
  onUpdateLog: (id: string, log: SessionLog) => Promise<void>;
}

export const SessionLogEditor: React.FC<SessionLogEditorProps> = ({ session, onUpdateLog }) => {
  const [notes, setNotes] = React.useState(session.logNotes ?? '');
  const [error, setError] = React.useState('');
  const [retry, setRetry] = React.useState<SessionLog>();
  const notesId = React.useId();

  const save = async (log: SessionLog) => {
    setRetry(undefined);
    setError('');

    try {
      await onUpdateLog(session.id, log);
    } catch (saveError) {
      console.error('Failed to save roll notes:', saveError);
      setRetry(log);
      setError('Roll notes could not be saved.');
    }
  };

  return (
    <div className="space-y-3">
      <span className="field-label block">Negatives</span>
      <Segmented
        label="Negative density"
        options={OUTCOME_OPTIONS}
        value={session.outcome}
        onChange={(value) => void save({ outcome: session.outcome === value ? undefined : value })}
      />
      <div className="space-y-2">
        <label htmlFor={notesId} className="field-label">Roll Notes</label>
        <textarea
          id={notesId}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          onBlur={() => {
            if (notes.trim() !== (session.logNotes ?? '')) {
              void save({ logNotes: notes });
            }
          }}
          rows={3}
          placeholder="How did the negatives turn out? What would you change next time?"
          className="input-field w-full resize-y"
        />
      </div>
      {notes.trim() !== (session.logNotes ?? '').trim() && <p className="text-sm">Unsaved edits</p>}
      {retry && <button className="btn" onClick={() => void save(retry)}>Retry</button>}
      {error ? <p className="text-sm text-accent-red" role="alert">{error}</p> : null}
    </div>
  );
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  onUpdateLog,
  onRunAgain,
  onSavePreset,
}) => {
  const [film, setFilm] = React.useState('');
  const [developer, setDeveloper] = React.useState('');
  const [limit, setLimit] = React.useState(24);
  const filtered = sessions.filter(({ recipe }) =>
    recipe.film.toLowerCase().includes(film.trim().toLowerCase()) &&
    recipe.developer.toLowerCase().includes(developer.trim().toLowerCase()));
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  if (sessions.length === 0) {
    return (
      <EmptyState
        icon={ClockIcon}
        title="No session history yet"
        subtitle="Run a development timer to build a local record of completed, partial, and aborted sessions."
              />
    );
  }

  return (
    <section aria-label="Session history" className="w-full space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <input className="input-field min-w-0" type="search" aria-label="Filter by film" placeholder="Film"
          value={film} onChange={event => { setFilm(event.target.value); setLimit(24); }} />
        <input className="input-field min-w-0" type="search" aria-label="Filter by developer" placeholder="Developer"
          value={developer} onChange={event => { setDeveloper(event.target.value); setLimit(24); }} />
      </div>
      {!filtered.length && <p role="status" className="py-8 text-center text-ui-gray">No matching sessions</p>}
      <AnimatePresence initial={false} mode="popLayout">
        {filtered.slice(0, limit).map((session) => {
          const expanded = expandedId === session.id;
          const status = STATUS_META[session.status];
          const durationSeconds = Math.max(0, Math.round((session.endTime - session.startTime) / 1000));
          const StatusIcon = status.Icon;

          return (
            <motion.article
              key={session.id}
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ ...ENTER, layout: SETTLE }}
              className="panel overflow-hidden [overflow-wrap:anywhere]"
            >
              <button
                type="button"
                onClick={() => setExpandedId((current) => (current === session.id ? null : session.id))}
                className="press-feedback flex w-full items-center gap-4 p-4 text-left md:px-5"
                aria-expanded={expanded}
              >
                <StatusIcon size={22} className={cn('shrink-0', status.className)} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold leading-tight tracking-tight">{session.recipe.film}</h3>
                  <span className="mt-0.5 block text-sm text-ui-gray">
                    {session.recipe.developer}{session.recipe.dilution !== 'N/A' ? ` ${session.recipe.dilution}` : ''}, ISO {session.recipe.iso}
                  </span>
                  <span className="nums mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ui-gray">
                    <span className={cn('font-medium', status.className)}>{status.label}</span>
                    {session.outcome ? <span className="badge">{OUTCOME_LABELS[session.outcome]}</span> : null}
                    <span>{DATE_FORMATTER.format(session.startTime)}</span>
                  </span>
                </span>
                <span className="nums hidden shrink-0 text-right text-sm text-ui-gray sm:block">
                  <span className="display-nums block text-xl text-white">{formatTime(durationSeconds)}</span>
                  <span>{session.phasesCompleted}/{session.recipe.phases.length} phases</span>
                </span>
                <ChevronDownIcon
                  size={20}
                  className={cn('shrink-0 text-ui-gray transition-transform duration-300', expanded && 'rotate-180')}
                />
              </button>

              <AnimatePresence initial={false}>
                {expanded ? (
                  <motion.div key="details" {...reveal}>
                    <div className="space-y-6 border-t border-dark-border p-4 md:p-5">
                      <dl className="nums grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                        {[
                          ['Started', DATE_FORMATTER.format(session.startTime)],
                          ['Finished', DATE_FORMATTER.format(session.endTime)],
                          ['Elapsed including pauses', formatTime(durationSeconds)],
                          ['Temperature', formatTemperature(session.recipe.tempC)],
                          ['Process', getProcessLabel(session.recipe.processMode)],
                          ['Phases finished', `${session.phasesCompleted} of ${session.recipe.phases.length}`],
                        ].map(([term, detail]) => (
                          <div key={term}>
                            <dt className="text-ui-gray">{term}</dt>
                            <dd className="mt-0.5 font-medium">{detail}</dd>
                          </div>
                        ))}
                      </dl>

                      <div>
                        <h4 className="font-bold">Phases</h4>
                        {session.run ? <div className="nums mt-1 space-y-0.5 text-sm text-ui-gray">
                          <p>Base → Scheduled · +{formatTime(session.run.compensationAddedSeconds)} reuse</p>
                          <p>{session.run.batch?.label ?? 'No batch recorded'}</p>
                          {session.run.trackingWarning && <p>{session.run.trackingWarning}</p>}
                        </div> : <p className="mt-1 text-sm text-ui-gray">Base recipe only · actual schedule and batch unknown</p>}
                        <ol className="mt-3 divide-y divide-dark-border">
                          {session.recipe.phases.map((phase, index) => (
                            <li key={`${session.id}-${phase.name}-${index}`} className="flex items-start justify-between gap-3 py-2.5">
                              <div className="min-w-0">
                                <p className="font-medium">{phase.name}</p>
                                {session.run?.outcomes.filter(event => event.index === index).map((event, i) =>
                                  <p key={i} className="nums text-sm text-ui-gray">{event.action} at {formatTime(event.elapsed)}</p>)}
                                {phase.agitation ? (
                                  <p className="text-sm text-ui-gray">{phase.agitation}</p>
                                ) : null}
                              </div>
                              <span className="nums shrink-0 font-medium">
                                {formatTime(phase.duration)}
                                {session.run?.timerPhases[index] && ' → ' + formatTime(session.run.timerPhases[index].duration)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      {session.recipe.notes ? (
                        <div className="text-sm">
                          <p className="text-ui-gray">Recipe Notes</p>
                          <p className="mt-0.5 leading-relaxed">{session.recipe.notes}</p>
                        </div>
                      ) : null}

                      {session.recipe.source ? (
                        <div className="text-sm">
                          <p className="text-ui-gray">Source</p>
                          <p className="mt-0.5 leading-relaxed">{session.recipe.source}</p>
                        </div>
                      ) : null}

                      {onUpdateLog ? (
                        <SessionLogEditor session={session} onUpdateLog={onUpdateLog} />
                      ) : null}

                      {onRunAgain || onSavePreset ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                          {onRunAgain && session.run ? (
                            <button type="button" className="btn btn-primary min-h-12" onClick={() => onRunAgain(session.recipe, session.run)}>
                              Repeat these times
                            </button>
                          ) : null}
                          {onRunAgain ? (
                            <button type="button" onClick={() => onRunAgain(session.recipe)} className="btn min-h-12">
                              {session.run ? 'Recalculate from recipe' : 'Run Again · base recipe'}
                            </button>
                          ) : null}
                          {onSavePreset ? (
                            <button type="button" onClick={() => void onSavePreset(session.recipe)} className="btn min-h-12">
                              Save as Preset
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.article>
          );
        })}
      </AnimatePresence>
      {filtered.length > limit && <button className="btn min-h-12 w-full" onClick={() => setLimit(limit + 24)}>Show more sessions</button>}
    </section>
  );
};
