/**
 * Centralized registry of all `localStorage` and `sessionStorage` keys used
 * across IronPulse, plus a one-time startup migration helper for legacy keys.
 */
export const STORAGE_KEYS = {
  // Zustand persisted store
  WORKOUT_STORE: 'ironpulse-workout-tracker-storage-v1',

  // UI & session state
  ACTIVE_TAB: 'ironpulse_active_tab',
  LAST_LOG_INTERACTION_AT: 'ironpulse_last_log_interaction_at',
  SAFETY_SNAPSHOT: 'wt_safety_snapshot',
  PROGRAM_AUTOFILL_DATES: 'ironpulse_program_autofill_dates',
  SAVED_LIBRARY_FILTERS: 'wt_saved_library_filters',

  // Firebase runtime override
  FIREBASE_CONFIG_OVERRIDE: 'wt_firebase_config_override',

  // Google Tasks OAuth & offline mutation queue
  GOOGLE_CLIENT_ID: 'wt_google_client_id',
  GOOGLE_TASKS_PENDING_OPS: 'wt_gtasks_pending_ops',
  GOOGLE_TASKS_TOKEN: 'ironpulse_google_tasks_token',
  GOOGLE_TASKS_TOKEN_EXP: 'ironpulse_google_tasks_token_exp',

  // Legacy key (migrated once on startup, then removed)
  LEGACY_GOOGLE_TASKS_PENDING_OPS: 'ironpulse_google_tasks_pending_ops',
} as const;

let hasRunStorageMigration = false;

/**
 * Runs once at startup to migrate any legacy localStorage keys into their
 * canonical `STORAGE_KEYS` counterparts without re-checking on every read.
 */
export function migrateLegacyStorageKeysOnce(): void {
  if (hasRunStorageMigration || typeof window === 'undefined') return;
  hasRunStorageMigration = true;

  try {
    const legacyOpsRaw = window.localStorage.getItem(
      STORAGE_KEYS.LEGACY_GOOGLE_TASKS_PENDING_OPS
    );
    if (!legacyOpsRaw) return;

    const currentOpsRaw = window.localStorage.getItem(
      STORAGE_KEYS.GOOGLE_TASKS_PENDING_OPS
    );

    if (!currentOpsRaw) {
      window.localStorage.setItem(STORAGE_KEYS.GOOGLE_TASKS_PENDING_OPS, legacyOpsRaw);
    } else {
      try {
        const legacyParsed = JSON.parse(legacyOpsRaw);
        const currentParsed = JSON.parse(currentOpsRaw);
        const merged: Record<string, unknown> = {
          ...(legacyParsed && typeof legacyParsed === 'object' && !Array.isArray(legacyParsed)
            ? (legacyParsed as Record<string, unknown>)
            : {}),
          ...(currentParsed && typeof currentParsed === 'object' && !Array.isArray(currentParsed)
            ? (currentParsed as Record<string, unknown>)
            : {}),
        };
        if (Object.keys(merged).length > 0) {
          window.localStorage.setItem(
            STORAGE_KEYS.GOOGLE_TASKS_PENDING_OPS,
            JSON.stringify(merged)
          );
        }
      } catch {
        // Keep current key intact if legacy payload is malformed
      }
    }

    window.localStorage.removeItem(STORAGE_KEYS.LEGACY_GOOGLE_TASKS_PENDING_OPS);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
