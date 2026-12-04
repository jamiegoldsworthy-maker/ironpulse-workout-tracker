import {
  DailySchedule,
  DistanceUnit,
  ScheduledItem,
  WorkoutLog,
  WorkoutPreset,
} from '../types/workout';
import {
  normalizeDailySchedule,
  normalizeLogStatus,
  normalizeScheduleStatus,
  normalizeWorkoutLog,
} from '../utils/scheduleStatus';

export type RebuildLogDraftFactory = (
  existingLog: WorkoutLog,
  item: ScheduledItem,
  preset: WorkoutPreset,
  defaultDistanceUnit: DistanceUnit,
  now: string
) => WorkoutLog;

/**
 * Deterministic log ID for auto-seeded drafts created from a scheduled item so
 * concurrent schedule hydration + Firestore snapshots remain idempotent.
 */
export function buildDeterministicScheduledLogUuid(
  date: string,
  scheduleItemUuid: string
): string {
  return `sched-log-${date}-${scheduleItemUuid}`;
}

/**
 * Deduplicates active DraftWorkoutCard / WorkoutLog arrays for a date so
 * concurrent hydration or snapshot listeners never produce duplicate cards for
 * the same `(date, scheduleItemUuid)` or `(date, presetUuid, slotRole)`.
 */
export function deduplicateDraftsForDate<
  T extends WorkoutLog & { isSaved?: boolean; slotRole?: string }
>(drafts: T[], schedules: Record<string, DailySchedule>): T[] {
  if (!Array.isArray(drafts) || drafts.length <= 1) return drafts || [];

  const isBetterDraft = (a: T, b: T): boolean => {
    if (Boolean(a.isSaved) !== Boolean(b.isSaved)) return Boolean(a.isSaved);
    return isBetterLogCandidate(a, b);
  };

  // Pass 1: Deduplicate identical logUuid or scheduleItemUuid
  const byPrimaryKey = new Map<string, T>();
  const primaryOrder: string[] = [];

  for (const d of drafts) {
    const isBite = Boolean(d.isBiteSize || d.slotRole === 'Bite-Size');
    const key = isBite
      ? `bite::${d.logUuid}`
      : d.scheduleItemUuid
      ? `sched::${d.date}::${d.scheduleItemUuid}`
      : `log::${d.logUuid}`;
    const existing = byPrimaryKey.get(key);
    if (!existing) {
      byPrimaryKey.set(key, d);
      primaryOrder.push(key);
    } else if (isBetterDraft(d, existing)) {
      byPrimaryKey.set(key, d);
    }
  }

  const pass1 = primaryOrder.map((k) => byPrimaryKey.get(k)!);

  // Pass 2: Deduplicate identical (date, presetUuid, slotRole) unless the day's
  // schedule explicitly contains multiple slots for the same presetUuid.
  const result: T[] = [];
  const seenByPresetSlot = new Map<string, number>();

  for (const d of pass1) {
    const isBite = Boolean(d.isBiteSize || d.slotRole === 'Bite-Size');
    if (isBite) {
      result.push(d);
      continue;
    }

    const dayItems = schedules[d.date]?.items || [];
    const scheduledCountForPreset = dayItems.filter(
      (it) => it.presetUuid === d.presetUuid
    ).length;
    const slotKey = (d.slotRole || 'Primary').trim().toLowerCase();
    const compositeKey =
      scheduledCountForPreset > 1 && d.scheduleItemUuid
        ? `${d.date}::${d.presetUuid}::${d.scheduleItemUuid}`
        : `${d.date}::${d.presetUuid}::${slotKey}`;

    const existingIdx = seenByPresetSlot.get(compositeKey);
    if (existingIdx === undefined) {
      seenByPresetSlot.set(compositeKey, result.length);
      result.push(d);
    } else if (isBetterDraft(d, result[existingIdx])) {
      result[existingIdx] = d;
    }
  }

  return result;
}

export function hasLoggedWorkoutData(
  log: Pick<
    WorkoutLog,
    | 'exercises'
    | 'completedRounds'
    | 'amrapRounds'
    | 'amrapExtraReps'
    | 'durationSec'
    | 'elapsedSeconds'
  >
): boolean {
  if ((log.completedRounds ?? 0) > 0) return true;
  if ((log.amrapRounds ?? 0) > 0) return true;
  if (
    log.amrapExtraReps &&
    Object.values(log.amrapExtraReps).some((v) => (Number(v) || 0) > 0)
  ) {
    return true;
  }
  if ((log.durationSec ?? 0) > 0 || (log.elapsedSeconds ?? 0) > 0) return true;
  return (log.exercises || []).some(
    (ex) =>
      ex.sets?.some((s) => (Number(s.reps) || 0) > 0) ||
      ex.isCompleted === true ||
      (Number(ex.distance) || 0) > 0 ||
      (Number(ex.durationSec) || 0) > 0
  );
}

