import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  Check,
  History,
  Sparkles,
  Link2,
  RefreshCw,
  Trash2,
  Dumbbell,
  Timer,
  Flame,
  CheckCircle2,
  XCircle,
  Search,
  SlidersHorizontal,
  ArrowRightLeft,
  ArrowUp,
  ArrowDown,
  Save,
  MoreHorizontal,
  AlertTriangle,
  Pencil,
  Lightbulb,
  Clock,
  Edit3,
  Zap,
  Play,
  ExternalLink,
  GripVertical,
} from 'lucide-react';
import {
  DraftWorkoutCard,
  recordLogInteraction,
  shouldAutoResetLogDateToToday,
  useWorkoutStore,
} from '../store/useWorkoutStore';
import {
  CardioMode,
  ContextBlock,
  ContextCategory,
  DistanceUnit,
  LoadType,
  LoggedExercise,
  PresetExercise,
  ScheduleStatus,
  TrackingType,
} from '../types/workout';
import {
  buildLadderWorkoutSets,
  computeAmrapExercises,
  expandLadderSequence,
  formatAmrapScoreBadge,
  formatExerciseMetricSummary,
  formatLoadBadge,
  formatMobilityDurationSeconds,
  formatPace,
  formatReadableDate,
  formatSecondsAsMmSs,
  getTodayIsoDate,
  groupConsecutiveExercises,
  inferDefaultMetricType,
  parseMmSsToSeconds,
  recalculateLoggedExercise,
  resolveMobilityDurationSeconds,
  shiftIsoDate,
  slugify,
  uuidv4,
} from '../utils/calculations';
import { ExerciseHistoryModal } from './ExerciseHistoryModal';
import { ModalPortal } from './ModalPortal';
import { StatusSelectorModal } from './StatusSelectorModal';
import { ContextBlockModal } from './ContextBlockModal';
import { BiteSizeDrawerModal } from './BiteSizeDrawerModal';
import { filterNoteForWeek } from '../utils/aiCoachPatch';
import {
  CONTEXT_CATEGORY_LIST,
  CONTEXT_CATEGORY_MAP,
  SCHEDULE_STATUS_META,
  formatScheduleStatusLabel,
  getContextBlocksForDate,
  normalizeLogStatus,
} from '../utils/scheduleStatus';

const LOAD_TYPE_OPTIONS: Array<{ value: LoadType; label: string }> = [
  { value: 'single_kg', label: '1x Single (kg)' },
  { value: 'double_kg', label: '2x Double (kg)' },
  { value: 'offset_kg', label: 'Offset / Uneven (kg)' },
  { value: 'bw_plus_kg', label: 'BW + Load (kg)' },
  { value: 'ruck_kg', label: 'Ruck Load (kg)' },
  { value: 'bodyweight', label: 'Bodyweight (BW)' },
  { value: 'none', label: 'No Load' },
];

const CARDIO_MODES: CardioMode[] = ['Ruck', 'Cycle', 'Run', 'Row', 'Swim', 'Other'];

