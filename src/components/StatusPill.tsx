import React from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Coffee,
  Play,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { LogStatus, ScheduleStatus } from '../types/workout';

export type StatusPillStatus =
  | LogStatus
  | ScheduleStatus
  | 'Completed'
  | 'Modified'
  | 'Skipped'
  | 'Not Started'
  | 'Pending'
  | 'In Progress'
  | 'Rest';

export interface StatusPillProps {
  status: StatusPillStatus;
  size?: 'xs' | 'sm' | 'md';
  label?: string;
  showIcon?: boolean;
  showLabel?: boolean;
  interactive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

interface StatusStyleConfig {
  label: string;
  classes: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STATUS_CONFIG: Record<
  'completed' | 'modified' | 'skipped' | 'not_started' | 'pending' | 'in_progress' | 'rest',
  StatusStyleConfig
> = {
  completed: {
    label: 'Completed',
    classes:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    icon: CheckCircle2,
  },
  modified: {
    label: 'Modified',
    classes:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
    icon: SlidersHorizontal,
  },
  skipped: {
    label: 'Skipped',
    classes:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    icon: SkipForward,
  },
  not_started: {
    label: 'Not Started',
    classes:
      'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300/80 dark:border-slate-700',
    icon: Circle,
  },
  pending: {
    label: 'Pending',
    classes:
      'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300/80 dark:border-slate-700',
    icon: Clock,
  },
  in_progress: {
    label: 'In Progress',
    classes:
      'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35',
    icon: Play,
  },
  rest: {
    label: 'Rest',
    classes:
      'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    icon: Coffee,
  },
};

function normalizePillKey(
  status: StatusPillStatus
): keyof typeof STATUS_CONFIG {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'completed' || s === 'complete') return 'completed';
  if (s === 'modified') return 'modified';
  if (s === 'skipped' || s === 'skip') return 'skipped';
  if (s === 'in_progress' || s === 'in progress') return 'in_progress';
  if (s === 'not started' || s === 'not_started') return 'not_started';
  if (s === 'rest') return 'rest';
  return 'pending';
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', { pill: string; icon: string }> = {
  xs: {
    pill: 'px-2 py-0.5 text-[10px] gap-1',
    icon: 'w-3 h-3 shrink-0',
  },
  sm: {
    pill: 'px-2.5 py-1 text-[11px] gap-1.5',
    icon: 'w-3.5 h-3.5 shrink-0',
  },
  md: {
    pill: 'px-3 py-1.5 text-xs gap-1.5 min-h-9',
    icon: 'w-4 h-4 shrink-0',
  },
};

export const StatusPill: React.FC<StatusPillProps> = ({
  status,
  size = 'sm',
  label,
  showIcon = true,
  showLabel = true,
  interactive = false,
  onClick,
  title,
  ariaLabel,
  className = '',
}) => {
  const cfg = STATUS_CONFIG[normalizePillKey(status)];
  const Icon = cfg.icon;
  const sizeCfg = SIZE_CLASSES[size];
  const displayLabel = label ?? cfg.label;

  const baseClass = `inline-flex items-center justify-center rounded-full border font-semibold leading-none whitespace-nowrap select-none ${sizeCfg.pill} ${cfg.classes} ${
    interactive || onClick
      ? 'tactile-pill cursor-pointer hover:brightness-95 dark:hover:brightness-110 transition-all'
      : ''
  } ${className}`.trim();

  if (interactive || onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title ?? displayLabel}
        aria-label={ariaLabel ?? `Status: ${displayLabel}`}
        className={baseClass}
      >
        {showIcon && <Icon className={sizeCfg.icon} />}
        {showLabel && <span>{displayLabel}</span>}
      </button>
    );
  }

  return (
    <span title={title} className={baseClass}>
      {showIcon && <Icon className={sizeCfg.icon} />}
      {showLabel && <span>{displayLabel}</span>}
    </span>
  );
};
