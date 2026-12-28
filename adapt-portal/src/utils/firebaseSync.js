import { getApps, initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';

const STORAGE_KEY = 'adapt_firebase_config';

export function normalizeProctorKey(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getEnvFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (!apiKey || !projectId) return null;
  return {
    apiKey,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket:
      import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: appId || '',
  };
}

export function getStoredFirebaseConfig() {
  const envCfg = getEnvFirebaseConfig();
  if (envCfg) return envCfg;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.apiKey && parsed.projectId) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function parseFirebaseConfigInput(input) {
  if (typeof input === 'object' && input !== null) return input;
  const text = String(input || '').trim();
  if (!text) throw new Error('Paste your Firebase config object or JSON.');

  try {
    return JSON.parse(text);
  } catch {
    // Support pasting raw JS object snippet from Firebase Console (unquoted keys / single quotes)
    const jsonLike = text
      .replace(/^(?:export\s+)?const\s+\w+\s*=\s*/i, '')
      .replace(/;\s*$/, '')
      .replace(/(['"])?([a-zA-Z0-9_]+)\1\s*:/g, '"$2":')
      .replace(/'([^']*)'/g, '"$1"')
      .replace(/,\s*([}\]])/g, '$1');
    const parsed = JSON.parse(jsonLike);
    if (!parsed.apiKey || !parsed.projectId) {
      throw new Error('Config must include at least "apiKey" and "projectId".');
    }
    return parsed;
  }
}

export function saveFirebaseConfig(input) {
  const cfg = parseFirebaseConfigInput(input);
  if (!cfg.apiKey || !cfg.projectId) {
    throw new Error('Firebase config needs at least apiKey and projectId.');
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  return cfg;
}

export function clearFirebaseConfig() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function getFirestoreInstance() {
  const cfg = getStoredFirebaseConfig();
  if (!cfg) return null;
  const appName = `adapt-${cfg.projectId}`;
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp(cfg, appName);
  return getFirestore(app);
}

function stripUndefined(obj) {
  return JSON.parse(
    JSON.stringify(obj, (_, val) => (val === undefined ? null : val))
  );
}

export async function pushDocumentToFirebase(docItem) {
  const firestore = getFirestoreInstance();
  if (!firestore || !docItem?.id) return false;

  // Keep Firestore document cleanly under 1 MiB limit even for multi-MB attachments
  const preview =
    typeof docItem.previewDataUrl === 'string' &&
    docItem.previewDataUrl.length < 700000
      ? docItem.previewDataUrl
      : null;

  const proctorName = docItem.assignedProctor || docItem.proctorName || '';
  const payload = stripUndefined({
    ...docItem,
    assignedProctor: proctorName,
    assignedProctorKey: normalizeProctorKey(proctorName),
    previewDataUrl: preview,
    hasLargeAttachment: Boolean(docItem.previewDataUrl && !preview),
    updatedAtMs: Date.now(),
  });

  await setDoc(doc(firestore, 'adapt_documents', docItem.id), payload, {
    merge: true,
  });
  return true;
}

export async function pushStudentToFirebase(studentItem) {
  const firestore = getFirestoreInstance();
  if (!firestore || !studentItem?.usn) return false;

  const proctorName = studentItem.proctorName || '';
  const payload = stripUndefined({
    ...studentItem,
    proctorName,
    proctorKey: normalizeProctorKey(proctorName),
    updatedAtMs: Date.now(),
  });

  await setDoc(doc(firestore, 'adapt_students', studentItem.usn), payload, {
    merge: true,
  });
  return true;
}

export function subscribeToFirebaseStudents({ user, onStudentsSync }) {
  const cfg = getStoredFirebaseConfig();
  if (!cfg || !user) return () => {};

  let firestore;
  try {
    firestore = getFirestoreInstance();
  } catch {
    return () => {};
  }
  if (!firestore) return () => {};

  const baseCol = collection(firestore, 'adapt_students');
  let q = baseCol;
  if (user.role === 'teacher' && user.proctorScoped) {
    q = query(
      baseCol,
      where(
        'proctorKey',
        '==',
        normalizeProctorKey(user.assignedProctorName || user.name)
      )
    );
  } else if (user.role === 'student') {
    q = query(baseCol, where('usn', '==', user.identifier));
  }

  return onSnapshot(
    q,
    (snapshot) => {
      const synced = snapshot.docs.map((d) => d.data());
      onStudentsSync?.(synced);
    },
    () => {
      // Ignore permission/offline errors gracefully
    }
  );
}

export function subscribeToFirebaseDocuments({
  user,
  onDocumentsSync,
  onStatusChange,
}) {
  const cfg = getStoredFirebaseConfig();
  if (!cfg) {
    onStatusChange?.('unconfigured', '');
    return () => {};
  }

  let firestore;
  try {
    firestore = getFirestoreInstance();
  } catch (err) {
    onStatusChange?.('error', err?.message || 'Firebase initialization failed');
    return () => {};
  }

  if (!firestore || !user) {
    onStatusChange?.('unconfigured', '');
    return () => {};
  }

  const baseCol = collection(firestore, 'adapt_documents');
  let q = baseCol;
  if (user.role === 'teacher' && user.proctorScoped) {
    q = query(
      baseCol,
      where(
        'assignedProctorKey',
        '==',
        normalizeProctorKey(user.assignedProctorName || user.name)
      )
    );
  } else if (user.role === 'student') {
    q = query(baseCol, where('studentUsn', '==', user.identifier));
  }

  onStatusChange?.('connecting', '');
  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      onStatusChange?.('connected', cfg.projectId);
      const syncedDocs = snapshot.docs.map((d) => d.data());
      const addedDocs = snapshot
        .docChanges()
        .filter((chg) => chg.type === 'added')
        .map((chg) => chg.doc.data());
      onDocumentsSync?.(syncedDocs, addedDocs);
    },
    (err) => {
      onStatusChange?.('error', err?.message || 'Firestore listener error');
    }
  );

  return unsubscribe;
}
