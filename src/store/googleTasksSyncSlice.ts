import {
  DailySchedule,
  DistanceUnit,
  GhostExerciseData,
  TrackingType,
  UserMeta,
  WorkoutLog,
  WorkoutPreset,
} from '../types/workout';
import {
  GoogleSyncStatus,
  GoogleTasksRuntimeState,
  PendingTaskCompletion,
  checkCompletedTasksInbound as fetchCompletedTasksInbound,
  flushQueuedSingleTaskOps,
  getPendingSingleTaskOpsCount,
  syncGoogleTasksTwoWay,
  syncSingleScheduleTask,
} from '../lib/googleTasks';
import { hasCompletedLogForScheduleItem } from '../utils/scheduleStatus';
import { getTodayIsoDate, recalculateLoggedExercise, uuidv4 } from '../utils/calculations';
import { upsertFirestoreDoc } from '../services/firebase';

export interface OfflineSyncQueueLike {
  firestoreSyncNeeded: boolean;
  googleTasksSyncNeeded: boolean;
  pendingCount: number;
  queuedAt?: string;
}

export interface LastTasksSyncLike {
  timestamp: string;
  status: 'success' | 'failed';
  message?: string;
}

export interface GoogleTasksSyncSliceActions {
  syncGoogleTasksRuntimeState: (runtime: GoogleTasksRuntimeState) => void;
  flushGoogleTasksQueue: () => Promise<number>;
  reconnectAndFlushGoogleTasks: () => Promise<{
    ok: boolean;
    pulled: number;
    pushed: number;
    rescheduled: number;
    error?: string;
  }>;
  checkCompletedTasksInbound: () => Promise<void>;
  runGoogleTasksSync: (interactive: boolean) => Promise<{
    ok: boolean;
    pulled: number;
    pushed: number;
    rescheduled: number;
    error?: string;
  }>;
  dismissPendingTaskCompletion: (scheduleItemUuid: string) => void;
  openPendingTaskInLog: (pending: PendingTaskCompletion) => void;
  quickCompletePendingTask: (pending: PendingTaskCompletion) => Promise<void>;
}

export interface GoogleTasksSyncHost {
  schedules: Record<string, DailySchedule>;
  presets: WorkoutPreset[];
  logs: WorkoutLog[];
  meta: UserMeta;
  authUser: { uid: string; email: string | null; displayName: string | null; photoURL: string | null } | null;
  hasCompletedCloudBootstrap: boolean;
  activeTab: 'log' | 'plan' | 'library' | 'history' | 'settings';
  draftWorkouts: Array<{ scheduleItemUuid?: string; presetUuid: string }>;
  excludedFromTasksIds: string[];
  dismissedTaskCompletionIds: string[];
  pendingTaskCompletions: PendingTaskCompletion[];
  googleSyncStatus: GoogleSyncStatus;
  googleTokenExpiresAt: number | null;
  pendingGoogleTasksCount: number;
  offlineSyncQueue: OfflineSyncQueueLike;
  lastTasksSync: LastTasksSyncLike | null;
  queueOfflineSync: (target: 'firestore' | 'tasks' | 'both') => void;
  setActiveDate: (date: string) => void;
  loadProgrammedForDate: (date: string) => void;
  getGhostExerciseData: (
    presetUuid: string,
    exerciseUuid: string,
    excludeLogUuid?: string,
    exerciseName?: string,
    trackingType?: TrackingType
  ) => GhostExerciseData | null;
  runGoogleTasksSync: GoogleTasksSyncSliceActions['runGoogleTasksSync'];
}

export interface GoogleTasksSyncDeps {
  isNavigatorOffline: () => boolean;
  createDraftFromPreset: (
    preset: WorkoutPreset,
    date: string,
    sessionGroupUuid: string,
    chainOrderIndex: number,
    seqNum: number,
    defaultDistanceUnit: DistanceUnit,
    options?: {
      scheduleItemUuid?: string;
      programUuid?: string;
      coachNotes?: string;
      slotRole?: string;
      exerciseNotesByUid?: Record<string, string>;
      exerciseNotesByIndex?: Record<number, string>;
    }
  ) => WorkoutLog;
}

