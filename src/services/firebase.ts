import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  Auth,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  enableIndexedDbPersistence,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  Firestore,
  writeBatch,
  Unsubscribe,
  DocumentData,
} from 'firebase/firestore';
import {
  ContextBlock,
  DailySchedule,
  GlobalExercise,
  UserMeta,
  WorkoutLog,
  WorkoutPreset,
  WorkoutProgram,
} from '../types/workout';
import { STORAGE_KEYS } from '../utils/storageKeys';

export interface FirebaseConfigInput {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export type WtCollectionName =
  | 'wt_meta'
  | 'wt_exercises'
  | 'wt_presets'
  | 'wt_programs'
  | 'wt_schedule'
  | 'wt_logs'
  | 'wt_context';

const RUNTIME_CONFIG_KEY = STORAGE_KEYS.FIREBASE_CONFIG_OVERRIDE;

/**
 * Recursively strips `undefined` values and converts non-finite numbers (`NaN`, `Infinity`)
 * so Firestore `setDoc` / `writeBatch` never fails due to unsupported field values.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as unknown as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

export function getEffectiveFirebaseConfig(): FirebaseConfigInput | null {
  try {
    const rawOverride = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (rawOverride) {
      const parsed = JSON.parse(rawOverride);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return parsed;
      }
    }
  } catch {
    // ignore malformed JSON
  }

  const env = import.meta.env;
  if (
    env.VITE_FIREBASE_API_KEY &&
    env.VITE_FIREBASE_API_KEY !== 'your_api_key_here' &&
    env.VITE_FIREBASE_PROJECT_ID &&
    env.VITE_FIREBASE_PROJECT_ID !== 'your-project-id'
  ) {
    return {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${env.VITE_FIREBASE_PROJECT_ID}.appspot.com`,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: env.VITE_FIREBASE_APP_ID || '',
    };
  }

  return null;
}

export function saveRuntimeFirebaseConfig(configJson: string): boolean {
  try {
    const cleaned = configJson
      .replace(/const\s+firebaseConfig\s*=\s*/g, '')
      .replace(/;\s*$/g, '')
      .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
      .replace(/'/g, '"');
    const parsed = JSON.parse(cleaned);
    if (!parsed.apiKey || !parsed.projectId) return false;
    localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(parsed));
    return true;
  } catch {
    return false;
  }
}

export function clearRuntimeFirebaseConfig(): void {
  localStorage.removeItem(RUNTIME_CONFIG_KEY);
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let persistenceAttempted = false;

export function initFirebaseServices(): {
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
  isConfigured: boolean;
} {
  const cfg = getEffectiveFirebaseConfig();
  if (!cfg) {
    return { app: null, auth: null, db: null, isConfigured: false };
  }

  try {
    if (!appInstance) {
      const existing = getApps();
      appInstance = existing.length > 0 ? existing[0] : initializeApp(cfg);
      authInstance = getAuth(appInstance);
      dbInstance = getFirestore(appInstance);

      if (!persistenceAttempted && dbInstance) {
        persistenceAttempted = true;
        enableIndexedDbPersistence(dbInstance).catch((err) => {
          console.warn('Firestore IndexedDB persistence notice:', err?.code || err);
        });
      }
    }
    return {
      app: appInstance,
      auth: authInstance,
      db: dbInstance,
      isConfigured: true,
    };
  } catch (err) {
    console.error('Failed to initialize Firebase:', err);
    return { app: null, auth: null, db: null, isConfigured: false };
  }
}

export const ALLOWED_EMAIL: string =
  import.meta.env.VITE_ALLOWED_EMAIL || 'jamiegoldsworthy@gmail.com';
export const ACCESS_DENIED_MESSAGE =
  "Access denied: this app is restricted to the owner's account.";

export function isAllowedUserEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === ALLOWED_EMAIL.trim().toLowerCase();
}

export async function signInWithGoogle(): Promise<User | null> {
  const { auth } = initFirebaseServices();
  if (!auth) throw new Error('Firebase is not configured yet. Add your Firebase config in Settings.');
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/tasks');
  const result = await signInWithPopup(auth, provider);
  if (!isAllowedUserEmail(result.user?.email)) {
    await fbSignOut(auth);
    try {
      sessionStorage.removeItem('ironpulse_google_tasks_token');
      sessionStorage.removeItem('ironpulse_google_tasks_token_exp');
    } catch {
      // ignore
    }
    throw new Error(ACCESS_DENIED_MESSAGE);
  }
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    const expiresAt = Date.now() + 3500 * 1000;
    try {
      sessionStorage.setItem('ironpulse_google_tasks_token', credential.accessToken);
      sessionStorage.setItem('ironpulse_google_tasks_token_exp', String(expiresAt));
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('ironpulse:google-token-acquired', {
          detail: { token: credential.accessToken, ttlSeconds: 3500 },
        })
      );
    }
  }
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  const { auth } = initFirebaseServices();
  if (auth) {
    await fbSignOut(auth);
  }
}

