import React from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { ContextCategory } from '../../types/workout';
import { GoogleSyncStatus } from '../../lib/googleTasks';
import { formatReadableDate, shiftIsoDate } from '../../utils/calculations';
import { CONTEXT_CATEGORY_LIST } from '../../utils/scheduleStatus';
import { Sheet, SheetHeader } from '../Sheet';

export interface LogTopBarProps {
  activeDate: string;
  todayIso: string;
  isToday: boolean;
  isCompact: boolean;
  isSyncingTasks: boolean;
  googleSyncStatus: GoogleSyncStatus;
  pendingGoogleTasksCount: number;
  lastTasksSyncStatus?: 'success' | 'failed';
  editMenuOpen: boolean;
  hasAnyWorkoutsOrPlan: boolean;
  hasDraftWorkouts: boolean;
  onSelectDate: (date: string) => void;
  onSyncTasks: () => void;
  onOpenBiteSize: () => void;
  onToggleEditMenu: () => void;
  onCloseEditMenu: () => void;
  onResetToProgramPlan: () => void;
  onSwitchWorkout: () => void;
  onAddWorkout: (mode: 'add' | 'chain') => void;
  onAddDayFlag: (category: ContextCategory) => void;
}

export const LogTopBar: React.FC<LogTopBarProps> = ({
  activeDate,
  todayIso,
  isToday,
  isCompact,
  isSyncingTasks,
  googleSyncStatus,
  pendingGoogleTasksCount,
  lastTasksSyncStatus,
  editMenuOpen,
  hasAnyWorkoutsOrPlan,
  hasDraftWorkouts,
  onSelectDate,
  onSyncTasks,
  onOpenBiteSize,
  onToggleEditMenu,
  onCloseEditMenu,
  onResetToProgramPlan,
  onSwitchWorkout,
  onAddWorkout,
  onAddDayFlag,
}) => {
  const isBusy = isSyncingTasks || googleSyncStatus === 'syncing';
  const needsReauth = googleSyncStatus === 'needs_reauth';
  const hasQueued = pendingGoogleTasksCount > 0;
  const isSyncedClean =
    !needsReauth &&
    !hasQueued &&
    (googleSyncStatus === 'synced' || lastTasksSyncStatus === 'success');

  const syncTone = needsReauth
    ? 'bg-rose-500/15 border-rose-500/45 text-rose-600 dark:text-rose-400'
    : hasQueued
    ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-300';

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs ${
        isCompact ? 'p-2.5 sm:p-3' : 'p-3 sm:p-4'
      }`}
    >
      <div className="w-full flex flex-wrap items-center gap-2">
        {/* Control Row: Left = Date Switcher, Right = Compact Icon-Only Actions */}
        <div className="w-full flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(activeDate, -1))}
              data-tooltip="Previous Day"
              title="Previous Day"
              aria-label="Previous Day"
              className="min-w-9 min-h-9 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <label
              title="Click to pick another date"
              className="relative flex-1 min-w-0 flex items-center gap-1.5 px-2.5 min-h-9 rounded-2xl bg-slate-100/80 hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer transition-colors"
            >
              <Calendar className="w-4 h-4 text-orange-500 shrink-0" />
              {isToday ? (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-orange-500 text-white shrink-0">
                  Today
                </span>
              ) : (
                <span className="text-xs font-display font-bold text-slate-900 dark:text-slate-100 truncate">
                  {formatReadableDate(activeDate)}
                </span>
              )}
              <input
                type="date"
                value={activeDate}
                aria-label="Choose workout date"
                onChange={(e) => e.target.value && onSelectDate(e.target.value)}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(activeDate, 1))}
              data-tooltip="Next Day"
              title="Next Day"
              aria-label="Next Day"
              className="min-w-9 min-h-9 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {!isToday && (
              <button
                type="button"
                data-tooltip="Jump back to Today"
                title="Jump back to Today"
                aria-label="Jump back to Today"
                onClick={() => onSelectDate(todayIso)}
                className="px-2.5 min-h-9 rounded-xl text-[11px] font-bold text-orange-600 dark:text-orange-400 bg-orange-500/10 hover:bg-orange-500/20 transition-colors shrink-0"
              >
                Today
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={onSyncTasks}
              aria-label="Sync Google Tasks"
              title={
                needsReauth
                  ? 'Sync Google Tasks — reconnect required'
                  : hasQueued
                  ? `Sync Google Tasks — ${pendingGoogleTasksCount} queued`
                  : 'Sync Google Tasks'
              }
              className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors disabled:opacity-60 ${syncTone}`}
            >
              <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
              {needsReauth ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
                />
              ) : hasQueued ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-mono font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-900 tabular-nums"
                >
                  {pendingGoogleTasksCount}
                </span>
              ) : isSyncedClean ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                />
              ) : null}
            </button>

            <button
              type="button"
              onClick={onOpenBiteSize}
              data-tooltip="Bite-Size Workouts"
              title="Bite-Size Workouts"
              aria-label="Bite-Size Workouts"
              className="w-9 h-9 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 transition-colors"
            >
              <Zap className="w-4 h-4 fill-current" />
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={onToggleEditMenu}
                aria-label="Edit Day"
                aria-expanded={editMenuOpen}
                aria-pressed={editMenuOpen}
                data-tooltip="Edit Day"
                title="Edit Day"
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                  editMenuOpen
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200/60 dark:border-slate-700/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Pencil className="w-4 h-4" />
              </button>

              <Sheet
                open={editMenuOpen}
                onClose={onCloseEditMenu}
                maxWidthClass="max-w-sm"
              >
                <SheetHeader
                  title="Edit Day"
                  subtitle={formatReadableDate(activeDate)}
                  onClose={onCloseEditMenu}
                  closeLabel="Close edit day menu"
                />
                <div className="p-3.5 space-y-1.5 overflow-y-auto text-[var(--text-primary)]">
                  <button
                    type="button"
                    onClick={() => {
                      onCloseEditMenu();
                      onResetToProgramPlan();
                    }}
                    className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
                      <span className="truncate">Reset to Program Plan</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onCloseEditMenu();
                      onSwitchWorkout();
                    }}
                    className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4 text-orange-500 shrink-0" />
                    Switch Workout
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onCloseEditMenu();
                      onAddWorkout(hasDraftWorkouts ? 'chain' : 'add');
                    }}
                    className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 flex items-center gap-2 transition-colors"
                  >
                    <Link2 className="w-4 h-4 shrink-0" />
                    + Add Workout
                  </button>

                  <div className="pt-2.5 mt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-2 px-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Add Day Flag (e.g. Work Trip)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CONTEXT_CATEGORY_LIST.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            onCloseEditMenu();
                            onAddDayFlag(cat.id);
                          }}
                          className="tactile-pill min-h-9 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:border-orange-500/50 hover:text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                        >
                          <span>{cat.emoji}</span>
                          <span>{cat.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </Sheet>
            </div>
          </div>
        </div>

        {/* Compact inline action only when date has zero workouts AND no plan scheduled */}
        {!hasAnyWorkoutsOrPlan && (
          <div className="w-full flex">
            <button
              type="button"
              onClick={() => onAddWorkout('add')}
              className="h-11 px-4 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Workout
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
