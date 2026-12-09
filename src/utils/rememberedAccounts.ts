import type { CourseType, StudentWorkspace } from '../types/study.ts';

const SAVED_ACCOUNTS_KEY = 'study_planner_saved_accounts_v1';
const ACTIVE_SESSION_TOKEN_KEY = 'study_planner_session_token_v1';
const ACTIVE_STUDENT_ID_KEY = 'study_planner_active_student_id_v1';

export interface SavedStudentAccount {
  studentId: string;
  name: string;
  rollNumber: string;
  email: string;
  course: CourseType;
  currentSemester: number;
  deviceToken: string;
  verifierSalt?: string;
  verifierHash?: string;
  lastSignedInAt: string;
  workspace: StudentWorkspace;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getActiveSessionToken(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  return storage.getItem(ACTIVE_SESSION_TOKEN_KEY);
}

export function setActiveSessionToken(token: string | null): void {
  const storage = getSafeStorage();
  if (!storage) return;
  if (token) {
    storage.setItem(ACTIVE_SESSION_TOKEN_KEY, token);
  } else {
    storage.removeItem(ACTIVE_SESSION_TOKEN_KEY);
  }
}

export function getActiveRememberedStudentId(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  return storage.getItem(ACTIVE_STUDENT_ID_KEY);
}

export function setActiveRememberedStudentId(studentId: string | null): void {
  const storage = getSafeStorage();
  if (!storage) return;
  if (studentId) {
    storage.setItem(ACTIVE_STUDENT_ID_KEY, studentId);
  } else {
    storage.removeItem(ACTIVE_STUDENT_ID_KEY);
  }
}

export function loadSavedAccounts(storageOverride?: Storage | null): SavedStudentAccount[] {
  const storage = storageOverride ?? getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedStudentAccount =>
          Boolean(
            item &&
              typeof item.studentId === 'string' &&
              typeof item.email === 'string' &&
              typeof item.deviceToken === 'string' &&
              item.workspace?.student
          )
      )
      .sort((a, b) => b.lastSignedInAt.localeCompare(a.lastSignedInAt));
  } catch {
    return [];
  }
}

function saveAccountsList(
  accounts: SavedStudentAccount[],
  storageOverride?: Storage | null
): void {
  const storage = storageOverride ?? getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 6)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function upsertSavedAccount(
  entry: SavedStudentAccount,
  storageOverride?: Storage | null
): SavedStudentAccount[] {
  const existing = loadSavedAccounts(storageOverride);
  const previous = existing.find(
    (a) =>
      a.studentId === entry.studentId ||
      a.email.toLowerCase() === entry.email.toLowerCase()
  );

  const merged: SavedStudentAccount = {
    ...entry,
    verifierSalt: entry.verifierSalt ?? previous?.verifierSalt,
    verifierHash: entry.verifierHash ?? previous?.verifierHash,
  };

  const filtered = existing.filter(
    (a) =>
      a.studentId !== merged.studentId &&
      a.email.toLowerCase() !== merged.email.toLowerCase()
  );
  const next = [merged, ...filtered];
  saveAccountsList(next, storageOverride);
  return next;
}

export function findSavedAccount(
  identifier: string,
  storageOverride?: Storage | null
): SavedStudentAccount | null {
  const norm = identifier.trim().toLowerCase();
  if (!norm) return null;
  const accounts = loadSavedAccounts(storageOverride);
  return (
    accounts.find(
      (a) =>
        a.email.toLowerCase() === norm || a.rollNumber.toLowerCase() === norm
    ) ?? null
  );
}

export function syncSavedAccountWorkspace(
  workspace: StudentWorkspace,
  storageOverride?: Storage | null
): void {
  const accounts = loadSavedAccounts(storageOverride);
  const idx = accounts.findIndex(
    (a) =>
      a.studentId === workspace.student.id ||
      a.email.toLowerCase() === workspace.student.email.toLowerCase()
  );
  if (idx === -1) return;

  const updated: SavedStudentAccount = {
    ...accounts[idx],
    studentId: workspace.student.id,
    name: workspace.student.name,
    rollNumber: workspace.student.rollNumber,
    email: workspace.student.email,
    course: workspace.student.course,
    currentSemester: workspace.student.currentSemester,
    workspace,
  };
  const next = [...accounts];
  next[idx] = updated;
  saveAccountsList(next, storageOverride);
}

export function removeSavedAccount(
  studentId: string,
  storageOverride?: Storage | null
): SavedStudentAccount[] {
  const accounts = loadSavedAccounts(storageOverride);
  const next = accounts.filter((a) => a.studentId !== studentId);
  saveAccountsList(next, storageOverride);
  if (getActiveRememberedStudentId() === studentId) {
    setActiveRememberedStudentId(null);
  }
  return next;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createSaltedDigest(
  password: string
): Promise<{ salt: string; hash: string } | null> {
  try {
    if (typeof globalThis.crypto?.subtle === 'undefined') return null;
    const saltBytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(saltBytes);
    const salt = bytesToHex(saltBytes);
    const encoded = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return {
      salt,
      hash: bytesToHex(new Uint8Array(digest)),
    };
  } catch {
    return null;
  }
}

export async function verifySaltedDigest(
  password: string,
  salt: string | undefined,
  expectedHash: string | undefined
): Promise<boolean> {
  if (!salt || !expectedHash) return false;
  try {
    if (typeof globalThis.crypto?.subtle === 'undefined') return false;
    const encoded = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const actualHash = bytesToHex(new Uint8Array(digest));
    if (actualHash.length !== expectedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < actualHash.length; i++) {
      diff |= actualHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}