export function subscribeToAuthChanges(
  callback: (user: User | null) => void,
  onUnauthorized?: (message: string) => void
): () => void {
  const { auth } = initFirebaseServices();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, async (user) => {
    if (user && !isAllowedUserEmail(user.email)) {
      await fbSignOut(auth);
      try {
        sessionStorage.removeItem('ironpulse_google_tasks_token');
        sessionStorage.removeItem('ironpulse_google_tasks_token_exp');
      } catch {
        // ignore
      }
      callback(null);
      onUnauthorized?.(ACCESS_DENIED_MESSAGE);
      return;
    }
    callback(user);
  });
}

export async function upsertFirestoreDoc<T extends Record<string, any>>(
  collectionName: WtCollectionName,
  docId: string,
  data: T,
  explicitUid?: string
): Promise<void> {
  const { db, auth } = initFirebaseServices();
  if (!db) {
    throw new Error('Firestore is not initialized.');
  }
  const uid = auth?.currentUser?.uid || explicitUid;
  if (!uid) {
    throw new Error(`Cannot write to ${collectionName}/${docId}: user is not signed in.`);
  }
  const nowIso = new Date().toISOString();
  const cleanData = sanitizeForFirestore({
    ...data,
    uid,
    updatedAt: collectionName === 'wt_logs' ? nowIso : (data.updatedAt || nowIso),
  });
  try {
    const docRef = doc(db, collectionName, docId);
    if (collectionName === 'wt_logs') {
      await setDoc(docRef, cleanData);
    } else {
      await setDoc(docRef, cleanData, { merge: true });
    }
  } catch (err) {
    console.error(`[Firestore] Failed to write ${collectionName}/${docId}:`, err, cleanData);
    throw err;
  }
}

export async function removeFirestoreDoc(
  collectionName: WtCollectionName,
  docId: string
): Promise<void> {
  const { db, auth } = initFirebaseServices();
  if (!db) {
    throw new Error('Firestore is not initialized.');
  }
  if (!auth?.currentUser) {
    throw new Error(`Cannot delete ${collectionName}/${docId}: user is not signed in.`);
  }
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (err) {
    console.error(`[Firestore] Failed to delete ${collectionName}/${docId}:`, err);
    throw err;
  }
}

export async function pullAllUserCollections(uid: string) {
  const { db } = initFirebaseServices();
  if (!db) return null;

  const fetchCol = async <T>(name: WtCollectionName): Promise<T[]> => {
    try {
      const q = query(collection(db, name), where('uid', '==', uid));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      console.error(`[Firestore] Failed to pull ${name} for uid=${uid}:`, err);
      throw err;
    }
  };

  const [exercises, presets, programs, schedules, logs, contextBlocks, metas] = await Promise.all([
    fetchCol<any>('wt_exercises'),
    fetchCol<any>('wt_presets'),
    fetchCol<any>('wt_programs'),
    fetchCol<any>('wt_schedule'),
    fetchCol<any>('wt_logs'),
    fetchCol<any>('wt_context'),
    fetchCol<any>('wt_meta'),
  ]);

  return {
    exercises,
    presets,
    programs,
    schedules,
    logs,
    contextBlocks,
    meta: metas[0] || null,
  };
}

export interface RealtimeSyncCallbacks {
  onExercises: (items: GlobalExercise[]) => void;
  onPresets: (items: WorkoutPreset[]) => void;
  onPrograms: (items: WorkoutProgram[]) => void;
  onSchedules: (items: DailySchedule[]) => void;
  onLogs: (items: WorkoutLog[]) => void;
  onContextBlocks?: (items: ContextBlock[]) => void;
  onMeta: (meta: UserMeta | null) => void;
  onError: (collectionName: WtCollectionName, error: Error) => void;
}

/**
 * Attaches real-time Firestore `onSnapshot` listeners filtered solely by `where('uid', '==', uid)`
 * (sorting is done client-side so no composite indexes are required).
 */
