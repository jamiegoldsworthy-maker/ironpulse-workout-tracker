import { UserMeta } from '../types/workout';

export interface TimerLaunchOptions {
  isWorkCountdown?: boolean;
  sessionLabel?: string;
  setContextLabel?: string;
  activeExerciseNames?: string[];
  rotateExercisesPerRound?: boolean;
  skipPrep?: boolean;
}

export interface StopwatchLap {
  lapNumber: number;
  splitMs: number;
  totalMs: number;
}

export interface LiveTimerState {
  isOpen: boolean;
  isExpanded: boolean;
  isFocusMode: boolean;
  isRunning: boolean;
  mode: 'rest' | 'circuit';
  phase: 'prep' | 'work' | 'rest';
  postPrepPhase?: 'work' | 'rest';
  postPrepSec?: number;
  hasStartedSession?: boolean;
  isWorkCountdown?: boolean;
  sessionLabel?: string;
  setContextLabel?: string;
  activeExerciseNames?: string[];
  rotateExercisesPerRound?: boolean;
  remainingSec: number;
  totalPhaseSec: number;
  /** Wall-clock epoch ms when the active phase ends (null when paused/idle) */
  phaseEndsAt: number | null;
  currentRound: number;
  totalRounds: number;
  workSec: number;
  restSec: number;
}

export interface TimerSliceState {
  timer: LiveTimerState;
  autoRestSessionOverride: boolean | null;
  sessionStopwatchStartMs: number | null;
  sessionStopwatchAccumulatedMs: number;
  sessionStopwatchLaps: StopwatchLap[];
}

export interface TimerSliceActions {
  selectTimerMode: (
    mode: 'rest' | 'circuit',
    options?: {
      restSec?: number;
      rounds?: number;
      workSec?: number;
      circuitRestSec?: number;
    }
  ) => void;
  startRestTimer: (seconds: number, options?: TimerLaunchOptions) => void;
  startCircuitTimer: (
    rounds: number,
    workSec: number,
    restSec: number,
    options?: TimerLaunchOptions
  ) => void;
  finishCircuitWorkRound: () => void;
  setTimerRounds: (rounds: number) => void;
  toggleTimerRunning: () => void;
  resetTimer: () => void;
  setTimerExpanded: (expanded: boolean) => void;
  setTimerFocusMode: (focused: boolean) => void;
  setAutoRestSessionOverride: (override: boolean | null) => void;
  syncTimerActiveExercises: (
    exerciseNames: string[],
    rotateExercisesPerRound?: boolean
  ) => void;
  stepTimerBackward: () => { phaseChanged: boolean; restartedCurrent: boolean };
  skipTimerForward: () => {
    phaseChanged: boolean;
    finished: boolean;
    nextPhase?: 'prep' | 'work' | 'rest';
  };
  adjustActiveTimerSeconds: (deltaSec: number) => { finished: boolean; remainingSec: number };
  closeTimer: () => void;
  tickTimer: (nowMs?: number) => {
    phaseChanged: boolean;
    finished: boolean;
    nextPhase?: 'prep' | 'work' | 'rest';
  };
  startSessionStopwatch: () => void;
  pauseSessionStopwatch: () => void;
  recordSessionStopwatchLap: () => void;
  resetSessionStopwatch: () => void;
}

type TimerStoreSliceHost = TimerSliceState & { meta: UserMeta };

export function createInitialTimerState(): LiveTimerState {
  return {
    isOpen: false,
    isExpanded: false,
    isFocusMode: false,
    isRunning: false,
    mode: 'rest',
    phase: 'rest',
    postPrepPhase: 'rest',
    postPrepSec: 60,
    hasStartedSession: false,
    isWorkCountdown: false,
    remainingSec: 60,
    totalPhaseSec: 60,
    phaseEndsAt: null,
    currentRound: 1,
    totalRounds: 1,
    workSec: 60,
    restSec: 60,
  };
}