export function scoreLogForDedup(log: WorkoutLog): [number, number, string] {
  const status = normalizeLogStatus(log.status);
  const hasData = hasLoggedWorkoutData(log);
  const statusRank =
    status === 'completed'
      ? 4
      : status === 'in_progress' && hasData
      ? 3
      : status === 'in_progress' || hasData
      ? 2
      : status === 'skipped'
      ? 1
      : 0;

  let loggedPoints = (log.completedRounds ?? 0) + (log.durationSec ? 1 : 0);
  for (const ex of log.exercises || []) {
    loggedPoints += (ex.sets || []).filter((s) => (Number(s.reps) || 0) > 0).length;
    if (ex.isCompleted) loggedPoints += 1;
    if ((Number(ex.distance) || 0) > 0) loggedPoints += 1;
    if ((Number(ex.durationSec) || 0) > 0) loggedPoints += 1;
  }

  return [statusRank, loggedPoints, log.updatedAt || log.createdAt || ''];
}

export function isBetterLogCandidate(a: WorkoutLog, b: WorkoutLog): boolean {
  const [rankA, ptsA, tsA] = scoreLogForDedup(a);
  const [rankB, ptsB, tsB] = scoreLogForDedup(b);
  if (rankA !== rankB) return rankA > rankB;
  if (ptsA !== ptsB) return ptsA > ptsB;
  return tsA > tsB;
}

/**
 * Deduplicates duplicate staged/logged wt_logs entries on the same date sharing the same
 * scheduleItemUuid or (date + presetUuid / normalized workout title), keeping the single
 * highest-progress entry (`completed` > `in_progress` with logged data > latest `updatedAt`).
 */
export function deduplicateLogs(
  logs: WorkoutLog[],
  schedules: Record<string, DailySchedule>
): { logs: WorkoutLog[]; removedDuplicateLogUuids: string[] } {
  const normalized = (logs || []).map((l) => normalizeWorkoutLog(l));
  const removed = new Set<string>();

  // Pass 1: Deduplicate identical (date, scheduleItemUuid)
  const byScheduleKey = new Map<string, WorkoutLog>();
  const afterPass1: WorkoutLog[] = [];
  for (const log of normalized) {
    if (log.scheduleItemUuid) {
      const key = `${log.date}::sched::${log.scheduleItemUuid}`;
      const existing = byScheduleKey.get(key);
      if (existing) {
        if (isBetterLogCandidate(log, existing)) {
          removed.add(existing.logUuid);
          byScheduleKey.set(key, log);
        } else {
          removed.add(log.logUuid);
        }
        continue;
      }
      byScheduleKey.set(key, log);
    }
    afterPass1.push(log);
  }
  const pass1List = afterPass1.map((l) => {
    if (l.scheduleItemUuid) {
      return byScheduleKey.get(`${l.date}::sched::${l.scheduleItemUuid}`) || l;
    }
    return l;
  });

  // Pass 2: Deduplicate repeated copies of the same workout (date + presetUuid/title)
  const groupedByDateWorkout = new Map<string, WorkoutLog[]>();
  const keepIds = new Set<string>();
  for (const log of pass1List) {
    if (removed.has(log.logUuid)) continue;
    if (log.isBiteSize || log.slotRole === 'Bite-Size') {
      keepIds.add(log.logUuid);
      continue;
    }
    const workoutKey =
      log.presetUuid || (log.workoutTitleSnapshot || '').trim().toLowerCase() || log.logUuid;
    const key = `${log.date}::wkt::${workoutKey}`;
    const list = groupedByDateWorkout.get(key);
    if (list) {
      list.push(log);
    } else {
      groupedByDateWorkout.set(key, [log]);
    }
  }

  for (const [key, group] of groupedByDateWorkout.entries()) {
    if (group.length === 1) {
      keepIds.add(group[0].logUuid);
      continue;
    }
    const [date, , workoutKey] = key.split('::');
    const scheduledCount = (schedules[date]?.items || []).filter(
      (it) => it.presetUuid === workoutKey
    ).length;
    const maxAllowed = Math.max(1, scheduledCount);
    const activeSchedIds = new Set(
      (schedules[date]?.items || []).map((it) => it.scheduleItemUuid)
    );

    const sorted = [...group].sort((a, b) => {
      if (isBetterLogCandidate(a, b)) return -1;
      if (isBetterLogCandidate(b, a)) return 1;
      const aInSched = a.scheduleItemUuid && activeSchedIds.has(a.scheduleItemUuid) ? 1 : 0;
      const bInSched = b.scheduleItemUuid && activeSchedIds.has(b.scheduleItemUuid) ? 1 : 0;
      return bInSched - aInSched;
    });

    sorted.forEach((entry, idx) => {
      if (idx < maxAllowed) {
        keepIds.add(entry.logUuid);
      } else {
        removed.add(entry.logUuid);
      }
    });
  }

  const dedupedLogs = pass1List.filter(
    (l) => keepIds.has(l.logUuid) && !removed.has(l.logUuid)
  );
  return {
    logs: dedupedLogs,
    removedDuplicateLogUuids: Array.from(removed),
  };
}

