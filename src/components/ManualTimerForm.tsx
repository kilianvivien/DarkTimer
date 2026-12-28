import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Trash2, Play } from 'lucide-react';
import { ENTER, SETTLE } from '../lib/motion';
import { formatTime } from '../lib/utils';
import {
  AgitationMode,
  DevPhase,
  DevRecipe,
  ProcessMode,
  getAgitationDescription,
  getAgitationLabel,
} from '../services/recipe';
import type { UserSettings } from '../services/userSettings';
import { getDefaultTemperatureForMode } from '../services/settings';
import {
  DEVELOPER_OPTIONS,
  DILUTION_OPTIONS,
  FILM_STOCK_OPTIONS,
  ISO_OPTIONS,
  filterCatalogByProcessMode,
} from '../services/searchCatalog';
import type { Preset } from '../services/presetTypes';
import { DurationInput } from './DurationInput';
import { PhaseBar } from './PhaseBar';
import { ProcessModeSwitch } from './ProcessModeSwitch';
import { SearchableField } from './SearchableField';
import { TemperatureInput } from './TemperatureInput';
import { ThemedSelectField } from './ThemedSelectField';

interface ManualTimerFormProps {
  draft?: Partial<ManualFormState>;
  onDraft?: (draft: ManualFormState) => void;
  editingPreset?: Preset | null;
  onCancelEdit?: () => void;
  onStart: (recipe: DevRecipe) => void;
  onSavePreset: (recipe: DevRecipe) => Promise<void>;
  onUpdatePreset?: (id: string, recipe: DevRecipe) => Promise<void>;
  settings: UserSettings;
}

const AGITATION_OPTIONS: AgitationMode[] = ['every-60s', 'every-30s', 'stand'];
const ISO_SELECT_OPTIONS = ISO_OPTIONS.map(String);

let phaseKeyCount = 0;
const createPhaseKey = () => `phase-${(phaseKeyCount += 1)}`;

const createBwPhases = (s: UserSettings): DevPhase[] => [
  { name: 'Developer', duration: s.defaultBwDeveloper, agitationMode: 'every-60s' },
  { name: 'Stop Bath', duration: s.defaultStopBath, agitationMode: 'stand' },
  { name: 'Fixer', duration: s.defaultFixer, agitationMode: 'every-60s' },
  { name: 'Wash', duration: s.defaultWash, agitationMode: 'stand' },
];

const createColorPhases = (s: UserSettings): DevPhase[] => [
  { name: 'Developer', duration: s.defaultColorDeveloper, agitationMode: 'every-60s' },
  { name: 'Blix', duration: s.defaultColorBlix, agitationMode: 'every-60s' },
  { name: 'Wash', duration: s.defaultColorWash, agitationMode: 'stand' },
];

export interface ManualFormState {
  film: string;
  developer: string;
  dilution: string;
  iso: number;
  processMode: ProcessMode;
  tempC: number;
  phases: DevPhase[];
}

function clonePhases(phases: DevPhase[]): DevPhase[] {
  return phases.map((phase) => ({ ...phase }));
}

function buildInitialFormState(settings: UserSettings, preset?: Preset | null): ManualFormState {
  if (!preset) {
    return {
      film: '',
      developer: '',
      dilution: '',
      iso: 400,
      processMode: 'bw',
      tempC: getDefaultTemperatureForMode('bw', settings),
      phases: createBwPhases(settings),
    };
  }

  return {
    film: preset.film,
    developer: preset.developer,
    dilution: preset.dilution === 'N/A' ? '' : preset.dilution,
    iso: preset.iso,
    processMode: preset.processMode,
    tempC: preset.tempC,
    phases: clonePhases(preset.phases),
  };
}