export function createGoogleTasksSyncSlice<T extends GoogleTasksSyncHost>(
  set: (partial: Partial<T> | ((state: T) => Partial<T>)) => void,
  get: () => T,
  deps: GoogleTasksSyncDeps
): GoogleTasksSyncSliceActions {
  return {
    syncGoogleTasksRuntimeState: (runtime) => {
      set({
        googleSyncStatus: runtime.googleSyncStatus,
        googleTokenExpiresAt: runtime.googleTokenExpiresAt,
        pendingGoogleTasksCount: runtime.pendingOpsCount,
      } as Partial<T>);
    },

    flushGoogleTasksQueue: async () => {
      if (deps.isNavigatorOffline()) return 0;
      const flushed = await flushQueuedSingleTaskOps();
      if (flushed > 0) {
        const remaining = getPendingSingleTaskOpsCount();
        const prevQueue = get().offlineSyncQueue;
        set({
          pendingGoogleTasksCount: remaining,
          offlineSyncQueue: {
            ...prevQueue,
            googleTasksSyncNeeded: remaining > 0 ? prevQueue.googleTasksSyncNeeded : false,
            pendingCount:
              remaining > 0 || prevQueue.firestoreSyncNeeded ? prevQueue.pendingCount : 0,
            queuedAt:
              remaining > 0 || prevQueue.firestoreSyncNeeded ? prevQueue.queuedAt : undefined,
          },
          lastTasksSync: {
            timestamp: new Date().toISOString(),
            status: 'success',
            message: `Flushed ${flushed} queued task${flushed === 1 ? '' : 's'}`,
          },
        } as Partial<T>);
      }
      return flushed;
    },

    reconnectAndFlushGoogleTasks: async () => {
      return get().runGoogleTasksSync(true);
    },

    checkCompletedTasksInbound: async () => {
      const state = get();
      const todayIso = getTodayIsoDate();
      const res = await fetchCompletedTasksInbound({
        todayIso,
        schedules: state.schedules,
        presets: state.presets,
        excludedFromTasksIds: state.excludedFromTasksIds,
        hasCompletedLogFor: (date, item) =>
          hasCompletedLogForScheduleItem(get().logs, date, item),
      });
      if (res.ok) {
        const dismissedSet = new Set(get().dismissedTaskCompletionIds);
        set({
          pendingTaskCompletions: res.pulledCompleted.filter(
            (p) => !dismissedSet.has(p.scheduleItemUuid)
          ),
        } as Partial<T>);
      }
    },

    runGoogleTasksSync: async (interactive) => {
      if (deps.isNavigatorOffline()) {
        get().queueOfflineSync('tasks');
        return {
          ok: false,
          pulled: 0,
          pushed: 0,
          rescheduled: 0,
          error: 'Offline — Google Tasks sync queued for when you reconnect.',
        };
      }
      const state = get();
      const todayIso = getTodayIsoDate();
      const res = await syncGoogleTasksTwoWay({
        interactive,
        todayIso,
        schedules: state.schedules,
        presets: state.presets,
        excludedFromTasksIds: state.excludedFromTasksIds,
        dismissedTaskCompletionIds: state.dismissedTaskCompletionIds,
        isScheduleAuthoritative: state.hasCompletedCloudBootstrap || !state.authUser,
        hasCompletedLogFor: (date, item) =>
          hasCompletedLogForScheduleItem(get().logs, date, item),
      });

      const nowIso = new Date().toISOString();
      if (res.skipped) {
        return { ok: false, pulled: 0, pushed: 0, rescheduled: 0 };
      }
      if (!res.ok) {
        set({
          lastTasksSync: {
            timestamp: nowIso,
            status: 'failed',
            message: res.error || 'Sync failed',
          },
        } as Partial<T>);
        return {
          ok: false,
          pulled: 0,
          pushed: 0,
          rescheduled: 0,
          error: res.error,
        };
      }

      const nextSchedules = { ...get().schedules };
      const modifiedDates = new Set<string>();
      for (const r of res.pulledReschedules) {
        const fromDay = nextSchedules[r.fromDate];
        if (!fromDay) continue;
        const item = fromDay.items.find((it) => it.scheduleItemUuid === r.scheduleItemUuid);
        if (!item) continue;

        nextSchedules[r.fromDate] = {
          ...fromDay,
          items: fromDay.items.filter((it) => it.scheduleItemUuid !== r.scheduleItemUuid),
          updatedAt: nowIso,
        };
        const toDay = nextSchedules[r.toDate];
        const uid = get().authUser?.uid;
        const existingToItems = toDay?.items || [];
        nextSchedules[r.toDate] = {
          scheduleId: toDay?.scheduleId || (uid ? `${uid}_${r.toDate}` : `local_${r.toDate}`),
          uid,
          date: r.toDate,
          items: [...existingToItems, { ...item, orderIndex: existingToItems.length }],
          updatedAt: nowIso,
        };
        modifiedDates.add(r.fromDate);
        modifiedDates.add(r.toDate);
      }

      const dismissedSet = new Set(get().dismissedTaskCompletionIds);
      const prevQueue = get().offlineSyncQueue;
      set({
        schedules: nextSchedules,
        pendingTaskCompletions: res.pulledCompleted.filter(
          (p) => !dismissedSet.has(p.scheduleItemUuid)
        ),
        offlineSyncQueue: {
          ...prevQueue,
          googleTasksSyncNeeded: false,
          pendingCount: prevQueue.firestoreSyncNeeded ? prevQueue.pendingCount : 0,
          queuedAt: prevQueue.firestoreSyncNeeded ? prevQueue.queuedAt : undefined,
        },
        lastTasksSync: {
          timestamp: nowIso,
          status: 'success',
          message: `${res.pushedCount} pushed, ${res.pulledCompleted.length} completed, ${res.pulledReschedules.length} moved, ${res.deletedStaleCount} cleaned`,
        },
      } as Partial<T>);

      if (get().authUser && modifiedDates.size > 0) {
        const uid = get().authUser!.uid;
        Promise.all(
          Array.from(modifiedDates).map((d) =>
            upsertFirestoreDoc('wt_schedule', `${uid}_${d}`, nextSchedules[d], uid)
          )
        ).catch((err) => {
          console.error('[Sync] Failed to sync rescheduled tasks to Firestore:', err);
        });
      }

      return {
        ok: true,
        pulled: res.pulledCompleted.length,
        pushed: res.pushedCount,
        rescheduled: res.pulledReschedules.length,
      };
    },

    dismissPendingTaskCompletion: (scheduleItemUuid) => {
      set((s) => ({
        pendingTaskCompletions: s.pendingTaskCompletions.filter(
          (p) => p.scheduleItemUuid !== scheduleItemUuid
        ),
        dismissedTaskCompletionIds: s.dismissedTaskCompletionIds.includes(scheduleItemUuid)
          ? s.dismissedTaskCompletionIds
          : [...s.dismissedTaskCompletionIds, scheduleItemUuid],
      }) as Partial<T>);
    },

    openPendingTaskInLog: (pending) => {
      const state = get();
      state.setActiveDate(pending.date);
      const alreadyLoaded = get().draftWorkouts.some(
        (d) =>
          d.scheduleItemUuid === pending.scheduleItemUuid ||
          d.presetUuid === pending.presetUuid
      );
      if (!alreadyLoaded) {
        get().loadProgrammedForDate(pending.date);
      }
      set((s) => ({
        activeTab: 'log',
        pendingTaskCompletions: s.pendingTaskCompletions.filter(
          (p) => p.scheduleItemUuid !== pending.scheduleItemUuid
        ),
      }) as Partial<T>);
    },

    quickCompletePendingTask: async (pending) => {
      const state = get();
      const preset = state.presets.find((p) => p.presetUuid === pending.presetUuid);
      const now = new Date().toISOString();
      const daySched = state.schedules[pending.date];
      const schedItem = daySched?.items.find(
        (it) => it.scheduleItemUuid === pending.scheduleItemUuid
      );

      let logRecord: WorkoutLog | null = null;
      let nextSeq = state.meta.nextLogSequenceNumber;

      if (preset) {
        const draft = deps.createDraftFromPreset(
          preset,
          pending.date,
          `ses-${uuidv4()}`,
          0,
          nextSeq++,
          state.meta.defaultDistanceUnit,
          {
            scheduleItemUuid: pending.scheduleItemUuid,
            programUuid: schedItem?.programUuid,
            coachNotes: schedItem?.coachNotes,
            slotRole: schedItem?.slotRole || pending.slotRole,
            exerciseNotesByUid: schedItem?.exerciseNotesByUid,
            exerciseNotesByIndex: schedItem?.exerciseNotesByIndex,
          }
        );
        const filledExercises = draft.exercises.map((ex) => {
          const ghost = state.getGhostExerciseData(
            preset.presetUuid,
            ex.exerciseUuid,
            undefined,
            ex.exerciseName,
            ex.trackingType
          );
          if (ex.trackingType === 'mobility') {
            return { ...ex, isCompleted: true };
          }
          if (ex.trackingType === 'cardio') {
            return ghost
              ? {
                  ...ex,
                  distance: ghost.exercise.distance,
                  durationSec: ghost.exercise.durationSec,
                }
              : ex;
          }
          const rawTarget = (ex.targetRepsLabel || '').match(/\d+/)?.[0];
          const fallbackRep = rawTarget ? Number(rawTarget) : 0;
          const filledSets = ex.sets.map((s, idx) => ({
            ...s,
            reps:
              ghost?.exercise.sets?.[idx]?.reps ??
              ghost?.exercise.sets?.[0]?.reps ??
              fallbackRep,
          }));
          return recalculateLoggedExercise({
            ...ex,
            weight: ghost?.exercise.weight ?? ex.weight,
            sets: filledSets,
          });
        });
        const totalVol =
          Math.round(
            filledExercises.reduce((acc, e) => acc + (Number(e.totalLoadKg) || 0), 0) * 10
          ) / 10;
        logRecord = {
          logUuid: draft.logUuid,
          uid: state.authUser?.uid || state.meta.uid,
          displayId: draft.displayId,
          sessionGroupUuid: draft.sessionGroupUuid,
          chainOrderIndex: 0,
          date: pending.date,
          presetUuid: preset.presetUuid,
          workoutTitleSnapshot: preset.title,
          workoutType: preset.workoutType,
          formatMode: draft.formatMode,
          targetRounds: draft.targetRounds,
          programUuid: draft.programUuid,
          scheduleItemUuid: pending.scheduleItemUuid,
          status: 'completed',
          totalSessionVolumeKg: totalVol,
          exerciseUuids: filledExercises.map((e) => e.exerciseUuid),
          exercises: filledExercises,
          createdAt: now,
          updatedAt: now,
        };
      }

      const nextSchedules = { ...state.schedules };
      if (daySched) {
        nextSchedules[pending.date] = {
          ...daySched,
          items: daySched.items.map((it) =>
            it.scheduleItemUuid === pending.scheduleItemUuid
              ? {
                  ...it,
                  status: 'completed' as const,
                  completed: true,
                  updatedAt: now,
                  linkedLogUuid: logRecord?.logUuid || it.linkedLogUuid,
                }
              : it
          ),
          updatedAt: now,
        };
      }

      const nextMeta: UserMeta = {
        ...state.meta,
        nextLogSequenceNumber: nextSeq,
        updatedAt: now,
      };

      set((s) => ({
        logs: logRecord ? [logRecord, ...s.logs] : s.logs,
        schedules: nextSchedules,
        meta: nextMeta,
        excludedFromTasksIds: s.excludedFromTasksIds.filter(
          (id) => id !== pending.scheduleItemUuid
        ),
        dismissedTaskCompletionIds: s.dismissedTaskCompletionIds.filter(
          (id) => id !== pending.scheduleItemUuid
        ),
        pendingTaskCompletions: s.pendingTaskCompletions.filter(
          (p) => p.scheduleItemUuid !== pending.scheduleItemUuid
        ),
      }) as Partial<T>);

      if (deps.isNavigatorOffline()) {
        get().queueOfflineSync('both');
      }
      void syncSingleScheduleTask(
        {
          scheduleItemUuid: pending.scheduleItemUuid,
          date: pending.date,
          workoutName: preset?.title || pending.workoutTitle,
        },
        'complete'
      ).then((res) => {
        if (res.status === 'no-token' || res.status === 'error') {
          get().queueOfflineSync('tasks');
        }
      });

      if (state.authUser) {
        const uid = state.authUser.uid;
        const writes: Promise<void>[] = [upsertFirestoreDoc('wt_meta', uid, nextMeta, uid)];
        if (logRecord) writes.push(upsertFirestoreDoc('wt_logs', logRecord.logUuid, logRecord, uid));
        if (nextSchedules[pending.date]) {
          writes.push(
            upsertFirestoreDoc(
              'wt_schedule',
              `${uid}_${pending.date}`,
              nextSchedules[pending.date],
              uid
            )
          );
        }
        await Promise.all(writes).catch((err) => {
          console.error('[Sync] Quick-complete cloud write failed:', err);
        });
      }
    },
  };
}