export function subscribeToUserCollections(
  uid: string,
  callbacks: RealtimeSyncCallbacks
): () => void {
  const { db } = initFirebaseServices();
  if (!db || !uid) return () => {};

  const unsubscribers: Unsubscribe[] = [];

  const watchCollection = <T,>(
    name: Exclude<WtCollectionName, 'wt_meta'>,
    onData: (docs: T[]) => void
  ) => {
    const q = query(collection(db, name), where('uid', '==', uid));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => d.data() as T);
        onData(docs);
      },
      (err) => {
        console.error(`[Firestore] Real-time listener error on ${name}:`, err);
        callbacks.onError(name, err);
      }
    );
    unsubscribers.push(unsub);
  };

  watchCollection<GlobalExercise>('wt_exercises', callbacks.onExercises);
  watchCollection<WorkoutPreset>('wt_presets', callbacks.onPresets);
  watchCollection<WorkoutProgram>('wt_programs', callbacks.onPrograms);
  watchCollection<DailySchedule>('wt_schedule', callbacks.onSchedules);
  watchCollection<WorkoutLog>('wt_logs', callbacks.onLogs);
  if (callbacks.onContextBlocks) {
    watchCollection<ContextBlock>('wt_context', callbacks.onContextBlocks);
  }

  const metaUnsub = onSnapshot(
    doc(db, 'wt_meta', uid),
    (snap) => {
      callbacks.onMeta(snap.exists() ? (snap.data() as UserMeta) : null);
    },
    (err) => {
      console.error('[Firestore] Real-time listener error on wt_meta:', err);
      callbacks.onError('wt_meta', err);
    }
  );
  unsubscribers.push(metaUnsub);

  return () => {
    unsubscribers.forEach((u) => u());
  };
}

export async function pushAllLocalDataToFirestore(
  uid: string,
  payload: {
    exercises: GlobalExercise[];
    presets: WorkoutPreset[];
    programs: WorkoutProgram[];
    schedules: Record<string, DailySchedule>;
    logs: WorkoutLog[];
    contextBlocks?: ContextBlock[];
    meta: UserMeta;
  }
): Promise<void> {
  const { db } = initFirebaseServices();
  if (!db) throw new Error('Firestore is not initialized.');

  try {
    const nowIso = new Date().toISOString();
    const operations: Array<{ col: WtCollectionName; id: string; data: DocumentData }> = [];

    if (payload.meta) {
      operations.push({
        col: 'wt_meta',
        id: uid,
        data: sanitizeForFirestore({
          ...payload.meta,
          uid,
          updatedAt: payload.meta.updatedAt || nowIso,
        }),
      });
    }
    for (const ex of payload.exercises) {
      operations.push({
        col: 'wt_exercises',
        id: ex.exerciseUuid,
        data: sanitizeForFirestore({
          ...ex,
          uid,
          updatedAt: ex.updatedAt || nowIso,
        }),
      });
    }
    for (const pre of payload.presets) {
      operations.push({
        col: 'wt_presets',
        id: pre.presetUuid,
        data: sanitizeForFirestore({
          ...pre,
          uid,
          updatedAt: pre.updatedAt || nowIso,
        }),
      });
    }
    for (const prog of payload.programs) {
      operations.push({
        col: 'wt_programs',
        id: prog.programUuid,
        data: sanitizeForFirestore({
          ...prog,
          uid,
          updatedAt: prog.updatedAt || nowIso,
        }),
      });
    }
    for (const [dateKey, sch] of Object.entries(payload.schedules)) {
      const docId = `${uid}_${dateKey}`;
      const stampedItems = Array.isArray(sch?.items)
        ? sch.items.map((it) => ({ ...it, uid }))
        : [];
      operations.push({
        col: 'wt_schedule',
        id: docId,
        data: sanitizeForFirestore({
          ...sch,
          scheduleId: docId,
          uid,
          items: stampedItems,
          updatedAt: sch?.updatedAt || nowIso,
        }),
      });
    }
    for (const log of payload.logs) {
      operations.push({
        col: 'wt_logs',
        id: log.logUuid,
        data: sanitizeForFirestore({
          ...log,
          uid,
          updatedAt: log.updatedAt || nowIso,
        }),
      });
    }
    for (const block of payload.contextBlocks || []) {
      operations.push({
        col: 'wt_context',
        id: block.id,
        data: sanitizeForFirestore({
          ...block,
          uid,
          updatedAt: block.updatedAt || block.createdAt || nowIso,
        }),
      });
    }

    // Firestore writeBatch has a 500-operation limit per batch
    const CHUNK_SIZE = 450;
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = operations.slice(i, i + CHUNK_SIZE);
      for (const op of chunk) {
        batch.set(doc(db, op.col, op.id), op.data, { merge: true });
      }
      await batch.commit();
    }
  } catch (err) {
    console.error('[Firestore] Batch push failed:', err);
    throw err;
  }
}