export const ManualTimerForm: React.FC<ManualTimerFormProps> = ({
  draft, onDraft,
  editingPreset = null,
  onCancelEdit,
  onStart,
  onSavePreset,
  onUpdatePreset,
  settings,
}) => {
  const [initial] = useState(() => {
    const defaults = buildInitialFormState(settings, editingPreset);
    if (!draft || editingPreset) return defaults;
    return { ...defaults, ...draft, phases: draft.phases ?? (draft.processMode === 'color' ? createColorPhases(settings) : defaults.phases) };
  });
  const [film, setFilm] = useState(() => initial.film);
  const [developer, setDeveloper] = useState(() => initial.developer);
  const [dilution, setDilution] = useState(() => initial.dilution);
  const [iso, setIso] = useState(() => initial.iso);
  const [processMode, setProcessMode] = useState<ProcessMode>(() => initial.processMode);
  const [tempC, setTempC] = useState(() => initial.tempC);
  const [phases, setPhases] = useState<DevPhase[]>(() => initial.phases);
  // Phases have no id of their own; stable keys keep add and remove animations
  // on the right row.
  const [phaseKeys, setPhaseKeys] = useState(() => initial.phases.map(() => createPhaseKey()));
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const filmOptions = useMemo(
    () => filterCatalogByProcessMode(FILM_STOCK_OPTIONS, processMode),
    [processMode],
  );
  const developerOptions = useMemo(
    () => filterCatalogByProcessMode(DEVELOPER_OPTIONS, processMode),
    [processMode],
  );
  const isEditing = Boolean(editingPreset);

  useEffect(() => {
    if (!editingPreset && draft) return;
    const nextState = buildInitialFormState(settings, editingPreset);
    setFilm(nextState.film);
    setDeveloper(nextState.developer);
    setDilution(nextState.dilution);
    setIso(nextState.iso);
    setProcessMode(nextState.processMode);
    setTempC(nextState.tempC);
    setPhases(nextState.phases);
  }, [editingPreset, settings]);

  useEffect(() => {
    if (!editingPreset) onDraft?.({ film, developer, dilution, iso, processMode, tempC, phases });
  }, [editingPreset, film, developer, dilution, iso, processMode, tempC, phases, onDraft]);

  const handleProcessModeChange = (nextMode: ProcessMode) => {
    setProcessMode(nextMode);
    setTempC(getDefaultTemperatureForMode(nextMode, settings));
    setPhases(nextMode === 'color' ? createColorPhases(settings) : createBwPhases(settings));
  };

  const addPhase = () => {
    setPhases([...phases, { name: 'New Phase', duration: 60, agitationMode: 'stand' }]);
    setPhaseKeys([...phases.map((_, i) => phaseKeys[i] ?? createPhaseKey()), createPhaseKey()]);
  };

  const removePhase = (index: number) => {
    setPhases(phases.filter((_, i) => i !== index));
    setPhaseKeys(phaseKeys.filter((_, i) => i !== index));
  };

  const updatePhase = (
    index: number,
    field: keyof DevPhase,
    value: string | number | AgitationMode | null,
  ) => {
    const newPhases = [...phases];
    newPhases[index] = { ...newPhases[index], [field]: value };

    if (field === 'agitationMode') {
      const currentPhaseName = newPhases[index].name.trim().toLowerCase();
      const developerIndex = newPhases.findIndex((phase) => phase.name.trim().toLowerCase() === 'developer');

      if (currentPhaseName === 'developer') {
        newPhases.forEach((phase, phaseIndex) => {
          if (phaseIndex !== index && phase.name.trim().toLowerCase() === 'fixer') {
            newPhases[phaseIndex] = { ...phase, agitationMode: value as AgitationMode | null };
          }
        });
      } else if (currentPhaseName === 'fixer' && developerIndex >= 0) {
        newPhases[index] = {
          ...newPhases[index],
          agitationMode: newPhases[developerIndex].agitationMode ?? 'stand',
        };
      }
    }

    setPhases(newPhases);
  };

  const buildRecipe = (): DevRecipe => ({
    film: film.trim() || 'Custom Film',
    developer: developer.trim() || 'Custom Dev',
    dilution: dilution.trim() || 'N/A',
    iso,
    tempC,
    processMode,
    phases: phases.map((phase) => {
      const agitationMode = phase.agitationMode ?? 'stand';

      return {
        ...phase,
        agitationMode,
        agitation: getAgitationDescription(agitationMode),
      };
    }),
    notes: 'Manual entry',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStart(buildRecipe());
  };

  const totalSeconds = phases.reduce((sum, phase) => sum + phase.duration, 0);

  const handleSave = async () => {
    setIsSavingPreset(true);
    try {
      if (isEditing && editingPreset && onUpdatePreset) {
        await onUpdatePreset(editingPreset.id, buildRecipe());
      } else {
        await onSavePreset(buildRecipe());
      }
    } finally {
      setIsSavingPreset(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full space-y-5 md:max-w-5xl xl:max-w-none"
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-6">
      <section aria-label="Recipe" className="panel grid grid-cols-2 gap-4 p-4 md:p-5 lg:sticky lg:top-20 lg:z-10 lg:has-[[aria-expanded=true]]:z-30">
        <div className="col-span-2">
          <SearchableField
            label="Film Stock"
            options={filmOptions}
            placeholder={processMode === 'bw' ? 'e.g. HP5 Plus' : 'e.g. Portra 400'}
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
            placeholder={processMode === 'bw' ? 'e.g. ID-11' : 'e.g. C-41'}
            value={developer}
            onChange={setDeveloper}
          />
        </div>
        <SearchableField
          label="Dilution"
          options={DILUTION_OPTIONS}
          placeholder="e.g. 1+1"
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
      </section>

      <section aria-label="Phases" className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold tracking-tight">Baths</h2>
          <button type="button" onClick={addPhase} className="btn btn-quiet -mr-2 text-accent-red">
            <Plus size={18} />
            <span>Add Phase</span>
          </button>
        </div>

        <ol className="space-y-2">
          <AnimatePresence mode="popLayout" initial={false}>
            {phases.map((phase, i) => (
              <motion.li
                key={phaseKeys[i] ?? i}
                layout="position"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
                transition={{ ...ENTER, layout: SETTLE }}
                className="panel grid grid-cols-2 items-end gap-x-3 gap-y-2 p-3 md:grid-cols-[minmax(0,1fr)_11rem_9.5rem_2.75rem] md:p-4"
              >
                <div className="col-span-2 flex items-center gap-2 md:contents">
                  <input
                    type="text"
                    aria-label={`Phase ${i + 1} name`}
                    value={phase.name}
                    onChange={(e) => updatePhase(i, 'name', e.target.value)}
                    className="mobile-form-control-inline min-h-11 w-full min-w-0 flex-1 rounded-md border-b border-transparent bg-transparent px-1 font-bold hover:border-dark-border focus:border-accent-red focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removePhase(i)}
                    className="icon-btn md:order-last"
                    aria-label={`Remove ${phase.name || 'phase'}`}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
                <div className="space-y-1.5">
                  <span className="field-label block">Time</span>
                  <DurationInput
                    label={phase.name || 'phase'}
                    value={phase.duration}
                    onChange={(seconds) => updatePhase(i, 'duration', seconds)}
                  />
                </div>
                <ThemedSelectField
                  label="Agitation"
                  options={AGITATION_OPTIONS}
                  value={phase.agitationMode ?? 'stand'}
                  getOptionLabel={(option) => getAgitationLabel(option as AgitationMode)}
                  onChange={(value) => updatePhase(i, 'agitationMode', value as AgitationMode)}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>

      </section>
      </div>

        {/* Stays above the bottom bar, so Start is always in thumb reach. */}
        <div className="start-bar sticky bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.25rem)] z-20 space-y-3 rounded-2xl border border-dark-border bg-dark-panel p-3 md:bottom-4 md:p-4">
          <PhaseBar phases={phases} />
          <div className="flex items-center gap-2">
            <p className="mr-auto pl-1">
              <span className="display-nums block text-xl">{formatTime(totalSeconds)}</span>
              <span className="block text-xs text-ui-gray">Total</span>
            </p>
            {isEditing && onCancelEdit ? (
              <button type="button" onClick={onCancelEdit} className="btn btn-quiet min-h-12">Cancel</button>
            ) : null}
            <button
              type="button"
              disabled={isSavingPreset}
              onClick={() => void handleSave()}
              className="btn min-h-12"
              aria-label={isSavingPreset ? undefined : isEditing ? 'Update preset' : 'Save to library'}
            >
              {isSavingPreset ? 'Saving…' : isEditing ? 'Update' : 'Save'}
            </button>
            <button type="submit" className="btn btn-primary min-h-12 sm:px-8" aria-label="Start session">
              <Play size={18} fill="currentColor" />
              <span>Start</span>
            </button>
          </div>
        </div>
    </form>
  );
};
