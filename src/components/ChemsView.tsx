import React, { useMemo, useState } from 'react';
import { BottleIcon, CloseIcon, PencilIcon, PlusIcon, TrashIcon, WarningIcon } from './icons';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { ENTER, SETTLE, reveal } from '../lib/motion';
import { PageHeader } from './PageHeader';
import { Segmented } from './Segmented';
import { EmptyState } from './EmptyState';
import { SearchableField } from './SearchableField';
import type { StoredChem, ChemType, ChemProcessMode } from '../services/chemTypes';
import { DEVELOPER_OPTIONS, FIXER_OPTIONS } from '../services/searchCatalog';
import type { SearchableOption } from '../services/searchCatalog';

interface ChemsViewProps {
  chems: StoredChem[];
  onAdd: (data: Omit<StoredChem, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<Omit<StoredChem, 'id' | 'createdAt'>>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onIncrement: (id: string) => Promise<void>;
}

type ChemWarning = 'rolls' | 'expiry' | null;

function getChemWarning(chem: StoredChem): ChemWarning {
  if (chem.maxRolls !== null && chem.rollCount >= chem.maxRolls) return 'rolls';

  if (chem.expirationDate !== null) {
    const daysUntilExpiry = (chem.expirationDate - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysUntilExpiry <= 7) return 'expiry';
  }

  return null;
}

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function formatDateValue(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function parseDateInput(value: string): number | null {
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d.getTime();
}

const PROCESS_MODE_LABELS: Record<ChemProcessMode, string> = {
  bw: 'B&W',
  color: 'Color - C41/ECN2',
  neutral: 'Slide - E6',
};

const PROCESS_MODE_CHOICES: { value: ChemProcessMode; label: string }[] = [
  { value: 'bw', label: 'B&W' },
  { value: 'color', label: 'Color' },
  { value: 'neutral', label: 'Slide' },
];

const TYPE_LABELS: Record<ChemType, string> = {
  developer: 'Developer',
  fixer: 'Fixer',
};

const TYPE_CHOICES: { value: ChemType; label: string }[] = [
  { value: 'developer', label: 'Developer' },
  { value: 'fixer', label: 'Fixer' },
];

interface AddChemFormData {
  name: string;
  type: ChemType;
  processMode: ChemProcessMode;
  mixDate: string;
  expirationDate: string;
  maxRolls: string;
  notes: string;
}

const EMPTY_FORM: AddChemFormData = {
  name: '',
  type: 'developer',
  processMode: 'bw',
  mixDate: formatDateValue(Date.now()),
  expirationDate: '',
  maxRolls: '',
  notes: '',
};

const SLIDE_PROCESS_KEYWORDS = ['e6', 'slide', 'reversal'];

function isSlideChemOption(option: SearchableOption): boolean {
  return option.keywords?.some((keyword) => SLIDE_PROCESS_KEYWORDS.includes(keyword.toLowerCase())) ?? false;
}

function getChemNameOptions(type: ChemType, processMode: ChemProcessMode): SearchableOption[] {
  const options = type === 'developer' ? DEVELOPER_OPTIONS : FIXER_OPTIONS;

  return options.filter((option) => {
    if (!option.processModes) {
      return true;
    }

    const isSlideOption = isSlideChemOption(option);

    if (processMode === 'bw') {
      return option.processModes.includes('bw');
    }

    if (processMode === 'neutral') {
      return isSlideOption;
    }

    return option.processModes.includes('color') && !isSlideOption;
  });
}

interface ChemFormFieldsProps {
  form: AddChemFormData;
  setField: <K extends keyof AddChemFormData>(key: K, value: AddChemFormData[K]) => void;
}

/** Shared by the add form and the inline editor. */
const ChemFormFields: React.FC<ChemFormFieldsProps> = ({ form, setField }) => {
  const nameOptions = useMemo(
    () => getChemNameOptions(form.type, form.processMode),
    [form.processMode, form.type],
  );

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <SearchableField
          label="Name *"
          options={nameOptions}
          placeholder={form.type === 'developer' ? 'e.g. HC-110, Rodinal' : 'e.g. Ilford Rapid Fixer'}
          value={form.name}
          onChange={(value) => setField('name', value)}
        />
      </div>
      <div className="space-y-1.5">
        <span className="field-label block">Type</span>
        <Segmented label="Type" options={TYPE_CHOICES} value={form.type} onChange={(value) => setField('type', value)} />
      </div>
      <div className="space-y-1.5">
        <span className="field-label block">Process</span>
        <Segmented
          label="Process"
          options={PROCESS_MODE_CHOICES}
          value={form.processMode}
          onChange={(value) => setField('processMode', value)}
        />
      </div>
      <label className="block min-w-0 space-y-1.5">
        <span className="field-label block">Mixed Date *</span>
        <input
          type="date"
          value={form.mixDate}
          onChange={(e) => setField('mixDate', e.target.value)}
          className="input-field mobile-form-control-inline w-full"
          required
        />
      </label>
      <label className="block min-w-0 space-y-1.5">
        <span className="field-label block">Expiration Date</span>
        <input
          type="date"
          value={form.expirationDate}
          onChange={(e) => setField('expirationDate', e.target.value)}
          className="input-field mobile-form-control-inline w-full"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="field-label block">Capacity (max rolls)</span>
        <input
          type="number"
          value={form.maxRolls}
          onChange={(e) => setField('maxRolls', e.target.value)}
          className="input-field mobile-form-control-inline w-full"
          placeholder="e.g. 24"
          min="1"
        />
      </label>
      <label className="block space-y-1.5 sm:col-span-2">
        <span className="field-label block">Notes</span>
        <textarea
          value={form.notes}
          onChange={(e) => setField('notes', e.target.value)}
          className="input-field mobile-form-control-inline w-full resize-none"
          rows={2}
          placeholder="Dilution, batch number, temperature…"
        />
      </label>
    </div>
  );
};

interface ChemCardProps {
  chem: StoredChem;
  warning: ChemWarning;
  onIncrement: () => void;
  onUpdate: (patch: Partial<Omit<StoredChem, 'id' | 'createdAt'>>) => Promise<void>;
  onDelete: () => void;
  isDeleting: boolean;
  confirmDeleteId: string | null;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const ChemCard: React.FC<ChemCardProps> = ({
  chem,
  warning,
  onIncrement,
  onUpdate,
  onDelete,
  isDeleting,
  confirmDeleteId,
  onConfirmDelete,
  onCancelDelete,
}) => {
  const isConfirming = confirmDeleteId === chem.id;
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<AddChemFormData>({
    name: chem.name,
    type: chem.type,
    processMode: chem.processMode,
    mixDate: formatDateValue(chem.mixDate),
    expirationDate: chem.expirationDate ? formatDateValue(chem.expirationDate) : '',
    maxRolls: chem.maxRolls != null ? String(chem.maxRolls) : '',
    notes: chem.notes,
  });
  const [isSaving, setIsSaving] = useState(false);
  const setEditField = <K extends keyof AddChemFormData>(key: K, value: AddChemFormData[K]) => {
    setEditForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.name.trim()) return;
    setIsSaving(true);
    try {
      await onUpdate({
        name: editForm.name.trim(),
        type: editForm.type,
        processMode: editForm.processMode,
        mixDate: parseDateInput(editForm.mixDate) ?? chem.mixDate,
        expirationDate: editForm.expirationDate ? parseDateInput(editForm.expirationDate) : null,
        maxRolls: editForm.maxRolls ? parseInt(editForm.maxRolls, 10) || null : null,
        notes: editForm.notes.trim(),
      });
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.16 } }}
      transition={{ ...ENTER, layout: SETTLE }}
      className="panel p-4 md:p-5"
    >
      <AnimatePresence mode="wait" initial={false}>
        {isEditing ? (
          <motion.form
            key="edit"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onSubmit={(e) => void handleEditSubmit(e)}
            className="space-y-5"
          >
            <h3 className="text-lg font-bold">Edit {chem.name}</h3>
            <ChemFormFields form={editForm} setField={setEditField} />
            <div className="flex gap-2">
              <button type="submit" disabled={isSaving || !editForm.name.trim()} className="btn btn-primary min-h-12 flex-1 sm:flex-none sm:px-8">
                {isSaving ? 'Saving…' : 'Save Changes'}
              </button>
              <button type="button" onClick={() => setIsEditing(false)} className="btn btn-quiet min-h-12" aria-label="Cancel edit">
                Cancel
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.div
            key="view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{chem.name || '—'}</h3>
                <p className="mt-1 text-sm text-ui-gray">
                  {TYPE_LABELS[chem.type]}, {PROCESS_MODE_LABELS[chem.processMode]}
                </p>
              </div>
              <div className="-mr-2 -mt-1 flex shrink-0 items-center">
                <button type="button" onClick={() => setIsEditing(true)} className="icon-btn" aria-label={`Edit ${chem.name}`} title="Edit">
                  <PencilIcon size={18} />
                </button>
                <button type="button" onClick={onConfirmDelete} className="icon-btn" aria-label={`Delete ${chem.name}`} title="Delete">
                  <TrashIcon size={18} />
                </button>
              </div>
            </div>

            {warning ? (
              <p className="mt-3 flex items-center gap-2 text-sm font-medium text-amber-300">
                <WarningIcon size={16} className="shrink-0" />
                {warning === 'rolls'
                  ? 'Roll limit reached'
                  : chem.expirationDate !== null && chem.expirationDate < Date.now() ? 'Expired' : 'Expiring soon'}
              </p>
            ) : null}

            <div className="mt-5 flex items-end justify-between gap-4">
              <p>
                <span className={cn('display-nums text-4xl', warning === 'rolls' && 'text-amber-300')}>
                  <motion.span
                    key={chem.rollCount}
                    initial={{ opacity: 0.2, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={SETTLE}
                    className="inline-block"
                  >
                    {chem.rollCount}
                  </motion.span>
                </span>
                <span className="nums ml-2 text-ui-gray">
                  {chem.maxRolls !== null ? `of ${chem.maxRolls} rolls` : chem.rollCount === 1 ? 'roll' : 'rolls'}
                </span>
              </p>
              <button type="button" onClick={onIncrement} className="btn shrink-0" aria-label={`Increment roll count for ${chem.name}`}>
                <PlusIcon size={18} />
                Roll
              </button>
            </div>
            {chem.maxRolls !== null ? (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-dark-border">
                <motion.div
                  className={cn('h-full origin-left rounded-full', warning === 'rolls' ? 'bg-amber-400' : 'bg-accent-red')}
                  initial={false}
                  animate={{ scaleX: Math.min(1, chem.rollCount / chem.maxRolls) }}
                  transition={SETTLE}
                />
              </div>
            ) : null}

            <p className="nums mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ui-gray">
              <span>Mixed {DATE_FORMATTER.format(chem.mixDate)}</span>
              {chem.expirationDate ? <span>Expires {DATE_FORMATTER.format(chem.expirationDate)}</span> : null}
            </p>
            {chem.notes ? <p className="mt-3 text-sm leading-relaxed [overflow-wrap:anywhere]">{chem.notes}</p> : null}

            <AnimatePresence initial={false}>
              {isConfirming ? (
                <motion.div {...reveal}>
                  <div className="mt-4 flex items-center gap-2 border-t border-dark-border pt-3">
                    <span className="min-w-0 flex-1 text-sm font-medium">Delete this batch?</span>
                    <button type="button" onClick={onCancelDelete} className="btn btn-quiet" aria-label="Cancel delete">Cancel</button>
                    <button
                      type="button"
                      onClick={onDelete}
                      disabled={isDeleting}
                      className="btn btn-danger"
                      aria-label={`Confirm delete ${chem.name}`}
                    >
                      Delete
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
};

export const ChemsView: React.FC<ChemsViewProps> = ({
  chems,
  onAdd,
  onUpdate,
  onDelete,
  onIncrement,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState<AddChemFormData>(EMPTY_FORM);
  const [isAdding, setIsAdding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const setField = <K extends keyof AddChemFormData>(key: K, value: AddChemFormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    setIsAdding(true);
    try {
      const mixTs = parseDateInput(form.mixDate) ?? Date.now();
      const expiryTs = form.expirationDate ? parseDateInput(form.expirationDate) : null;
      const maxRolls = form.maxRolls ? parseInt(form.maxRolls, 10) || null : null;

      await onAdd({
        name: form.name.trim(),
        type: form.type,
        processMode: form.processMode,
        mixDate: mixTs,
        expirationDate: expiryTs,
        rollCount: 0,
        maxRolls,
        notes: form.notes.trim(),
      });

      setForm(EMPTY_FORM);
      setShowAddForm(false);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId((current) => (current === id ? null : current));
    } finally {
      setDeletingId((current) => (current === id ? null : current));
    }
  };

  return (
    <>
      <PageHeader
        title="Chemistry"
        subtitle="Age and roll count for every bottle on the shelf."
        action={
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            aria-expanded={showAddForm}
            className={cn('btn min-h-12', !showAddForm && 'text-accent-red')}
          >
            {showAddForm ? <CloseIcon size={18} /> : <PlusIcon size={18} />}
            {showAddForm ? 'Cancel' : 'Add Chemistry'}
          </button>
        }
      />

      <div className="w-full">
        <AnimatePresence initial={false}>
          {showAddForm ? (
            <motion.div {...reveal}>
              <form onSubmit={(e) => void handleAdd(e)} className="panel mb-4 space-y-5 p-4 md:p-6">
                <h2 className="text-xl font-bold tracking-tight">New batch</h2>
                <ChemFormFields form={form} setField={setField} />
                <button
                  type="submit"
                  disabled={isAdding || !form.name.trim()}
                  className="btn btn-primary min-h-12 w-full sm:w-auto sm:px-8"
                >
                  {isAdding ? 'Adding…' : 'Add batch'}
                </button>
              </form>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {chems.length === 0 && !showAddForm ? (
          <EmptyState
            icon={BottleIcon}
            title="No chemistry tracked yet"
            subtitle="Add a developer or fixer to track its age, roll count, and expiration."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-start">
            <AnimatePresence mode="popLayout" initial={false}>
              {chems.map((chem) => (
                <ChemCard
                  key={chem.id}
                  chem={chem}
                  warning={getChemWarning(chem)}
                  onIncrement={() => void onIncrement(chem.id)}
                  onUpdate={(patch) => onUpdate(chem.id, patch)}
                  onDelete={() => void handleDelete(chem.id)}
                  isDeleting={deletingId === chem.id}
                  confirmDeleteId={confirmDeleteId}
                  onConfirmDelete={() => setConfirmDeleteId(chem.id)}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </>
  );
};
