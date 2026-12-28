import React from 'react';
import { ProcessMode, getProcessLabel } from '../services/recipe';
import { Segmented } from './Segmented';

interface ProcessModeSwitchProps {
  value: ProcessMode;
  onChange: (mode: ProcessMode) => void;
}

const OPTIONS = (['bw', 'color'] as ProcessMode[]).map((value) => ({
  value,
  label: value === 'bw' ? 'B&W' : 'Color',
  ariaLabel: getProcessLabel(value),
}));

export const ProcessModeSwitch: React.FC<ProcessModeSwitchProps> = ({ value, onChange }) => (
  <div className="space-y-1.5">
    <span className="field-label block">Process</span>
    <Segmented label="Process" options={OPTIONS} value={value} onChange={onChange} />
  </div>
);