export const LogView: React.FC = () => {
  const {
    activeDate,
    draftWorkouts,
    logLayoutMode,
    logDensityMode,
    presets,
    programs,
    exercises: globalExercises,
    schedules,
    contextBlocks,
    meta,
    setActiveDate,
    loadProgrammedForDate,
    getProgramTemplatePreviewForDate,
    resetDateToProgramTemplate,
    addWorkoutToSession,
    updateDraftWorkout,
    removeDraftWorkout,
    saveDraftWorkout,
    setDraftWorkoutStatus,
    getGhostExerciseData,
    startRestTimer,
    startCircuitTimer,
    setTimerRounds,
    syncTimerActiveExercises,
    autoRestSessionOverride,
    upsertGlobalExercise,
    upsertPreset,
    openPresetEditor,
    timer,
    sessionStopwatchStartMs,
    startSessionStopwatch,
    tasksActionToast,
    lastTasksSync,
    googleSyncStatus,
    pendingGoogleTasksCount,
    reconnectAndFlushGoogleTasks,
  } = useWorkoutStore();

  const [isSyncingTasks, setIsSyncingTasks] = useState(false);

  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>({});
  const [collapsedGuidance, setCollapsedGuidance] = useState<Record<string, boolean>>({});
  const [expandedCompactExercises, setExpandedCompactExercises] = useState<
    Record<string, boolean>
  >({});
  const [activeCardIdx, setActiveCardIdx] = useState<number>(0);
  const [editMenuOpen, setEditMenuOpen] = useState<boolean>(false);
  const [biteSizeDrawerOpen, setBiteSizeDrawerOpen] = useState<boolean>(false);
  const [openExerciseMenuKey, setOpenExerciseMenuKey] = useState<string | null>(null);
  const [statusPickerDraft, setStatusPickerDraft] = useState<{
    logUuid: string;
    title: string;
    currentStatus: ScheduleStatus;
  } | null>(null);
  const [contextModalState, setContextModalState] = useState<{
    open: boolean;
    editingBlock?: ContextBlock | null;
    initialDate?: string;
    initialCategory?: ContextCategory;
  }>({ open: false });
  const [resetTemplateConfirm, setResetTemplateConfirm] = useState<{
    programTitle: string;
    cycleWeek: number;
    workoutTitles: string[];
  } | null>(null);
  const [openCueKey, setOpenCueKey] = useState<string | null>(null);
  const [visibleRirKeys, setVisibleRirKeys] = useState<Record<string, boolean>>({});
  const [editingCueKey, setEditingCueKey] = useState<string | null>(null);
  const [modifiedStructureLogUuids, setModifiedStructureLogUuids] = useState<
    Record<string, boolean>
  >({});
  const dateTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const cardTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const isSwipeIgnoredTarget = (target: EventTarget | null) =>
    Boolean((target as HTMLElement | null)?.closest('input, select, textarea'));

  const handleDateBarTouchStart = (e: React.TouchEvent) => {
    if (isSwipeIgnoredTarget(e.target) || e.touches.length !== 1) {
      dateTouchStartRef.current = null;
      return;
    }
    dateTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleDateBarTouchEnd = (e: React.TouchEvent) => {
    const start = dateTouchStartRef.current;
    dateTouchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      setActiveDate(shiftIsoDate(activeDate, dx < 0 ? 1 : -1));
    }
  };

  const handleWorkoutCardTouchStart = (e: React.TouchEvent) => {
    if (draftWorkouts.length <= 1 || isSwipeIgnoredTarget(e.target) || e.touches.length !== 1) {
      cardTouchStartRef.current = null;
      return;
    }
    cardTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleWorkoutCardTouchMove = (e: React.TouchEvent) => {
    const start = cardTouchStartRef.current;
    if (!start || draftWorkouts.length <= 1 || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (Math.abs(dx) >= 14 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      e.preventDefault();
    }
  };

  const handleWorkoutCardTouchEnd = (e: React.TouchEvent, currentIdx: number) => {
    const start = cardTouchStartRef.current;
    cardTouchStartRef.current = null;
    if (!start || draftWorkouts.length <= 1 || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;

    const total = draftWorkouts.length;
    const targetIdx = dx < 0 ? (currentIdx + 1) % total : (currentIdx - 1 + total) % total;
    if (targetIdx === currentIdx) return;

    const targetDraft = draftWorkouts[targetIdx];
    if (!targetDraft) return;
    if (logLayoutMode === 'cards') {
      setActiveCardIdx(targetIdx);
    }
    setCollapsedCards((prev) => ({
      ...prev,
      [targetDraft.logUuid]: false,
    }));
    requestAnimationFrame(() => {
      cardRefs.current[targetDraft.logUuid]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  useEffect(() => {
    if (!openExerciseMenuKey && !openCueKey) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (openExerciseMenuKey && !target?.closest('[data-exercise-menu]')) {
        setOpenExerciseMenuKey(null);
      }
      if (openCueKey && !target?.closest('[data-cue-popover]')) {
        setOpenCueKey(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenExerciseMenuKey(null);
        setOpenCueKey(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openExerciseMenuKey, openCueKey]);

  // Auto-reset LogView to Today on mount or visibility return after 60+ min inactivity / date rollover;
  // within an active session (<60 min), preserve the user's selected date across tab switches.
  useEffect(() => {
    const checkInactivityAndSyncToday = () => {
      if (shouldAutoResetLogDateToToday()) {
        const currentToday = getTodayIsoDate();
        if (useWorkoutStore.getState().activeDate !== currentToday) {
          setActiveDate(currentToday);
        }
      }
      recordLogInteraction();
    };

    checkInactivityAndSyncToday();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkInactivityAndSyncToday();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [setActiveDate]);

  // Keep activeCardIdx in bounds when draftWorkouts length changes
  useEffect(() => {
    if (activeCardIdx >= draftWorkouts.length && draftWorkouts.length > 0) {
      setActiveCardIdx(draftWorkouts.length - 1);
    }
  }, [draftWorkouts.length, activeCardIdx]);

  const [presetPickerModal, setPresetPickerModal] = useState<{
    open: boolean;
    mode: 'add' | 'chain' | 'swap';
    replaceLogUuid?: string;
  }>({ open: false, mode: 'add' });

  const [filterByActiveProgram, setFilterByActiveProgram] = useState<boolean>(true);
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [presetSearch, setPresetSearch] = useState<string>('');

  const [historyModalState, setHistoryModalState] = useState<{
    exerciseUuid: string | null;
    exerciseName: string;
    presetUuid?: string;
  }>({ exerciseUuid: null, exerciseName: '' });

  const [exercisePickerModal, setExercisePickerModal] = useState<{
    open: boolean;
    logUuid: string;
    swapExerciseIndex?: number;
  }>({ open: false, logUuid: '' });
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [newCustomExerciseName, setNewCustomExerciseName] = useState('');
  const [newCustomTrackingType, setNewCustomTrackingType] = useState<TrackingType>('strength');

  const [activeSetOverrideKey, setActiveSetOverrideKey] = useState<string | null>(null);
  const [dragExState, setDragExState] = useState<{
    logUuid: string;
    fromIdx: number;
    overIdx: number;
  } | null>(null);

  const [toastState, setToastState] = useState<{ msg: string; isError?: boolean } | null>(null);
  const triggerToast = (msg: string, isError = false) => {
    setToastState({ msg, isError });
    setTimeout(() => setToastState(null), isError ? 4500 : 2600);
  };

  const reorderExerciseInDraft = (logUuid: string, fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    let reorderedNames: string[] | null = null;
    updateDraftWorkout(logUuid, (curr) => {
      if (
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= curr.exercises.length ||
        toIdx >= curr.exercises.length
      ) {
        return curr;
      }
      const next = [...curr.exercises];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      reorderedNames = next.map((e) => e.exerciseName).filter(Boolean);
      return { ...curr, exercises: next };
    });
    if (reorderedNames) {
      syncTimerActiveExercises(reorderedNames);
    }
    setModifiedStructureLogUuids((prev) => ({ ...prev, [logUuid]: true }));
  };

  const moveExerciseInDraft = (logUuid: string, fromIdx: number, dir: -1 | 1) => {
    reorderExerciseInDraft(logUuid, fromIdx, fromIdx + dir);
  };

  const handleExerciseDragPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    logUuid: string,
    exIdx: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture unavailable
    }
    setDragExState({ logUuid, fromIdx: exIdx, overIdx: exIdx });
  };

  const handleExerciseDragPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragExState) return;
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-exercise-drag-row]');
    if (!hit) return;
    const raw = hit.dataset.exerciseDragRow || '';
    const sep = raw.lastIndexOf(':');
    if (sep <= 0) return;
    const hitLogUuid = raw.slice(0, sep);
    const hitIdx = parseInt(raw.slice(sep + 1), 10);
    if (hitLogUuid === dragExState.logUuid && !Number.isNaN(hitIdx) && hitIdx !== dragExState.overIdx) {
      setDragExState((prev) => (prev ? { ...prev, overIdx: hitIdx } : null));
    }
  };

  const handleExerciseDragPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (dragExState && dragExState.fromIdx !== dragExState.overIdx) {
      reorderExerciseInDraft(dragExState.logUuid, dragExState.fromIdx, dragExState.overIdx);
    }
    setDragExState(null);
  };

  const removeExerciseFromDraft = (logUuid: string, exIdx: number) => {
    updateDraftWorkout(logUuid, (curr) => ({
      ...curr,
      exercises: curr.exercises.filter((_, i) => i !== exIdx),
    }));
    setModifiedStructureLogUuids((prev) => ({ ...prev, [logUuid]: true }));
  };

  const pushDraftStructureToPreset = (draft: DraftWorkoutCard) => {
    const sourcePreset = presets.find((p) => p.presetUuid === draft.presetUuid);
    if (!sourcePreset) return;
    const nextExercises: PresetExercise[] = draft.exercises.map((ex) => {
      const existing = sourcePreset.exercises.find(
        (pe) => pe.exerciseUuid === ex.exerciseUuid
      );
      return {
        exerciseUuid: ex.exerciseUuid,
        exerciseName: ex.exerciseName,
        category: ex.category,
        trackingType: ex.trackingType,
        loadType: ex.loadType,
        metricType: ex.metricType,
        defaultWeight: ex.weight,
        secondaryWeightKg: ex.secondaryWeightKg,
        defaultSets: ex.sets?.length || existing?.defaultSets || 3,
        defaultReps: ex.targetRepsLabel || existing?.defaultReps || '10',
        repScheme: ex.repScheme || existing?.repScheme,
        side: ex.side,
        isPerSide: ex.isPerSide,
        groupId: ex.groupId,
        cardioMode: ex.mode || existing?.cardioMode,
        defaultDistanceUnit: ex.distanceUnit || existing?.defaultDistanceUnit,
        durationSeconds:
          ex.trackingType === 'mobility' && ex.durationSec
            ? Math.round(ex.durationSec)
            : existing?.durationSeconds,
        defaultDurationMin: undefined,
        baseNotes: existing?.baseNotes,
      };
    });
    upsertPreset({
      ...sourcePreset,
      exercises: nextExercises,
    });
    setModifiedStructureLogUuids((prev) => ({ ...prev, [draft.logUuid]: false }));
    triggerToast(`Updated "${sourcePreset.title}" preset`);
  };

  const renderExerciseMenu = (
    draft: DraftWorkoutCard,
    exIdx: number,
    exKey: string,
    isCompactRow: boolean,
    ghostEx?: LoggedExercise
  ) => {
    const isOpen = openExerciseMenuKey === exKey;
    return (
      <div className="relative" data-exercise-menu>
        <button
          type="button"
          data-tooltip="Exercise options (Swap, Reorder, Remove)"
          title="Exercise options"
          onClick={(e) => {
            e.stopPropagation();
            setOpenExerciseMenuKey(isOpen ? null : exKey);
          }}
          className={`${
            isCompactRow
              ? 'p-1 rounded-lg'
              : 'p-1.5 rounded-xl'
          } bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-500 hover:text-orange-500 transition-colors`}
        >
          <MoreHorizontal className={isCompactRow ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </button>

        {isOpen && (
          <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-40 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setOpenExerciseMenuKey(null);
                setExercisePickerModal({
                  open: true,
                  logUuid: draft.logUuid,
                  swapExerciseIndex: exIdx,
                });
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              Swap Exercise
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenExerciseMenuKey(null);
                const ex = draft.exercises[exIdx];
                if (!ex) return;
                setHistoryModalState({
                  exerciseUuid: ex.exerciseUuid,
                  exerciseName: ex.exerciseName,
                  presetUuid: draft.presetUuid,
                });
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
            >
              <History className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              Exercise History
            </button>

            {ghostEx && (
              <button
                type="button"
                onClick={() => {
                  setOpenExerciseMenuKey(null);
                  handleAcceptGhostForExercise(draft, exIdx, ghostEx);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
              >
                <Check className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                Fill Last Session
              </button>
            )}

            <button
              type="button"
              disabled={exIdx === 0}
              onClick={() => {
                setOpenExerciseMenuKey(null);
                moveExerciseInDraft(draft.logUuid, exIdx, -1);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none flex items-center gap-2 transition-colors"
            >
              <ArrowUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              Move Up
            </button>

            <button
              type="button"
              disabled={exIdx >= draft.exercises.length - 1}
              onClick={() => {
                setOpenExerciseMenuKey(null);
                moveExerciseInDraft(draft.logUuid, exIdx, 1);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none flex items-center gap-2 transition-colors"
            >
              <ArrowDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              Move Down
            </button>

            {draft.exercises[exIdx]?.trackingType !== 'mobility' &&
              draft.exercises[exIdx]?.trackingType !== 'cardio' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenExerciseMenuKey(null);
                      setVisibleRirKeys((prev) => ({
                        ...prev,
                        [exKey]: !prev[exKey],
                      }));
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                    {visibleRirKeys[exKey] ? 'Hide RIR' : 'Show RIR'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenExerciseMenuKey(null);
                      updateDraftWorkout(draft.logUuid, (curr) => {
                        const next = [...curr.exercises];
                        next[exIdx] = {
                          ...next[exIdx],
                          isPerSide: !next[exIdx].isPerSide,
                        };
                        return { ...curr, exercises: next };
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span>Per Side (×2 L+R)</span>
                    {draft.exercises[exIdx]?.isPerSide && (
                      <Check className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                    )}
                  </button>
                </>
              )}

            {isCompactRow && (
              <button
                type="button"
                onClick={() => {
                  setOpenExerciseMenuKey(null);
                  setExpandedCompactExercises((prev) => ({
                    ...prev,
                    [exKey]: true,
                  }));
                }}
                className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
              >
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                Expand Details &amp; Sets
              </button>
            )}

            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

            <button
              type="button"
              onClick={() => {
                setOpenExerciseMenuKey(null);
                removeExerciseFromDraft(draft.logUuid, exIdx);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              Remove Exercise
            </button>
          </div>
        )}
      </div>
    );
  };

  const todayIso = getTodayIsoDate();
  const isToday = activeDate === todayIso;
  const scheduledForActiveDate = schedules[activeDate]?.items || [];

  const allTags = useMemo(() => {
    const set = new Set<string>();
    presets.forEach((p) => p.tags?.forEach((t) => set.add(t)));
    return ['ALL', ...Array.from(set)];
  }, [presets]);

  const filteredPresets = useMemo(() => {
    return presets.filter((p) => {
      if (
        filterByActiveProgram &&
        meta.activeProgramUuid &&
        p.programIds?.length > 0 &&
        !p.programIds.includes(meta.activeProgramUuid)
      ) {
        return false;
      }
      if (selectedTag !== 'ALL' && !p.tags?.includes(selectedTag)) {
        return false;
      }
      if (presetSearch.trim()) {
        const q = presetSearch.toLowerCase();
        const matchTitle = p.title.toLowerCase().includes(q);
        const matchType = p.workoutType.toLowerCase().includes(q);
        const matchEx = p.exercises.some((e) => e.exerciseName.toLowerCase().includes(q));
        return matchTitle || matchType || matchEx;
      }
      return true;
    });
  }, [presets, filterByActiveProgram, meta.activeProgramUuid, selectedTag, presetSearch]);

  const isWorkoutMinimized = (d: DraftWorkoutCard): boolean => {
    if (collapsedCards[d.logUuid] !== undefined) {
      return collapsedCards[d.logUuid];
    }
    return Boolean(d.isSaved && d.status === 'completed');
  };

  const toggleCollapse = (logUuid: string, currentlyMinimized: boolean) => {
    setCollapsedCards((prev) => ({ ...prev, [logUuid]: !currentlyMinimized }));
  };

  const getWorkoutSummaryMetric = (d: DraftWorkoutCard): string => {
    const amrapBadge = formatAmrapScoreBadge(d);
    if (amrapBadge) {
      return d.totalSessionVolumeKg > 0
        ? `${amrapBadge} · ${d.totalSessionVolumeKg.toLocaleString()} kg`
        : amrapBadge;
    }
    if (d.totalSessionVolumeKg > 0) {
      return `${d.totalSessionVolumeKg.toLocaleString()} kg total`;
    }
    const cardioDur = d.exercises.reduce(
      (sum, ex) => sum + (Number(ex.durationSec) || Number(ex.totalDurationSec) || 0),
      0
    );
    const durSec = cardioDur > 0 ? cardioDur : Number(d.durationSec) || 0;
    if (durSec > 0) {
      return `${formatSecondsAsMmSs(durSec)} total`;
    }
    const presetRef = presets.find((p) => p.presetUuid === d.presetUuid);
    const targetMins = d.durationMinutes ?? presetRef?.durationMinutes;
    if (targetMins && targetMins > 0) {
      return d.videoUrl || presetRef?.videoUrl ? `${targetMins}m video` : `${targetMins}m`;
    }
    return d.videoUrl || presetRef?.videoUrl ? 'Follow-Along Video' : '0 kg total';
  };

  const openSwitchWorkoutPicker = () => {
    if (draftWorkouts.length === 0) {
      setPresetPickerModal({ open: true, mode: 'add' });
      return;
    }
    const targetDraft =
      logLayoutMode === 'cards'
        ? draftWorkouts[Math.min(activeCardIdx, draftWorkouts.length - 1)]
        : draftWorkouts.find((d) => !isWorkoutMinimized(d)) || draftWorkouts[0];
    setPresetPickerModal({
      open: true,
      mode: 'swap',
      replaceLogUuid: targetDraft.logUuid,
    });
  };

  const handleSetRepChange = (
    draft: DraftWorkoutCard,
    exIdx: number,
    setIdx: number,
    rawVal: string
  ) => {
    const reps = rawVal === '' ? 0 : Math.max(0, parseInt(rawVal, 10) || 0);
    updateDraftWorkout(draft.logUuid, (curr) => {
      const nextExs = [...curr.exercises];
      const targetEx = { ...nextExs[exIdx] };
      const nextSets = [...(targetEx.sets || [])];
      nextSets[setIdx] = {
        ...nextSets[setIdx],
        setNumber: setIdx + 1,
        reps,
      };
      targetEx.sets = nextSets;
      nextExs[exIdx] = targetEx;
      return { ...curr, exercises: nextExs };
    });

    if (reps > 0 && sessionStopwatchStartMs === null) {
      startSessionStopwatch();
    }

    const currentEx = draft.exercises[exIdx];
    const nextEx = draft.exercises[exIdx + 1];
    const isIntermediateInGroup = Boolean(
      currentEx?.groupId && nextEx?.groupId && currentEx.groupId === nextEx.groupId
    );
    const isContinuousWorkout =
      draft.formatMode === 'circuit' ||
      draft.formatMode === 'amrap' ||
      (draft.formatMode === 'emom_complex' && draft.emomMode === 'rotating') ||
      /\b(circuit|hiit|emom|amrap)\b/i.test(draft.workoutType || '');
    const effectiveAutoRest =
      autoRestSessionOverride !== null
        ? autoRestSessionOverride
        : isContinuousWorkout
        ? false
        : meta.defaultAutoStartRestTimer;

    if (reps > 0 && effectiveAutoRest && !isIntermediateInGroup) {
      const preset = presets.find((p) => p.presetUuid === draft.presetUuid);
      const restSec =
        currentEx?.restSecOverride !== undefined
          ? Math.max(0, Number(currentEx.restSecOverride))
          : preset?.defaultTimer
          ? Math.max(0, Number(preset.defaultTimer.restSec ?? 0))
          : 60;
      if (restSec > 0) {
        startRestTimer(restSec, {
          skipPrep: true,
          sessionLabel: draft.workoutTitleSnapshot,
          activeExerciseNames: currentEx?.exerciseName ? [currentEx.exerciseName] : undefined,
        });
      }
    }
  };

  const handleSetWeightOverrideChange = (
    draft: DraftWorkoutCard,
    exIdx: number,
    setIdx: number,
    rawVal: string
  ) => {
    const parsed = rawVal.trim() === '' ? undefined : Math.max(0, parseFloat(rawVal));
    updateDraftWorkout(draft.logUuid, (curr) => {
      const nextExs = [...curr.exercises];
      const targetEx = { ...nextExs[exIdx] };
      const nextSets = [...(targetEx.sets || [])];
      nextSets[setIdx] = {
        ...nextSets[setIdx],
        weightOverride: parsed !== undefined && !Number.isNaN(parsed) ? parsed : undefined,
      };
      targetEx.sets = nextSets;
      nextExs[exIdx] = targetEx;
      return { ...curr, exercises: nextExs };
    });
  };

  const handleAddSetBox = (draft: DraftWorkoutCard, exIdx: number, ghostRepFallback = 0) => {
    updateDraftWorkout(draft.logUuid, (curr) => {
      const nextExs = [...curr.exercises];
      const targetEx = { ...nextExs[exIdx] };
      const existingSets = targetEx.sets || [];
      const lastSet = existingSets[existingSets.length - 1];
      targetEx.sets = [
        ...existingSets,
        {
          setNumber: existingSets.length + 1,
          reps: lastSet?.reps || ghostRepFallback || 0,
          weightOverride: lastSet?.weightOverride,
        },
      ];
      nextExs[exIdx] = targetEx;
      return { ...curr, exercises: nextExs };
    });
  };

  const handleRemoveLastSetBox = (draft: DraftWorkoutCard, exIdx: number) => {
    updateDraftWorkout(draft.logUuid, (curr) => {
      const nextExs = [...curr.exercises];
      const targetEx = { ...nextExs[exIdx] };
      if ((targetEx.sets || []).length <= 1) return curr;
      targetEx.sets = targetEx.sets.slice(0, -1);
      nextExs[exIdx] = targetEx;
      return { ...curr, exercises: nextExs };
    });
  };

  const handleAcceptGhostForExercise = (
    draft: DraftWorkoutCard,
    exIdx: number,
    ghostEx: LoggedExercise
  ) => {
    updateDraftWorkout(draft.logUuid, (curr) => {
      const nextExs = [...curr.exercises];
      const targetEx = { ...nextExs[exIdx] };

      if (targetEx.trackingType === 'cardio') {
        targetEx.mode = ghostEx.mode || targetEx.mode;
        targetEx.durationSec = ghostEx.durationSec;
        targetEx.distance = ghostEx.distance;
        targetEx.distanceUnit = ghostEx.distanceUnit || targetEx.distanceUnit || 'mi';
        targetEx.ruckLoadKg = ghostEx.ruckLoadKg ?? targetEx.ruckLoadKg;
        targetEx.avgHr = ghostEx.avgHr;
      } else {
        targetEx.weight = ghostEx.weight;
        targetEx.secondaryWeightKg = ghostEx.secondaryWeightKg;
        targetEx.loadType = ghostEx.loadType;
        targetEx.rir = ghostEx.rir;
        targetEx.roundsCompleted = ghostEx.roundsCompleted ?? targetEx.roundsCompleted;
        targetEx.workSecPerRound = ghostEx.workSecPerRound ?? targetEx.workSecPerRound;
        targetEx.restSecPerRound = ghostEx.restSecPerRound ?? targetEx.restSecPerRound;
        if (ghostEx.sets && ghostEx.sets.length > 0) {
          targetEx.sets = ghostEx.sets.map((gs, idx) => ({
            setNumber: idx + 1,
            reps: gs.reps,
            weightOverride: gs.weightOverride,
          }));
        }
      }

      nextExs[exIdx] = targetEx;
      return { ...curr, exercises: nextExs };
    });
    triggerToast(`Filled ghost targets from last ${ghostEx.exerciseName} session`);
  };

  // Determine which workout cards to render based on List vs Swipeable Cards mode
  const visibleWorkouts = useMemo(() => {
    if (logLayoutMode === 'list' || draftWorkouts.length === 0) {
      return draftWorkouts.map((d, idx) => ({ draft: d, originalIdx: idx }));
    }
    const safeIdx =
      ((activeCardIdx % draftWorkouts.length) + draftWorkouts.length) % draftWorkouts.length;
    return [{ draft: draftWorkouts[safeIdx], originalIdx: safeIdx }];
  }, [logLayoutMode, draftWorkouts, activeCardIdx]);

  return (
    <div
      className={`space-y-4 min-w-0 max-w-full ${
        timer.isFocusMode ? 'pb-4' : timer.isOpen ? 'pb-48 md:pb-36' : 'pb-24'
      }`}
    >
      {/* Toast Notification */}
      {toastState && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2 rounded-2xl text-white text-xs font-bold shadow-lg flex items-center gap-2 animate-in fade-in slide-in-from-top-2 ${
            toastState.isError
              ? 'bg-rose-600 dark:bg-rose-600'
              : 'bg-slate-900 dark:bg-orange-500'
          }`}
        >
          {toastState.isError ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-white" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-orange-400 dark:text-white" />
          )}
          <span className="truncate">{toastState.msg}</span>
        </div>
      )}

      {tasksActionToast && (
        <div
          style={{
            borderColor:
              tasksActionToast.status === 'synced'
                ? 'var(--accent-sage)'
                : 'var(--accent-orange)',
            color:
              tasksActionToast.status === 'synced'
                ? 'var(--accent-sage)'
                : 'var(--accent-orange)',
          }}
          className="rounded-2xl bg-[var(--bg-card)] border px-3.5 py-2 text-xs font-bold flex items-center gap-2 shadow-xs"
        >
          <span>{tasksActionToast.message}</span>
        </div>
      )}

      {/* Top Date & Session Control Bar */}
      <div
        data-no-swipe="true"
        onTouchStart={handleDateBarTouchStart}
        onTouchEnd={handleDateBarTouchEnd}
        className="bg-white dark:bg-slate-900 rounded-3xl p-3 sm:px-4 sm:py-3 border border-slate-200/70 dark:border-slate-800/80"
      >
        <div className="w-full flex flex-wrap items-center gap-2">
          {/* Control Row: Left = Date Switcher, Right = Compact Icon-Only Actions */}
          <div className="w-full flex items-center justify-between gap-2 min-w-0">
           <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setActiveDate(shiftIsoDate(activeDate, -1))}
              data-tooltip="Previous Day"
              title="Previous Day"
              aria-label="Previous Day"
              className="p-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <label
              title="Click to pick another date"
              className="relative flex-1 min-w-0 flex items-center gap-1.5 px-2.5 h-9 rounded-2xl bg-slate-100/80 hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer transition-colors"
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
                onChange={(e) => e.target.value && setActiveDate(e.target.value)}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => setActiveDate(shiftIsoDate(activeDate, 1))}
              data-tooltip="Next Day"
              title="Next Day"
              aria-label="Next Day"
              className="p-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {!isToday && (
              <button
                type="button"
                data-tooltip="Jump back to Today"
                title="Jump back to Today"
                aria-label="Jump back to Today"
                onClick={() => setActiveDate(todayIso)}
                className="px-2 h-9 rounded-xl text-[11px] font-bold text-orange-600 dark:text-orange-400 bg-orange-500/10 hover:bg-orange-500/20 transition-colors shrink-0"
              >
                Today
              </button>
            )}
           </div>

           <div className="flex items-center gap-1.5 shrink-0">
            {/* Compact Google Tasks Sync Icon Button (status dot / queue badge) */}
            {(() => {
              const isBusy = isSyncingTasks || googleSyncStatus === 'syncing';
              const needsReauth = googleSyncStatus === 'needs_reauth';
              const hasQueued = pendingGoogleTasksCount > 0;
              const isSyncedClean =
                !needsReauth &&
                !hasQueued &&
                (googleSyncStatus === 'synced' || lastTasksSync?.status === 'success');

              const handleLogTasksSync = async () => {
                setIsSyncingTasks(true);
                const res = await reconnectAndFlushGoogleTasks();
                setIsSyncingTasks(false);
                if (res.ok) {
                  triggerToast(
                    `Tasks synced (${res.pushed} pushed, ${res.pulled} completed)`
                  );
                } else if (res.error) {
                  triggerToast(res.error, true);
                }
              };

              const tone = needsReauth
                ? 'bg-rose-500/15 border-rose-500/45 text-rose-600 dark:text-rose-400'
                : hasQueued
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-300';

              return (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleLogTasksSync}
                  aria-label="Sync Google Tasks"
                  title={
                    needsReauth
                      ? 'Sync Google Tasks — reconnect required'
                      : hasQueued
                      ? `Sync Google Tasks — ${pendingGoogleTasksCount} queued`
                      : 'Sync Google Tasks'
                  }
                  className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors disabled:opacity-60 ${tone}`}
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
              );
            })()}

            {/* Bite-Size Movement Snack (icon-only, warm amber tint) */}
            <button
              type="button"
              onClick={() => setBiteSizeDrawerOpen(true)}
              data-tooltip="Bite-Size Workouts"
              title="Bite-Size Workouts"
              aria-label="Bite-Size Workouts"
              className="w-9 h-9 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 transition-colors"
            >
              <Zap className="w-4 h-4 fill-current" />
            </button>

            {/* Edit Day Popover Trigger (icon-only) */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setEditMenuOpen((prev) => !prev)}
                aria-label="Edit Day"
                aria-expanded={editMenuOpen}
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

              <ModalPortal
                open={editMenuOpen}
                onClose={() => setEditMenuOpen(false)}
                sheetOnMobile
                backdropClassName="items-end sm:items-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs"
              >
                <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl p-3 space-y-1.5 text-[var(--text-primary)]">
                  <div className="px-2 pb-1.5 mb-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-display font-bold text-xs uppercase tracking-wider text-[var(--text-muted)]">
                      Edit Day — {formatReadableDate(activeDate)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditMenuOpen(false)}
                      className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500"
                    >
                      Close
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditMenuOpen(false);
                      const preview = getProgramTemplatePreviewForDate(activeDate);
                      if (!preview) {
                        triggerToast('No active program template covers this date.');
                        return;
                      }
                      const workoutTitles = preview.items.map(
                        (ti) =>
                          presets.find((p) => p.presetUuid === ti.presetUuid)?.title || ti.slotRole
                      );
                      setResetTemplateConfirm({
                        programTitle: preview.program.title,
                        cycleWeek: preview.cycleWeek,
                        workoutTitles,
                      });
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
                      <span className="truncate">Reset to Program Plan</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditMenuOpen(false);
                      openSwitchWorkoutPicker();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4 text-orange-500 shrink-0" />
                    Switch Workout
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditMenuOpen(false);
                      setPresetPickerModal({
                        open: true,
                        mode: draftWorkouts.length > 0 ? 'chain' : 'add',
                      });
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 flex items-center gap-2 transition-colors"
                  >
                    <Link2 className="w-4 h-4 shrink-0" />
                    + Add Workout
                  </button>

                  {/* Quick Add Day Flag Section */}
                  <div className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5 px-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Add Day Flag (e.g. Work Trip)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CONTEXT_CATEGORY_LIST.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setEditMenuOpen(false);
                            setContextModalState({
                              open: true,
                              editingBlock: null,
                              initialDate: activeDate,
                              initialCategory: cat.id,
                            });
                          }}
                          className="tactile-pill px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:border-orange-500/50 hover:text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                        >
                          <span>{cat.emoji}</span>
                          <span>{cat.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </ModalPortal>
            </div>
           </div>
          </div>

          {/* Compact inline action only when date has zero workouts AND no plan scheduled (own row) */}
          {draftWorkouts.length === 0 && scheduledForActiveDate.length === 0 && (
            <div className="w-full flex">
              <button
                type="button"
                onClick={() => setPresetPickerModal({ open: true, mode: 'add' })}
                className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Workout
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Active Date Mitigating Factors / Schedule Context Banners */}
      {(() => {
        const activeDateFlags = getContextBlocksForDate(contextBlocks, activeDate);
        if (activeDateFlags.length === 0) return null;
        return (
          <div className="space-y-2">
            {activeDateFlags.map((flag) => {
              const cat = CONTEXT_CATEGORY_MAP[flag.category];
              return (
                <button
                  key={flag.id}
                  type="button"
                  onClick={() =>
                    setContextModalState({
                      open: true,
                      editingBlock: flag,
                      initialDate: activeDate,
                    })
                  }
                  title="Tap to edit or delete schedule flag"
                  className={`w-full text-left px-3.5 py-2.5 rounded-2xl border flex items-start justify-between gap-2 transition-opacity hover:opacity-90 ${cat.bgClass} ${cat.borderClass} ${cat.textClass}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <span>{cat.emoji}</span>
                      <span className="truncate">{flag.title}</span>
                      <span className="text-[10px] font-semibold opacity-75 shrink-0">
                        · {cat.label}
                      </span>
                    </div>
                    {flag.notes && (
                      <p className="text-[11px] opacity-85 mt-0.5">{flag.notes}</p>
                    )}
                  </div>
                  <Edit3 className="w-3.5 h-3.5 opacity-65 shrink-0 mt-0.5" />
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* Empty State */}
      {draftWorkouts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200/80 dark:border-slate-800 text-center space-y-4">
          <div className="w-14 h-14 rounded-3xl bg-orange-500/10 text-orange-500 flex items-center justify-center mx-auto">
            <Dumbbell className="w-7 h-7" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
              Ready on the Gym Floor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Load your scheduled training for {formatReadableDate(activeDate)}, or launch any
              workout from your library.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {scheduledForActiveDate.length > 0 && (
              <button
                type="button"
                onClick={() => loadProgrammedForDate(activeDate)}
                className="px-4 py-2.5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Load {scheduledForActiveDate.length} Scheduled Workout(s)
              </button>
            )}
            <button
              type="button"
              onClick={() => setPresetPickerModal({ open: true, mode: 'add' })}
              className="px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-orange-400" />
              Choose Workout
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* SWIPEABLE CARDS DECK HEADER (Shown when logLayoutMode === 'cards') */}
          {logLayoutMode === 'cards' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl px-3 py-2 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={activeCardIdx === 0}
                onClick={() => setActiveCardIdx((i) => Math.max(0, i - 1))}
                data-tooltip="Previous Workout Card"
                title="Previous Workout Card"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1 disabled:opacity-35 hover:bg-orange-500 hover:text-white transition-colors shrink-0"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>

              <div
                data-no-swipe="true"
                className="flex items-center gap-1.5 overflow-x-auto py-0.5 min-w-0 flex-1"
              >
                {draftWorkouts.map((d, idx) => (
                  <button
                    key={d.logUuid}
                    type="button"
                    onClick={() => setActiveCardIdx(idx)}
                    className={`tactile-pill px-2.5 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1 shrink-0 ${
                      idx === activeCardIdx
                        ? 'bg-orange-500 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="truncate max-w-[130px]">
                      {idx + 1}. {d.workoutTitleSnapshot}
                    </span>
                    {d.isSaved && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={activeCardIdx >= draftWorkouts.length - 1}
                onClick={() =>
                  setActiveCardIdx((i) => Math.min(draftWorkouts.length - 1, i + 1))
                }
                data-tooltip="Next Workout Card"
                title="Next Workout Card"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1 disabled:opacity-35 hover:bg-orange-500 hover:text-white transition-colors shrink-0"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Workout Cards Container */}
          <div className="space-y-4 touch-pan-y">
            {visibleWorkouts.map(({ draft, originalIdx: cardIdx }) => {
              const isCollapsed = isWorkoutMinimized(draft);
              const preset = presets.find((p) => p.presetUuid === draft.presetUuid);
              const isMobilityFlowWorkout =
                draft.exercises.length > 0 &&
                (draft.exercises.every((e) => e.trackingType === 'mobility') ||
                  /^(mobility|yoga)$/i.test((draft.workoutType || '').trim()));
              const hasEnteredAnySet =
                draft.exercises.some(
                  (ex) =>
                    ex.sets?.some((s) => s.reps > 0) ||
                    ex.isCompleted ||
                    (ex.distance ?? 0) > 0 ||
                    (ex.durationSec ?? 0) > 0
                ) || (draft.completedRounds ?? 0) > 0;
              const rawDraftStatus = normalizeLogStatus(draft.status);
              const draftStatus: ScheduleStatus =
                rawDraftStatus === 'pending' && hasEnteredAnySet ? 'in_progress' : rawDraftStatus;
              const draftStatusMeta = SCHEDULE_STATUS_META[draftStatus];
              const isSkipped = draftStatus === 'skipped';

              const activeWeekNumber: number | null = (() => {
                const coachMatch = draft.coachNotes?.match(/\[?W(?:eek\s*)?(\d+)\]?/i);
                if (coachMatch) return Number(coachMatch[1]);

                const progId = draft.programUuid || meta.activeProgramUuid;
                const prog = programs.find((p) => p.programUuid === progId);
                if (!prog || prog.cycleLengthWeeks <= 1) return null;

                const progDates = Object.keys(schedules)
                  .filter((d) =>
                    schedules[d]?.items?.some((it) => it.programUuid === prog.programUuid)
                  )
                  .sort();
                if (progDates.length > 0 && draft.date >= progDates[0]) {
                  const startMs = new Date(`${progDates[0]}T00:00:00`).getTime();
                  const currMs = new Date(`${draft.date}T00:00:00`).getTime();
                  const diffDays = Math.max(0, Math.round((currMs - startMs) / 86400000));
                  return (Math.floor(diffDays / 7) % prog.cycleLengthWeeks) + 1;
                }
                return null;
              })();

              const filteredWorkoutNotes = filterNoteForWeek(
                preset?.workoutNotes,
                activeWeekNumber
              );
              const filteredCoachNotes = filterNoteForWeek(
                draft.coachNotes,
                activeWeekNumber
              );
              const activeVideoUrl = draft.videoUrl || preset?.videoUrl;
              const isAmrapWorkout =
                (draft.formatMode || preset?.formatMode) === 'amrap' ||
                draft.amrapRounds !== undefined ||
                draft.amrapTimeCapMinutes !== undefined;
              const amrapTimeCapMin =
                draft.amrapTimeCapMinutes ||
                preset?.defaultTimer?.timeCapMinutes ||
                draft.durationMinutes ||
                preset?.durationMinutes ||
                10;
              const amrapScoreBadge = isAmrapWorkout
                ? formatAmrapScoreBadge({
                    formatMode: 'amrap',
                    amrapRounds: draft.amrapRounds ?? 0,
                    amrapExtraReps: draft.amrapExtraReps || {},
                    amrapTimeCapMinutes: amrapTimeCapMin,
                  })
                : null;
              const isRotatingEmomWorkout =
                (draft.emomMode || preset?.defaultTimer?.emomMode) === 'rotating' &&
                draft.exercises.length > 0;
              const rotatingTotalMinutes = Math.max(
                1,
                draft.targetRounds || preset?.defaultTimer?.rounds || draft.exercises.length
              );
              const rotatingWorkSec = preset?.defaultTimer?.workSec || 60;
              const isRotatingTimerLive =
                isRotatingEmomWorkout &&
                timer.mode === 'circuit' &&
                (timer.isRunning || timer.currentRound > 1);
              const activeRotatingMoveIdx = isRotatingTimerLive
                ? ((Math.max(1, timer.currentRound) - 1) % draft.exercises.length)
                : -1;

              if (isCollapsed) {
                return (
                  <div
                    key={draft.logUuid}
                    ref={(el) => {
                      cardRefs.current[draft.logUuid] = el;
                    }}
                    data-no-swipe={draftWorkouts.length > 1 ? 'true' : undefined}
                    onTouchStart={handleWorkoutCardTouchStart}
                    onTouchMove={handleWorkoutCardTouchMove}
                    onTouchEnd={(e) => handleWorkoutCardTouchEnd(e, cardIdx)}
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleCollapse(draft.logUuid, true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleCollapse(draft.logUuid, true);
                      }
                    }}
                    title="Tap to expand workout details & sets"
                    className={`scroll-target touch-pan-y rounded-3xl bg-white dark:bg-slate-900 border transition-all overflow-hidden cursor-pointer ${
                      isSkipped
                        ? 'opacity-60 border-[var(--border-subtle)]'
                        : draftStatus === 'completed'
                        ? 'border-emerald-500/35 dark:border-emerald-500/25 hover:border-emerald-500/60'
                        : 'border-slate-200/70 dark:border-slate-800/80 hover:border-orange-500/50'
                    }`}
                  >
                    <div className="p-3.5 sm:px-5 bg-slate-50/50 dark:bg-slate-800/30 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {draft.isBiteSize || draft.slotRole === 'Bite-Size' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                              ⚡ BITE-SIZE ·{' '}
                              {draft.durationMinutes ||
                                (draft.durationSec ? Math.max(1, Math.round(draft.durationSec / 60)) : preset?.durationMinutes || 5)}
                              m
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-orange-500/12 text-orange-600 dark:text-orange-400">
                              {draft.slotRole || `Workout #${cardIdx + 1}`}
                            </span>
                          )}
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {draft.workoutType}
                          </span>
                          {activeVideoUrl && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400">
                              <Play className="w-2.5 h-2.5 fill-current" />
                              Video
                            </span>
                          )}
                          {amrapScoreBadge && (draftStatus === 'completed' || (draft.amrapRounds ?? 0) > 0) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 tabular-nums">
                              {amrapScoreBadge}
                            </span>
                          )}
                          <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-md text-slate-400 dark:text-slate-500 tabular-nums">
                            #{draft.displayId.replace(/^ID-/i, '')}
                          </span>
                          <button
                            type="button"
                            title="Tap to change workout status"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStatusPickerDraft({
                                logUuid: draft.logUuid,
                                title: draft.workoutTitleSnapshot,
                                currentStatus: draftStatus,
                              });
                            }}
                            className={`tactile-pill inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg transition-colors ${draftStatusMeta.badgeClass}`}
                          >
                            {draftStatus === 'completed' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : draftStatus === 'in_progress' ? (
                              <Flame className="w-3 h-3" />
                            ) : draftStatus === 'skipped' ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            {formatScheduleStatusLabel(draftStatus)}
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {draftWorkouts.length > 1 && (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                              {cardIdx + 1} / {draftWorkouts.length}
                            </span>
                          )}
                          <span
                            className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                            aria-label="Expand workout"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </span>
                          <button
                            type="button"
                            data-tooltip="Remove workout from today's session"
                            title="Remove workout from today's session"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeDraftWorkout(draft.logUuid);
                            }}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
                          {draft.workoutTitleSnapshot}
                        </h2>
                        <span className="text-xs font-mono font-bold text-orange-600 dark:text-orange-400 tabular-nums shrink-0">
                          {getWorkoutSummaryMetric(draft)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={draft.logUuid}
                  ref={(el) => {
                    cardRefs.current[draft.logUuid] = el;
                  }}
                  data-no-swipe={draftWorkouts.length > 1 ? 'true' : undefined}
                  onTouchStart={handleWorkoutCardTouchStart}
                  onTouchMove={handleWorkoutCardTouchMove}
                  onTouchEnd={(e) => handleWorkoutCardTouchEnd(e, cardIdx)}
                  className={`scroll-target touch-pan-y rounded-3xl bg-white dark:bg-slate-900 border transition-all overflow-hidden ${
                    isSkipped
                      ? 'opacity-60 border-[var(--border-subtle)]'
                      : draftStatus === 'completed'
                      ? 'border-emerald-500/35 dark:border-emerald-500/25'
                      : 'border-slate-200/70 dark:border-slate-800/80'
                  }`}
                >
                  {/* Workout Card Header */}
                  <div className="p-3.5 sm:px-5 bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-200/50 dark:border-slate-800/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {draft.isBiteSize || draft.slotRole === 'Bite-Size' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                            ⚡ BITE-SIZE ·{' '}
                            {draft.durationMinutes ||
                              (draft.durationSec ? Math.max(1, Math.round(draft.durationSec / 60)) : preset?.durationMinutes || 5)}
                            m
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-orange-500/12 text-orange-600 dark:text-orange-400">
                            {draft.slotRole || `Workout #${cardIdx + 1}`}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {draft.workoutType}
                        </span>
                        <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-md text-slate-400 dark:text-slate-500 tabular-nums">
                          #{draft.displayId.replace(/^ID-/i, '')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStatusPickerDraft({
                              logUuid: draft.logUuid,
                              title: draft.workoutTitleSnapshot,
                              currentStatus: draftStatus,
                            })
                          }
                          title="Tap to change workout status"
                          className={`tactile-pill inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg transition-colors cursor-pointer ${draftStatusMeta.badgeClass}`}
                        >
                          {draftStatus === 'completed' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : draftStatus === 'in_progress' ? (
                            <Flame className="w-3 h-3" />
                          ) : draftStatus === 'skipped' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {formatScheduleStatusLabel(draftStatus)}
                        </button>
                      </div>

                      {/* Header Right Actions */}
                      <div className="flex items-center gap-1">
                        {draftWorkouts.length > 1 && (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                            {cardIdx + 1} / {draftWorkouts.length}
                          </span>
                        )}
                        {preset?.defaultTimer &&
                          (preset.defaultTimer.mode === 'circuit' ||
                            (Number(preset.defaultTimer.restSec) || 0) > 0) && (
                            <button
                              type="button"
                              data-tooltip="Load preset timer settings into live timer"
                              title="Load preset timer settings into live timer"
                              onClick={() => {
                                const exNames = draft.exercises
                                  .map((e) => e.exerciseName)
                                  .filter(Boolean);
                                if (preset.defaultTimer?.mode === 'circuit') {
                                  const isRotating =
                                    preset.formatMode === 'emom_complex' &&
                                    preset.defaultTimer.emomMode === 'rotating';
                                  startCircuitTimer(
                                    preset.defaultTimer.rounds ?? 15,
                                    preset.defaultTimer.workSec ?? 60,
                                    preset.defaultTimer.restSec ?? 0,
                                    {
                                      sessionLabel: preset.title,
                                      activeExerciseNames: exNames,
                                      rotateExercisesPerRound: isRotating,
                                    }
                                  );
                                } else {
                                  startRestTimer(preset.defaultTimer?.restSec || 0, {
                                    isWorkCountdown: preset.formatMode === 'amrap',
                                    sessionLabel: preset.title,
                                    activeExerciseNames: exNames,
                                  });
                                }
                                triggerToast(`Loaded ${preset.title} timer`);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-orange-500/10 hover:bg-orange-500 hover:text-white text-orange-600 dark:text-orange-400 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                            >
                              <Timer className="w-3.5 h-3.5" />
                              <span>
                                {preset.defaultTimer.mode === 'circuit'
                                  ? (preset.defaultTimer.workSec ?? 60) === 0
                                    ? `${preset.defaultTimer.rounds ?? 0} rnds · ${
                                        (preset.defaultTimer.restSec ?? 0) === 0
                                          ? 'No Rest'
                                          : `${preset.defaultTimer.restSec}s rest`
                                      }`
                                    : `${preset.defaultTimer.rounds ?? 15}×${
                                        preset.defaultTimer.workSec ?? 60
                                      }s/${preset.defaultTimer.restSec ?? 0}s`
                                  : `${preset.defaultTimer.restSec}s Rest`}
                              </span>
                            </button>
                          )}

                        {preset && (
                          <button
                            type="button"
                            data-tooltip="Edit source workout preset"
                            title="Edit Preset"
                            onClick={() => openPresetEditor(preset.presetUuid, 'log')}
                            className="p-1.5 rounded-xl text-slate-500 hover:text-orange-500 hover:bg-orange-500/10 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          data-tooltip="Swap this workout with another preset"
                          title="Swap this workout with another preset"
                          onClick={() =>
                            setPresetPickerModal({
                              open: true,
                              mode: 'swap',
                              replaceLogUuid: draft.logUuid,
                            })
                          }
                          className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                        >
                          <ArrowRightLeft className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          data-tooltip="Remove workout from today's session"
                          title="Remove workout from today's session"
                          onClick={() => removeDraftWorkout(draft.logUuid)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          data-tooltip="Minimize workout card"
                          title="Minimize workout card"
                          onClick={() => toggleCollapse(draft.logUuid, false)}
                          className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                        >
                          <ChevronUp className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    {/* Full-Width Workout Title Row */}
                    <div
                      onClick={() => toggleCollapse(draft.logUuid, false)}
                      className="flex flex-wrap items-baseline justify-between gap-2 cursor-pointer select-none"
                    >
                      <h2 className="font-display font-extrabold text-lg sm:text-xl text-slate-900 dark:text-slate-100">
                        {draft.workoutTitleSnapshot}
                      </h2>
                      <span className="text-xs font-mono font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                        {getWorkoutSummaryMetric(draft)}
                      </span>
                    </div>

                    {/* Prominent Follow-Along YouTube Video CTA */}
                    {activeVideoUrl && (
                      <a
                        href={activeVideoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordLogInteraction()}
                        className="w-full py-2.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 transition-colors"
                      >
                        <Play className="w-4 h-4 fill-current shrink-0" />
                        <span>Open Follow-Along Video</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-85 shrink-0" />
                      </a>
                    )}

                    {/* Collapsible Workout Guidance, Target Range & Scheduled Coach Notes Banner */}
                    {(filteredWorkoutNotes ||
                      filteredCoachNotes ||
                      preset?.defaultTimer?.targetRange) && (
                      <div className="rounded-2xl bg-orange-500/10 border border-orange-500/20 text-xs text-orange-950 dark:text-orange-200 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGuidance((prev) => ({
                              ...prev,
                              [draft.logUuid]: !prev[draft.logUuid],
                            }))
                          }
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left font-bold"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <span className="truncate">Workout Guidance & Target</span>
                            {preset?.defaultTimer?.targetRange && (
                              <span className="px-1.5 py-0.5 rounded-md bg-orange-500/20 text-orange-700 dark:text-orange-300 text-[10px] font-mono shrink-0">
                                {preset.defaultTimer.targetRange}
                              </span>
                            )}
                          </div>
                          {collapsedGuidance[draft.logUuid] ? (
                            <ChevronDown className="w-4 h-4 text-orange-500 shrink-0" />
                          ) : (
                            <ChevronUp className="w-4 h-4 text-orange-500 shrink-0" />
                          )}
                        </button>

                        {!collapsedGuidance[draft.logUuid] && (
                          <div className="px-3 pb-2.5 space-y-1.5 text-xs border-t border-orange-500/15 pt-1.5">
                            {filteredWorkoutNotes && (
                              <p className="leading-relaxed opacity-90">{filteredWorkoutNotes}</p>
                            )}
                            {filteredCoachNotes && (
                              <p className="leading-relaxed">
                                <span className="font-bold text-orange-700 dark:text-orange-300">
                                  Session Target:{' '}
                                </span>
                                {filteredCoachNotes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Collapsible Body */}
                  {!isCollapsed && (
                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Video-Only / 0-Exercise Follow-Along Duration Card */}
                      {draft.exercises.length === 0 && (
                        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              {activeVideoUrl
                                ? 'Follow-Along Video Session'
                                : 'Unstructured / Flow Session'}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              No individual sets required — tap Complete when finished to record your
                              duration.
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="text-[11px] font-bold text-slate-500">
                              Duration (min):
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={240}
                              value={draft.durationMinutes ?? preset?.durationMinutes ?? ''}
                              placeholder="15"
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const mins =
                                  raw === '' ? undefined : Math.max(1, Math.round(Number(raw)));
                                updateDraftWorkout(draft.logUuid, (curr) => ({
                                  ...curr,
                                  durationMinutes: Number.isFinite(mins as number)
                                    ? mins
                                    : undefined,
                                  durationSec:
                                    Number.isFinite(mins as number) && mins
                                      ? mins * 60
                                      : undefined,
                                }));
                              }}
                              className="w-16 px-2.5 py-1.5 text-xs font-mono font-bold text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-orange-500"
                            />
                          </div>
                        </div>
                      )}

                      {/* WORKOUT-LEVEL ROUNDS / LADDER / ROTATING EMOM / AMRAP BAR */}
                      {(() => {
                        if (isAmrapWorkout) {
                          const currentRounds = Math.max(0, Math.round(Number(draft.amrapRounds) || 0));
                          const currentExtraMap = draft.amrapExtraReps || {};
                          const liveAmrap = computeAmrapExercises(
                            draft.exercises,
                            currentRounds,
                            currentExtraMap
                          );

                          const updateAmrapScore = (
                            nextRounds: number,
                            nextExtra: Record<string, number>
                          ) => {
                            const clampedRounds = Math.max(0, Math.round(nextRounds));
                            updateDraftWorkout(draft.logUuid, (curr) => {
                              const recomputed = computeAmrapExercises(
                                curr.exercises,
                                clampedRounds,
                                nextExtra
                              );
                              return {
                                ...curr,
                                formatMode: 'amrap',
                                amrapRounds: clampedRounds,
                                amrapExtraReps: nextExtra,
                                amrapTimeCapMinutes: amrapTimeCapMin,
                                durationMinutes: amrapTimeCapMin,
                                exercises: recomputed.exercises,
                                totalSessionVolumeKg: recomputed.totalSessionVolumeKg,
                              };
                            });
                          };

                          return (
                            <div className="p-4 rounded-2xl bg-[var(--bg-inset)] border border-violet-500/35 space-y-3.5">
                              {/* Top Bar: AMRAP Badge + Countdown Timer Start */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 rounded-lg bg-violet-600 text-white text-[10px] font-bold uppercase tracking-wider shrink-0">
                                    AMRAP
                                  </span>
                                  <span className="text-xs font-bold text-[var(--text-primary)]">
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
                                  onClick={() => {
                                    startRestTimer(amrapTimeCapMin * 60, {
                                      isWorkCountdown: true,
                                      sessionLabel: `${amrapTimeCapMin}m AMRAP · ${draft.workoutTitleSnapshot}`,
                                      activeExerciseNames: draft.exercises
                                        .map((e) => e.exerciseName)
                                        .filter(Boolean),
                                    });
                                    triggerToast(`Started ${amrapTimeCapMin}:00 AMRAP countdown!`);
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
                                >
                                  <Timer className="w-3.5 h-3.5" />
                                  Start {amrapTimeCapMin}:00 Cap
                                </button>
                              </div>

                              {/* Large Thumb-Friendly +1 Round Counter */}
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  aria-label="Subtract 1 round"
                                  disabled={currentRounds === 0}
                                  onClick={() =>
                                    updateAmrapScore(currentRounds - 1, currentExtraMap)
                                  }
                                  className="h-14 w-14 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-rose-400 disabled:opacity-35 flex items-center justify-center text-[var(--text-primary)] font-bold text-lg shrink-0 transition-colors"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    updateAmrapScore(currentRounds + 1, currentExtraMap)
                                  }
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
                              {draft.exercises.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                    <span>Extra Reps (Partial Round)</span>
                                    <span className="font-mono tabular-nums text-violet-600 dark:text-violet-300">
                                      +{liveAmrap.totalExtraReps} extra ·{' '}
                                      {liveAmrap.totalSessionVolumeKg.toLocaleString()} kg
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {draft.exercises.map((ex, idx) => {
                                      const extraVal = Number(
                                        currentExtraMap[ex.exerciseUuid] ?? 0
                                      );
                                      const perRnd =
                                        ex.repsPerRound ||
                                        parseInt(
                                          String(ex.targetRepsLabel || '').replace(/[^0-9]/g, ''),
                                          10
                                        ) ||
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
                                                const parsed = Math.max(
                                                  0,
                                                  parseInt(e.target.value, 10) || 0
                                                );
                                                updateAmrapScore(currentRounds, {
                                                  ...currentExtraMap,
                                                  [ex.exerciseUuid]: parsed,
                                                });
                                              }}
                                              className="w-14 h-8 px-2 text-center font-mono text-xs font-bold rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:outline-none focus:border-orange-500 tabular-nums"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateAmrapScore(currentRounds, {
                                                  ...currentExtraMap,
                                                  [ex.exerciseUuid]: extraVal + 1,
                                                })
                                              }
                                              className="h-8 px-2 rounded-lg bg-slate-200/70 dark:bg-slate-700 text-[11px] font-bold hover:bg-orange-500 hover:text-white transition-colors"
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
                        }

                        if (isRotatingEmomWorkout) {
                          const activeMove =
                            activeRotatingMoveIdx >= 0
                              ? draft.exercises[activeRotatingMoveIdx]
                              : null;
                          const nextMoveIdx =
                            activeRotatingMoveIdx >= 0
                              ? (activeRotatingMoveIdx + 1) % draft.exercises.length
                              : 0;
                          const nextMove =
                            isRotatingTimerLive && timer.currentRound < timer.totalRounds
                              ? draft.exercises[nextMoveIdx]
                              : null;

                          return (
                            <div className="p-3.5 rounded-2xl bg-[var(--bg-inset)] border border-orange-500/30 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 rounded-lg bg-orange-500 text-white text-[10px] font-bold uppercase tracking-wider shrink-0">
                                    Rotating EMOM
                                  </span>
                                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                                    1 Move / {rotatingWorkSec === 60 ? 'Min' : `${rotatingWorkSec}s`} ·{' '}
                                    {rotatingTotalMinutes} min total
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    startCircuitTimer(rotatingTotalMinutes, rotatingWorkSec, 0, {
                                      sessionLabel: `Rotating EMOM · ${draft.workoutTitleSnapshot}`,
                                      activeExerciseNames: draft.exercises
                                        .map((e) => e.exerciseName)
                                        .filter(Boolean),
                                      rotateExercisesPerRound: true,
                                    });
                                    triggerToast(
                                      `Started ${rotatingTotalMinutes}m Rotating EMOM (${draft.exercises.length} moves)`
                                    );
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  {isRotatingTimerLive ? 'Restart EMOM' : `Start ${rotatingTotalMinutes}m EMOM`}
                                </button>
                              </div>

                              {isRotatingTimerLive && activeMove ? (
                                <div className="p-2.5 rounded-xl bg-orange-500/12 border border-orange-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-mono font-bold tabular-nums animate-pulse shrink-0">
                                      MIN {timer.currentRound} / {timer.totalRounds}
                                    </span>
                                    <span className="font-display font-extrabold text-[var(--text-primary)] truncate">
                                      {activeMove.exerciseName}
                                    </span>
                                  </div>
                                  {nextMove && (
                                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] truncate">
                                      Next: <strong>{nextMove.exerciseName}</strong>
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                                  {draft.exercises.map((move, idx) => (
                                    <span
                                      key={idx}
                                      className="px-2 py-0.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] font-semibold"
                                    >
                                      Min {idx + 1}: {move.exerciseName}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        }

                        const hasLadderExercises = draft.exercises.some(
                          (ex) => ex.repScheme && ex.repScheme.schemeType !== 'fixed'
                        );
                        const isRoundsWorkout =
                          hasLadderExercises ||
                          draft.formatMode === 'emom_complex' ||
                          draft.formatMode === 'circuit' ||
                          preset?.formatMode === 'emom_complex' ||
                          preset?.formatMode === 'circuit';

                        if (!isRoundsWorkout) return null;

                        const mode =
                          draft.formatMode ||
                          preset?.formatMode ||
                          (hasLadderExercises
                            ? 'emom_complex'
                            : preset?.defaultTimer?.restSec === 0
                            ? 'emom_complex'
                            : 'circuit');

                        const ladderEx = draft.exercises.find(
                          (ex) => ex.repScheme && ex.repScheme.schemeType !== 'fixed'
                        );
                        const refSeq = ladderEx
                          ? expandLadderSequence(
                              ladderEx.repScheme!.ladderStart ?? 10,
                              ladderEx.repScheme!.ladderEnd ?? 1,
                              ladderEx.repScheme!.ladderStep ?? 1,
                              ladderEx.repScheme!.schemeType
                            )
                          : [];
                        const refRungCount = refSeq.length || 10;
                        const refTotalReps = refSeq.reduce((a, b) => a + b, 0);

                        const targetRounds =
                          draft.targetRounds ??
                          (hasLadderExercises
                            ? refRungCount
                            : preset?.defaultTimer?.rounds ?? 10);
                        const completedRounds = draft.completedRounds ?? 0;
                        const isMultiLadderMode =
                          draft.laddersCompleted !== undefined ||
                          draft.extraRungs !== undefined;
                        const laddersCompleted = draft.laddersCompleted ?? 0;
                        const extraRungs = draft.extraRungs ?? 0;

                        const syncComplexCompletedRounds = (nextCompleted: number) => {
                          const clamped = Math.max(0, nextCompleted);
                          updateDraftWorkout(draft.logUuid, (curr) => ({
                            ...curr,
                            completedRounds: clamped,
                            laddersCompleted: undefined,
                            extraRungs: undefined,
                            exercises: curr.exercises.map((ex) => {
                              if (ex.trackingType === 'cardio') return ex;
                              return {
                                ...ex,
                                roundsCompleted: clamped,
                                sets: buildLadderWorkoutSets(ex, {
                                  completedRungs: clamped,
                                  ladderLength: refRungCount,
                                }),
                              };
                            }),
                          }));
                        };

                        const syncMultiLadder = (nextLadders: number, nextExtra: number) => {
                          const cleanLadders = Math.max(0, nextLadders);
                          const cleanExtra = Math.max(
                            0,
                            Math.min(refRungCount - 1, nextExtra)
                          );
                          updateDraftWorkout(draft.logUuid, (curr) => ({
                            ...curr,
                            laddersCompleted: cleanLadders,
                            extraRungs: cleanExtra,
                            completedRounds: cleanLadders * refRungCount + cleanExtra,
                            exercises: curr.exercises.map((ex) => {
                              if (ex.trackingType === 'cardio') return ex;
                              return {
                                ...ex,
                                roundsCompleted: cleanLadders * refRungCount + cleanExtra,
                                sets: buildLadderWorkoutSets(ex, {
                                  laddersCompleted: cleanLadders,
                                  extraRungs: cleanExtra,
                                  ladderLength: refRungCount,
                                }),
                              };
                            }),
                          }));
                        };

                        const updateTargetRounds = (nextTarget: number) => {
                          const clamped = Math.max(1, Math.min(100, nextTarget));
                          setTimerRounds(clamped);
                          updateDraftWorkout(draft.logUuid, (curr) => ({
                            ...curr,
                            targetRounds: clamped,
                            exercises:
                              mode === 'circuit'
                                ? curr.exercises.map((ex) => {
                                    if (ex.trackingType === 'cardio') return ex;
                                    const existing = ex.sets || [];
                                    const resized = Array.from(
                                      { length: clamped },
                                      (_, i) => ({
                                        setNumber: i + 1,
                                        reps: existing[i]?.reps || 0,
                                        weightOverride: existing[i]?.weightOverride,
                                      })
                                    );
                                    return {
                                      ...ex,
                                      roundsCompleted: clamped,
                                      sets: resized,
                                    };
                                  })
                                : curr.exercises,
                          }));
                        };

                        return (
                          <div className="p-3.5 rounded-2xl bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-card)] space-y-2.5">
                            {/* Top Ladder Info + Single vs Multi-Ladder Switch */}
                            {hasLadderExercises && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                                <span className="text-[11px] font-mono font-bold text-orange-500">
                                  Ladder: {refSeq[0]} → {refSeq[refSeq.length - 1]} •{' '}
                                  {refRungCount} rungs ({refTotalReps} reps/ladder)
                                </span>
                                <div className="inline-flex rounded-lg bg-[var(--bg-card)] p-0.5 border border-[var(--border-card)]">
                                  <button
                                    type="button"
                                    onClick={() => syncComplexCompletedRounds(completedRounds)}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                      !isMultiLadderMode
                                        ? 'bg-orange-500 text-white'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    Single Ladder
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => syncMultiLadder(laddersCompleted || 1, 0)}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                      isMultiLadderMode
                                        ? 'bg-orange-500 text-white'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    Multi-Ladder (AMRAP)
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              {/* Target Rounds Stepper (hidden in Multi-Ladder AMRAP) */}
                              {!isMultiLadderMode && (
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                                    {hasLadderExercises ? 'Target Rungs' : 'Target Rounds'}
                                  </span>
                                  <div className="inline-flex items-center rounded-xl bg-[var(--bg-card)] border border-[var(--border-card)] p-0.5">
                                    <button
                                      type="button"
                                      onClick={() => updateTargetRounds(targetRounds - 1)}
                                      className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="px-2.5 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                                      {targetRounds}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateTargetRounds(targetRounds + 1)}
                                      className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Multi-Ladder Counter OR Single-Pass Rungs/Rounds Counter */}
                              {hasLadderExercises && isMultiLadderMode ? (
                                <div className="flex flex-wrap items-center gap-3 w-full justify-between">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
                                      Ladders Completed
                                    </span>
                                    <div className="inline-flex items-center rounded-xl bg-[var(--bg-card)] border border-orange-500/40 p-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncMultiLadder(laddersCompleted - 1, extraRungs)
                                        }
                                        className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="px-3 font-mono text-sm font-extrabold tabular-nums text-orange-500">
                                        {laddersCompleted}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncMultiLadder(laddersCompleted + 1, extraRungs)
                                        }
                                        className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                                      + Extra Rungs
                                    </span>
                                    <div className="inline-flex items-center rounded-xl bg-[var(--bg-card)] border border-[var(--border-card)] p-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncMultiLadder(laddersCompleted, extraRungs - 1)
                                        }
                                        className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="px-2.5 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                                        {extraRungs}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncMultiLadder(laddersCompleted, extraRungs + 1)
                                        }
                                        className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    {extraRungs > 0 && (
                                      <span className="text-[10px] font-mono text-orange-500">
                                        (+{refSeq.slice(0, extraRungs).join(', ')})
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : mode === 'emom_complex' || hasLadderExercises ? (
                                <div className="flex flex-wrap items-center gap-2 ml-auto">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
                                    {hasLadderExercises ? 'Rungs Completed' : 'Completed'}
                                  </span>
                                  <div className="inline-flex items-center rounded-xl bg-[var(--bg-card)] border border-orange-500/40 p-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        syncComplexCompletedRounds(completedRounds - 1)
                                      }
                                      className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="px-3 font-mono text-sm font-extrabold tabular-nums text-orange-500">
                                      {completedRounds} / {targetRounds}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        syncComplexCompletedRounds(completedRounds + 1)
                                      }
                                      className="p-1.5 rounded-lg hover:bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => syncComplexCompletedRounds(targetRounds)}
                                    className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1 shadow-sm transition-colors"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    {hasLadderExercises ? 'Complete Ladder' : 'Complete All'}
                                  </button>
                                </div>
                              ) : (
                                <div className="text-xs font-semibold text-orange-500 ml-auto flex items-center gap-1.5">
                                  <Flame className="w-4 h-4" />
                                  AMRAP Circuit ({targetRounds} Rounds)
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Exercise List (Ultra-compact checklist for Mobility / Flow workouts) */}
                      {isMobilityFlowWorkout ? (
                        <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/25 divide-y divide-slate-200/60 dark:divide-slate-800/70">
                          {draft.exercises.map((ex, exIdx) => {
                            const exKey = `${draft.logUuid}_${exIdx}`;
                            const rawCueNote =
                              (ex.exerciseNotes && !ex.exerciseNotes.startsWith('Target:')
                                ? ex.exerciseNotes
                                : '') ||
                              preset?.exercises?.[exIdx]?.baseNotes ||
                              '';
                            const cueNote = filterNoteForWeek(rawCueNote, activeWeekNumber);
                            const mobDurationSec = resolveMobilityDurationSeconds({
                              durationSec: ex.durationSec,
                              durationSeconds: preset?.exercises?.[exIdx]?.durationSeconds,
                              defaultDurationMin: preset?.exercises?.[exIdx]?.defaultDurationMin,
                            });
                            const mobDurationLabel = formatMobilityDurationSeconds(mobDurationSec);
                            const isActiveRotatingRow =
                              isRotatingEmomWorkout && activeRotatingMoveIdx === exIdx;
                            return (
                              <div
                                key={`${ex.exerciseUuid}-${exIdx}`}
                                className={`px-3 py-2.5 flex items-start gap-2.5 min-w-0 transition-colors ${
                                  isActiveRotatingRow
                                    ? 'bg-orange-500/12 ring-2 ring-inset ring-orange-500'
                                    : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  data-checked={ex.isCompleted ? 'true' : 'false'}
                                  aria-label={
                                    ex.isCompleted ? 'Mark movement incomplete' : 'Mark movement done'
                                  }
                                  onClick={() =>
                                    updateDraftWorkout(draft.logUuid, (curr) => {
                                      const next = [...curr.exercises];
                                      next[exIdx] = {
                                        ...next[exIdx],
                                        isCompleted: !next[exIdx].isCompleted,
                                      };
                                      return { ...curr, exercises: next };
                                    })
                                  }
                                  className={`tactile-check mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                    ex.isCompleted
                                      ? 'bg-emerald-500 border-emerald-500 text-white'
                                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent hover:border-emerald-500'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`text-xs font-bold leading-snug ${
                                        ex.isCompleted
                                          ? 'line-through text-slate-400 dark:text-slate-500'
                                          : 'text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {exIdx + 1}. {ex.exerciseName}
                                    </span>
                                    {ex.side && (
                                      <span className="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[10px] font-bold shrink-0">
                                        {ex.side}
                                      </span>
                                    )}
                                    {mobDurationSec > 0 && (
                                      <button
                                        type="button"
                                        title={`Start ${mobDurationLabel} countdown timer`}
                                        onClick={() => {
                                          startRestTimer(mobDurationSec, {
                                            isWorkCountdown: true,
                                            sessionLabel: draft.workoutTitleSnapshot,
                                            activeExerciseNames: [ex.exerciseName],
                                          });
                                          triggerToast(
                                            `Started ${mobDurationLabel} timer · ${ex.exerciseName}`
                                          );
                                        }}
                                        className="px-1.5 py-0.5 rounded-md bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-white text-[10px] font-mono font-bold inline-flex items-center gap-0.5 transition-colors shrink-0 tabular-nums"
                                      >
                                        <Play className="w-2.5 h-2.5 fill-current" />
                                        {mobDurationLabel}
                                      </button>
                                    )}
                                  </div>
                                  {cueNote && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                      {cueNote}
                                    </p>
                                  )}
                                </div>

                                <div className="shrink-0">
                                  {renderExerciseMenu(draft, exIdx, exKey, true)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                      <div className="space-y-3.5">
                        {(() => {
                          const renderLoggedExerciseCard = (
                            ex: LoggedExercise,
                            exIdx: number,
                            stepBadge?: string
                          ) => {
                            const ghost = getGhostExerciseData(
                              draft.presetUuid,
                              ex.exerciseUuid,
                              draft.logUuid,
                              ex.exerciseName,
                              ex.trackingType
                            );
                            const ghostEx = ghost?.exercise;
                            const workoutHasLadder = draft.exercises.some(
                              (e) => e.repScheme && e.repScheme.schemeType !== 'fixed'
                            );
                            const effectiveFormatMode =
                              draft.formatMode ||
                              preset?.formatMode ||
                              (workoutHasLadder
                                ? 'emom_complex'
                                : preset?.defaultTimer?.mode === 'circuit'
                                ? preset.defaultTimer.restSec === 0
                                  ? 'emom_complex'
                                  : 'circuit'
                                : 'standard');
                            const isComplexMode =
                              !isRotatingEmomWorkout &&
                              (effectiveFormatMode === 'emom_complex' || workoutHasLadder) &&
                              ex.trackingType !== 'cardio';
                            const isCircuitMode =
                              !isRotatingEmomWorkout &&
                              effectiveFormatMode === 'circuit' &&
                              !workoutHasLadder &&
                              ex.trackingType !== 'cardio';
                            const isActiveRotatingCard =
                              isRotatingEmomWorkout && activeRotatingMoveIdx === exIdx;
                            const rotatingMinuteBadge = isRotatingEmomWorkout
                              ? `Min ${exIdx + 1}`
                              : undefined;
                            const exKey = `${draft.logUuid}_${exIdx}`;
                            const rawCueNote =
                              (ex.exerciseNotes && !ex.exerciseNotes.startsWith('Target:')
                                ? ex.exerciseNotes
                                : '') ||
                              preset?.exercises?.[exIdx]?.baseNotes ||
                              '';
                            const cueNote = filterNoteForWeek(rawCueNote, activeWeekNumber);
                            const presetEx = preset?.exercises?.[exIdx];
                            const rawTargetReps = (
                              ex.targetRepsLabel ||
                              presetEx?.defaultReps ||
                              ''
                            ).trim();
                            const targetSetCount =
                              presetEx?.defaultSets || ex.sets?.length || 0;
                            const unitSuffix =
                              ex.metricType === 'distance' && !/[a-z]/i.test(rawTargetReps)
                                ? 'm'
                                : ex.metricType === 'time' && !/[a-z]/i.test(rawTargetReps)
                                ? 's'
                                : '';
                            const presetTargetLabel =
                              ex.trackingType !== 'cardio' &&
                              ex.trackingType !== 'mobility' &&
                              rawTargetReps
                                ? targetSetCount > 0
                                  ? `${targetSetCount}×${rawTargetReps}${unitSuffix}${
                                      ex.isPerSide ? '/side' : ''
                                    }`
                                  : `${rawTargetReps}${unitSuffix}${
                                      ex.isPerSide ? '/side' : ''
                                    }`
                                : '';
                            const isCompactCard =
                              logDensityMode === 'compact' &&
                              !expandedCompactExercises[exKey] &&
                              ex.trackingType !== 'cardio';
                            const isBeingDragged =
                              dragExState?.logUuid === draft.logUuid &&
                              dragExState.fromIdx === exIdx;
                            const isDropTarget =
                              dragExState?.logUuid === draft.logUuid &&
                              dragExState.overIdx === exIdx &&
                              dragExState.fromIdx !== exIdx;

                            if (isCompactCard) {
                              return (
                                <div
                                  key={`${ex.exerciseUuid}-${exIdx}`}
                                  data-exercise-drag-row={`${draft.logUuid}:${exIdx}`}
                                  className={`p-2.5 sm:p-3 rounded-2xl border space-y-2 min-w-0 transition-all ${
                                    isBeingDragged
                                      ? 'opacity-50 scale-[0.98] border-orange-400'
                                      : isDropTarget
                                      ? 'bg-orange-500/[0.06] border-orange-500 ring-2 ring-orange-500 shadow-sm'
                                      : isActiveRotatingCard
                                      ? 'bg-orange-500/10 border-orange-500 ring-2 ring-orange-500/60 shadow-sm'
                                      : 'bg-[var(--bg-inset)] border-[var(--border-card)]'
                                  }`}
                                >
                                  {/* Row 1: Drag Handle + Full-Width Wrapping Title + Menu */}
                                  <div className="flex items-start justify-between gap-1.5 min-w-0">
                                    <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                      {draft.exercises.length > 1 && (
                                        <button
                                          type="button"
                                          aria-label={`Drag to reorder ${ex.exerciseName}`}
                                          title="Drag to reorder exercise"
                                          onPointerDown={(e) =>
                                            handleExerciseDragPointerDown(e, draft.logUuid, exIdx)
                                          }
                                          onPointerMove={handleExerciseDragPointerMove}
                                          onPointerUp={handleExerciseDragPointerEnd}
                                          onPointerCancel={handleExerciseDragPointerEnd}
                                          className="min-w-9 min-h-9 -ml-1.5 -my-1.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-orange-500 touch-none cursor-grab active:cursor-grabbing shrink-0"
                                        >
                                          <GripVertical className="w-4 h-4" />
                                        </button>
                                      )}
                                      <span
                                        className={`mt-0.5 min-w-[1.25rem] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                                          isActiveRotatingCard || stepBadge || rotatingMinuteBadge
                                            ? 'bg-orange-500 text-white'
                                            : 'bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                                        }`}
                                      >
                                        {rotatingMinuteBadge || stepBadge || exIdx + 1}
                                      </span>
                                      {ex.side && (
                                        <span className="mt-0.5 px-1.5 py-0.5 rounded bg-orange-500 text-white text-[9px] font-bold shrink-0">
                                          {ex.side}
                                        </span>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <h3 className="font-display font-bold text-sm text-[var(--text-primary)] whitespace-normal break-words leading-snug">
                                            {ex.exerciseName}
                                          </h3>
                                          {isActiveRotatingCard && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-orange-500 text-white text-[9px] font-bold uppercase tracking-wider animate-pulse">
                                              Active · Min {timer.currentRound}
                                            </span>
                                          )}
                                        </div>
                                        {cueNote && (
                                          <p className="text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5 break-words">
                                            {cueNote}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="shrink-0">
                                      {renderExerciseMenu(draft, exIdx, exKey, true, ghostEx)}
                                    </div>
                                  </div>

                                  {/* Row 2: Target + Weight Pill + Ghost-Fill + Lightbulb Cue */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                                    <div className="min-w-0">
                                      {presetTargetLabel && (
                                        <span className="text-sm font-medium text-[var(--text-secondary)] tabular-nums">
                                          Target: {presetTargetLabel}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5 ml-auto shrink-0">
                                      {cueNote && (
                                        <div className="relative" data-cue-popover>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setOpenCueKey(
                                                openCueKey === exKey ? null : exKey
                                              );
                                            }}
                                            title="View coaching cue"
                                            aria-label="View coaching cue"
                                            className={`p-1.5 rounded-lg border transition-colors ${
                                              openCueKey === exKey
                                                ? 'bg-amber-400 text-slate-900 border-amber-400'
                                                : 'bg-amber-500/15 text-amber-400 border-amber-500/35 hover:bg-amber-500/25'
                                            }`}
                                          >
                                            <Lightbulb className="w-3.5 h-3.5" />
                                          </button>

                                          {openCueKey === exKey && (
                                            <div className="coach-cue-banner absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border p-2.5 text-xs font-medium leading-snug break-words shadow-xl z-40">
                                              {cueNote}
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {/* Inline Weight Pill */}
                                      {ex.trackingType === 'mobility' ? null : ex.loadType === 'bodyweight' || ex.loadType === 'none' ? (
                                        <span className="h-10 px-3 inline-flex items-center rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-base font-mono font-bold text-[var(--text-secondary)]">
                                          {ex.loadType === 'bodyweight' ? 'BW' : '—'}
                                        </span>
                                      ) : ex.loadType === 'offset_kg' ? (
                                        <div className="h-10 px-3 inline-flex items-center gap-0.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-base font-mono font-bold">
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0}
                                            title="Weight A (kg)"
                                            value={ex.weight || ''}
                                            placeholder={String(ghostEx?.weight ?? 16)}
                                            onChange={(e) => {
                                              const val = parseFloat(e.target.value) || 0;
                                              updateDraftWorkout(draft.logUuid, (curr) => {
                                                const next = [...curr.exercises];
                                                next[exIdx] = { ...next[exIdx], weight: val };
                                                return { ...curr, exercises: next };
                                              });
                                            }}
                                            className="w-10 bg-transparent text-center text-[var(--text-primary)] focus:outline-none tabular-nums"
                                          />
                                          <span className="text-orange-500">+</span>
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0}
                                            title="Weight B (kg)"
                                            value={ex.secondaryWeightKg ?? ''}
                                            placeholder={String(ghostEx?.secondaryWeightKg ?? 20)}
                                            onChange={(e) => {
                                              const val = parseFloat(e.target.value) || 0;
                                              updateDraftWorkout(draft.logUuid, (curr) => {
                                                const next = [...curr.exercises];
                                                next[exIdx] = {
                                                  ...next[exIdx],
                                                  secondaryWeightKg: val,
                                                };
                                                return { ...curr, exercises: next };
                                              });
                                            }}
                                            className="w-10 bg-transparent text-center text-[var(--text-primary)] focus:outline-none tabular-nums"
                                          />
                                          <span className="text-[var(--text-muted)] text-xs">kg</span>
                                        </div>
                                      ) : (
                                        <label className="h-10 px-3 inline-flex items-center gap-0.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-base font-mono font-bold">
                                          {ex.loadType === 'double_kg' && (
                                            <span className="text-orange-500 mr-0.5">2×</span>
                                          )}
                                          {ex.loadType === 'bw_plus_kg' && (
                                            <span className="text-orange-500 mr-0.5 text-xs">BW+</span>
                                          )}
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0}
                                            title="Weight (kg)"
                                            value={ex.weight || ''}
                                            placeholder={
                                              ex.loadType === 'bw_plus_kg'
                                                ? String(ghostEx?.weight ?? 0)
                                                : String(ghostEx?.weight ?? 16)
                                            }
                                            onChange={(e) => {
                                              const val = parseFloat(e.target.value) || 0;
                                              updateDraftWorkout(draft.logUuid, (curr) => {
                                                const next = [...curr.exercises];
                                                next[exIdx] = { ...next[exIdx], weight: val };
                                                return { ...curr, exercises: next };
                                              });
                                            }}
                                            className="w-11 bg-transparent text-center text-[var(--text-primary)] focus:outline-none tabular-nums"
                                          />
                                          <span className="text-[var(--text-muted)] text-xs">kg</span>
                                        </label>
                                      )}
                                    </div>
                                  </div>

                                {/* Compact Mobility / Flow OR Sets / Complex / Ladder Row */}
                                {ex.trackingType === 'mobility' ? (
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                        Duration (sec)
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        step={5}
                                        value={
                                          ex.durationSec !== undefined && ex.durationSec > 0
                                            ? Math.round(ex.durationSec)
                                            : ''
                                        }
                                        placeholder="60"
                                        onChange={(e) => {
                                          const secs = Math.max(0, parseInt(e.target.value, 10) || 0);
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = {
                                              ...next[exIdx],
                                              durationSec: secs,
                                            };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-16 px-2 py-1 text-xs font-mono font-bold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center focus:outline-none focus:border-orange-500"
                                      />
                                      {(ex.durationSec ?? 0) > 0 && (
                                        <button
                                          type="button"
                                          title={`Start ${formatMobilityDurationSeconds(ex.durationSec)} countdown`}
                                          onClick={() => {
                                            const sec = Math.round(ex.durationSec || 0);
                                            startRestTimer(sec);
                                            triggerToast(
                                              `Started ${formatMobilityDurationSeconds(sec)} timer`
                                            );
                                          }}
                                          className="px-2 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-white text-[11px] font-mono font-bold inline-flex items-center gap-1 transition-colors"
                                        >
                                          <Play className="w-3 h-3 fill-current" />
                                          {formatMobilityDurationSeconds(ex.durationSec)}
                                        </button>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDraftWorkout(draft.logUuid, (curr) => {
                                          const next = [...curr.exercises];
                                          next[exIdx] = {
                                            ...next[exIdx],
                                            isCompleted: !next[exIdx].isCompleted,
                                          };
                                          return { ...curr, exercises: next };
                                        })
                                      }
                                      className={`px-3 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                                        ex.isCompleted
                                          ? 'bg-emerald-500 text-white shadow-sm'
                                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      {ex.isCompleted ? 'Completed' : 'Mark Done'}
                                    </button>
                                  </div>
                                ) : isComplexMode ? (
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    {ex.repScheme && ex.repScheme.schemeType !== 'fixed' ? (
                                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                                        <span className="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold">
                                          {ex.repScheme.schemeType === 'pyramid'
                                            ? `${ex.repScheme.ladderStart}→${ex.repScheme.ladderEnd}→${ex.repScheme.ladderStart}`
                                            : `${ex.repScheme.ladderStart}→${ex.repScheme.ladderEnd}`}
                                        </span>
                                        <span className="text-slate-500">
                                          {ex.sets.length} rungs •{' '}
                                          <strong className="text-slate-900 dark:text-slate-100">
                                            {ex.totalReps} reps
                                          </strong>
                                        </span>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] text-slate-500">Reps/rd:</span>
                                        <input
                                          type="number"
                                          min={1}
                                          value={ex.repsPerRound ?? 1}
                                          onChange={(e) => {
                                            const rpr = Math.max(
                                              1,
                                              parseInt(e.target.value, 10) || 1
                                            );
                                            const completed = draft.completedRounds ?? 0;
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = {
                                                ...next[exIdx],
                                                repsPerRound: rpr,
                                                sets: Array.from(
                                                  { length: completed },
                                                  (_, i) => ({
                                                    setNumber: i + 1,
                                                    reps: rpr,
                                                  })
                                                ),
                                              };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-11 h-8 text-xs font-mono font-bold text-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                                        />
                                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                          = {ex.totalReps}r
                                        </span>
                                      </div>
                                    )}

                                    {(ex.metricType === 'distance' || ex.metricType === 'time') && (
                                      <span className="text-[10px] font-mono font-bold text-orange-600 dark:text-orange-400 px-1.5 py-0.5 rounded bg-orange-500/10">
                                        {ex.totalReps > 0
                                          ? formatExerciseMetricSummary(ex)
                                          : ex.metricType === 'distance'
                                          ? 'm'
                                          : 's'}
                                      </span>
                                    )}

                                    {visibleRirKeys[exKey] && (
                                      <label
                                        title="Reps in Reserve"
                                        className="ml-auto inline-flex items-center gap-1 h-8 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-mono font-bold text-[var(--text-secondary)]"
                                      >
                                        <span className="text-[10px]">RIR</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={10}
                                          value={ex.rir ?? ''}
                                          placeholder={
                                            ghostEx?.rir !== undefined ? String(ghostEx.rir) : '2'
                                          }
                                          onChange={(e) => {
                                            const val =
                                              e.target.value === ''
                                                ? undefined
                                                : Math.max(0, parseInt(e.target.value, 10) || 0);
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = { ...next[exIdx], rir: val };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-6 bg-transparent text-center text-[var(--text-primary)] focus:outline-none tabular-nums"
                                        />
                                      </label>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {(ex.sets || []).map((setObj, sIdx) => {
                                      const ghostSet = ghostEx?.sets?.[sIdx];
                                      const rawPresetTarget = (
                                        ex.targetRepsLabel ||
                                        preset?.exercises?.[exIdx]?.defaultReps ||
                                        ''
                                      ).trim();
                                      const numericPresetTarget = rawPresetTarget.match(/\d+/)?.[0];
                                      const ghostRepPlaceholder = ghostSet
                                        ? String(ghostSet.reps)
                                        : ghostEx?.sets?.[0]
                                        ? String(ghostEx.sets[0].reps)
                                        : numericPresetTarget || String(sIdx + 1);
                                      const metricUnit =
                                        ex.metricType === 'distance'
                                          ? 'm'
                                          : ex.metricType === 'time'
                                          ? 's'
                                          : 'reps';
                                      return (
                                        <input
                                          key={sIdx}
                                          type="number"
                                          inputMode="numeric"
                                          min={0}
                                          title={`${isCircuitMode ? 'Round' : 'Set'} ${sIdx + 1} (${metricUnit})`}
                                          value={setObj.reps === 0 ? '' : setObj.reps}
                                          placeholder={ghostRepPlaceholder}
                                          onChange={(e) =>
                                            handleSetRepChange(draft, exIdx, sIdx, e.target.value)
                                          }
                                          className={`w-10 h-8 rounded-xl text-center font-mono text-xs font-bold tabular-nums border transition-all focus:outline-none focus:ring-2 focus:ring-orange-500 ${
                                            setObj.reps > 0
                                              ? 'bg-[rgba(79,122,108,0.14)] border-[var(--accent-sage)] text-[var(--text-primary)]'
                                              : 'bg-[var(--bg-input)] border-dashed border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]'
                                          }`}
                                        />
                                      );
                                    })}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAddSetBox(
                                          draft,
                                          exIdx,
                                          ghostEx?.sets?.[0]?.reps || 0
                                        )
                                      }
                                      title="Add Set"
                                      className="w-8 h-8 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-orange-500 hover:text-orange-500 flex items-center justify-center text-[var(--text-muted)]"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                    {(ex.sets || []).length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveLastSetBox(draft, exIdx)}
                                        title="Remove Last Set"
                                        className="w-7 h-8 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-rose-400 hover:text-rose-500 flex items-center justify-center text-[var(--text-muted)]"
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                    )}

                                    {visibleRirKeys[exKey] && (
                                      <label
                                        title="Reps in Reserve"
                                        className="ml-auto inline-flex items-center gap-1 h-8 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-mono font-bold text-[var(--text-secondary)]"
                                      >
                                        <span className="text-[10px]">RIR</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={10}
                                          value={ex.rir ?? ''}
                                          placeholder={
                                            ghostEx?.rir !== undefined ? String(ghostEx.rir) : '2'
                                          }
                                          onChange={(e) => {
                                            const val =
                                              e.target.value === ''
                                                ? undefined
                                                : Math.max(0, parseInt(e.target.value, 10) || 0);
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = { ...next[exIdx], rir: val };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-6 bg-transparent text-center text-[var(--text-primary)] focus:outline-none tabular-nums"
                                        />
                                      </label>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <div
                              key={`${ex.exerciseUuid}-${exIdx}`}
                              data-exercise-drag-row={`${draft.logUuid}:${exIdx}`}
                              className={`p-3.5 sm:p-4 rounded-2xl border space-y-3 transition-all ${
                                isBeingDragged
                                  ? 'opacity-50 scale-[0.98] border-orange-400'
                                  : isDropTarget
                                  ? 'bg-orange-500/[0.06] border-orange-500 ring-2 ring-orange-500 shadow-sm'
                                  : isActiveRotatingCard
                                  ? 'bg-orange-500/10 border-orange-500 ring-2 ring-orange-500/60 shadow-sm'
                                  : 'bg-slate-50/70 dark:bg-slate-800/30 border-slate-200/70 dark:border-slate-800/80'
                              }`}
                            >
                              {/* Exercise Row Header */}
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    {draft.exercises.length > 1 && (
                                      <button
                                        type="button"
                                        aria-label={`Drag to reorder ${ex.exerciseName}`}
                                        title="Drag to reorder exercise"
                                        onPointerDown={(e) =>
                                          handleExerciseDragPointerDown(e, draft.logUuid, exIdx)
                                        }
                                        onPointerMove={handleExerciseDragPointerMove}
                                        onPointerUp={handleExerciseDragPointerEnd}
                                        onPointerCancel={handleExerciseDragPointerEnd}
                                        className="min-w-9 min-h-9 -ml-1.5 -my-1.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-orange-500 touch-none cursor-grab active:cursor-grabbing shrink-0"
                                      >
                                        <GripVertical className="w-4 h-4" />
                                      </button>
                                    )}
                                    <span
                                      className={`min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                                        isActiveRotatingCard || stepBadge || rotatingMinuteBadge
                                          ? 'bg-orange-500 text-white'
                                          : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      }`}
                                    >
                                      {rotatingMinuteBadge || stepBadge || exIdx + 1}
                                    </span>
                                    {isActiveRotatingCard && (
                                      <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-bold uppercase tracking-wider animate-pulse">
                                        Active · Min {timer.currentRound}
                                      </span>
                                    )}
                                  </div>

                                  {/* Exercise Action Icons */}
                                  <div className="flex items-center gap-1">
                                    {renderExerciseMenu(draft, exIdx, exKey, false, ghostEx)}

                                    {logDensityMode === 'compact' && (
                                      <button
                                        type="button"
                                        data-tooltip="Collapse back to compact row"
                                        title="Collapse back to compact row"
                                        onClick={() =>
                                          setExpandedCompactExercises((prev) => ({
                                            ...prev,
                                            [exKey]: false,
                                          }))
                                        }
                                        className="px-2 py-1 rounded-xl bg-slate-200/70 dark:bg-slate-700/70 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-orange-500 transition-colors"
                                      >
                                        Compact
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                                  {ex.side && (
                                    <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-bold">
                                      {ex.side}
                                    </span>
                                  )}
                                  <span>{ex.exerciseName}</span>
                                  {presetTargetLabel && (
                                    <span className="text-xs font-mono font-semibold text-[var(--text-secondary)] tabular-nums ml-1">
                                      Target: {presetTargetLabel}
                                    </span>
                                  )}
                                </h3>

                                {/* Form Cues / Guidance directly beneath exercise title */}
                                {cueNote && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                                    {cueNote}
                                  </p>
                                )}

                                {/* Ghost Benchmark Subtitle */}
                                {ghost && ghostEx && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span className="font-mono">Last ({ghost.sourceDate}):</span>
                                    {ghostEx.trackingType === 'cardio' ? (
                                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                                        {ghostEx.distance ?? 0} {ghostEx.distanceUnit || 'mi'} in{' '}
                                        {formatSecondsAsMmSs(ghostEx.durationSec)} (
                                        {formatPace(
                                          ghostEx.paceSecPerUnit,
                                          ghostEx.distanceUnit || 'mi'
                                        )}
                                        )
                                      </span>
                                    ) : (
                                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                                        {formatLoadBadge(
                                          ghostEx.loadType,
                                          ghostEx.weight,
                                          ghostEx.ruckLoadKg,
                                          ghostEx.secondaryWeightKg
                                        )}{' '}
                                        • [{ghostEx.sets.map((s) => s.reps).join(', ')}]
                                        {ghostEx.rir !== undefined ? ` @ RIR ${ghostEx.rir}` : ''}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* MOBILITY / FLOW OR STRENGTH / COMPLEX / CIRCUIT OR CARDIO ENTRY */}
                              {ex.trackingType === 'mobility' ? (
                                <div className="p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/35 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                  <div className="flex items-center gap-2">
                                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                      Duration (sec)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step={5}
                                      value={
                                        ex.durationSec !== undefined && ex.durationSec > 0
                                          ? Math.round(ex.durationSec)
                                          : ''
                                      }
                                      placeholder="60 (0=un-timed)"
                                      onChange={(e) => {
                                        const secs = Math.max(0, parseInt(e.target.value, 10) || 0);
                                        updateDraftWorkout(draft.logUuid, (curr) => {
                                          const next = [...curr.exercises];
                                          next[exIdx] = {
                                            ...next[exIdx],
                                            durationSec: secs,
                                          };
                                          return { ...curr, exercises: next };
                                        });
                                      }}
                                      className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center focus:outline-none focus:border-orange-500"
                                    />
                                    {(ex.durationSec ?? 0) > 0 && (
                                      <button
                                        type="button"
                                        title={`Start ${formatMobilityDurationSeconds(ex.durationSec)} countdown`}
                                        onClick={() => {
                                          const sec = Math.round(ex.durationSec || 0);
                                          startRestTimer(sec);
                                          triggerToast(
                                            `Started ${formatMobilityDurationSeconds(sec)} timer`
                                          );
                                        }}
                                        className="px-2.5 py-1.5 rounded-xl bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-white text-xs font-mono font-bold inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Play className="w-3.5 h-3.5 fill-current" />
                                        {formatMobilityDurationSeconds(ex.durationSec)}
                                      </button>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDraftWorkout(draft.logUuid, (curr) => {
                                        const next = [...curr.exercises];
                                        next[exIdx] = {
                                          ...next[exIdx],
                                          isCompleted: !next[exIdx].isCompleted,
                                        };
                                        return { ...curr, exercises: next };
                                      })
                                    }
                                    className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                                      ex.isCompleted
                                        ? 'bg-emerald-500 text-white shadow-sm'
                                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    {ex.isCompleted ? 'Completed' : 'Mark Done'}
                                  </button>
                                </div>
                              ) : ex.trackingType !== 'cardio' ? (
                                <div className="space-y-3">
                                  {ex.trackingType === 'circuit' && (
                                    <div className="p-2.5 rounded-xl bg-orange-500/[0.06] border border-orange-500/20 flex flex-wrap items-center gap-3">
                                      <div className="flex items-center gap-1.5 text-xs font-bold text-orange-600 dark:text-orange-400">
                                        <Flame className="w-4 h-4" />
                                        Intervals
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <label className="text-[11px] text-slate-500">Rounds</label>
                                        <input
                                          type="number"
                                          min={1}
                                          value={ex.roundsCompleted || ''}
                                          placeholder={String(ghostEx?.roundsCompleted || 10)}
                                          onChange={(e) => {
                                            const val = parseInt(e.target.value, 10) || 0;
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = { ...next[exIdx], roundsCompleted: val };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-14 px-2 py-1 text-xs font-mono font-bold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center"
                                        />
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <label className="text-[11px] text-slate-500">Work(s)</label>
                                        <input
                                          type="number"
                                          min={5}
                                          value={ex.workSecPerRound || ''}
                                          placeholder={String(ghostEx?.workSecPerRound || 45)}
                                          onChange={(e) => {
                                            const val = parseInt(e.target.value, 10) || 0;
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = { ...next[exIdx], workSecPerRound: val };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-14 px-2 py-1 text-xs font-mono font-bold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center"
                                        />
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <label className="text-[11px] text-slate-500">Rest(s)</label>
                                        <input
                                          type="number"
                                          min={0}
                                          value={ex.restSecPerRound ?? ''}
                                          placeholder={String(ghostEx?.restSecPerRound ?? 15)}
                                          onChange={(e) => {
                                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = { ...next[exIdx], restSecPerRound: val };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="w-14 px-2 py-1 text-xs font-mono font-bold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        data-tooltip="Send rounds & intervals to the live timer"
                                        title="Send rounds & intervals to the live timer"
                                        onClick={() =>
                                          startCircuitTimer(
                                            ex.roundsCompleted || 10,
                                            ex.workSecPerRound || 45,
                                            ex.restSecPerRound ?? 15,
                                            {
                                              sessionLabel: draft.workoutTitleSnapshot,
                                              activeExerciseNames: [ex.exerciseName],
                                            }
                                          )
                                        }
                                        className="ml-auto px-2.5 py-1 rounded-lg bg-orange-500 text-white text-[11px] font-bold flex items-center gap-1"
                                      >
                                        <Timer className="w-3 h-3" /> Start Timer
                                      </button>
                                    </div>
                                  )}

                                  <div className="space-y-2.5">
                                    {/* Top Row: Load & Base Weight + RIR Box */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700">
                                        <select
                                          value={ex.loadType}
                                          title="Change load style"
                                          onChange={(e) => {
                                            const newLoadType = e.target.value as LoadType;
                                            updateDraftWorkout(draft.logUuid, (curr) => {
                                              const next = [...curr.exercises];
                                              next[exIdx] = {
                                                ...next[exIdx],
                                                loadType: newLoadType,
                                                weight:
                                                  newLoadType === 'bodyweight' ||
                                                  newLoadType === 'none'
                                                    ? 0
                                                    : next[exIdx].weight,
                                              };
                                              return { ...curr, exercises: next };
                                            });
                                          }}
                                          className="text-xs font-semibold bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none pr-1"
                                        >
                                          {LOAD_TYPE_OPTIONS.map((opt) => (
                                            <option
                                              key={opt.value}
                                              value={opt.value}
                                              className="bg-white dark:bg-slate-900"
                                            >
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>

                                        {ex.loadType === 'offset_kg' ? (
                                          <div className="relative flex items-center gap-1">
                                            <input
                                              type="number"
                                              step="0.5"
                                              min={0}
                                              title="Weight A (kg)"
                                              value={ex.weight || ''}
                                              placeholder={String(ghostEx?.weight ?? 16)}
                                              onChange={(e) => {
                                                const val = parseFloat(e.target.value) || 0;
                                                updateDraftWorkout(draft.logUuid, (curr) => {
                                                  const next = [...curr.exercises];
                                                  next[exIdx] = { ...next[exIdx], weight: val };
                                                  return { ...curr, exercises: next };
                                                });
                                              }}
                                              className="w-12 px-1.5 py-1 text-xs font-mono font-bold tabular-nums text-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/70 focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                            />
                                            <span className="text-[11px] font-mono font-bold text-orange-500">
                                              +
                                            </span>
                                            <input
                                              type="number"
                                              step="0.5"
                                              min={0}
                                              title="Weight B (kg)"
                                              value={ex.secondaryWeightKg ?? ''}
                                              placeholder={String(
                                                ghostEx?.secondaryWeightKg ?? 20
                                              )}
                                              onChange={(e) => {
                                                const val = parseFloat(e.target.value) || 0;
                                                updateDraftWorkout(draft.logUuid, (curr) => {
                                                  const next = [...curr.exercises];
                                                  next[exIdx] = {
                                                    ...next[exIdx],
                                                    secondaryWeightKg: val,
                                                  };
                                                  return { ...curr, exercises: next };
                                                });
                                              }}
                                              className="w-12 px-1.5 py-1 text-xs font-mono font-bold tabular-nums text-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/70 focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                            />
                                            <span className="text-[11px] font-mono text-slate-400 pr-1">
                                              kg
                                            </span>
                                          </div>
                                        ) : (
                                          ex.loadType !== 'bodyweight' &&
                                          ex.loadType !== 'none' && (
                                            <div className="relative flex items-center">
                                              {ex.loadType === 'double_kg' && (
                                                <span className="text-xs font-mono font-bold text-orange-500 mr-1">
                                                  2×
                                                </span>
                                              )}
                                              {ex.loadType === 'bw_plus_kg' && (
                                                <span className="text-xs font-mono font-bold text-orange-500 mr-1">
                                                  BW+
                                                </span>
                                              )}
                                              <input
                                                type="number"
                                                step="0.5"
                                                min={0}
                                                title="Base exercise weight (kg)"
                                                value={ex.weight || ''}
                                                placeholder={
                                                  ex.loadType === 'bw_plus_kg'
                                                    ? String(ghostEx?.weight ?? 0)
                                                    : String(ghostEx?.weight ?? 16)
                                                }
                                                onChange={(e) => {
                                                  const val = parseFloat(e.target.value) || 0;
                                                  updateDraftWorkout(draft.logUuid, (curr) => {
                                                    const next = [...curr.exercises];
                                                    next[exIdx] = { ...next[exIdx], weight: val };
                                                    return { ...curr, exercises: next };
                                                  });
                                                }}
                                                className="w-16 h-10 px-2 text-base font-mono font-bold tabular-nums text-center rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                              />
                                              <span className="text-xs font-mono text-[var(--text-muted)] ml-1 pr-1">
                                                kg
                                              </span>
                                            </div>
                                          )
                                        )}
                                      </div>

                                      {visibleRirKeys[exKey] && (
                                        <div className="flex items-center gap-1.5 ml-auto">
                                          <span
                                            title="Reps in Reserve after your last set"
                                            className="text-[11px] font-mono font-semibold text-[var(--text-muted)]"
                                          >
                                            RIR
                                          </span>
                                          <input
                                            type="number"
                                            min={0}
                                            max={10}
                                            title="Reps in Reserve (how many more reps you could have done)"
                                            value={ex.rir ?? ''}
                                            placeholder={
                                              ghostEx?.rir !== undefined ? String(ghostEx.rir) : '2'
                                            }
                                            onChange={(e) => {
                                              const val =
                                                e.target.value === ''
                                                  ? undefined
                                                  : Math.max(0, parseInt(e.target.value, 10) || 0);
                                              updateDraftWorkout(draft.logUuid, (curr) => {
                                                const next = [...curr.exercises];
                                                next[exIdx] = { ...next[exIdx], rir: val };
                                                return { ...curr, exercises: next };
                                              });
                                            }}
                                            className="w-12 h-9 rounded-xl text-center font-mono text-xs font-bold tabular-nums bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-orange-500"
                                          />
                                        </div>
                                      )}
                                    </div>

                                    {/* COMPLEX / LADDER SINGLE ROW vs DYNAMIC SET BOXES */}
                                    {isComplexMode ? (
                                      ex.repScheme && ex.repScheme.schemeType !== 'fixed' ? (
                                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-orange-500/30">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[11px] font-mono font-bold">
                                              {ex.repScheme.schemeType === 'pyramid'
                                                ? `${ex.repScheme.ladderStart}→${ex.repScheme.ladderEnd}→${ex.repScheme.ladderStart}`
                                                : `${ex.repScheme.ladderStart}→${ex.repScheme.ladderEnd}`}
                                            </span>
                                            <span className="text-[11px] font-mono text-slate-500 truncate max-w-[200px]">
                                              {ex.sets.length > 0
                                                ? `[${ex.sets.map((s) => s.reps).join(', ')}]`
                                                : '0 rungs logged'}
                                            </span>
                                          </div>

                                          <span className="text-xs font-mono text-slate-500 tabular-nums ml-auto">
                                            {ex.sets.length} rungs ={' '}
                                            <strong className="text-slate-900 dark:text-slate-100">
                                              {ex.totalReps} reps
                                            </strong>
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                          <div className="flex items-center gap-2">
                                            <span className="text-xs font-semibold text-slate-500">
                                              Reps / Round:
                                            </span>
                                            <input
                                              type="number"
                                              min={1}
                                              value={ex.repsPerRound ?? 1}
                                              onChange={(e) => {
                                                const rpr = Math.max(
                                                  1,
                                                  parseInt(e.target.value, 10) || 1
                                                );
                                                const completed = draft.completedRounds ?? 0;
                                                updateDraftWorkout(draft.logUuid, (curr) => {
                                                  const next = [...curr.exercises];
                                                  next[exIdx] = {
                                                    ...next[exIdx],
                                                    repsPerRound: rpr,
                                                    sets: Array.from(
                                                      { length: completed },
                                                      (_, i) => ({
                                                        setNumber: i + 1,
                                                        reps: rpr,
                                                      })
                                                    ),
                                                  };
                                                  return { ...curr, exercises: next };
                                                });
                                              }}
                                              className="w-14 px-2 py-1 text-xs font-mono font-bold text-center rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                            />
                                            {ex.isPerSide && (
                                              <span className="text-[11px] font-mono font-bold text-orange-500">
                                                /side (×2)
                                              </span>
                                            )}
                                          </div>

                                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                                            {draft.completedRounds ?? 0} rds ×{' '}
                                            {ex.repsPerRound ?? 1}
                                            {ex.isPerSide ? '×2' : ''} ={' '}
                                            <strong className="text-slate-900 dark:text-slate-100">
                                              {ex.totalReps} reps
                                            </strong>
                                          </span>
                                        </div>
                                      )
                                    ) : (
                                      /* Full-Width Dynamic Set Boxes Row (Standard & AMRAP Circuit) */
                                      <div className="flex flex-wrap items-start gap-1.5">
                                        {(ex.sets || []).map((setObj, sIdx) => {
                                          const ghostSet = ghostEx?.sets?.[sIdx];
                                          const rawPresetTarget = (
                                            ex.targetRepsLabel ||
                                            preset?.exercises?.[exIdx]?.defaultReps ||
                                            ''
                                          ).trim();
                                          const numericPresetTarget =
                                            rawPresetTarget.match(/\d+/)?.[0];
                                          const isAmrap =
                                            isCircuitMode &&
                                            (ex.targetRepsLabel?.toUpperCase() === 'AMRAP' ||
                                              (!ghostSet?.reps && !numericPresetTarget));
                                          const ghostRepPlaceholder = isAmrap
                                            ? 'AMRAP'
                                            : ghostSet
                                            ? String(ghostSet.reps)
                                            : ghostEx?.sets?.[0]
                                            ? String(ghostEx.sets[0].reps)
                                            : numericPresetTarget || '0';
                                          const overrideKey = `${draft.logUuid}_${exIdx}_${sIdx}`;
                                          const hasWeightOverride =
                                            setObj.weightOverride !== undefined &&
                                            setObj.weightOverride !== null;
                                          const ghostHasOverride =
                                            ghostSet?.weightOverride !== undefined &&
                                            ghostSet?.weightOverride !== null;

                                          return (
                                            <div
                                              key={sIdx}
                                              className="flex flex-col items-center group relative"
                                            >
                                              <span className="text-[10px] font-mono font-semibold text-slate-400 mb-0.5 tabular-nums">
                                                {isCircuitMode ? `R${sIdx + 1}` : `S${sIdx + 1}`}
                                                {ex.metricType === 'distance'
                                                  ? ' (m)'
                                                  : ex.metricType === 'time'
                                                  ? ' (s)'
                                                  : ''}
                                                {ex.isPerSide ? ' ea' : ''}
                                              </span>
                                              <input
                                                type="number"
                                                inputMode="numeric"
                                                min={0}
                                                title={`${
                                                  isCircuitMode ? 'Round' : 'Set'
                                                } ${sIdx + 1} ${
                                                  ex.metricType === 'distance'
                                                    ? 'meters'
                                                    : ex.metricType === 'time'
                                                    ? 'seconds'
                                                    : 'reps'
                                                }${
                                                  ex.isPerSide ? ' per side' : ''
                                                }`}
                                                value={setObj.reps === 0 ? '' : setObj.reps}
                                                placeholder={ghostRepPlaceholder}
                                                onChange={(e) =>
                                                  handleSetRepChange(
                                                    draft,
                                                    exIdx,
                                                    sIdx,
                                                    e.target.value
                                                  )
                                                }
                                                onDoubleClick={() => {
                                                  if (setObj.reps === 0 && ghostSet?.reps) {
                                                    handleSetRepChange(
                                                      draft,
                                                      exIdx,
                                                      sIdx,
                                                      String(ghostSet.reps)
                                                    );
                                                  }
                                                }}
                                                className={`${
                                                  isAmrap ? 'w-14 text-xs' : 'w-12 text-sm'
                                                } h-11 rounded-xl text-center font-mono font-bold tabular-nums border transition-all focus:outline-none focus:ring-2 focus:ring-orange-500 ${
                                                  setObj.reps > 0
                                                    ? hasWeightOverride
                                                      ? 'bg-orange-500/10 border-orange-500 text-orange-700 dark:text-orange-300'
                                                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                                                    : 'bg-slate-100/70 dark:bg-slate-900/50 border-dashed border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/60 dark:placeholder:text-slate-500/60'
                                                }`}
                                              />

                                            {/* Per-Set Weight Override Trigger Pill */}
                                            {ex.loadType !== 'bodyweight' &&
                                              ex.loadType !== 'none' && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setActiveSetOverrideKey(
                                                      activeSetOverrideKey === overrideKey
                                                        ? null
                                                        : overrideKey
                                                    )
                                                  }
                                                  data-tooltip="Override weight for this set"
                                                  title="Override weight for this specific set"
                                                  className={`mt-1 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums transition-colors ${
                                                    hasWeightOverride
                                                      ? 'bg-orange-500 text-white font-bold'
                                                      : ghostHasOverride
                                                      ? 'text-orange-500/70 hover:bg-orange-500/10'
                                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                                  }`}
                                                >
                                                  {hasWeightOverride
                                                    ? `@${setObj.weightOverride}kg`
                                                    : ghostHasOverride
                                                    ? `(@${ghostSet?.weightOverride})`
                                                    : `@${ex.weight}kg`}
                                                </button>
                                              )}

                                            {activeSetOverrideKey === overrideKey && (
                                              <div className="absolute top-20 z-20 p-2 rounded-2xl bg-slate-900 text-white shadow-xl border border-slate-700 flex items-center gap-1.5 w-40">
                                                <input
                                                  type="number"
                                                  step="0.5"
                                                  min={0}
                                                  autoFocus
                                                  value={setObj.weightOverride ?? ''}
                                                  placeholder={String(
                                                    ghostSet?.weightOverride ?? ex.weight
                                                  )}
                                                  onChange={(e) =>
                                                    handleSetWeightOverrideChange(
                                                      draft,
                                                      exIdx,
                                                      sIdx,
                                                      e.target.value
                                                    )
                                                  }
                                                  className="w-16 px-2 py-1 text-xs font-mono font-bold tabular-nums rounded-lg bg-slate-800 text-white text-center focus:outline-none focus:ring-1 focus:ring-orange-500"
                                                />
                                                <span className="text-[10px] font-mono text-slate-300">
                                                  kg
                                                </span>
                                                <button
                                                  type="button"
                                                  onClick={() => setActiveSetOverrideKey(null)}
                                                  className="ml-auto px-2 py-1 rounded-lg bg-orange-500 text-[10px] font-bold"
                                                >
                                                  OK
                                                </button>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}

                                      {/* [ + ] and [ - ] Set Box Buttons */}
                                      <div className="flex items-center gap-1 pt-4">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAddSetBox(
                                              draft,
                                              exIdx,
                                              ghostEx?.sets?.[0]?.reps || 0
                                            )
                                          }
                                          data-tooltip="Add Set"
                                          title="Add Set"
                                          className="w-9 h-11 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-orange-500 hover:text-orange-500 flex items-center justify-center text-slate-400 transition-colors"
                                        >
                                          <Plus className="w-4 h-4" />
                                        </button>
                                        {(ex.sets || []).length > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveLastSetBox(draft, exIdx)}
                                            data-tooltip="Remove Last Set"
                                            title="Remove Last Set"
                                            className="w-8 h-11 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 hover:border-rose-400 hover:text-rose-500 flex items-center justify-center text-slate-400 transition-colors"
                                          >
                                            <Minus className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    )}
                                  </div>

                                  {/* Totals Bar */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/80 text-xs">
                                    <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                                      <span className="text-slate-500 dark:text-slate-400">
                                        Sets:{' '}
                                        <strong className="text-slate-900 dark:text-slate-100">
                                          {ex.totalSets}
                                        </strong>
                                      </span>
                                      {ex.metricType === 'distance' ? (
                                        <span className="text-slate-500 dark:text-slate-400">
                                          Distance:{' '}
                                          <strong className="text-orange-600 dark:text-orange-400">
                                            {formatExerciseMetricSummary(ex)}
                                          </strong>
                                        </span>
                                      ) : ex.metricType === 'time' ? (
                                        <span className="text-slate-500 dark:text-slate-400">
                                          Time:{' '}
                                          <strong className="text-orange-600 dark:text-orange-400">
                                            {formatExerciseMetricSummary(ex)}
                                          </strong>
                                        </span>
                                      ) : (
                                        <>
                                          <span className="text-slate-500 dark:text-slate-400">
                                            Reps:{' '}
                                            <strong className="text-slate-900 dark:text-slate-100">
                                              {ex.totalReps}
                                            </strong>
                                          </span>
                                          <span className="text-slate-500 dark:text-slate-400">
                                            Volume:{' '}
                                            <strong className="text-orange-600 dark:text-orange-400">
                                              {ex.totalLoadKg.toLocaleString()} kg
                                            </strong>
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  {editingCueKey === exKey ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        autoFocus
                                        value={ex.exerciseNotes || ''}
                                        placeholder="Add coaching cue or exercise note..."
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], exerciseNotes: val };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === 'Escape') {
                                            setEditingCueKey(null);
                                          }
                                        }}
                                        onBlur={() => setEditingCueKey(null)}
                                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[var(--bg-input)] border border-orange-500/50 text-[11px] text-[var(--text-primary)] font-medium focus:outline-none focus:ring-1 focus:ring-orange-500"
                                      />
                                    </div>
                                  ) : cueNote ? (
                                    <button
                                      type="button"
                                      onClick={() => setEditingCueKey(exKey)}
                                      title="Tap to edit coaching cue"
                                      className="coach-cue-banner w-full text-left px-2.5 py-1 rounded-lg border text-[11px] font-medium leading-snug break-words transition-colors"
                                    >
                                      Coach cue: {cueNote}
                                    </button>
                                  ) : null}
                                </div>
                              ) : (
                                /* CARDIO ENTRY */
                                <div className="space-y-3">
                                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                                        Mode
                                      </label>
                                      <select
                                        value={ex.mode || 'Ruck'}
                                        onChange={(e) => {
                                          const mode = e.target.value as CardioMode;
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], mode };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                      >
                                        {CARDIO_MODES.map((m) => (
                                          <option key={m} value={m}>
                                            {m}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="col-span-1 sm:col-span-2">
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-[10px] font-semibold uppercase text-slate-400">
                                          Distance ({ex.distanceUnit || 'mi'})
                                        </label>
                                        <div className="inline-flex rounded-md bg-slate-200 dark:bg-slate-800 p-0.5">
                                          {(['mi', 'km'] as DistanceUnit[]).map((u) => (
                                            <button
                                              key={u}
                                              type="button"
                                              title={`Switch distance unit to ${u}`}
                                              onClick={() =>
                                                updateDraftWorkout(draft.logUuid, (curr) => {
                                                  const next = [...curr.exercises];
                                                  next[exIdx] = {
                                                    ...next[exIdx],
                                                    distanceUnit: u,
                                                  };
                                                  return { ...curr, exercises: next };
                                                })
                                              }
                                              className={`px-1.5 py-0.2 text-[10px] font-bold uppercase rounded ${
                                                (ex.distanceUnit || 'mi') === u
                                                  ? 'bg-orange-500 text-white'
                                                  : 'text-slate-500'
                                              }`}
                                            >
                                              {u}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        value={ex.distance ?? ''}
                                        placeholder={String(ghostEx?.distance ?? 4.0)}
                                        onChange={(e) => {
                                          const val =
                                            e.target.value === ''
                                              ? undefined
                                              : parseFloat(e.target.value) || 0;
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], distance: val };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-full px-3 py-2 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                                        Time (mm:ss)
                                      </label>
                                      <input
                                        type="text"
                                        defaultValue={
                                          ex.durationSec ? formatSecondsAsMmSs(ex.durationSec) : ''
                                        }
                                        placeholder={
                                          ghostEx?.durationSec
                                            ? formatSecondsAsMmSs(ghostEx.durationSec)
                                            : '45:00'
                                        }
                                        onBlur={(e) => {
                                          const sec = parseMmSsToSeconds(e.target.value);
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], durationSec: sec };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-full px-3 py-2 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                                        Ruck Load (kg)
                                      </label>
                                      <input
                                        type="number"
                                        step="0.5"
                                        min={0}
                                        value={ex.ruckLoadKg ?? ''}
                                        placeholder={String(ghostEx?.ruckLoadKg ?? 20)}
                                        onChange={(e) => {
                                          const val =
                                            e.target.value === ''
                                              ? undefined
                                              : parseFloat(e.target.value) || 0;
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], ruckLoadKg: val };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-full px-3 py-2 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                                        Avg HR (bpm)
                                      </label>
                                      <input
                                        type="number"
                                        min={40}
                                        max={230}
                                        value={ex.avgHr ?? ''}
                                        placeholder={String(ghostEx?.avgHr ?? 138)}
                                        onChange={(e) => {
                                          const val =
                                            e.target.value === ''
                                              ? undefined
                                              : parseInt(e.target.value, 10) || 0;
                                          updateDraftWorkout(draft.logUuid, (curr) => {
                                            const next = [...curr.exercises];
                                            next[exIdx] = { ...next[exIdx], avgHr: val };
                                            return { ...curr, exercises: next };
                                          });
                                        }}
                                        className="w-full px-3 py-2 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/80">
                                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                                      <span className="px-2.5 py-1 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 font-bold">
                                        Pace: {formatPace(ex.paceSecPerUnit, ex.distanceUnit || 'mi')}
                                      </span>
                                    </div>

                                    <input
                                      type="text"
                                      value={ex.splits || ''}
                                      placeholder="Splits / Terrain notes..."
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        updateDraftWorkout(draft.logUuid, (curr) => {
                                          const next = [...curr.exercises];
                                          next[exIdx] = { ...next[exIdx], splits: val };
                                          return { ...curr, exercises: next };
                                        });
                                      }}
                                      className="w-full sm:w-80 px-2.5 py-1 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                          };

                          const groupedChunks = groupConsecutiveExercises(draft.exercises);
                          return groupedChunks.map((chunk, cIdx) => {
                            if (chunk.type === 'single') {
                              return renderLoggedExerciseCard(chunk.item, chunk.originalIdx);
                            }
                            return (
                              <div
                                key={`${chunk.groupId}-${cIdx}`}
                                className="rounded-2xl border border-orange-500/30 border-l-4 border-l-orange-500 bg-orange-500/[0.025] p-2.5 sm:p-3 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-extrabold tracking-wider uppercase">
                                    {chunk.label}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    No rest between exercises — rest after final exercise
                                  </span>
                                </div>
                                <div className="space-y-2.5">
                                  {chunk.items.map(({ item, originalIdx, stepCode }) =>
                                    renderLoggedExerciseCard(item, originalIdx, stepCode)
                                  )}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                      )}

                      {/* Add Exercise On-the-Fly Button & Update Preset Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-tooltip="Add another exercise to this workout"
                            title="Add another exercise to this workout"
                            onClick={() =>
                              setExercisePickerModal({ open: true, logUuid: draft.logUuid })
                            }
                            className="px-3.5 py-2 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-orange-500 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-500 inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                            Add Exercise
                          </button>

                          {preset && modifiedStructureLogUuids[draft.logUuid] && (
                            <button
                              type="button"
                              onClick={() => pushDraftStructureToPreset(draft)}
                              className="px-3 py-1.5 rounded-xl bg-orange-500/12 hover:bg-orange-500 hover:text-white text-orange-600 dark:text-orange-400 text-xs font-bold transition-colors"
                            >
                              Update Preset
                            </button>
                          )}
                        </div>

                        {logDensityMode !== 'compact' && (
                          <label
                            title="Also save any added/changed exercises back to your Library template"
                            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(draft.updatePresetOnSave)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateDraftWorkout(draft.logUuid, (curr) => ({
                                  ...curr,
                                  updatePresetOnSave: checked,
                                }));
                              }}
                              className="rounded border-slate-300 text-orange-500 focus:ring-orange-500"
                            />
                            Save changes to Library template
                          </label>
                        )}
                      </div>

                      {/* Workout Session Notes & Completion Controls */}
                      <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800/80 space-y-3">
                        <textarea
                          rows={logDensityMode === 'compact' ? 1 : 2}
                          value={draft.sessionNotes || ''}
                          placeholder="Workout notes (how it felt, energy, grip, weather, etc.)..."
                          onChange={(e) => {
                            const val = e.target.value;
                            updateDraftWorkout(draft.logUuid, (curr) => ({
                              ...curr,
                              sessionNotes: val,
                            }));
                          }}
                          className="w-full px-3.5 py-2 text-xs rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isMobilityFlowWorkout && (
                            <div className="flex items-center gap-1.5 mr-auto">
                              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Total Flow (min)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={
                                  draft.durationMinutes && draft.durationMinutes > 0
                                    ? draft.durationMinutes
                                    : ''
                                }
                                placeholder={
                                  preset?.durationMinutes ? String(preset.durationMinutes) : '0'
                                }
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const mins =
                                    raw === '' ? undefined : Math.max(0, parseInt(raw, 10) || 0);
                                  updateDraftWorkout(draft.logUuid, (curr) => ({
                                    ...curr,
                                    durationMinutes: mins,
                                    durationSec: mins ? mins * 60 : curr.durationSec,
                                  }));
                                }}
                                className="w-16 px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center focus:outline-none focus:border-orange-500"
                              />
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                            <button
                              type="button"
                              data-tooltip="Mark workout as Skipped"
                              title="Mark workout as Skipped"
                              onClick={async () => {
                                const res = await saveDraftWorkout(
                                  draft.logUuid,
                                  'skipped',
                                  draft.updatePresetOnSave
                                );
                                if (res.ok) {
                                  triggerToast('Marked as Skipped');
                                } else {
                                  triggerToast(
                                    `Cloud sync error: ${res.error || 'Saved locally only'}`,
                                    true
                                  );
                                }
                              }}
                              className="px-3.5 py-2 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-amber-500/40 text-[var(--text-secondary)] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
                            >
                              <XCircle className="w-4 h-4" />
                              Skipped
                            </button>

                            <button
                              type="button"
                              data-tooltip="Save completed workout to History"
                              title="Save completed workout to History"
                              onClick={async () => {
                                if (isMobilityFlowWorkout) {
                                  updateDraftWorkout(draft.logUuid, (curr) => ({
                                    ...curr,
                                    exercises: curr.exercises.map((ex) => ({
                                      ...ex,
                                      isCompleted: true,
                                    })),
                                  }));
                                }
                                const res = await saveDraftWorkout(
                                  draft.logUuid,
                                  'completed',
                                  draft.updatePresetOnSave
                                );
                                setCollapsedCards((prev) => ({
                                  ...prev,
                                  [draft.logUuid]: true,
                                }));
                                if (res.ok) {
                                  triggerToast(`Completed & Saved "${draft.workoutTitleSnapshot}"!`);
                                } else {
                                  triggerToast(
                                    `Cloud sync error: ${res.error || 'Saved locally only'}`,
                                    true
                                  );
                                }
                              }}
                              className="px-5 py-2.5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-all"
                            >
                              {isMobilityFlowWorkout ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <Save className="w-4 h-4" />
                              )}
                              {isMobilityFlowWorkout
                                ? draft.isSaved
                                  ? 'Update Saved Flow'
                                  : 'Complete Flow'
                                : draft.isSaved
                                ? 'Update Saved Log'
                                : 'Complete Workout'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL 1: Searchable Preset Picker (Portaled) */}
      <ModalPortal
        open={presetPickerModal.open}
        onClose={() => setPresetPickerModal({ open: false, mode: 'add' })}
        sheetOnMobile
      >
        <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  {presetPickerModal.mode === 'swap'
                    ? 'Switch Workout'
                    : presetPickerModal.mode === 'chain'
                    ? 'Add Workout'
                    : 'Choose Workout'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Filter by your active program, tags, or search all workouts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPresetPickerModal({ open: false, mode: 'add' })}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                Close
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-0 w-full sm:w-auto">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={presetSearch}
                    onChange={(e) => setPresetSearch(e.target.value)}
                    placeholder="Search workout or exercise..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-2xl bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setFilterByActiveProgram(!filterByActiveProgram)}
                  className={`px-3 py-2 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                    filterByActiveProgram
                      ? 'bg-orange-500/10 border-orange-500/40 text-orange-600 dark:text-orange-400'
                      : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {filterByActiveProgram ? 'Active Program' : 'All Workouts'}
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      selectedTag === tag
                        ? 'bg-slate-900 dark:bg-orange-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
              {filteredPresets.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-500">
                    No matching workouts found.
                  </p>
                  {filterByActiveProgram && (
                    <button
                      type="button"
                      onClick={() => setFilterByActiveProgram(false)}
                      className="text-xs font-bold text-orange-500 underline"
                    >
                      Show All Workouts
                    </button>
                  )}
                </div>
              ) : (
                filteredPresets.map((preset) => (
                  <div
                    key={preset.presetUuid}
                    onClick={() => {
                      addWorkoutToSession(preset.presetUuid, {
                        replaceDraftLogUuid: presetPickerModal.replaceLogUuid,
                        slotRole:
                          presetPickerModal.mode === 'chain'
                            ? `Workout #${draftWorkouts.length + 1}`
                            : undefined,
                      });
                      if (presetPickerModal.replaceLogUuid) {
                        const swappedId = presetPickerModal.replaceLogUuid;
                        setCollapsedCards((prev) => ({ ...prev, [swappedId]: false }));
                      }
                      if (presetPickerModal.mode === 'chain') {
                        setActiveCardIdx(draftWorkouts.length);
                      }
                      setPresetPickerModal({ open: false, mode: 'add' });
                      triggerToast(
                        presetPickerModal.mode === 'swap'
                          ? `Switched to ${preset.title}`
                          : `Loaded ${preset.title}`
                      );
                    }}
                    className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-orange-500 dark:hover:border-orange-500 bg-slate-50/50 dark:bg-slate-800/40 cursor-pointer transition-all flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                          {preset.title}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400">
                          {preset.workoutType}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {preset.exercises.map((e) => e.exerciseName).join(' • ')}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-xl bg-orange-500 text-white text-xs font-bold shrink-0">
                      Select
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
      </ModalPortal>

      {/* MODAL 2: On-the-Fly Exercise Picker (Portaled) */}
      <ModalPortal
        open={exercisePickerModal.open}
        onClose={() => setExercisePickerModal({ open: false, logUuid: '' })}
        sheetOnMobile
      >
        <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                {exercisePickerModal.swapExerciseIndex !== undefined
                  ? 'Swap Exercise'
                  : 'Add Exercise'}
              </h3>
              <button
                type="button"
                onClick={() => setExercisePickerModal({ open: false, logUuid: '' })}
                className="px-3 py-1 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800"
              >
                Close
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <input
                type="text"
                value={exerciseSearch}
                onChange={(e) => setExerciseSearch(e.target.value)}
                placeholder="Search exercises..."
                className="w-full px-3.5 py-2 text-xs rounded-2xl bg-slate-100 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCustomExerciseName}
                  onChange={(e) => setNewCustomExerciseName(e.target.value)}
                  placeholder="Or create new exercise..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <select
                  value={newCustomTrackingType}
                  onChange={(e) => setNewCustomTrackingType(e.target.value as TrackingType)}
                  className="px-2 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="strength">Strength</option>
                  <option value="circuit">Circuit</option>
                  <option value="cardio">Cardio</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newCustomExerciseName.trim()) return;
                    const now = new Date().toISOString();
                    const newExUuid = `ex-${uuidv4()}`;
                    const created = {
                      exerciseUuid: newExUuid,
                      slug: slugify(newCustomExerciseName, 'ex'),
                      exerciseName: newCustomExerciseName.trim(),
                      category:
                        newCustomTrackingType === 'cardio' ? 'Cardio' : 'General',
                      trackingType: newCustomTrackingType,
                      metricType: inferDefaultMetricType(newCustomExerciseName.trim()),
                      defaultLoadType:
                        newCustomTrackingType === 'cardio'
                          ? ('ruck_kg' as LoadType)
                          : ('single_kg' as LoadType),
                      defaultWeight: 16,
                      createdAt: now,
                      updatedAt: now,
                    };
                    upsertGlobalExercise(created);
                    setNewCustomExerciseName('');

                    const newLogged: LoggedExercise = recalculateLoggedExercise({
                      exerciseUuid: created.exerciseUuid,
                      exerciseName: created.exerciseName,
                      category: created.category,
                      trackingType: created.trackingType,
                      loadType: created.defaultLoadType,
                      metricType: created.metricType,
                      weight: created.defaultWeight,
                      sets:
                        created.trackingType === 'cardio'
                          ? []
                          : [
                              { setNumber: 1, reps: 0 },
                              { setNumber: 2, reps: 0 },
                              { setNumber: 3, reps: 0 },
                            ],
                      totalSets: 0,
                      totalReps: 0,
                      totalLoadKg: 0,
                      distanceUnit: meta.defaultDistanceUnit || 'mi',
                    });

                    updateDraftWorkout(exercisePickerModal.logUuid, (curr) => {
                      const next = [...curr.exercises];
                      if (exercisePickerModal.swapExerciseIndex !== undefined) {
                        const existingGroupId =
                          next[exercisePickerModal.swapExerciseIndex]?.groupId;
                        next[exercisePickerModal.swapExerciseIndex] = {
                          ...newLogged,
                          groupId: existingGroupId,
                        };
                      } else {
                        next.push(newLogged);
                      }
                      return { ...curr, exercises: next };
                    });
                    setModifiedStructureLogUuids((prev) => ({
                      ...prev,
                      [exercisePickerModal.logUuid]: true,
                    }));
                    setExercisePickerModal({ open: false, logUuid: '' });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-orange-500 text-white text-xs font-bold"
                >
                  + Create
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {globalExercises
                .filter(
                  (ge) =>
                    !exerciseSearch.trim() ||
                    ge.exerciseName.toLowerCase().includes(exerciseSearch.toLowerCase()) ||
                    ge.category.toLowerCase().includes(exerciseSearch.toLowerCase())
                )
                .map((ge) => (
                  <div
                    key={ge.exerciseUuid}
                    onClick={() => {
                      const newLogged: LoggedExercise = recalculateLoggedExercise({
                        exerciseUuid: ge.exerciseUuid,
                        exerciseName: ge.exerciseName,
                        category: ge.category,
                        trackingType: ge.trackingType,
                        loadType: ge.defaultLoadType,
                        metricType: ge.metricType || inferDefaultMetricType(ge.exerciseName),
                        weight: ge.defaultWeight,
                        sets:
                          ge.trackingType === 'cardio'
                            ? []
                            : [
                                { setNumber: 1, reps: 0 },
                                { setNumber: 2, reps: 0 },
                                { setNumber: 3, reps: 0 },
                              ],
                        totalSets: 0,
                        totalReps: 0,
                        totalLoadKg: 0,
                        mode: ge.cardioMode || undefined,
                        distanceUnit: meta.defaultDistanceUnit || 'mi',
                        ruckLoadKg:
                          ge.defaultLoadType === 'ruck_kg' ? ge.defaultWeight : undefined,
                      });

                      updateDraftWorkout(exercisePickerModal.logUuid, (curr) => {
                        const next = [...curr.exercises];
                        if (exercisePickerModal.swapExerciseIndex !== undefined) {
                          const existingGroupId =
                            next[exercisePickerModal.swapExerciseIndex]?.groupId;
                          next[exercisePickerModal.swapExerciseIndex] = {
                            ...newLogged,
                            groupId: existingGroupId,
                          };
                        } else {
                          next.push(newLogged);
                        }
                        return { ...curr, exercises: next };
                      });
                      setModifiedStructureLogUuids((prev) => ({
                        ...prev,
                        [exercisePickerModal.logUuid]: true,
                      }));
                      setExercisePickerModal({ open: false, logUuid: '' });
                    }}
                    className="p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-orange-500 flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-slate-100">
                        {ge.exerciseName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ge.category} • {formatLoadBadge(ge.defaultLoadType, ge.defaultWeight)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-orange-500">Add</span>
                  </div>
                ))}
            </div>
          </div>
      </ModalPortal>

      {/* MODAL 3: Exercise Previous History Drawer */}
      <ExerciseHistoryModal
        exerciseUuid={historyModalState.exerciseUuid}
        exerciseName={historyModalState.exerciseName}
        currentPresetUuid={historyModalState.presetUuid}
        onClose={() => setHistoryModalState({ exerciseUuid: null, exerciseName: '' })}
      />

      {/* MODAL 4: Portaled Interactive 4-Status Selector (z-1100) */}
      <StatusSelectorModal
        open={Boolean(statusPickerDraft)}
        title={statusPickerDraft?.title || 'Workout'}
        subtitle={formatReadableDate(activeDate)}
        currentStatus={statusPickerDraft?.currentStatus || 'pending'}
        onSelect={(nextStatus) => {
          if (!statusPickerDraft) return;
          void setDraftWorkoutStatus(statusPickerDraft.logUuid, nextStatus);
          triggerToast(
            `Marked "${statusPickerDraft.title}" as ${formatScheduleStatusLabel(nextStatus)}`
          );
        }}
        onClose={() => setStatusPickerDraft(null)}
      />

      {/* MODAL 5: Portaled Schedule Context / Day Flag Modal (z-1000) */}
      <ContextBlockModal
        open={contextModalState.open}
        editingBlock={contextModalState.editingBlock}
        initialDate={contextModalState.initialDate || activeDate}
        initialCategory={contextModalState.initialCategory}
        onClose={() => setContextModalState({ open: false })}
        onSaved={(msg) => triggerToast(msg)}
      />

      {/* MODAL 6: Portaled Reset to Program Plan Confirmation (z-1100) */}
      <ModalPortal
        open={Boolean(resetTemplateConfirm)}
        onClose={() => setResetTemplateConfirm(null)}
        tier="nested"
        backdropClassName="items-center p-4 bg-black/70 backdrop-blur-xs"
      >
        {resetTemplateConfirm && (
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl text-[var(--text-primary)] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="font-display font-bold text-base">Reset to Program Plan?</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Revert <strong>{formatReadableDate(activeDate)}</strong> back to the{' '}
                  <strong>{resetTemplateConfirm.programTitle}</strong> template (Week{' '}
                  {resetTemplateConfirm.cycleWeek})? Any one-off day edits or unsaved sets for this
                  date will be replaced.
                </p>
                <div className="pt-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  {resetTemplateConfirm.workoutTitles.length > 0
                    ? `Template: ${resetTemplateConfirm.workoutTitles.join(' + ')}`
                    : 'Template: Rest Day (clears workouts for this date)'}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTemplateConfirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setResetTemplateConfirm(null);
                  const res = await resetDateToProgramTemplate(activeDate);
                  if (res.ok) {
                    setActiveCardIdx(0);
                    triggerToast(
                      res.count > 0
                        ? `Reverted to ${res.programTitle} (${res.count} workout${
                            res.count === 1 ? '' : 's'
                          })`
                        : `Reverted to ${res.programTitle} (Rest Day)`
                    );
                  } else {
                    triggerToast(res.error || 'No active program template covers this date.');
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-500 hover:bg-orange-600 text-white"
              >
                Reset Day
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* MODAL 7: Portaled Bite-Size Workout Quick-Logger (z-1000) */}
      <BiteSizeDrawerModal
        open={biteSizeDrawerOpen}
        onClose={() => setBiteSizeDrawerOpen(false)}
        onLogged={(msg) => triggerToast(msg)}
      />
    </div>
  );
};
