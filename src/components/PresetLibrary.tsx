import React, { useState } from 'react';
import { ClockIcon, PencilIcon, PlayIcon, ShareIcon, TrashIcon } from './icons';
import type { Preset } from '../services/presets';
import { motion, AnimatePresence } from 'motion/react';
import { formatTemperature, getProcessLabel } from '../services/recipe';
import { ENTER, SETTLE } from '../lib/motion';
import { formatTime } from '../lib/utils';
import { RecipeDial } from './RecipeDial';
import { EmptyState } from './EmptyState';

interface PresetLibraryProps {
  presets: Preset[];
  onEdit: (preset: Preset) => void;
  onSelect: (preset: Preset) => void;
  onDelete: (id: string) => Promise<void>;
  onShare?: (preset: Preset) => void;
}

export const PresetLibrary: React.FC<PresetLibraryProps> = ({
  presets,
  onEdit,
  onSelect,
  onDelete,
  onShare,
}) => {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeletingId(id);

    try {
      await onDelete(id);
      setConfirmDeleteId((current) => (current === id ? null : current));
    } finally {
      setDeletingId((current) => (current === id ? null : current));
    }
  };

  return (
    <section aria-label="Preset library" className="w-full">
      {presets.length === 0 ? (
        <EmptyState
          icon={ClockIcon}
          title="Your library is empty"
          subtitle="Save a recipe from Manual or Find and it will be one tap away here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <AnimatePresence mode="popLayout" initial={false}>
            {presets.map((preset) => {
              const total = preset.phases.reduce((sum, phase) => sum + phase.duration, 0);
              const confirming = confirmDeleteId === preset.id;

              return (
                <motion.article
                  key={preset.id}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.16 } }}
                  transition={{ ...ENTER, layout: SETTLE }}
                  className="panel flex flex-col p-4 md:p-5"
                >
                  <button
                    type="button"
                    onClick={() => onSelect(preset)}
                    className="press-feedback flex min-w-0 flex-1 flex-col rounded-lg text-left"
                    aria-label={`Start preset ${preset.film}, ${preset.developer}, ISO ${preset.iso}`}
                  >
                    <span className="flex w-full items-start justify-between gap-4">
                      <span className="min-w-0">
                        <h3 className="text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{preset.film}</h3>
                        <span className="mt-1 block text-ui-gray [overflow-wrap:anywhere]">
                          {preset.developer}{preset.dilution !== 'N/A' ? ` ${preset.dilution}` : ''}
                        </span>
                      </span>
                      <RecipeDial phases={preset.phases} />
                    </span>
                    <span className="nums mt-auto flex flex-wrap pt-3 gap-x-4 gap-y-1 text-sm text-ui-gray">
                      <span>ISO {preset.iso}</span>
                      <span>{formatTemperature(preset.tempC)}</span>
                      <span>{getProcessLabel(preset.processMode)}</span>
                      <span>{formatTime(total)} total</span>
                    </span>
                  </button>

                  <div className="mt-3 flex min-h-11 items-center gap-1">
                    {confirming ? (
                      <>
                        <span className="min-w-0 flex-1 text-sm font-medium">Delete this recipe?</span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn btn-quiet"
                          aria-label={`Cancel delete preset ${preset.film}`}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={(e) => void handleDelete(e, preset.id)}
                          disabled={deletingId === preset.id}
                          className="btn btn-danger"
                          aria-label={`Confirm delete preset ${preset.film}`}
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelect(preset)}
                          className="btn mr-auto text-accent-red"
                          aria-label={`Play preset ${preset.film}`}
                        >
                          <PlayIcon size={16} />
                          Start
                        </button>
                        {onShare ? (
                          <button
                            type="button"
                            onClick={() => onShare(preset)}
                            className="icon-btn"
                            aria-label={`Share preset ${preset.film}`}
                            title="Share"
                          >
                            <ShareIcon size={18} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onEdit(preset)}
                          className="icon-btn"
                          aria-label={`Edit preset ${preset.film}`}
                          title="Edit"
                        >
                          <PencilIcon size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(preset.id)}
                          className="icon-btn -mr-2"
                          aria-label={`Delete preset ${preset.film}`}
                          title="Delete"
                        >
                          <TrashIcon size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
};