export function reconcileSchedulesAndLogs(
  schedules: Record<string, DailySchedule>,
  logs: WorkoutLog[],
  presets: WorkoutPreset[],
  defaultDistanceUnit: DistanceUnit,
  rebuildLogFromScheduledPreset: RebuildLogDraftFactory
): {
  schedules: Record<string, DailySchedule>;
  logs: WorkoutLog[];
  modifiedScheduleDates: string[];
  modifiedLogUuids: string[];
  removedDuplicateLogUuids: string[];
} {
  const now = new Date().toISOString();
  const nextSchedules: Record<string, DailySchedule> = {};
  for (const [dateKey, sch] of Object.entries(schedules || {})) {
    if (sch) nextSchedules[dateKey] = normalizeDailySchedule(sch);
  }
  const deduped = deduplicateLogs(logs || [], nextSchedules);
  const nextLogs = deduped.logs;
  const modifiedScheduleDates = new Set<string>();
  const modifiedLogUuids = new Set<string>();

  for (const [date, daySched] of Object.entries(nextSchedules)) {
    const matchedLogIndices = new Set<number>();
    let dayChanged = false;

    const updatedItems = daySched.items.map((item) => {
      let logIdx = nextLogs.findIndex(
        (l, idx) => !matchedLogIndices.has(idx) && l.scheduleItemUuid === item.scheduleItemUuid
      );
      if (logIdx === -1 && item.linkedLogUuid) {
        logIdx = nextLogs.findIndex(
          (l, idx) => !matchedLogIndices.has(idx) && l.logUuid === item.linkedLogUuid
        );
      }
      if (logIdx === -1) {
        logIdx = nextLogs.findIndex(
          (l, idx) =>
            !matchedLogIndices.has(idx) &&
            l.date === date &&
            l.presetUuid === item.presetUuid
        );
      }
      if (logIdx === -1) return item;
      matchedLogIndices.add(logIdx);

      let log = nextLogs[logIdx];
      let nextItem = item;
      let logChanged = false;

      if (log.scheduleItemUuid !== item.scheduleItemUuid) {
        log = { ...log, scheduleItemUuid: item.scheduleItemUuid };
        logChanged = true;
      }
      if (nextItem.linkedLogUuid !== log.logUuid) {
        nextItem = { ...nextItem, linkedLogUuid: log.logUuid };
        dayChanged = true;
      }

      const logHasData = hasLoggedWorkoutData(log);
      let logStatus = normalizeLogStatus(log.status);
      let schedStatus = normalizeScheduleStatus(nextItem.status);

      if (logStatus === 'pending' && !logHasData && log.presetUuid !== nextItem.presetUuid) {
        const scheduledPreset = presets.find((p) => p.presetUuid === nextItem.presetUuid);
        if (scheduledPreset) {
          log = rebuildLogFromScheduledPreset(
            log,
            nextItem,
            scheduledPreset,
            defaultDistanceUnit,
            now
          );
          logStatus = normalizeLogStatus(log.status);
          logChanged = true;
        }
      }

      if (logHasData && logStatus === 'pending' && schedStatus === 'pending') {
        const ts = log.updatedAt || now;
        log = { ...log, status: 'in_progress', updatedAt: ts };
        nextItem = { ...nextItem, status: 'in_progress', completed: false, updatedAt: ts };
        logStatus = 'in_progress';
        schedStatus = 'in_progress';
        logChanged = true;
        dayChanged = true;
      }

      if (logStatus !== schedStatus) {
        const logTs = log.updatedAt || log.createdAt || '';
        const schedTs = nextItem.updatedAt || daySched.updatedAt || '';

        if (
          logHasData &&
          logStatus === 'in_progress' &&
          schedStatus === 'pending' &&
          schedTs <= logTs
        ) {
          nextItem = {
            ...nextItem,
            status: 'in_progress',
            completed: false,
            updatedAt: logTs || now,
          };
          dayChanged = true;
        } else if (schedTs > logTs) {
          log = { ...log, status: schedStatus, updatedAt: schedTs };
          logChanged = true;
        } else {
          nextItem = {
            ...nextItem,
            status: logStatus,
            completed: logStatus === 'completed',
            updatedAt: logTs || now,
          };
          dayChanged = true;
        }
      }

      if (logChanged) {
        nextLogs[logIdx] = log;
        modifiedLogUuids.add(log.logUuid);
      }
      return nextItem;
    });

    if (dayChanged) {
      nextSchedules[date] = {
        ...daySched,
        items: updatedItems,
        updatedAt: daySched.updatedAt || now,
      };
      modifiedScheduleDates.add(date);
    }
  }

  return {
    schedules: nextSchedules,
    logs: nextLogs,
    modifiedScheduleDates: Array.from(modifiedScheduleDates),
    modifiedLogUuids: Array.from(modifiedLogUuids),
    removedDuplicateLogUuids: deduped.removedDuplicateLogUuids,
  };
}