export function createTimerSlice<T extends TimerStoreSliceHost>(
  set: (partial: Partial<T> | ((state: T) => Partial<T>)) => void,
  get: () => T
): TimerSliceActions {
  return {
    selectTimerMode: (mode, options) => {
      const t = get().timer;
      if (mode === 'rest') {
        const parsedRest = Number(options?.restSec ?? 60);
        const cleanRest = Number.isNaN(parsedRest) || parsedRest <= 0 ? 60 : parsedRest;
        set({
          timer: {
            ...t,
            isOpen: true,
            isFocusMode: false,
            isRunning: false,
            mode: 'rest',
            phase: 'rest',
            postPrepPhase: 'rest',
            postPrepSec: cleanRest,
            hasStartedSession: false,
            isWorkCountdown: false,
            remainingSec: cleanRest,
            totalPhaseSec: cleanRest,
            phaseEndsAt: null,
          },
        } as Partial<T>);
      } else {
        const pRounds = Number(options?.rounds ?? t.totalRounds ?? 15);
        const cleanRounds = Number.isNaN(pRounds) ? 0 : Math.max(0, pRounds);
        const pWork = Number(options?.workSec ?? t.workSec ?? 60);
        const cleanWork = Number.isNaN(pWork) ? 0 : Math.max(0, pWork);
        const pRest = Number(options?.circuitRestSec ?? t.restSec ?? 0);
        const cleanRest = Number.isNaN(pRest) ? 0 : Math.max(0, pRest);
        set({
          timer: {
            ...t,
            isOpen: true,
            isFocusMode: false,
            isRunning: false,
            mode: 'circuit',
            phase: 'work',
            postPrepPhase: 'work',
            postPrepSec: cleanWork,
            hasStartedSession: false,
            isWorkCountdown: false,
            currentRound: 1,
            totalRounds: cleanRounds,
            workSec: cleanWork,
            restSec: cleanRest,
            remainingSec: cleanWork,
            totalPhaseSec: cleanWork,
            phaseEndsAt: null,
          },
        } as Partial<T>);
      }
    },

    startRestTimer: (seconds, options) => {
      const parsed = Number(seconds);
      const sec = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
      if (sec <= 0) return;
      const prepSec = options?.skipPrep ? 0 : get().meta.timerPrepSeconds ?? 5;
      const targetPhase: 'work' | 'rest' = options?.isWorkCountdown ? 'work' : 'rest';
      const usePrep = prepSec > 0;
      const initialSec = usePrep ? prepSec : sec;
      const now = Date.now();
      set({
        timer: {
          ...get().timer,
          isOpen: true,
          isExpanded: false,
          isFocusMode: true,
          isRunning: true,
          mode: 'rest',
          phase: usePrep ? 'prep' : targetPhase,
          postPrepPhase: targetPhase,
          postPrepSec: sec,
          hasStartedSession: true,
          isWorkCountdown: Boolean(options?.isWorkCountdown),
          sessionLabel: options?.sessionLabel,
          setContextLabel: options?.setContextLabel,
          activeExerciseNames: options?.activeExerciseNames,
          rotateExercisesPerRound: false,
          remainingSec: initialSec,
          totalPhaseSec: initialSec,
          phaseEndsAt: now + initialSec * 1000,
        },
      } as Partial<T>);
    },

    startCircuitTimer: (rounds, workSec, restSec, options) => {
      const pRounds = Number(rounds);
      const cleanRounds = Number.isNaN(pRounds) ? 0 : Math.max(0, pRounds);
      const pWork = Number(workSec);
      const cleanWork = Number.isNaN(pWork) ? 0 : Math.max(0, pWork);
      const pRest = Number(restSec);
      const cleanRest = Number.isNaN(pRest) ? 0 : Math.max(0, pRest);
      const prepSec = options?.skipPrep ? 0 : get().meta.timerPrepSeconds ?? 5;
      const usePrep = cleanWork > 0 && prepSec > 0;
      const initialSec = usePrep ? prepSec : cleanWork;
      const now = Date.now();
      set({
        timer: {
          isOpen: true,
          isExpanded: false,
          isFocusMode: true,
          isRunning: cleanWork > 0,
          mode: 'circuit',
          phase: usePrep ? 'prep' : 'work',
          postPrepPhase: 'work',
          postPrepSec: cleanWork,
          hasStartedSession: true,
          isWorkCountdown: false,
          sessionLabel: options?.sessionLabel,
          setContextLabel: options?.setContextLabel,
          activeExerciseNames: options?.activeExerciseNames,
          rotateExercisesPerRound: Boolean(options?.rotateExercisesPerRound),
          remainingSec: initialSec,
          totalPhaseSec: initialSec,
          phaseEndsAt: cleanWork > 0 ? now + initialSec * 1000 : null,
          currentRound: 1,
          totalRounds: cleanRounds,
          workSec: cleanWork,
          restSec: cleanRest,
        },
      } as Partial<T>);
    },

    finishCircuitWorkRound: () => {
      const t = get().timer;
      if (t.mode !== 'circuit') return;
      const now = Date.now();
      if (t.restSec > 0 && t.currentRound <= t.totalRounds) {
        set({
          timer: {
            ...t,
            phase: 'rest',
            isRunning: true,
            hasStartedSession: true,
            remainingSec: t.restSec,
            totalPhaseSec: t.restSec,
            phaseEndsAt: now + t.restSec * 1000,
          },
        } as Partial<T>);
        return;
      }
      if (t.currentRound < t.totalRounds) {
        set({
          timer: {
            ...t,
            phase: 'work',
            isRunning: t.workSec > 0,
            hasStartedSession: true,
            currentRound: t.currentRound + 1,
            remainingSec: t.workSec,
            totalPhaseSec: t.workSec,
            phaseEndsAt: t.workSec > 0 ? now + t.workSec * 1000 : null,
          },
        } as Partial<T>);
        return;
      }
      set({
        timer: {
          ...t,
          isRunning: false,
          hasStartedSession: false,
          remainingSec: 0,
          phaseEndsAt: null,
        },
      } as Partial<T>);
    },

    setTimerRounds: (rounds) => {
      const parsed = Number(rounds);
      const cleanRounds = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
      const t = get().timer;
      set({
        timer: {
          ...t,
          totalRounds: cleanRounds,
          currentRound: cleanRounds > 0 ? Math.min(t.currentRound, cleanRounds) : 0,
        },
      } as Partial<T>);
    },

    toggleTimerRunning: () => {
      const t = get().timer;
      const now = Date.now();
      if (t.isRunning) {
        const frozenRem =
          t.phaseEndsAt !== null
            ? Math.max(0, Math.ceil((t.phaseEndsAt - now) / 1000))
            : t.remainingSec;
        set({
          timer: {
            ...t,
            isRunning: false,
            remainingSec: frozenRem,
            phaseEndsAt: null,
          },
        } as Partial<T>);
        return;
      }

      const isFreshStart =
        !t.hasStartedSession && (t.remainingSec === t.totalPhaseSec || t.remainingSec === 0);
      if (isFreshStart) {
        const prepSec = get().meta.timerPrepSeconds ?? 5;
        const targetPhase: 'work' | 'rest' =
          t.mode === 'circuit' ? 'work' : t.isWorkCountdown ? 'work' : 'rest';
        const baseSec =
          t.mode === 'circuit'
            ? t.workSec
            : t.postPrepSec && t.postPrepSec > 0
            ? t.postPrepSec
            : t.totalPhaseSec > 0
            ? t.totalPhaseSec
            : 60;
        if (baseSec > 0 && prepSec > 0) {
          set({
            timer: {
              ...t,
              isOpen: true,
              isExpanded: false,
              isFocusMode: true,
              isRunning: true,
              phase: 'prep',
              postPrepPhase: targetPhase,
              postPrepSec: baseSec,
              hasStartedSession: true,
              currentRound: t.mode === 'circuit' ? 1 : t.currentRound,
              remainingSec: prepSec,
              totalPhaseSec: prepSec,
              phaseEndsAt: now + prepSec * 1000,
            },
          } as Partial<T>);
          return;
        }
        set({
          timer: {
            ...t,
            isOpen: true,
            isExpanded: false,
            isFocusMode: true,
            isRunning: baseSec > 0,
            phase: targetPhase,
            postPrepPhase: targetPhase,
            postPrepSec: baseSec,
            hasStartedSession: true,
            currentRound: t.mode === 'circuit' ? 1 : t.currentRound,
            remainingSec: baseSec,
            totalPhaseSec: baseSec,
            phaseEndsAt: baseSec > 0 ? now + baseSec * 1000 : null,
          },
        } as Partial<T>);
        return;
      }

      const resumeSec = Math.max(1, t.remainingSec);
      set({
        timer: {
          ...t,
          isRunning: true,
          isFocusMode: true,
          isExpanded: false,
          remainingSec: resumeSec,
          phaseEndsAt: now + resumeSec * 1000,
        },
      } as Partial<T>);
    },

    resetTimer: () => {
      const t = get().timer;
      if (t.mode === 'rest') {
        const baseSec =
          t.postPrepSec && t.postPrepSec > 0
            ? t.postPrepSec
            : t.totalPhaseSec > 0
            ? t.totalPhaseSec
            : 60;
        const basePhase: 'work' | 'rest' = t.isWorkCountdown ? 'work' : 'rest';
        set({
          timer: {
            ...t,
            isRunning: false,
            isFocusMode: false,
            hasStartedSession: false,
            phase: basePhase,
            postPrepPhase: basePhase,
            postPrepSec: baseSec,
            remainingSec: baseSec,
            totalPhaseSec: baseSec,
            phaseEndsAt: null,
          },
        } as Partial<T>);
      } else {
        set({
          timer: {
            ...t,
            isRunning: false,
            isFocusMode: false,
            hasStartedSession: false,
            phase: 'work',
            postPrepPhase: 'work',
            postPrepSec: t.workSec,
            currentRound: 1,
            remainingSec: t.workSec,
            totalPhaseSec: t.workSec,
            phaseEndsAt: null,
          },
        } as Partial<T>);
      }
    },

    setTimerExpanded: (expanded) => {
      set({ timer: { ...get().timer, isExpanded: expanded } } as Partial<T>);
    },

    setTimerFocusMode: (focused) => {
      set({
        timer: {
          ...get().timer,
          isFocusMode: focused,
          ...(focused ? { isExpanded: false } : {}),
        },
      } as Partial<T>);
    },

    setAutoRestSessionOverride: (override) => {
      set({ autoRestSessionOverride: override } as Partial<T>);
    },

    syncTimerActiveExercises: (exerciseNames, rotateExercisesPerRound) => {
      const t = get().timer;
      set({
        timer: {
          ...t,
          activeExerciseNames: exerciseNames,
          ...(rotateExercisesPerRound !== undefined ? { rotateExercisesPerRound } : {}),
        },
      } as Partial<T>);
    },

    stepTimerBackward: () => {
      const t = get().timer;
      const now = Date.now();
      const liveRem =
        t.isRunning && t.phaseEndsAt !== null
          ? Math.max(0, Math.ceil((t.phaseEndsAt - now) / 1000))
          : t.remainingSec;
      const elapsedSec = Math.max(0, t.totalPhaseSec - liveRem);

      if (elapsedSec > 3 || t.mode !== 'circuit' || t.phase === 'prep') {
        const nextSec = t.totalPhaseSec > 0 ? t.totalPhaseSec : t.workSec || 60;
        set({
          timer: {
            ...t,
            remainingSec: nextSec,
            totalPhaseSec: nextSec,
            phaseEndsAt: t.isRunning ? now + nextSec * 1000 : null,
          },
        } as Partial<T>);
        return { phaseChanged: false, restartedCurrent: true };
      }

      if (t.phase === 'rest') {
        const nextSec = Math.max(0, t.workSec);
        set({
          timer: {
            ...t,
            phase: 'work',
            remainingSec: nextSec,
            totalPhaseSec: nextSec,
            isRunning: nextSec > 0 ? t.isRunning : false,
            phaseEndsAt: t.isRunning && nextSec > 0 ? now + nextSec * 1000 : null,
          },
        } as Partial<T>);
        return { phaseChanged: true, restartedCurrent: false };
      }

      if (t.phase === 'work' && t.currentRound > 1) {
        const prevRound = t.currentRound - 1;
        if (t.restSec > 0) {
          set({
            timer: {
              ...t,
              phase: 'rest',
              currentRound: prevRound,
              remainingSec: t.restSec,
              totalPhaseSec: t.restSec,
              phaseEndsAt: t.isRunning ? now + t.restSec * 1000 : null,
            },
          } as Partial<T>);
          return { phaseChanged: true, restartedCurrent: false };
        }
        const nextSec = Math.max(0, t.workSec);
        set({
          timer: {
            ...t,
            phase: 'work',
            currentRound: prevRound,
            remainingSec: nextSec,
            totalPhaseSec: nextSec,
            phaseEndsAt: t.isRunning && nextSec > 0 ? now + nextSec * 1000 : null,
          },
        } as Partial<T>);
        return { phaseChanged: true, restartedCurrent: false };
      }

      const nextSec = Math.max(0, t.workSec);
      set({
        timer: {
          ...t,
          remainingSec: nextSec,
          totalPhaseSec: nextSec,
          phaseEndsAt: t.isRunning && nextSec > 0 ? now + nextSec * 1000 : null,
        },
      } as Partial<T>);
      return { phaseChanged: false, restartedCurrent: true };
    },

    skipTimerForward: () => {
      const t = get().timer;
      const now = Date.now();

      if (t.phase === 'prep') {
        const nextPhase: 'work' | 'rest' =
          t.postPrepPhase || (t.mode === 'circuit' ? 'work' : t.isWorkCountdown ? 'work' : 'rest');
        const nextSec =
          t.postPrepSec && t.postPrepSec > 0
            ? t.postPrepSec
            : t.mode === 'circuit'
            ? t.workSec
            : t.totalPhaseSec;
        const running = t.isRunning && nextSec > 0;
        set({
          timer: {
            ...t,
            phase: nextPhase,
            remainingSec: nextSec,
            totalPhaseSec: nextSec,
            isRunning: running,
            phaseEndsAt: running ? now + nextSec * 1000 : null,
          },
        } as Partial<T>);
        return { phaseChanged: true, finished: false, nextPhase };
      }

      if (t.mode === 'rest') {
        set({
          timer: {
            ...t,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          },
        } as Partial<T>);
        return { phaseChanged: true, finished: true };
      }

      if (t.phase === 'work') {
        if (t.restSec > 0 && t.currentRound <= t.totalRounds) {
          set({
            timer: {
              ...t,
              phase: 'rest',
              remainingSec: t.restSec,
              totalPhaseSec: t.restSec,
              phaseEndsAt: t.isRunning ? now + t.restSec * 1000 : null,
            },
          } as Partial<T>);
          return { phaseChanged: true, finished: false, nextPhase: 'rest' };
        }
        if (t.currentRound < t.totalRounds) {
          const running = t.isRunning && t.workSec > 0;
          set({
            timer: {
              ...t,
              phase: 'work',
              currentRound: t.currentRound + 1,
              remainingSec: t.workSec,
              totalPhaseSec: t.workSec,
              isRunning: running,
              phaseEndsAt: running ? now + t.workSec * 1000 : null,
            },
          } as Partial<T>);
          return { phaseChanged: true, finished: false, nextPhase: 'work' };
        }
        set({
          timer: {
            ...t,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          },
        } as Partial<T>);
        return { phaseChanged: true, finished: true };
      }

      if (t.currentRound < t.totalRounds) {
        const running = t.isRunning && t.workSec > 0;
        set({
          timer: {
            ...t,
            phase: 'work',
            currentRound: t.currentRound + 1,
            remainingSec: t.workSec,
            totalPhaseSec: t.workSec,
            isRunning: running,
            phaseEndsAt: running ? now + t.workSec * 1000 : null,
          },
        } as Partial<T>);
        return { phaseChanged: true, finished: false, nextPhase: 'work' };
      }
      set({
        timer: {
          ...t,
          remainingSec: 0,
          isRunning: false,
          hasStartedSession: false,
          phaseEndsAt: null,
        },
      } as Partial<T>);
      return { phaseChanged: true, finished: true };
    },

    adjustActiveTimerSeconds: (deltaSec) => {
      const t = get().timer;
      const delta = Math.round(Number(deltaSec) || 0);
      if (delta === 0) return { finished: false, remainingSec: t.remainingSec };

      const now = Date.now();
      const liveRemaining =
        t.isRunning && t.phaseEndsAt !== null
          ? Math.max(0, Math.ceil((t.phaseEndsAt - now) / 1000))
          : Math.max(0, t.remainingSec);

      const nextRemaining = liveRemaining + delta;
      const nextTotal = Math.max(1, (t.totalPhaseSec || liveRemaining || 1) + delta);

      // Subtracting to <= 0 triggers immediate normal completion
      if (nextRemaining <= 0) {
        if (t.mode === 'circuit' && t.phase === 'work') {
          if (t.restSec > 0 && t.currentRound <= t.totalRounds) {
            set({
              timer: {
                ...t,
                phase: 'rest',
                remainingSec: t.restSec,
                totalPhaseSec: t.restSec,
                phaseEndsAt: t.isRunning ? now + t.restSec * 1000 : null,
              },
            } as Partial<T>);
            return { finished: false, remainingSec: t.restSec };
          }
          if (t.currentRound < t.totalRounds) {
            const running = t.isRunning && t.workSec > 0;
            set({
              timer: {
                ...t,
                phase: 'work',
                currentRound: t.currentRound + 1,
                remainingSec: t.workSec,
                totalPhaseSec: t.workSec,
                isRunning: running,
                phaseEndsAt: running ? now + t.workSec * 1000 : null,
              },
            } as Partial<T>);
            return { finished: false, remainingSec: t.workSec };
          }
        }
        set({
          timer: {
            ...t,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          },
        } as Partial<T>);
        return { finished: true, remainingSec: 0 };
      }

      const nextPhaseEndsAt =
        t.isRunning
          ? (t.phaseEndsAt !== null ? t.phaseEndsAt + delta * 1000 : now + nextRemaining * 1000)
          : null;

      set({
        timer: {
          ...t,
          remainingSec: nextRemaining,
          totalPhaseSec: Math.max(nextTotal, nextRemaining),
          phaseEndsAt: nextPhaseEndsAt,
        },
      } as Partial<T>);
      return { finished: false, remainingSec: nextRemaining };
    },

    closeTimer: () => {
      set({
        timer: {
          ...get().timer,
          isOpen: false,
          isRunning: false,
          isFocusMode: false,
          phaseEndsAt: null,
        },
      } as Partial<T>);
    },

    tickTimer: (nowMs) => {
      const t = get().timer;
      if (!t.isRunning) return { phaseChanged: false, finished: false };

      const now = nowMs ?? Date.now();
      const endsAt = t.phaseEndsAt ?? now + Math.max(0, t.remainingSec) * 1000;

      if (now < endsAt) {
        const nextRemaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
        if (nextRemaining !== t.remainingSec || t.phaseEndsAt !== endsAt) {
          set({
            timer: {
              ...t,
              remainingSec: nextRemaining,
              phaseEndsAt: endsAt,
            },
          } as Partial<T>);
        }
        return { phaseChanged: false, finished: false };
      }

      let curr: LiveTimerState = { ...t, phaseEndsAt: endsAt };
      let lastFinished = false;
      let lastNextPhase: 'prep' | 'work' | 'rest' | undefined;
      let guard = 0;

      while (curr.isRunning && curr.phaseEndsAt !== null && now >= curr.phaseEndsAt && guard < 200) {
        guard += 1;
        const boundaryMs = curr.phaseEndsAt;

        if (curr.phase === 'prep') {
          const nextPhase: 'work' | 'rest' =
            curr.postPrepPhase ||
            (curr.mode === 'circuit' ? 'work' : curr.isWorkCountdown ? 'work' : 'rest');
          const nextSec =
            curr.postPrepSec && curr.postPrepSec > 0
              ? curr.postPrepSec
              : curr.mode === 'circuit'
              ? curr.workSec
              : curr.totalPhaseSec;
          curr = {
            ...curr,
            phase: nextPhase,
            remainingSec: nextSec,
            totalPhaseSec: nextSec,
            isRunning: nextSec > 0,
            phaseEndsAt: nextSec > 0 ? boundaryMs + nextSec * 1000 : null,
          };
          lastNextPhase = nextPhase;
          lastFinished = false;
          continue;
        }

        if (curr.mode === 'rest') {
          curr = {
            ...curr,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          };
          lastFinished = true;
          break;
        }

        if (curr.phase === 'work') {
          if (curr.restSec > 0 && curr.currentRound <= curr.totalRounds) {
            curr = {
              ...curr,
              phase: 'rest',
              remainingSec: curr.restSec,
              totalPhaseSec: curr.restSec,
              phaseEndsAt: boundaryMs + curr.restSec * 1000,
            };
            lastNextPhase = 'rest';
            lastFinished = false;
            continue;
          }
          if (curr.currentRound < curr.totalRounds) {
            curr = {
              ...curr,
              phase: 'work',
              currentRound: curr.currentRound + 1,
              remainingSec: curr.workSec,
              totalPhaseSec: curr.workSec,
              isRunning: curr.workSec > 0,
              phaseEndsAt: curr.workSec > 0 ? boundaryMs + curr.workSec * 1000 : null,
            };
            lastNextPhase = 'work';
            lastFinished = false;
            continue;
          }
          curr = {
            ...curr,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          };
          lastFinished = true;
          break;
        } else {
          if (curr.currentRound < curr.totalRounds) {
            curr = {
              ...curr,
              phase: 'work',
              currentRound: curr.currentRound + 1,
              remainingSec: curr.workSec,
              totalPhaseSec: curr.workSec,
              isRunning: curr.workSec > 0,
              phaseEndsAt: curr.workSec > 0 ? boundaryMs + curr.workSec * 1000 : null,
            };
            lastNextPhase = 'work';
            lastFinished = false;
            continue;
          }
          curr = {
            ...curr,
            remainingSec: 0,
            isRunning: false,
            hasStartedSession: false,
            phaseEndsAt: null,
          };
          lastFinished = true;
          break;
        }
      }

      if (curr.isRunning && curr.phaseEndsAt !== null) {
        curr.remainingSec = Math.max(0, Math.ceil((curr.phaseEndsAt - now) / 1000));
      }
      set({ timer: curr } as Partial<T>);
      return { phaseChanged: true, finished: lastFinished, nextPhase: lastNextPhase };
    },

    startSessionStopwatch: () => {
      if (get().sessionStopwatchStartMs !== null) return;
      set({ sessionStopwatchStartMs: Date.now() } as Partial<T>);
    },

    pauseSessionStopwatch: () => {
      const { sessionStopwatchStartMs, sessionStopwatchAccumulatedMs } = get();
      if (sessionStopwatchStartMs === null) return;
      set({
        sessionStopwatchAccumulatedMs:
          sessionStopwatchAccumulatedMs + Math.max(0, Date.now() - sessionStopwatchStartMs),
        sessionStopwatchStartMs: null,
      } as Partial<T>);
    },

    recordSessionStopwatchLap: () => {
      const { sessionStopwatchStartMs, sessionStopwatchAccumulatedMs, sessionStopwatchLaps } =
        get();
      const totalMs =
        sessionStopwatchAccumulatedMs +
        (sessionStopwatchStartMs !== null
          ? Math.max(0, Date.now() - sessionStopwatchStartMs)
          : 0);
      if (totalMs <= 0) return;
      const prevTotalMs = sessionStopwatchLaps.length > 0 ? sessionStopwatchLaps[0].totalMs : 0;
      const nextLap: StopwatchLap = {
        lapNumber: sessionStopwatchLaps.length + 1,
        splitMs: Math.max(0, totalMs - prevTotalMs),
        totalMs,
      };
      set({ sessionStopwatchLaps: [nextLap, ...sessionStopwatchLaps] } as Partial<T>);
    },

    resetSessionStopwatch: () => {
      set({
        sessionStopwatchStartMs: null,
        sessionStopwatchAccumulatedMs: 0,
        sessionStopwatchLaps: [] as StopwatchLap[],
      } as unknown as Partial<T>);
    },
  };
}
