import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSaltedDigest,
  findSavedAccount,
  loadSavedAccounts,
  removeSavedAccount,
  syncSavedAccountWorkspace,
  upsertSavedAccount,
  verifySaltedDigest,
  type SavedStudentAccount,
} from './rememberedAccounts.ts';
import type { StudentWorkspace } from '../types/study.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

const sampleWorkspace: StudentWorkspace = {
  student: {
    id: 'stu-1',
    name: 'Kartik Kumar',
    rollNumber: 'BT2026001',
    email: 'kartik@uni.edu',
    course: 'B.Tech',
    semesterCount: 8,
    currentSemester: 3,
    preferredStudyDuration: 45,
    preferredBreakDuration: 15,
    preferredPeriod: 'Evening',
    dailyTargetMinutes: 90,
    reminderLeadMinutes: 15,
    browserNotificationsEnabled: false,
    createdAt: '2026-12-08T10:00:00.000Z',
  },
  subjects: [],
  topics: [],
  exams: [],
  availability: [],
  sessions: [],
  resources: [],
  notifications: [],
};

test('saved student accounts can be stored, matched by email or roll number, synced, and removed', () => {
  const mem = createMemoryStorage();
  const account: SavedStudentAccount = {
    studentId: 'stu-1',
    name: 'Kartik Kumar',
    rollNumber: 'BT2026001',
    email: 'kartik@uni.edu',
    course: 'B.Tech',
    currentSemester: 3,
    deviceToken: 'tok-abc',
    lastSignedInAt: '2026-12-08T10:00:00.000Z',
    workspace: sampleWorkspace,
  };

  upsertSavedAccount(account, mem);
  assert.equal(loadSavedAccounts(mem).length, 1);

  assert.equal(findSavedAccount('KARTIK@UNI.EDU', mem)?.studentId, 'stu-1');
  assert.equal(findSavedAccount('bt2026001', mem)?.studentId, 'stu-1');

  const updatedWs: StudentWorkspace = {
    ...sampleWorkspace,
    student: { ...sampleWorkspace.student, currentSemester: 4 },
  };
  syncSavedAccountWorkspace(updatedWs, mem);
  assert.equal(loadSavedAccounts(mem)[0].currentSemester, 4);

  removeSavedAccount('stu-1', mem);
  assert.equal(loadSavedAccounts(mem).length, 0);
});

test('salted SHA-256 verifier accepts matching password and rejects wrong password', async () => {
  const digest = await createSaltedDigest('StudyPlan2026!');
  assert.ok(digest);
  assert.equal(
    await verifySaltedDigest('StudyPlan2026!', digest.salt, digest.hash),
    true
  );
  assert.equal(
    await verifySaltedDigest('WrongPass123', digest.salt, digest.hash),
    false
  );
});
