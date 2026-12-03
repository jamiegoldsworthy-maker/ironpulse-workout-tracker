import React from 'react';
import { Minus, Plus, Timer } from 'lucide-react';
import { LoggedExercise } from '../../types/workout';
import { computeAmrapExercises } from '../../utils/calculations';

export interface AmrapPanelProps {
  workoutTitle: string;
  amrapTimeCapMin: number;
  amrapScoreBadge: string | null;
  currentRounds: number;
  currentExtraMap: Record<string, number>;
  exercises: LoggedExercise[];
  onUpdateScore: (nextRounds: number, nextExtra: Record<string, number>) => void;
  onStartCountdown: () => void;
}

export const AmrapPanel: React.FC<AmrapPanelProps> = ({
  amrapTimeCapMin,
  amrapScoreBadge,
  currentRounds,
  currentExtraMap,
  exercises,
  onUpdateScore,
  onStartCountdown,
}) => {
  const liveAmrap = computeAmrapExercises(exercises, currentRounds, currentExtraMap);

  return (
    <div className="p-4 rounded-2xl bg-[var(--bg-inset)] border border-violet-500/35 space-y-3.5">
      {/* Top Bar: AMRAP Badge + Countdown Timer Start */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-lg bg-violet-600 text-white text-[10px] font-bold uppercase tracking-wider shrink-0">
            AMRAP
          </span>
          <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
            {amrapTimeCapMin}m Time Cap
          </span>
          {amrapScoreBadge && (
            <span className="px-2 py-0.5 rounded-lg bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11px] font-mono font-bold tabular-nums">
              {amrapScoreBadge}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onStartCountdown}
          className="h-11 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors shrink-0 tabular-nums"
        >
          <Timer className="w-4 h-4" />
          Start {amrapTimeCapMin}:00 Cap
        </button>
      </div>

      {/* Large Thumb-Friendly +1 Round Counter */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label="Subtract 1 round"
          disabled={currentRounds === 0}
          onClick={() => onUpdateScore(currentRounds - 1, currentExtraMap)}
          className="h-14 w-14 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-rose-400 disabled:opacity-35 flex items-center justify-center text-[var(--text-primary)] font-bold text-lg shrink-0 transition-colors"
        >
          <Minus className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => onUpdateScore(currentRounds + 1, currentExtraMap)}
          className="tactile-pill flex-1 h-14 px-4 rounded-2xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white font-display font-extrabold text-base flex items-center justify-between gap-3 shadow-md shadow-orange-500/25 transition-all"
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="w-5 h-5" />
            <span>+1 Round</span>
          </span>
          <span className="px-3 py-1 rounded-xl bg-black/20 font-mono text-lg tabular-nums">
            {currentRounds} Rds
          </span>
        </button>
      </div>

      {/* Extra Reps (Partial Round) */}
      {exercises.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            <span>Extra Reps (Partial Round)</span>
            <span className="font-mono tabular-nums text-violet-600 dark:text-violet-300">
              +{liveAmrap.totalExtraReps} extra ·{' '}
              {liveAmrap.totalSessionVolumeKg.toLocaleString()} kg
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {exercises.map((ex, idx) => {
              const extraVal = Number(currentExtraMap[ex.exerciseUuid] ?? 0);
              const perRnd =
                ex.repsPerRound ||
                parseInt(String(ex.targetRepsLabel || '').replace(/[^0-9]/g, ''), 10) ||
                1;
              const computedEx = liveAmrap.exercises[idx];
              return (
                <div
                  key={`${ex.exerciseUuid}-${idx}`}
                  className="px-2.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {ex.exerciseName}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                      {perRnd}/rd → Total:{' '}
                      <strong className="text-orange-500">
                        {computedEx?.totalReps ?? 0}
                      </strong>
                      {computedEx && computedEx.totalLoadKg > 0
                        ? ` (${computedEx.totalLoadKg.toLocaleString()} kg)`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={extraVal === 0 ? '' : extraVal}
                      placeholder="0"
                      aria-label={`Extra reps for ${ex.exerciseName}`}
                      onChange={(e) => {
                        const parsed = Math.max(0, parseInt(e.target.value, 10) || 0);
                        onUpdateScore(currentRounds, {
                          ...currentExtraMap,
                          [ex.exerciseUuid]: parsed,
                        });
                      }}
                      className="w-14 min-h-9 px-2 text-center font-mono text-xs font-bold rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:outline-none focus:border-orange-500 tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label={`Add 1 extra rep for ${ex.exerciseName}`}
                      onClick={() =>
                        onUpdateScore(currentRounds, {
                          ...currentExtraMap,
                          [ex.exerciseUuid]: extraVal + 1,
                        })
                      }
                      className="min-h-9 min-w-9 px-2 rounded-lg bg-slate-200/70 dark:bg-slate-700 text-[11px] font-bold hover:bg-orange-500 hover:text-white transition-colors"
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
