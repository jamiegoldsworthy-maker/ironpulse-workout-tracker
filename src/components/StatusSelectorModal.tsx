import React from 'react';
import { Check } from 'lucide-react';
import { ScheduleStatus } from '../types/workout';
import {
  SCHEDULE_STATUS_META,
  SCHEDULE_STATUS_OPTIONS,
  normalizeScheduleStatus,
} from '../utils/scheduleStatus';
import { Sheet, SheetHeader } from './Sheet';
import { StatusPill } from './StatusPill';

export interface StatusSelectorModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  currentStatus: ScheduleStatus;
  onSelect: (nextStatus: ScheduleStatus) => void;
  onClose: () => void;
}

export const StatusSelectorModal: React.FC<StatusSelectorModalProps> = ({
  open,
  title,
  subtitle,
  currentStatus,
  onSelect,
  onClose,
}) => {
  const normalized = normalizeScheduleStatus(currentStatus);

  return (
    <Sheet open={open} onClose={onClose} tier="nested" maxWidthClass="max-w-xs">
      <SheetHeader
        title={title}
        subtitle={
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Workout Status
            </span>
            {subtitle && <div className="truncate">{subtitle}</div>}
          </div>
        }
        onClose={onClose}
        closeLabel="Close status selector"
        className="px-4 py-3.5"
      />

      <div className="p-4 space-y-2 overflow-y-auto">
        {SCHEDULE_STATUS_OPTIONS.map((st) => {
          const meta = SCHEDULE_STATUS_META[st];
          const isSelected = normalized === st;
          return (
            <button
              key={st}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onSelect(st);
                onClose();
              }}
              className={`tactile-btn w-full min-h-11 text-left px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition-colors ${
                isSelected
                  ? 'bg-orange-500/10 border-orange-500/50'
                  : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-700/70 hover:border-orange-500/40'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <StatusPill status={st} size="xs" label={meta.label} />
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {meta.description}
                </div>
              </div>
              {isSelected && <Check className="w-4 h-4 text-orange-500 shrink-0" />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};
