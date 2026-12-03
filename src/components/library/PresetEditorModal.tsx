import React from 'react';
import { Sheet, SheetHeader } from '../Sheet';

export interface PresetEditorModalProps {
  open: boolean;
  isExistingPreset: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export const PresetEditorModal: React.FC<PresetEditorModalProps> = ({
  open,
  isExistingPreset,
  onClose,
  children,
}) => {
  return (
    <Sheet open={open} onClose={onClose} tier="primary" maxWidthClass="max-w-2xl">
      <SheetHeader
        title={isExistingPreset ? 'Edit Workout Preset' : 'Create Workout Preset'}
        subtitle="Configure exercises, default weights, sets, and timer settings"
        onClose={onClose}
        closeLabel="Close editor"
      />
      {children}
    </Sheet>
  );
};
