import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Clock3, XCircle } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { cn, formatTime } from '../lib/utils';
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
    className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    Icon: CheckCircle2,
  },
  partial: {
    label: 'Partial',
    className: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    Icon: AlertTriangle,
  },
  aborted: {
    label: 'Aborted',
    className: 'border-accent-red/40 bg-accent-red/10 text-accent-red',
    Icon: XCircle,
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
      <p className="mono-label">Negatives</p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Negative density">
        {OUTCOME_OPTIONS.map(({ value, label }) => {
          const selected = session.outcome === value;

          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => void save({ outcome: selected ? undefined : value })}
              className={cn(
                'utilitarian-button px-3 py-2 text-xs font-mono uppercase tracking-widest',
                selected && 'bg-white text-black border-white',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="space-y-2">
        <label htmlFor={notesId} className="mono-label">Roll Notes</label>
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
          className="utilitarian-input w-full resize-y"
        />
      </div>
      {notes.trim() !== (session.logNotes ?? '').trim() && <p className="text-xs">Unsaved edits</p>}
      {retry && <button className="utilitarian-button" onClick={() => void save(retry)}>Retry</button>}
      {error ? <p className="text-xs font-mono text-accent-red" role="alert">{error}</p> : null}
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
        icon={Clock3}
        title="No session history yet"
        subtitle="Run a development timer to build a local record of completed, partial, and aborted sessions."
        className="max-w-3xl"
      />
    );
  }

  return (
    <section
      aria-label="Session history"
      className="grid w-full max-w-3xl grid-cols-1 gap-4 md:max-w-5xl md:grid-cols-2 md:items-start"
    >
      <div className="grid gap-3 md:col-span-2 sm:grid-cols-2">
        <input className="utilitarian-input min-w-0" type="search" aria-label="Filter by film" placeholder="Filter by film"
          value={film} onChange={event => { setFilm(event.target.value); setLimit(24); }} />
        <input className="utilitarian-input min-w-0" type="search" aria-label="Filter by developer" placeholder="Filter by developer"
          value={developer} onChange={event => { setDeveloper(event.target.value); setLimit(24); }} />
      </div>
      {!filtered.length && <p role="status">No matching sessions</p>}
      <AnimatePresence initial={false}>
        {filtered.slice(0, limit).map((session) => {
          const expanded = expandedId === session.id;
          const status = STATUS_META[session.status];
          const durationSeconds = Math.max(0, Math.round((session.endTime - session.startTime) / 1000));
          const StatusIcon = status.Icon;

          return (
            <motion.article
              key={session.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="utilitarian-border bg-dark-panel overflow-hidden [overflow-wrap:anywhere]"
            >
              <button
                type="button"
                onClick={() => setExpandedId((current) => (current === session.id ? null : session.id))}
                className="press-feedback flex w-full items-start justify-between gap-4 p-4 text-left md:p-5"
                aria-expanded={expanded}
              >
                <div className="min-w-0 space-y-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold uppercase tracking-tight text-white">
                        {session.recipe.film}
                      </h3>
                      <span className={cn('inline-flex items-center gap-1 border px-2 py-1 text-[10px] font-mono uppercase tracking-[0.18em]', status.className)}>
                        <StatusIcon size={12} />
                        {status.label}
                      </span>
                      {session.outcome ? (
                        <span className="inline-flex items-center border border-dark-border px-2 py-1 text-[10px] font-mono uppercase tracking-[0.18em] text-ui-gray">
                          {OUTCOME_LABELS[session.outcome]}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-red">
                      {session.recipe.developer} • {session.recipe.dilution} • ISO {session.recipe.iso}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-mono uppercase tracking-widest text-ui-gray">
                    <span>{DATE_FORMATTER.format(session.startTime)}</span>
                    <span>{formatTime(durationSeconds)}</span>
                    <span>{session.phasesCompleted}/{session.recipe.phases.length} phases</span>
                    <span>{getProcessLabel(session.recipe.processMode)}</span>
                  </div>
                </div>

                <div className="mt-1 shrink-0 text-ui-gray">
                  {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </div>
              </button>

              <AnimatePresence initial={false}>
                {expanded ? (
                  <motion.div
                    key="details"
                    layout
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: 'easeInOut' }}
                    className="overflow-hidden border-t border-dark-border"
                  >
                    <div className="space-y-5 p-4 md:p-5">
                      <div className="grid gap-4 text-xs font-mono uppercase tracking-widest text-ui-gray md:grid-cols-2">
                        <div className="space-y-1">
                          <p className="mono-label">Started</p>
                          <p>{DATE_FORMATTER.format(session.startTime)}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="mono-label">Finished</p>
                          <p>{DATE_FORMATTER.format(session.endTime)}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="mono-label">Elapsed including pauses</p>
                          <p>{formatTime(durationSeconds)}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="mono-label">Temperature</p>
                          <p>{formatTemperature(session.recipe.tempC)}</p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <p className="mono-label">Phases</p>
                        {session.run ? <div className="text-sm space-y-1">
                          <p>Base → Scheduled · +{formatTime(session.run.compensationAddedSeconds)} reuse</p>
                          <p>{session.run.batch?.label ?? 'No batch recorded'}</p>
                          {session.run.trackingWarning && <p>{session.run.trackingWarning}</p>}
                        </div> : <p className="text-sm">Base recipe only · actual schedule and batch unknown</p>}
                        <div className="space-y-2">
                          {session.recipe.phases.map((phase, index) => (
                            <div
                              key={`${session.id}-${phase.name}-${index}`}
                              className="flex items-start justify-between gap-3 border border-dark-border bg-black/20 px-3 py-2"
                            >
                              <div className="min-w-0 space-y-1">
                                <p className="text-xs font-mono uppercase tracking-widest text-white">
                                  {phase.name}
                                </p>
                                {session.run?.outcomes.filter(event => event.index === index).map((event, i) =>
                                  <p key={i} className="text-xs text-ui-gray">{event.action} at {formatTime(event.elapsed)}</p>)}
                                {phase.agitation ? (
                                  <p className="text-xs leading-relaxed text-ui-gray">{phase.agitation}</p>
                                ) : null}
                              </div>
                              <span className="shrink-0 text-xs font-mono uppercase tracking-widest text-ui-gray">
                                {formatTime(phase.duration)}
                                {session.run?.timerPhases[index] && ' → ' + formatTime(session.run.timerPhases[index].duration)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {session.recipe.notes ? (
                        <div className="space-y-1">
                          <p className="mono-label">Recipe Notes</p>
                          <p className="text-sm leading-relaxed text-ui-gray">{session.recipe.notes}</p>
                        </div>
                      ) : null}

                      {session.recipe.source ? (
                        <div className="space-y-1">
                          <p className="mono-label">Source</p>
                          <p className="text-sm leading-relaxed text-ui-gray">{session.recipe.source}</p>
                        </div>
                      ) : null}

                      {onUpdateLog ? (
                        <SessionLogEditor session={session} onUpdateLog={onUpdateLog} />
                      ) : null}

                      {onRunAgain || onSavePreset ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                          {onRunAgain && session.run && <button type="button" className="utilitarian-button px-4 py-3"
                            onClick={() => onRunAgain(session.recipe, session.run)}>Repeat these times</button>}
                          {onRunAgain ? (
                            <button
                              type="button"
                              onClick={() => onRunAgain(session.recipe)}
                              className="utilitarian-button px-4 py-3 text-xs font-mono uppercase tracking-widest"
                            >
                              {session.run ? 'Recalculate from recipe' : 'Run Again · base recipe'}
                            </button>
                          ) : null}
                          {onSavePreset ? (
                            <button
                              type="button"
                              onClick={() => void onSavePreset(session.recipe)}
                              className="utilitarian-button px-4 py-3 text-xs font-mono uppercase tracking-widest"
                            >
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
      {filtered.length > limit && <button className="utilitarian-button md:col-span-2" onClick={() => setLimit(limit + 24)}>Show more sessions</button>}
    </section>
  );
};
