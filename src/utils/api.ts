import type {
  AvailabilityWindow,
  GeneratedSyllabusTopicDraft,
  ResourceCategory,
  StudentProfile,
  StudentWorkspace,
  StudySession,
  Subject,
  Topic,
  Exam,
} from '../types/study';
import {
  createSaltedDigest,
  findSavedAccount,
  getActiveRememberedStudentId,
  getActiveSessionToken,
  loadSavedAccounts,
  removeSavedAccount,
  setActiveRememberedStudentId,
  setActiveSessionToken,
  syncSavedAccountWorkspace,
  upsertSavedAccount,
  verifySaltedDigest,
  type SavedStudentAccount,
} from './rememberedAccounts';

interface AuthPayloadResponse {
  workspace: StudentWorkspace;
  sessionToken?: string;
  deviceToken?: string | null;
}

async function tryRecoverSessionFromSavedDevice(): Promise<string | null> {
  const activeId = getActiveRememberedStudentId();
  const savedAccounts = loadSavedAccounts();
  const account =
    (activeId
      ? savedAccounts.find((a) => a.studentId === activeId)
      : undefined) ?? savedAccounts[0];
  if (!account) return null;

  try {
    const recoveryRes = await fetch('/api/auth/quick-login', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        studentId: account.studentId,
        email: account.email,
        deviceToken: account.deviceToken,
        backupWorkspace: account.workspace,
      }),
    });
    if (!recoveryRes.ok) return null;
    const payload = (await recoveryRes.json()) as AuthPayloadResponse;
    if (payload.sessionToken) {
      setActiveSessionToken(payload.sessionToken);
    }
    if (payload.deviceToken && payload.workspace) {
      setActiveRememberedStudentId(payload.workspace.student.id);
      upsertSavedAccount({
        studentId: payload.workspace.student.id,
        name: payload.workspace.student.name,
        rollNumber: payload.workspace.student.rollNumber,
        email: payload.workspace.student.email,
        course: payload.workspace.student.course,
        currentSemester: payload.workspace.student.currentSemester,
        deviceToken: payload.deviceToken,
        lastSignedInAt: new Date().toISOString(),
        workspace: payload.workspace,
      });
    }
    return payload.sessionToken ?? null;
  } catch {
    return null;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  allowSessionRetry = true
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  const sessionToken = getActiveSessionToken();
  if (sessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (
    res.status === 401 &&
    allowSessionRetry &&
    url !== '/api/auth/login' &&
    url !== '/api/auth/quick-login' &&
    url !== '/api/auth/session' &&
    url !== '/api/auth/logout'
  ) {
    const recoveredToken = await tryRecoverSessionFromSavedDevice();
    if (recoveredToken) {
      const retryHeaders = new Headers(options.headers);
      retryHeaders.set('Authorization', `Bearer ${recoveredToken}`);
      return request<T>(url, { ...options, headers: retryHeaders }, false);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/quick-login') {
      setActiveSessionToken(null);
    }
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

async function persistAuthenticatedSession(
  authRes: AuthPayloadResponse,
  options: { rememberDevice: boolean; password?: string }
): Promise<StudentWorkspace> {
  const { workspace, sessionToken, deviceToken } = authRes;
  if (sessionToken) {
    setActiveSessionToken(sessionToken);
  }
  if (options.rememberDevice && deviceToken) {
    setActiveRememberedStudentId(workspace.student.id);
    const digest = options.password
      ? await createSaltedDigest(options.password)
      : null;
    upsertSavedAccount({
      studentId: workspace.student.id,
      name: workspace.student.name,
      rollNumber: workspace.student.rollNumber,
      email: workspace.student.email,
      course: workspace.student.course,
      currentSemester: workspace.student.currentSemester,
      deviceToken,
      verifierSalt: digest?.salt,
      verifierHash: digest?.hash,
      lastSignedInAt: new Date().toISOString(),
      workspace,
    });
  } else {
    setActiveRememberedStudentId(null);
  }
  return workspace;
}

export const api = {
  getSession(): Promise<{
    authenticated: boolean;
    workspace: StudentWorkspace | null;
  }> {
    return request('/api/auth/session');
  },

  getWorkspace(): Promise<StudentWorkspace> {
    return request('/api/workspace');
  },

  checkUnique(payload: {
    email?: string;
    rollNumber?: string;
  }): Promise<{ emailTaken: boolean; rollTaken: boolean }> {
    return request('/api/auth/check-unique', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async register(
    payload: Record<string, unknown>,
    rememberDevice = true
  ): Promise<StudentWorkspace> {
    const res = await request<AuthPayloadResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ ...payload, rememberDevice }),
    });
    return persistAuthenticatedSession(res, {
      rememberDevice,
      password: typeof payload.password === 'string' ? payload.password : undefined,
    });
  },

  async login(
    emailOrRoll: string,
    password: string,
    rememberDevice = true
  ): Promise<StudentWorkspace> {
    const saved = findSavedAccount(emailOrRoll);
    const verifiedLocally = saved
      ? await verifySaltedDigest(password, saved.verifierSalt, saved.verifierHash)
      : false;

    const res = await request<AuthPayloadResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: emailOrRoll,
        password,
        rememberDevice,
        backupWorkspace: saved?.workspace,
        verifiedLocally,
      }),
    });
    return persistAuthenticatedSession(res, { rememberDevice, password });
  },

  async quickLogin(savedAccount: SavedStudentAccount): Promise<StudentWorkspace> {
    const res = await request<AuthPayloadResponse>('/api/auth/quick-login', {
      method: 'POST',
      body: JSON.stringify({
        studentId: savedAccount.studentId,
        email: savedAccount.email,
        deviceToken: savedAccount.deviceToken,
        backupWorkspace: savedAccount.workspace,
      }),
    });
    return persistAuthenticatedSession(res, { rememberDevice: true });
  },

  async forgetSavedAccount(account: SavedStudentAccount): Promise<SavedStudentAccount[]> {
    try {
      await request('/api/auth/forget-device', {
        method: 'POST',
        body: JSON.stringify({ deviceToken: account.deviceToken }),
      });
    } catch {
      // Remove locally even if offline or server reset
    }
    return removeSavedAccount(account.studentId);
  },

  async logout(): Promise<{ ok: boolean }> {
    try {
      return await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setActiveSessionToken(null);
      setActiveRememberedStudentId(null);
    }
  },

  async updateProfile(patch: Partial<StudentProfile>): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async createSubject(
    payload: Omit<Subject, 'id' | 'ownerId'> & {
      topics?: Array<
        Partial<Topic> & {
          name: string;
        }
      >;
      syllabusMeta?: {
        method: 'ai_generated' | 'pdf_upload';
        fileName?: string | null;
        fileSize?: number | null;
        rawSummary?: string;
      };
    }
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async bulkAddSubjectTopics(
    subjectId: string,
    payload: {
      topics: Array<Partial<Topic> & { name: string }>;
      syllabusMeta?: {
        method: 'ai_generated' | 'pdf_upload';
        fileName?: string | null;
        fileSize?: number | null;
        rawSummary?: string;
      };
    }
  ): Promise<{
    workspace: StudentWorkspace;
    addedCount: number;
    skippedDuplicates: number;
  }> {
    const res = await request<{
      workspace: StudentWorkspace;
      addedCount: number;
      skippedDuplicates: number;
    }>(`/api/subjects/${encodeURIComponent(subjectId)}/topics/bulk`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(res.workspace);
    return res;
  },

  async updateSubject(
    id: string,
    patch: Partial<Subject>
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/subjects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async deleteSubject(id: string): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/subjects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async createTopic(
    payload: Omit<Topic, 'id' | 'ownerId' | 'lastStudiedAt'>
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/topics', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async updateTopic(id: string, patch: Partial<Topic>): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/topics/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async deleteTopic(id: string): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/topics/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async createExam(payload: Omit<Exam, 'id' | 'ownerId'>): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/exams', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async updateExam(id: string, patch: Partial<Exam>): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/exams/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async deleteExam(id: string): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/exams/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async saveAvailability(
    windows: Omit<AvailabilityWindow, 'id' | 'ownerId'>[]
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/availability', {
      method: 'PUT',
      body: JSON.stringify({ windows }),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async regeneratePlan(): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/sessions/regenerate', {
      method: 'POST',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async createSession(
    payload: Partial<StudySession> & { markTopicCompleted?: boolean }
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async updateSession(
    id: string,
    patch: Partial<StudySession> & { markTopicCompleted?: boolean }
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async deleteSession(id: string): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async saveResource(payload: {
    subjectId: string;
    topicId: string | null;
    title: string;
    channel: string;
    url: string;
    thumbnailUrl?: string | null;
    duration?: string | null;
    category: ResourceCategory;
    isSearchBased: boolean;
  }): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/resources', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async deleteResource(id: string): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(`/api/resources/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async markNotificationRead(
    id: string,
    readStatus: boolean
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>(
      `/api/notifications/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ readStatus }),
      }
    );
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async markAllNotificationsRead(): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/notifications/mark-all-read', {
      method: 'POST',
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  async syncNotifications(
    items: {
      type: string;
      title: string;
      message: string;
      scheduledTime: string;
    }[]
  ): Promise<StudentWorkspace> {
    const ws = await request<StudentWorkspace>('/api/notifications/sync', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    syncSavedAccountWorkspace(ws);
    return ws;
  },

  searchYouTube(params: {
    subject: string;
    topic: string;
    category: ResourceCategory;
  }): Promise<{
    searchUrl: string;
    query: string;
  }> {
    const qs = new URLSearchParams({
      subject: params.subject,
      topic: params.topic,
      category: params.category,
    });
    return request(`/api/youtube/search?${qs.toString()}`);
  },

  generateSyllabus(payload: {
    subjectName: string;
    course?: string;
    currentSemester?: number;
  }): Promise<{
    subjectName: string;
    suggestedSubjectCode: string;
    summary: string;
    topics: Array<Omit<GeneratedSyllabusTopicDraft, 'tempId' | 'selected'>>;
  }> {
    return request('/api/ai/generate-syllabus', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  parseSyllabusPdf(payload: {
    fileName: string;
    fileSize: number;
    mimeType: string;
    base64Data: string;
    subjectNameHint?: string;
  }): Promise<{
    detectedSubjectName: string;
    detectedSubjectCode: string;
    summary: string;
    topics: Array<Omit<GeneratedSyllabusTopicDraft, 'tempId' | 'selected'>>;
  }> {
    return request('/api/ai/parse-syllabus-pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  askAssistant(
    question: string
  ): Promise<{ configured: boolean; answer?: string; error?: string }> {
    return request('/api/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },
};
