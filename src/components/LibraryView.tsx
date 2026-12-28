import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { pageVariants } from '../lib/motion';
import { Segmented } from './Segmented';
import { PresetLibrary } from './PresetLibrary';
import { HistoryView, type SessionLog } from './HistoryView';
import type { Preset } from '../services/presets';
import type { DevRecipe, Session } from '../services/recipe';

type LibraryTab = 'recipes' | 'history';

const TABS: { value: LibraryTab; label: string }[] = [
  { value: 'recipes', label: 'Recipes' },
  { value: 'history', label: 'History' },
];

interface LibraryViewProps {
  presets: Preset[];
  sessions: Session[];
  onSelect: (preset: Preset) => void;
  onDelete: (id: string) => Promise<void>;
  onEdit: (preset: Preset) => void;
  onShare?: (preset: Preset) => void;
  onUpdateSessionLog?: (id: string, log: SessionLog) => Promise<void>;
  onRunSessionAgain?: (recipe: DevRecipe, schedule?: Session['run']) => void;
  onSaveSessionPreset?: (recipe: DevRecipe) => Promise<void>;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  presets,
  sessions,
  onSelect,
  onDelete,
  onEdit,
  onShare,
  onUpdateSessionLog,
  onRunSessionAgain,
  onSaveSessionPreset,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>('recipes');
  const [tabDirection, setTabDirection] = useState(0);

  const switchTab = (tab: LibraryTab) => {
    if (tab === activeTab) return;
    setTabDirection(tab === 'history' ? 1 : -1);
    setActiveTab(tab);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <Segmented
        label="Library section"
        options={TABS}
        value={activeTab}
        onChange={switchTab}
        className="w-full md:max-w-sm"
      />

      <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
        <motion.div
          key={activeTab}
          custom={tabDirection}
          variants={pageVariants}
          initial="enter"
          animate="center"
          exit="exit"
        >
          {activeTab === 'recipes' ? (
            <PresetLibrary presets={presets} onSelect={onSelect} onDelete={onDelete} onEdit={onEdit} onShare={onShare} />
          ) : (
            <HistoryView
              sessions={sessions}
              onUpdateLog={onUpdateSessionLog}
              onRunAgain={onRunSessionAgain}
              onSavePreset={onSaveSessionPreset}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
