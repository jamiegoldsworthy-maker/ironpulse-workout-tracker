import React from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Play,
  Square,
  Timer,
  Trash2,
  Zap,
} from 'lucide-react';
import { WorkoutPreset, WorkoutProgram } from '../../types/workout';
import {
  formatLoadBadge,
  formatMobilityDurationSeconds,
  resolveMobilityDurationSeconds,
} from '../../utils/calculations';
import { StructureFilterId } from '../../utils/libraryFilters';

export interface PresetStructureBadgeMeta {
  filterId: StructureFilterId;
  label: string;
  activeClass: string;
  idleClass: string;
}

export interface PresetCardProps {
  preset: WorkoutPreset;
  linkedPrograms: WorkoutProgram[];
  structureMeta: PresetStructureBadgeMeta;
  isExpanded: boolean;
  isSelected: boolean;
  selectionMode: boolean;
  isCategoryFiltered: boolean;
  isStructureFiltered: boolean;
  biteSizeOnly: boolean;
  hasVideoOnly: boolean;
  onToggleSelect: () => void;
  onToggleExpand: () => void;
  onToggleCategoryFilter: () => void;
  onToggleStructureFilter: () => void;
  onToggleBiteSizeFilter: () => void;
  onToggleVideoFilter: () => void;
  onStart: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export const PresetCard: React.FC<PresetCardProps> = ({
  preset,
  linkedPrograms,
  structureMeta,
  isExpanded,
  isSelected,
  selectionMode,
  isCategoryFiltered,
  isStructureFiltered,
  biteSizeOnly,
  hasVideoOnly,
  onToggleSelect,
  onToggleExpand,
  onToggleCategoryFilter,
  onToggleStructureFilter,
  onToggleBiteSizeFilter,
  onToggleVideoFilter,
  onStart,
  onEdit,
  onDuplicate,
  onDelete,
}) => {
  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border transition-all shadow-2xs overflow-hidden ${
        isSelected
          ? 'border-orange-500 ring-2 ring-orange-500/25'
          : isExpanded
          ? 'border-orange-500/40'
          : 'border-slate-200/80 dark:border-slate-800 hover:border-orange-500/35'
      }`}
    >
      {/* Compact Single-Row Collapsible Header */}
      <div className="w-full px-4 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
        {selectionMode && (
          <button
            type="button"
            onClick={onToggleSelect}
            aria-label={isSelected ? `Deselect ${preset.title}` : `Select ${preset.title}`}
            aria-pressed={isSelected}
            className={`min-w-9 min-h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isSelected ? 'text-orange-500' : 'text-slate-400 hover:text-orange-500'
            }`}
          >
            {isSelected ? (
              <CheckSquare className="w-5 h-5" />
            ) : (
              <Square className="w-5 h-5" />
            )}
          </button>
        )}

        <div
          role="button"
          tabIndex={0}
          onClick={() => (selectionMode ? onToggleSelect() : onToggleExpand())}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (selectionMode) onToggleSelect();
              else onToggleExpand();
            }
          }}
          aria-expanded={isExpanded}
          className="min-w-0 flex-1 text-left space-y-1.5 cursor-pointer focus:outline-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-display font-bold text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 truncate">
              {preset.title}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={isCategoryFiltered}
              onClick={(e) => {
                e.stopPropagation();
                onToggleCategoryFilter();
              }}
              title={
                isCategoryFiltered
                  ? `Remove "${preset.workoutType}" category filter`
                  : `Filter by "${preset.workoutType}" category`
              }
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-all ${
                isCategoryFiltered
                  ? 'bg-orange-500 text-white border-orange-500 ring-1 ring-orange-400/60 shadow-2xs'
                  : 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/20 hover:bg-orange-500/25'
              }`}
            >
              {preset.workoutType}
            </button>

            <button
              type="button"
              aria-pressed={isStructureFiltered}
              onClick={(e) => {
                e.stopPropagation();
                onToggleStructureFilter();
              }}
              title={
                isStructureFiltered
                  ? `Remove ${structureMeta.label} filter`
                  : `Filter by ${structureMeta.label}`
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-all ${
                isStructureFiltered ? structureMeta.activeClass : structureMeta.idleClass
              }`}
            >
              {structureMeta.label}
            </button>

            {preset.isBiteSize ? (
              <button
                type="button"
                aria-pressed={biteSizeOnly}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBiteSizeFilter();
                }}
                title={biteSizeOnly ? 'Remove Bite-Size filter' : 'Filter by Bite-Size workouts'}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-all tabular-nums ${
                  biteSizeOnly
                    ? 'bg-amber-500 text-white border-amber-500 ring-1 ring-amber-400/60 shadow-2xs'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25 hover:bg-amber-500/25'
                }`}
              >
                <Zap className="w-2.5 h-2.5 fill-current" />
                Bite-Size{preset.durationMinutes ? ` · ${preset.durationMinutes}m` : ''}
              </button>
            ) : preset.durationMinutes ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <Clock className="w-2.5 h-2.5 text-orange-500" />
                {preset.durationMinutes}m
              </span>
            ) : null}

            {preset.videoUrl && (
              <button
                type="button"
                aria-pressed={hasVideoOnly}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleVideoFilter();
                }}
                title={
                  hasVideoOnly ? 'Remove Video filter' : 'Filter by Follow-Along Video workouts'
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all ${
                  hasVideoOnly
                    ? 'bg-rose-600 text-white border-rose-600 ring-1 ring-rose-400/60 shadow-2xs'
                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/20 hover:bg-rose-500/25'
                }`}
              >
                <Play className="w-2.5 h-2.5 fill-current" />
                Video
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!selectionMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStart();
              }}
              data-tooltip="Quick start in Log"
              title="Quick start in Log"
              aria-label={`Start ${preset.title} in Log`}
              className="min-w-9 min-h-9 rounded-xl bg-orange-500/12 text-orange-600 dark:text-orange-400 hover:bg-orange-500 hover:text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={isExpanded ? 'Collapse workout card' : 'Expand workout card'}
            aria-expanded={isExpanded}
            className="min-w-9 min-h-9 rounded-xl bg-slate-100/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-orange-500 flex items-center justify-center shrink-0 transition-colors"
          >
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Body */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {preset.legacyWorkoutId && (
                <span className="font-mono text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {preset.legacyWorkoutId}
                </span>
              )}
              {preset.defaultTimer &&
                (preset.defaultTimer.mode === 'circuit' ||
                  (Number(preset.defaultTimer.restSec) || 0) > 0) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <Timer className="w-3 h-3 text-orange-500" />
                    {preset.defaultTimer.mode === 'circuit'
                      ? (preset.defaultTimer.workSec ?? 60) === 0
                        ? `${preset.defaultTimer.rounds ?? 0} rnds · ${
                            (preset.defaultTimer.restSec ?? 0) === 0
                              ? 'No Rest'
                              : `${preset.defaultTimer.restSec}s rest`
                          }`
                        : `${preset.defaultTimer.rounds ?? 10}× ${
                            preset.defaultTimer.workSec ?? 60
                          }s/${preset.defaultTimer.restSec ?? 0}s`
                      : `${preset.defaultTimer.restSec}s Rest`}
                  </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <button
                type="button"
                data-tooltip="Start workout on Gym Floor"
                title="Start workout on Gym Floor"
                onClick={onStart}
                className="min-h-9 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                Start
              </button>

              <button
                type="button"
                data-tooltip="Edit workout"
                title="Edit workout"
                onClick={onEdit}
                className="min-h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-orange-500 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>

              <button
                type="button"
                data-tooltip="Clone preset and open in editor"
                title="Clone preset and open in editor"
                onClick={onDuplicate}
                className="min-h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-orange-500 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate
              </button>

              <button
                type="button"
                data-tooltip="Delete workout"
                title="Delete workout"
                aria-label={`Delete ${preset.title}`}
                onClick={onDelete}
                className="min-w-9 min-h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {preset.videoUrl && (
            <a
              href={preset.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Open Follow-Along Video
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          )}

          {preset.workoutNotes && (
            <p className="text-xs text-slate-600 dark:text-slate-300 bg-orange-500/[0.06] border border-orange-500/15 rounded-xl px-3 py-2 leading-relaxed">
              {preset.workoutNotes}
            </p>
          )}

          {preset.exercises.length > 0 ? (
            <div className="space-y-1.5">
              {preset.exercises.map((ex, i) => (
                <div
                  key={i}
                  className="text-xs flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {i + 1}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {ex.side ? (
                        <span className="mr-1.5 px-1.5 py-0.2 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[10px] font-bold">
                          {ex.side}
                        </span>
                      ) : null}
                      {ex.exerciseName}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-orange-600 dark:text-orange-400 tabular-nums ml-auto">
                    {ex.trackingType === 'mobility'
                      ? formatMobilityDurationSeconds(resolveMobilityDurationSeconds(ex)) || 'Flow'
                      : ex.trackingType === 'cardio'
                      ? `${ex.cardioMode || 'Cardio'} (${ex.defaultDistanceUnit || 'mi'})`
                      : preset.formatMode === 'amrap'
                      ? `${ex.defaultReps}/rd${ex.isPerSide ? ' · /side' : ''} @ ${formatLoadBadge(
                          ex.loadType,
                          ex.defaultWeight,
                          undefined,
                          ex.secondaryWeightKg
                        )}`
                      : `${ex.defaultSets} × ${ex.defaultReps}${
                          ex.isPerSide ? '/side' : ''
                        } @ ${formatLoadBadge(
                          ex.loadType,
                          ex.defaultWeight,
                          undefined,
                          ex.secondaryWeightKg
                        )}`}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 italic px-2 py-1">
              Follow-along video routine (no individual set tracking required).
            </div>
          )}

          {(preset.tags?.length > 0 || linkedPrograms.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <div className="flex flex-wrap gap-1">
                {preset.tags?.map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium"
                  >
                    #{t}
                  </span>
                ))}
              </div>
              {linkedPrograms.length > 0 && (
                <span className="text-slate-400 font-medium truncate">
                  {linkedPrograms.map((p) => p.title).join(', ')}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
