import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Zap,
  Volume2,
  VolumeX,
  Flame,
  Minimize2,
  Maximize2,
  Flag,
  Clock,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useWorkoutStore } from '../store/useWorkoutStore';
import { formatSecondsAsMmSs } from '../utils/calculations';
import { playTimerCue, primeAudio } from '../utils/audioCues';

function formatStopwatchHero(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const tenths = Math.floor((safeMs % 1000) / 100);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const rem = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

function formatStopwatchCompact(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

const PREP_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: '3s', value: 3 },
  { label: '5s', value: 5 },
  { label: '10s', value: 10 },
] as const;

export const LiveTimerBar: React.FC = () => {
  const {
    timer,
    meta,
    presets,
    draftWorkouts,
    viewportMode,
    autoRestSessionOverride,
    setAutoRestSessionOverride,
    selectTimerMode,
    startRestTimer,
    startCircuitTimer,
    finishCircuitWorkRound,
    toggleTimerRunning,
    stepTimerBackward,
    skipTimerForward,
    adjustActiveTimerSeconds,
    resetTimer,
    setTimerExpanded,
    setTimerFocusMode,
    tickTimer,
    setDefaultAutoStartRestTimer,
    setTimerSoundEnabled,
    setTimerPrepSeconds,
    sessionStopwatchStartMs,
    sessionStopwatchAccumulatedMs,
    sessionStopwatchLaps,
    startSessionStopwatch,
    pauseSessionStopwatch,
    recordSessionStopwatchLap,
    resetSessionStopwatch,
  } = useWorkoutStore();

  const soundEnabled = meta.timerSoundEnabled !== false;
  const prepSeconds = meta.timerPrepSeconds ?? 5;
  const [drawerTab, setDrawerTab] = useState<'rest' | 'circuit' | 'stopwatch'>(timer.mode);
  const [stopwatchNowMs, setStopwatchNowMs] = useState(() => Date.now());
  const [customRestInput, setCustomRestInput] = useState('75');
  const [circuitRoundsInput, setCircuitRoundsInput] = useState(String(timer.totalRounds ?? 15));
  const [circuitWorkInput, setCircuitWorkInput] = useState(String(timer.workSec ?? 60));
  const [circuitRestInput, setCircuitRestInput] = useState(String(timer.restSec ?? 0));
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const timerCardRef = useRef<HTMLDivElement>(null);
  const lastCountdownBeepKeyRef = useRef<string | null>(null);

  const parseOrZero = (raw: string): number => {
    const parsed = parseInt(raw, 10);
    return Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
  };

  // Auto-rest smart default: OFF by default for Circuit / AMRAP / EMOM unless manually toggled on
  const activeDraft = useMemo(
    () =>
      draftWorkouts.find((d) => d.status !== 'completed' && d.status !== 'skipped') ||
      draftWorkouts[0],
    [draftWorkouts]
  );
  const activePreset = useMemo(
    () => (activeDraft ? presets.find((p) => p.presetUuid === activeDraft.presetUuid) : undefined),
    [presets, activeDraft]
  );
  const presetTimerSummary = useMemo(() => {
    if (!activePreset) return null;
    if (activePreset.formatMode === 'amrap') {
      const capMin =
        activePreset.defaultTimer?.timeCapMinutes ?? activePreset.durationMinutes ?? 10;
      return {
        kind: 'amrap' as const,
        rounds: 1,
        workSec: Math.max(60, Math.round(capMin * 60)),
        restSec: 0,
        label: `${capMin}m AMRAP`,
      };
    }
    const dt = activePreset.defaultTimer;
    if (!dt) return null;
    if (dt.mode === 'circuit') {
      const rounds = dt.rounds ?? 10;
      const workSec = dt.workSec ?? 60;
      const restSec = dt.restSec ?? 0;
      const label =
        workSec === 0
          ? `${rounds} rnds · ${restSec === 0 ? 'No Rest' : `${restSec}s rest`}`
          : restSec === 0
          ? `${rounds}× ${workSec}s EMOM`
          : `${rounds}× ${workSec}s/${restSec}s`;
      return { kind: 'circuit' as const, rounds, workSec, restSec, label };
    }
    const restSec = Number(dt.restSec ?? 0);
    if (restSec > 0) {
      return {
        kind: 'rest' as const,
        rounds: 1,
        workSec: 0,
        restSec,
        label: restSec >= 120 && restSec % 60 === 0 ? `${restSec / 60}m Rest` : `${restSec}s Rest`,
      };
    }
    return null;
  }, [activePreset]);

  const handleAdjustTimerSeconds = (deltaSec: number) => {
    primeAudio();
    const res = adjustActiveTimerSeconds(deltaSec);
    if (res.finished && soundEnabled) {
      playTimerCue('finish');
    }
  };

  const handleLoadPresetTimerIntoDrawer = () => {
    if (!presetTimerSummary) return;
    if (presetTimerSummary.kind === 'circuit') {
      setCircuitRoundsInput(String(presetTimerSummary.rounds));
      setCircuitWorkInput(String(presetTimerSummary.workSec));
      setCircuitRestInput(String(presetTimerSummary.restSec));
      setDrawerTab('circuit');
    } else if (presetTimerSummary.kind === 'amrap') {
      setCustomRestInput(String(presetTimerSummary.workSec));
      setDrawerTab('rest');
    } else {
      setCustomRestInput(String(presetTimerSummary.restSec));
      setDrawerTab('rest');
    }
  };
  const isContinuousWorkout = useMemo(() => {
    if (!activeDraft) return timer.mode === 'circuit';
    return (
      activeDraft.formatMode === 'circuit' ||
      activeDraft.formatMode === 'amrap' ||
      (activeDraft.formatMode === 'emom_complex' && activeDraft.emomMode === 'rotating') ||
      /\b(circuit|hiit|emom|amrap)\b/i.test(activeDraft.workoutType || '')
    );
  }, [activeDraft, timer.mode]);

  const effectiveAutoRest =
    autoRestSessionOverride !== null
      ? autoRestSessionOverride
      : isContinuousWorkout
      ? false
      : meta.defaultAutoStartRestTimer;

  const handleToggleAutoRest = (checked: boolean) => {
    if (isContinuousWorkout) {
      setAutoRestSessionOverride(checked);
    } else {
      setAutoRestSessionOverride(null);
      setDefaultAutoStartRestTimer(checked);
    }
  };

  const handleSwitchTimerTab = (nextTab: 'rest' | 'circuit' | 'stopwatch') => {
    setDrawerTab(nextTab);
    if (nextTab === 'rest') {
      if (sessionStopwatchStartMs !== null) {
        pauseSessionStopwatch();
      }
      const idleRestSec =
        timer.mode === 'rest' && (timer.postPrepSec || timer.totalPhaseSec) > 0
          ? timer.postPrepSec || timer.totalPhaseSec
          : 60;
      selectTimerMode('rest', { restSec: idleRestSec });
      setTimerExpanded(true);
    } else if (nextTab === 'circuit') {
      if (sessionStopwatchStartMs !== null) {
        pauseSessionStopwatch();
      }
      selectTimerMode('circuit', {
        rounds: parseOrZero(circuitRoundsInput),
        workSec: parseOrZero(circuitWorkInput),
        circuitRestSec: parseOrZero(circuitRestInput),
      });
      setTimerExpanded(true);
    } else {
      if (timer.isRunning) {
        resetTimer();
      }
      setTimerExpanded(false);
      setTimerFocusMode(true);
    }
  };

  useEffect(() => {
    if (timer.isRunning) {
      setDrawerTab(timer.mode);
    } else {
      setDrawerTab((prev) => (prev === 'stopwatch' ? prev : timer.mode));
    }
  }, [timer.mode, timer.isRunning]);

  // Smooth 100ms tick for crisp High-Focus Stopwatch readout & lap splits
  useEffect(() => {
    if (sessionStopwatchStartMs === null) return;
    setStopwatchNowMs(Date.now());
    const id = setInterval(() => setStopwatchNowMs(Date.now()), 100);
    return () => clearInterval(id);
  }, [sessionStopwatchStartMs]);

  const totalStopwatchMs =
    sessionStopwatchAccumulatedMs +
    (sessionStopwatchStartMs !== null ? Math.max(0, stopwatchNowMs - sessionStopwatchStartMs) : 0);
  const totalStopwatchSec = Math.floor(totalStopwatchMs / 1000);
  const stopwatchRunning = sessionStopwatchStartMs !== null;
  const stopwatchActive = stopwatchRunning || sessionStopwatchAccumulatedMs > 0;

  useEffect(() => {
    setCircuitRoundsInput(String(timer.totalRounds ?? 0));
    setCircuitWorkInput(String(timer.workSec ?? 0));
    setCircuitRestInput(String(timer.restSec ?? 0));
  }, [timer.totalRounds, timer.workSec, timer.restSec]);

  // Automatic Screen Wake Lock whenever ANY timer OR stopwatch is actively running
  const isAnyTimerActive = timer.isRunning || stopwatchRunning;
  useEffect(() => {
    let cancelled = false;

    const acquireWakeLock = async () => {
      if (
        cancelled ||
        !isAnyTimerActive ||
        typeof navigator === 'undefined' ||
        !('wakeLock' in navigator) ||
        !navigator.wakeLock
      ) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        if (wakeLockRef.current && !wakeLockRef.current.released) return;
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Ignore browser wake lock restrictions
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // ignore
        }
        wakeLockRef.current = null;
      }
    };

    if (isAnyTimerActive) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isAnyTimerActive) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseWakeLock();
    };
  }, [isAnyTimerActive]);

  // Wall-clock 250ms timer sync + immediate visibilitychange catch-up (resilient to locked/backgrounded phones)
  useEffect(() => {
    if (!timer.isRunning) {
      lastCountdownBeepKeyRef.current = null;
      return;
    }

    const runSync = () => {
      const res = tickTimer(Date.now());
      if (soundEnabled && res.phaseChanged) {
        lastCountdownBeepKeyRef.current = null;
        if (res.finished) {
          playTimerCue('finish');
        } else {
          playTimerCue('switch');
        }
        return;
      }

      const latest = useWorkoutStore.getState().timer;
      if (
        soundEnabled &&
        latest.isRunning &&
        latest.remainingSec >= 1 &&
        latest.remainingSec <= 3
      ) {
        const key = `${latest.phase}:${latest.currentRound}:${latest.remainingSec}`;
        if (lastCountdownBeepKeyRef.current !== key) {
          lastCountdownBeepKeyRef.current = key;
          playTimerCue('countdown');
        }
      }
    };

    runSync();
    const interval = window.setInterval(runSync, 250);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timer.isRunning, soundEnabled, tickTimer]);

  // Two-Line NOW / NEXT Tracker computation
  const { nowStationText, nextStationText } = useMemo(() => {
    const names =
      timer.activeExerciseNames && timer.activeExerciseNames.length > 0
        ? timer.activeExerciseNames
        : activeDraft?.exercises.map((e) => e.exerciseName).filter(Boolean) || [];

    const stationForRound = (roundNum: number): string | null => {
      if (names.length === 0) return null;
      if (timer.mode === 'circuit' && (timer.rotateExercisesPerRound || names.length > 1)) {
        const idx = (Math.max(1, roundNum) - 1) % names.length;
        return `${idx + 1}. ${names[idx]}`;
      }
      return names[0];
    };

    if (timer.phase === 'prep') {
      const firstMove = stationForRound(1) || timer.sessionLabel || 'Round 1';
      const nextAfterFirst =
        timer.mode === 'circuit'
          ? timer.restSec > 0
            ? `Rest (${timer.restSec}s)`
            : timer.totalRounds > 1
            ? stationForRound(2) || 'Round 2'
            : 'Finish'
          : 'Finish';
      return {
        nowStationText: firstMove,
        nextStationText: nextAfterFirst,
      };
    }

    if (timer.mode === 'circuit') {
      if (timer.phase === 'work') {
        const currentMove =
          stationForRound(timer.currentRound) || `Round ${timer.currentRound}`;
        let nextLine = 'Session Complete';
        if (timer.restSec > 0 && timer.currentRound <= timer.totalRounds) {
          const nextRoundMove =
            timer.currentRound < timer.totalRounds
              ? stationForRound(timer.currentRound + 1)
              : null;
          nextLine = nextRoundMove
            ? `Rest (${timer.restSec}s) → ${nextRoundMove}`
            : `Rest (${timer.restSec}s)`;
        } else if (timer.currentRound < timer.totalRounds) {
          nextLine =
            stationForRound(timer.currentRound + 1) || `Round ${timer.currentRound + 1}`;
        }
        return { nowStationText: currentMove, nextStationText: nextLine };
      }

      // Circuit REST phase
      const upcomingMove =
        timer.currentRound < timer.totalRounds
          ? stationForRound(timer.currentRound + 1) || `Round ${timer.currentRound + 1}`
          : 'Session Complete';
      return {
        nowStationText: `Rest · Round ${timer.currentRound}`,
        nextStationText:
          timer.currentRound < timer.totalRounds
            ? `Round ${timer.currentRound + 1} · ${upcomingMove}`
            : 'Session Complete',
      };
    }

    // Countdown / AMRAP / Rest mode
    const primaryLabel =
      names.length > 1
        ? names.slice(0, 2).join(' · ') + (names.length > 2 ? ` +${names.length - 2}` : '')
        : names[0] || timer.sessionLabel || (timer.isWorkCountdown ? 'Active Cap' : 'Rest');
    return {
      nowStationText: primaryLabel,
      nextStationText: timer.isWorkCountdown ? 'Time Cap Complete' : 'Next Set Ready',
    };
  }, [
    timer.activeExerciseNames,
    timer.mode,
    timer.rotateExercisesPerRound,
    timer.phase,
    timer.currentRound,
    timer.totalRounds,
    timer.restSec,
    timer.sessionLabel,
    timer.isWorkCountdown,
    activeDraft,
  ]);

  const progressPct =
    timer.totalPhaseSec > 0
      ? Math.max(
          0,
          Math.min(100, ((timer.totalPhaseSec - timer.remainingSec) / timer.totalPhaseSec) * 100)
        )
      : 0;

  const isPrepPhase = timer.phase === 'prep';
  const isWorkPhase = timer.phase === 'work';
  const isRepBasedWork = timer.mode === 'circuit' && timer.workSec === 0 && timer.phase === 'work';
  const isFocusSplitMode = Boolean(timer.isFocusMode);
  const isStopwatchFocus = isFocusSplitMode && drawerTab === 'stopwatch';

  // Phase color coding: GET READY = Amber (#f59e0b), WORK = Emerald (#10b981), REST = Sky (#38bdf8)
  const phaseColor = isPrepPhase ? '#f59e0b' : isWorkPhase ? '#10b981' : '#38bdf8';
  const phaseBadgeLabel = isPrepPhase ? 'GET READY' : isWorkPhase ? 'WORK' : 'REST';
  const phaseGlowClass = isStopwatchFocus
    ? 'timer-focus-glow-orange'
    : isPrepPhase
    ? 'timer-focus-glow-amber'
    : isWorkPhase
    ? 'timer-focus-glow-emerald'
    : 'timer-focus-glow-sky';

  // 220px diameter SVG progress ring with 12px stroke
  const ringSize = 220;
  const ringStrokeWidth = 12;
  const ringRadius = (ringSize - ringStrokeWidth) / 2;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const remainingFraction = isRepBasedWork
    ? 1
    : timer.totalPhaseSec > 0
    ? Math.max(0, Math.min(1, timer.remainingSec / timer.totalPhaseSec))
    : 0;
  const ringDashOffset = -ringCircumference * (1 - remainingFraction);

  const handleTogglePlayPause = () => {
    primeAudio();
    toggleTimerRunning();
  };

  const handleStepBack = () => {
    primeAudio();
    lastCountdownBeepKeyRef.current = null;
    stepTimerBackward();
  };

  const handleSkipForward = () => {
    primeAudio();
    lastCountdownBeepKeyRef.current = null;
    const res = skipTimerForward();
    if (soundEnabled && res.phaseChanged) {
      playTimerCue(res.finished ? 'finish' : 'switch');
    }
  };

  const isForcedMobile = viewportMode === 'mobile';
  const isForcedDesktop = viewportMode === 'desktop';

  // 50/50 Split-Screen Focus Mode (docked cleanly at bottom while workout log scrolls independently above)
  if (isFocusSplitMode) {
    return (
      <section
        ref={timerCardRef}
        data-no-swipe="true"
        aria-label={isStopwatchFocus ? 'Active Stopwatch' : 'Active Workout Timer'}
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: isStopwatchFocus ? 'var(--accent-orange)' : phaseColor,
          color: 'var(--text-primary)',
        }}
        className={`shrink-0 h-[50vh] max-h-[54dvh] min-h-[364px] w-full border-t-2 rounded-t-3xl shadow-2xl z-30 flex flex-col overflow-hidden transition-colors duration-200 ${phaseGlowClass}`}
      >
        <div className="max-w-3xl w-full h-full mx-auto px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-col justify-between gap-1.5 min-h-0">
          {/* Focus Header Bar */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {isStopwatchFocus ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-500 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  STOPWATCH
                </span>
              ) : (
                <span
                  style={{
                    backgroundColor: `${phaseColor}20`,
                    borderColor: `${phaseColor}55`,
                    color: phaseColor,
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-extrabold uppercase tracking-wider shrink-0"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${timer.isRunning ? 'animate-pulse' : ''}`}
                    style={{ backgroundColor: phaseColor }}
                  />
                  {phaseBadgeLabel}
                </span>
              )}

              {!isStopwatchFocus && timer.mode === 'circuit' && timer.totalRounds > 0 ? (
                <span className="font-display font-extrabold text-xl sm:text-2xl tracking-tight tabular-nums text-[var(--text-primary)] truncate">
                  ROUND {timer.currentRound} / {timer.totalRounds}
                </span>
              ) : !isStopwatchFocus && timer.sessionLabel ? (
                <span className="text-xs sm:text-sm font-display font-bold text-[var(--text-secondary)] truncate">
                  {timer.sessionLabel}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isStopwatchFocus && (
                <button
                  type="button"
                  onClick={() => setTimerSoundEnabled(!soundEnabled)}
                  aria-label={soundEnabled ? 'Mute timer beeps' : 'Unmute timer beeps'}
                  title={soundEnabled ? 'Mute timer beeps' : 'Unmute timer beeps'}
                  className="tactile-btn p-1.5 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-orange-500" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setTimerFocusMode(false)}
                title="Minimize to compact bar while timer keeps running"
                aria-label="Minimize timer"
                className="tactile-btn px-2.5 py-1.5 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            </div>
          </div>

          {isStopwatchFocus ? (
            /* HIGH-FOCUS STOPWATCH MODE */
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-center shrink-0">
                <div className="inline-flex rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('rest')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Rest Timer
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('circuit')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Circuit / EMOM
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('stopwatch')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--bg-card)] text-[var(--accent-orange)] shadow-sm"
                  >
                    Stopwatch
                  </button>
                </div>
              </div>

              <div className="text-center shrink-0">
                <div className="text-5xl font-mono font-bold tracking-tight tabular-nums leading-none text-[var(--text-primary)]">
                  {formatStopwatchHero(totalStopwatchMs)}
                </div>
                {stopwatchRunning && (
                  <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-500">
                    Screen Awake · Running
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    stopwatchRunning ? pauseSessionStopwatch() : startSessionStopwatch()
                  }
                  className={`tactile-btn px-5 py-2.5 rounded-2xl text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors ${
                    stopwatchRunning
                      ? 'bg-amber-500 hover:bg-amber-600'
                      : 'bg-emerald-500 hover:bg-emerald-600'
                  }`}
                >
                  {stopwatchRunning ? (
                    <>
                      <Pause className="w-4 h-4" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      {stopwatchActive ? 'Resume' : 'Start'}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={totalStopwatchMs <= 0}
                  onClick={recordSessionStopwatchLap}
                  className="tactile-btn px-4 py-2.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-600 dark:text-sky-300 disabled:opacity-35 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Lap / Split
                </button>

                <button
                  type="button"
                  disabled={!stopwatchActive && sessionStopwatchLaps.length === 0}
                  onClick={resetSessionStopwatch}
                  className="tactile-btn px-3.5 py-2.5 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-3 py-2">
                {sessionStopwatchLaps.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[11px] text-[var(--text-muted)]">
                    Tap <strong className="mx-1 text-[var(--text-secondary)]">Lap / Split</strong> while running to record splits
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {sessionStopwatchLaps.map((lap) => (
                      <div
                        key={lap.lapNumber}
                        className="py-1.5 flex items-center justify-between text-xs font-mono tabular-nums"
                      >
                        <span className="font-bold text-[var(--text-muted)]">
                          Lap #{lap.lapNumber}
                        </span>
                        <span className="font-bold text-sky-500">
                          +{formatStopwatchHero(lap.splitMs)}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatStopwatchHero(lap.totalMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* HIGH-FOCUS INTERVAL / EMOM / AMRAP vs. STANDARD REST / COUNTDOWN */
            (() => {
              const isIntervalFocus =
                timer.mode === 'circuit' || Boolean(timer.isWorkCountdown);

              return (
                <>
                  {/* Bold Two-Line NOW / NEXT Tracker (Exclusively for Circuit / EMOM / AMRAP) */}
                  {isIntervalFocus && (
                    <div className="shrink-0 w-full max-w-md mx-auto rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-3 py-1.5 space-y-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{
                            backgroundColor: `${phaseColor}24`,
                            color: phaseColor,
                          }}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                        >
                          {isPrepPhase ? 'GET READY' : 'NOW'}
                        </span>
                        <span className="font-display font-extrabold text-sm sm:text-base text-[var(--text-primary)] truncate">
                          {nowStationText}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                          NEXT
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                          {nextStationText}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Center 220px SVG Progress Ring (Flanked by < / > in Interval modes) */}
                  <div className="flex-1 min-h-0 flex items-center justify-center gap-3 sm:gap-5">
                    {isIntervalFocus && (
                      <button
                        type="button"
                        onClick={handleStepBack}
                        aria-label="Restart interval or previous round"
                        title="Restart interval (>3s elapsed) or step back (≤3s)"
                        className="tactile-btn w-12 h-12 rounded-full bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-orange-500/60 text-[var(--text-primary)] flex items-center justify-center shrink-0 shadow-sm transition-colors"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                    )}

                    {/* Center 220px Interactive SVG Ring (Tap to Pause / Resume) */}
                    <button
                      type="button"
                      onClick={isRepBasedWork ? finishCircuitWorkRound : handleTogglePlayPause}
                      aria-label={
                        isRepBasedWork
                          ? 'Finish round'
                          : timer.isRunning
                          ? 'Pause timer'
                          : 'Resume timer'
                      }
                      title={
                        isRepBasedWork
                          ? 'Tap to finish round'
                          : timer.isRunning
                          ? 'Tap ring to pause'
                          : 'Tap ring to resume'
                      }
                      className="relative flex items-center justify-center cursor-pointer active:scale-[0.98] transition-transform focus:outline-none group shrink-0"
                      style={{ width: ringSize, height: ringSize }}
                    >
                      <svg
                        width={ringSize}
                        height={ringSize}
                        viewBox={`0 0 ${ringSize} ${ringSize}`}
                        className="block"
                        aria-hidden="true"
                      >
                        <circle
                          cx={ringSize / 2}
                          cy={ringSize / 2}
                          r={ringRadius}
                          fill="none"
                          stroke="var(--border-subtle)"
                          strokeWidth={ringStrokeWidth}
                        />
                        <circle
                          cx={ringSize / 2}
                          cy={ringSize / 2}
                          r={ringRadius}
                          fill="none"
                          stroke={phaseColor}
                          strokeWidth={ringStrokeWidth}
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringDashOffset}
                          transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                          style={{
                            transition: 'stroke-dashoffset 0.25s linear, stroke 0.25s ease',
                          }}
                        />
                      </svg>

                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 select-none">
                        <span
                          className="text-[11px] font-extrabold uppercase tracking-[0.16em]"
                          style={{ color: phaseColor }}
                        >
                          {!timer.isRunning && timer.remainingSec > 0 && timer.hasStartedSession
                            ? 'PAUSED'
                            : timer.remainingSec === 0 && !timer.isRunning
                            ? 'DONE'
                            : phaseBadgeLabel}
                        </span>
                        <span className="text-5xl sm:text-6xl font-mono font-extrabold tracking-tight tabular-nums leading-none mt-1 text-[var(--text-primary)]">
                          {isRepBasedWork
                            ? 'REPS'
                            : isPrepPhase
                            ? `:${String(timer.remainingSec).padStart(2, '0')}`
                            : formatSecondsAsMmSs(timer.remainingSec)}
                        </span>
                        {!isIntervalFocus && (timer.setContextLabel || timer.sessionLabel) ? (
                          <span className="mt-1.5 text-[11px] font-semibold text-[var(--text-secondary)] truncate max-w-[165px]">
                            {timer.setContextLabel || timer.sessionLabel}
                          </span>
                        ) : (
                          <span className="mt-1.5 text-[10px] font-semibold text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors">
                            {isRepBasedWork
                              ? 'Tap to finish'
                              : timer.isRunning
                              ? 'Tap to pause'
                              : 'Tap to start'}
                          </span>
                        )}
                      </div>
                    </button>

                    {isIntervalFocus && (
                      <button
                        type="button"
                        onClick={handleSkipForward}
                        aria-label="Skip to next interval"
                        title="Skip to next interval / phase"
                        className="tactile-btn w-12 h-12 rounded-full bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-orange-500/60 text-[var(--text-primary)] flex items-center justify-center shrink-0 shadow-sm transition-colors"
                      >
                        <ChevronRight className="w-6 h-6" />
                      </button>
                    )}
                  </div>

                  {/* Live Delta Override Pills (Standard Rest / Countdown Mode) */}
                  {!isIntervalFocus && (
                    <div className="flex items-center justify-center gap-2 shrink-0">
                      {[
                        { label: '-30s', delta: -30 },
                        { label: '-15s', delta: -15 },
                        { label: '+15s', delta: 15 },
                        { label: '+30s', delta: 30 },
                      ].map((adj) => (
                        <button
                          key={adj.label}
                          type="button"
                          onClick={() => handleAdjustTimerSeconds(adj.delta)}
                          aria-label={`${adj.delta > 0 ? 'Add' : 'Subtract'} ${Math.abs(adj.delta)} seconds`}
                          className="tactile-pill min-h-9 px-3 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-orange-500/60 hover:text-orange-500 text-xs font-mono font-bold tabular-nums text-[var(--text-primary)] transition-colors"
                        >
                          {adj.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Focus Action Controls */}
                  <div className="flex items-center justify-center gap-2 shrink-0">
                    {isRepBasedWork ? (
                      <button
                        type="button"
                        onClick={() => {
                          primeAudio();
                          finishCircuitWorkRound();
                        }}
                        className="tactile-btn min-h-10 px-4 py-2 rounded-2xl text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
                        style={{ backgroundColor: phaseColor }}
                      >
                        <Zap className="w-4 h-4" />
                        {timer.restSec > 0
                          ? `Finish Round (${timer.restSec}s Rest)`
                          : 'Finish Round'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleTogglePlayPause}
                        className="tactile-btn min-h-10 px-5 py-2 rounded-2xl font-bold text-xs inline-flex items-center gap-1.5 shadow-sm text-white"
                        style={{ backgroundColor: phaseColor }}
                      >
                        {timer.isRunning ? (
                          <>
                            <Pause className="w-4 h-4" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current" />
                            {timer.hasStartedSession && timer.remainingSec > 0 ? 'Resume' : 'Start'}
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={resetTimer}
                      title="Reset timer"
                      className="tactile-btn min-h-10 px-3.5 py-2 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-primary)] font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTimerFocusMode(false);
                        setTimerExpanded(true);
                      }}
                      title="Timer presets & settings"
                      className="tactile-btn min-h-10 px-3 py-2 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-bold text-xs inline-flex items-center gap-1"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      Settings
                    </button>
                  </div>
                </>
              );
            })()
          )}
        </div>
      </section>
    );
  }

  // COMPACT FLOATING / EXPANDABLE TIMER BAR
  const containerPositionClass = isForcedMobile
    ? 'sticky bottom-above-chrome left-0 right-0 z-30 px-2.5 pb-1'
    : isForcedDesktop
    ? 'fixed bottom-4 left-60 right-0 z-30 px-3 pointer-events-none'
    : 'fixed bottom-above-chrome md:bottom-4 left-0 right-0 md:left-60 z-30 px-3 pb-1 md:pb-0 pointer-events-none';

  return (
    <div data-no-swipe="true" className={`${containerPositionClass} max-w-full overflow-x-hidden`}>
      <div className="max-w-3xl w-full mx-auto pointer-events-auto">
        <div
          ref={timerCardRef}
          style={{
            scrollMarginTop: '68px',
            backgroundColor: 'var(--bg-card)',
            borderColor: timer.isRunning ? phaseColor : 'var(--border-card)',
            color: 'var(--text-primary)',
          }}
          className="rounded-2xl shadow-lg border transition-all duration-200 overflow-hidden backdrop-blur-md"
        >
          {/* Progress Strip */}
          <div className="h-1 w-full bg-black/10 dark:bg-white/10">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor: timer.isRunning ? phaseColor : 'var(--accent-orange)',
              }}
            />
          </div>

          {/* Compact Bar Header */}
          <div className="flex items-center justify-between px-2.5 sm:px-3.5 py-2 gap-1.5 sm:gap-2">
            <div
              onClick={() => setTimerExpanded(!timer.isExpanded)}
              title="Click to expand or collapse timer controls"
              className="flex items-center gap-2 sm:gap-3 cursor-pointer select-none flex-1 min-w-0"
            >
              <div
                style={
                  timer.isRunning
                    ? { backgroundColor: `${phaseColor}22`, color: phaseColor }
                    : undefined
                }
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  timer.isRunning
                    ? ''
                    : 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
                }`}
              >
                {timer.mode === 'circuit' ? (
                  <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Timer className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </div>

              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums shrink-0">
                  {isRepBasedWork ? 'REPS' : formatSecondsAsMmSs(timer.remainingSec)}
                </span>

                {timer.isRunning || timer.mode === 'circuit' ? (
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      style={{
                        backgroundColor: `${phaseColor}20`,
                        color: phaseColor,
                      }}
                      className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full shrink-0"
                    >
                      {phaseBadgeLabel}
                    </span>
                    {timer.mode === 'circuit' && (
                      <span className="text-[11px] sm:text-xs font-bold opacity-90 tabular-nums truncate">
                        Rd {timer.currentRound}/{timer.totalRounds}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] sm:text-xs font-medium opacity-75 truncate">
                    Timer
                    {effectiveAutoRest && <span className="hidden sm:inline"> • Auto</span>}
                  </span>
                )}

                {stopwatchActive && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSwitchTimerTab('stopwatch');
                    }}
                    title="Open High-Focus Stopwatch"
                    className="ml-1 px-1.5 py-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[10px] font-mono font-bold text-[var(--accent-orange)] tabular-nums shrink-0"
                  >
                    ⏱ {formatStopwatchCompact(totalStopwatchSec)}
                  </button>
                )}
              </div>
            </div>

            {/* Quick Bar Controls */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {!timer.isRunning && timer.mode === 'rest' && !isForcedMobile && (
                <div className="hidden sm:flex items-center gap-1 mr-1">
                  {[60, 90, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      data-tooltip={`Start ${sec}s rest countdown`}
                      title={`Start ${sec}s rest countdown`}
                      onClick={() => {
                        primeAudio();
                        startRestTimer(sec, {
                          skipPrep: true,
                          sessionLabel: activeDraft?.workoutTitleSnapshot,
                        });
                      }}
                      className="tactile-pill px-2 py-1 text-xs font-semibold tabular-nums rounded-lg bg-slate-100 hover:bg-orange-500 hover:text-white dark:bg-slate-800 dark:hover:bg-orange-500 transition-colors"
                    >
                      {sec === 120 ? '2m' : `${sec}s`}
                    </button>
                  ))}
                </div>
              )}

              {(timer.isRunning || timer.hasStartedSession) && (
                <button
                  type="button"
                  onClick={() => setTimerFocusMode(true)}
                  data-tooltip="Open 50/50 Focus Timer"
                  title="Open 50/50 Focus Timer"
                  className="tactile-btn px-2 py-1.5 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-primary)] font-semibold text-xs flex items-center gap-1 transition-all"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Focus</span>
                </button>
              )}

              {isRepBasedWork ? (
                <button
                  type="button"
                  onClick={() => {
                    primeAudio();
                    finishCircuitWorkRound();
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-xl font-semibold text-xs flex items-center gap-1 transition-all bg-emerald-500 hover:bg-emerald-600 text-white"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {timer.restSec > 0 ? `Finish / ${timer.restSec}s Rest` : 'Finish Round'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  data-tooltip={timer.isRunning ? 'Pause timer' : 'Start timer'}
                  title={timer.isRunning ? 'Pause timer' : 'Start timer'}
                  onClick={handleTogglePlayPause}
                  style={timer.isRunning ? { backgroundColor: phaseColor } : undefined}
                  className={`tactile-btn px-2.5 sm:px-3 py-1.5 rounded-xl font-semibold text-xs flex items-center gap-1 transition-all text-white ${
                    timer.isRunning ? '' : 'bg-orange-500 hover:bg-orange-600'
                  }`}
                >
                  {timer.isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" /> Start
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={resetTimer}
                data-tooltip="Reset timer"
                title="Reset timer"
                aria-label="Reset timer"
                className="p-1.5 sm:p-2 rounded-xl hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setTimerExpanded(!timer.isExpanded)}
                data-tooltip={
                  timer.isExpanded ? 'Collapse timer drawer' : 'Timer presets & EMOM'
                }
                title={timer.isExpanded ? 'Collapse timer drawer' : 'Expand timer settings'}
                aria-label={timer.isExpanded ? 'Collapse timer settings' : 'Expand timer settings'}
                className="p-1.5 sm:p-2 rounded-xl hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
              >
                {timer.isExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Expanded Settings & Presets Drawer */}
          {timer.isExpanded && (
            <div className="px-4 pb-4 pt-2.5 border-t border-black/10 dark:border-white/10 bg-slate-50/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('rest')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      drawerTab === 'rest'
                        ? 'bg-[var(--bg-card)] text-[var(--accent-orange)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Rest / Cap
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('circuit')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      drawerTab === 'circuit'
                        ? 'bg-[var(--bg-card)] text-[var(--accent-orange)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Circuit / EMOM
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTimerTab('stopwatch')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      drawerTab === 'stopwatch'
                        ? 'bg-[var(--bg-card)] text-[var(--accent-orange)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Stopwatch
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    title="Lead-in GET READY prep countdown before Round 1"
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2 py-1"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mr-0.5">
                      Prep
                    </span>
                    {PREP_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTimerPrepSeconds(opt.value)}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                          prepSeconds === opt.value
                            ? 'bg-amber-500 text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <label
                    title={
                      isContinuousWorkout
                        ? 'Off by default for Circuits, AMRAPs & EMOMs — toggle on for this session'
                        : 'Automatically start rest countdown whenever you enter a set'
                    }
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={effectiveAutoRest}
                      onChange={(e) => handleToggleAutoRest(e.target.checked)}
                      className="rounded border-slate-300 text-orange-500 focus:ring-orange-500"
                    />
                    Auto-rest
                  </label>

                  <button
                    type="button"
                    onClick={() => setTimerSoundEnabled(!soundEnabled)}
                    data-tooltip={soundEnabled ? 'Mute timer beeps' : 'Unmute timer beeps'}
                    title="Toggle audio & vibration alerts"
                    aria-label={soundEnabled ? 'Mute timer beeps' : 'Unmute timer beeps'}
                    className="p-1.5 rounded-lg bg-[var(--bg-inset)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-orange-500" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* One-Tap Workout Preset Timer Pull */}
              {presetTimerSummary && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-orange-500/10 border border-orange-500/30">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                      Active Workout Prescription
                    </div>
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate tabular-nums">
                      {activePreset?.title} · {presetTimerSummary.label}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadPresetTimerIntoDrawer}
                    className="tactile-pill min-h-9 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Load Preset Timer
                  </button>
                </div>
              )}

              {/* Rest / Countdown Presets (Instant-Start on single tap) */}
              {drawerTab === 'rest' && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Quick Rest Presets (Tap to Start Instantly)
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: '30s', sec: 30 },
                      { label: '45s', sec: 45 },
                      { label: '60s', sec: 60 },
                      { label: '90s', sec: 90 },
                      { label: '2m', sec: 120 },
                      { label: '3m', sec: 180 },
                    ].map((preset) => (
                      <button
                        key={preset.sec}
                        type="button"
                        onClick={() => {
                          primeAudio();
                          startRestTimer(preset.sec, {
                            skipPrep: true,
                            sessionLabel: activeDraft?.workoutTitleSnapshot,
                          });
                        }}
                        className={`tactile-pill min-h-9 px-3 py-1.5 rounded-xl text-xs font-bold tabular-nums transition-all ${
                          timer.mode === 'rest' &&
                          (timer.postPrepSec || timer.totalPhaseSec) === preset.sec
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-orange-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}

                    <div className="flex items-center gap-1 ml-auto">
                      <input
                        type="number"
                        min={0}
                        max={3600}
                        value={customRestInput}
                        aria-label="Custom rest seconds"
                        onChange={(e) => setCustomRestInput(e.target.value)}
                        onBlur={() => setCustomRestInput(String(parseOrZero(customRestInput)))}
                        className="w-16 min-h-9 px-2 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          primeAudio();
                          startRestTimer(parseOrZero(customRestInput), {
                            skipPrep: true,
                            sessionLabel: activeDraft?.workoutTitleSnapshot,
                          });
                        }}
                        className="min-h-9 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--text-primary)] hover:bg-orange-500 hover:text-white transition-colors"
                      >
                        Start Sec
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Circuit / EMOM Builder with Inline -/+ Steppers */}
              {drawerTab === 'circuit' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Circuit / EMOM Intervals (Tap Preset to Start Instantly)
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          primeAudio();
                          setCircuitRoundsInput('15');
                          setCircuitWorkInput('60');
                          setCircuitRestInput('0');
                          startCircuitTimer(15, 60, 0, {
                            sessionLabel: '15m EMOM',
                            activeExerciseNames: activeDraft?.exercises
                              .map((e) => e.exerciseName)
                              .filter(Boolean),
                            rotateExercisesPerRound: true,
                          });
                        }}
                        className="tactile-pill text-[11px] px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold hover:bg-orange-500 hover:text-white transition-colors"
                      >
                        15m EMOM
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          primeAudio();
                          setCircuitRoundsInput('12');
                          setCircuitWorkInput('40');
                          setCircuitRestInput('20');
                          startCircuitTimer(12, 40, 20, {
                            sessionLabel: '12× 40s/20s Circuit',
                            activeExerciseNames: activeDraft?.exercises
                              .map((e) => e.exerciseName)
                              .filter(Boolean),
                            rotateExercisesPerRound: true,
                          });
                        }}
                        className="tactile-pill text-[11px] px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold hover:bg-orange-500 hover:text-white transition-colors"
                      >
                        12× 40s/20s
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    {/* Rounds Stepper */}
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Rounds
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Decrease rounds"
                          onClick={() =>
                            setCircuitRoundsInput(
                              String(Math.max(1, parseOrZero(circuitRoundsInput) - 1))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-orange-500 flex items-center justify-center shrink-0"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label="Rounds"
                          value={circuitRoundsInput}
                          onChange={(e) => setCircuitRoundsInput(e.target.value)}
                          onBlur={() =>
                            setCircuitRoundsInput(String(parseOrZero(circuitRoundsInput)))
                          }
                          className="w-full min-h-9 px-2 py-1 text-xs font-mono font-bold tabular-nums text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          aria-label="Increase rounds"
                          onClick={() =>
                            setCircuitRoundsInput(
                              String(Math.min(100, parseOrZero(circuitRoundsInput) + 1))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-orange-500 flex items-center justify-center shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Work (sec) Stepper */}
                    <div>
                      <label className="block text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mb-0.5">
                        Work (sec)
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Decrease work seconds by 5"
                          onClick={() =>
                            setCircuitWorkInput(
                              String(Math.max(0, parseOrZero(circuitWorkInput) - 5))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-emerald-500 flex items-center justify-center shrink-0"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={3600}
                          aria-label="Work seconds"
                          value={circuitWorkInput}
                          onChange={(e) => setCircuitWorkInput(e.target.value)}
                          onBlur={() =>
                            setCircuitWorkInput(String(parseOrZero(circuitWorkInput)))
                          }
                          className="w-full min-h-9 px-2 py-1 text-xs font-mono font-bold tabular-nums text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          aria-label="Increase work seconds by 5"
                          onClick={() =>
                            setCircuitWorkInput(
                              String(Math.min(3600, parseOrZero(circuitWorkInput) + 5))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-emerald-500 flex items-center justify-center shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Rest (sec) Stepper */}
                    <div>
                      <label className="block text-[10px] font-semibold text-sky-600 dark:text-sky-400 mb-0.5">
                        Rest (sec)
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Decrease rest seconds by 5"
                          onClick={() =>
                            setCircuitRestInput(
                              String(Math.max(0, parseOrZero(circuitRestInput) - 5))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-sky-500 flex items-center justify-center shrink-0"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={3600}
                          aria-label="Rest seconds"
                          value={circuitRestInput}
                          onChange={(e) => setCircuitRestInput(e.target.value)}
                          onBlur={() =>
                            setCircuitRestInput(String(parseOrZero(circuitRestInput)))
                          }
                          className="w-full min-h-9 px-2 py-1 text-xs font-mono font-bold tabular-nums text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          aria-label="Increase rest seconds by 5"
                          onClick={() =>
                            setCircuitRestInput(
                              String(Math.min(3600, parseOrZero(circuitRestInput) + 5))
                            )
                          }
                          className="min-w-9 min-h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-card)] hover:border-sky-500 flex items-center justify-center shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        primeAudio();
                        startCircuitTimer(
                          parseOrZero(circuitRoundsInput),
                          parseOrZero(circuitWorkInput),
                          parseOrZero(circuitRestInput),
                          {
                            sessionLabel: activeDraft?.workoutTitleSnapshot,
                            activeExerciseNames: activeDraft?.exercises
                              .map((e) => e.exerciseName)
                              .filter(Boolean),
                            rotateExercisesPerRound:
                              (activeDraft?.exercises?.length || 0) > 1,
                          }
                        );
                      }}
                      className="h-10 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1 shadow-sm transition-colors"
                    >
                      <Zap className="w-3.5 h-3.5" /> Start
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
