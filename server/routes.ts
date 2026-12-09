import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import { db } from './db.ts';
import {
  clearSessionCookie,
  createAuthSession,
  createDeviceToken,
  deleteAuthSession,
  deleteDeviceToken,
  extractBearerToken,
  hashPassword,
  parseCookies,
  requireAuth,
  resolveSessionStudentId,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyCsrfAndOrigin,
  verifyDeviceToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  buildYouTubeSearchQuery,
  buildYouTubeSearchUrl,
  getCourseSemesterConfig,
  isValidISODate,
  validateSignupStep1,
} from '../src/utils/academic.ts';
import {
  advanceTopicStatusOnSessionComplete,
  computeSyllabusProgress,
  generateDailyRecommendations,
  generateWeaknessReport,
  generateWeeklyTimetable,
} from '../src/utils/planner.ts';
import type {
  AppNotification,
  AvailabilityWindow,
  CourseType,
  Exam,
  ResourceCategory,
  SavedResource,
  StudentProfile,
  StudentWorkspace,
  StudySession,
  Subject,
  SyllabusUploadRecord,
  Topic,
} from '../src/types/study.ts';

export const apiRouter = express.Router();

apiRouter.use(express.json({ limit: '15mb' }));
apiRouter.use(verifyCsrfAndOrigin);

const ALLOWED_TOPIC_STATUSES = [
  'Not Started',
  'In Progress',
  'Completed',
  'Needs Revision',
  'Pending',
  'Mastered',
];

const ALLOWED_TOPIC_DIFFICULTIES = [
  'Very Easy',
  'Easy',
  'Moderate',
  'Difficult',
  'Very Difficult',
];

function safeParseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function loadStudentWorkspace(studentId: string): StudentWorkspace | null {
  const row = db
    .prepare(`SELECT * FROM students WHERE id = ?`)
    .get(studentId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const student: StudentProfile = {
    id: String(row.id),
    name: String(row.name),
    rollNumber: String(row.roll_number),
    email: String(row.email),
    course: row.course as CourseType,
    semesterCount: Number(row.semester_count),
    currentSemester: Number(row.current_semester),
    preferredStudyDuration: Number(row.preferred_study_duration),
    preferredBreakDuration: Number(row.preferred_break_duration),
    preferredPeriod: row.preferred_period as StudentProfile['preferredPeriod'],
    dailyTargetMinutes: Number(row.daily_target_minutes),
    reminderLeadMinutes: Number(row.reminder_lead_minutes),
    browserNotificationsEnabled: Boolean(row.browser_notifications_enabled),
    createdAt: String(row.created_at),
  };

  const subjectRows = db
    .prepare(`SELECT * FROM subjects WHERE owner_id = ? ORDER BY name ASC`)
    .all(studentId) as Record<string, unknown>[];
  const subjects: Subject[] = subjectRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    subjectCode: String(r.subject_code ?? ''),
    difficulty: r.difficulty as Subject['difficulty'],
    credits: r.credits !== null && r.credits !== undefined ? Number(r.credits) : null,
    confidenceLevel: r.confidence_level as Subject['confidenceLevel'],
    examDate: r.exam_date ? String(r.exam_date) : null,
    notes: String(r.notes ?? ''),
    isSample: Boolean(r.is_sample),
  }));

  const topicRows = db
    .prepare(`SELECT * FROM topics WHERE owner_id = ?`)
    .all(studentId) as Record<string, unknown>[];
  const topics: Topic[] = topicRows.map((r) => ({
    id: String(r.id),
    subjectId: String(r.subject_id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    difficulty: r.difficulty as Topic['difficulty'],
    completionStatus: r.completion_status as Topic['completionStatus'],
    difficultyReason: String(r.difficulty_reason ?? ''),
    studentNotes: String(r.student_notes ?? ''),
    lastStudiedAt: r.last_studied_at ? String(r.last_studied_at) : null,
    unitTitle: r.unit_title ? String(r.unit_title) : '',
    chapterTitle: r.chapter_title ? String(r.chapter_title) : '',
    subtopics: safeParseStringArray(r.subtopics_json),
    prerequisites: r.prerequisites ? String(r.prerequisites) : '',
    estimatedMinutes:
      r.estimated_minutes !== null && r.estimated_minutes !== undefined
        ? Number(r.estimated_minutes)
        : 45,
    needsPractice: Boolean(r.needs_practice),
    source: (r.source as Topic['source']) ?? 'manual',
  }));

  const examRows = db
    .prepare(`SELECT * FROM exams WHERE owner_id = ? ORDER BY exam_date ASC`)
    .all(studentId) as Record<string, unknown>[];
  const exams: Exam[] = examRows.map((r) => ({
    id: String(r.id),
    subjectId: String(r.subject_id),
    ownerId: String(r.owner_id),
    examName: String(r.exam_name),
    examDate: String(r.exam_date),
    examType: r.exam_type as Exam['examType'],
    prepStatus: r.prep_status as Exam['prepStatus'],
  }));

  const availRows = db
    .prepare(`SELECT * FROM availability WHERE owner_id = ?`)
    .all(studentId) as Record<string, unknown>[];
  const availability: AvailabilityWindow[] = availRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    weekday: r.weekday as AvailabilityWindow['weekday'],
    startTime: String(r.start_time),
    endTime: String(r.end_time),
    preferredPeriod: r.preferred_period as AvailabilityWindow['preferredPeriod'],
  }));

  const sessionRows = db
    .prepare(
      `SELECT * FROM study_sessions WHERE owner_id = ? ORDER BY scheduled_date ASC, start_time ASC`
    )
    .all(studentId) as Record<string, unknown>[];
  const sessions: StudySession[] = sessionRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    subjectId: String(r.subject_id),
    topicId: r.topic_id ? String(r.topic_id) : null,
    subjectName: String(r.subject_name),
    topicName: String(r.topic_name),
    weekday: r.weekday as StudySession['weekday'],
    scheduledDate: String(r.scheduled_date),
    startTime: String(r.start_time),
    endTime: String(r.end_time),
    durationMinutes: Number(r.duration_minutes),
    isBreak: Boolean(r.is_break),
    priorityScore: Number(r.priority_score),
    priorityLabel: r.priority_label as StudySession['priorityLabel'],
    reason: String(r.reason ?? ''),
    studyObjective: r.study_objective ? String(r.study_objective) : '',
    isAiRecommended: Boolean(r.is_ai_recommended),
    status: r.status as StudySession['status'],
    completedAt: r.completed_at ? String(r.completed_at) : null,
    actualDurationMinutes:
      r.actual_duration_minutes !== null && r.actual_duration_minutes !== undefined
        ? Number(r.actual_duration_minutes)
        : null,
    feedback: String(r.feedback ?? ''),
  }));

  const resourceRows = db
    .prepare(
      `SELECT * FROM saved_resources WHERE owner_id = ? ORDER BY created_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];
  const resources: SavedResource[] = resourceRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    subjectId: String(r.subject_id),
    topicId: r.topic_id ? String(r.topic_id) : null,
    title: String(r.title),
    channel: String(r.channel),
    url: String(r.url),
    thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : null,
    duration: r.duration ? String(r.duration) : null,
    category: r.category as ResourceCategory,
    isSearchBased: Boolean(r.is_search_based),
    createdAt: String(r.created_at),
  }));

  const notifRows = db
    .prepare(
      `SELECT * FROM notifications WHERE owner_id = ? ORDER BY created_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];
  const notifications: AppNotification[] = notifRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    type: r.type as AppNotification['type'],
    title: String(r.title),
    message: String(r.message),
    scheduledTime: String(r.scheduled_time),
    readStatus: Boolean(r.read_status),
    createdAt: String(r.created_at),
  }));

  const uploadRows = db
    .prepare(
      `SELECT * FROM syllabus_uploads WHERE owner_id = ? ORDER BY created_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];
  const syllabusUploads: SyllabusUploadRecord[] = uploadRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    subjectId: String(r.subject_id),
    method: (r.method as SyllabusUploadRecord['method']) ?? 'ai_generated',
    fileName: r.file_name ? String(r.file_name) : null,
    fileSize:
      r.file_size !== null && r.file_size !== undefined ? Number(r.file_size) : null,
    extractedTopicsCount: Number(r.extracted_topics_count ?? 0),
    rawSummary: String(r.raw_summary ?? ''),
    createdAt: String(r.created_at),
  }));

  return {
    student,
    subjects,
    topics,
    exams,
    availability,
    sessions,
    resources,
    notifications,
    syllabusUploads,
  };
}

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

function restoreWorkspaceIntoDb(
  workspace: StudentWorkspace,
  passwordHash: string
): string | null {
  const st = workspace?.student;
  if (!st?.name || !st?.email || !st?.rollNumber || !st?.course) {
    return null;
  }

  const normalizedEmail = String(st.email).trim().toLowerCase();
  const normalizedRoll = String(st.rollNumber).trim();

  // Do not overwrite or conflict with an existing account in SQLite
  const studentId = st.id && typeof st.id === 'string' ? st.id : crypto.randomUUID();
  const existing = db
    .prepare(
      `SELECT id FROM students WHERE id = ? OR LOWER(email) = LOWER(?) OR LOWER(roll_number) = LOWER(?)`
    )
    .get(studentId, normalizedEmail, normalizedRoll);
  if (existing) {
    return null;
  }

  const nowIso = st.createdAt || new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO students (
        id, name, roll_number, email, password_hash, course,
        semester_count, current_semester, preferred_study_duration,
        preferred_break_duration, preferred_period, daily_target_minutes,
        reminder_lead_minutes, browser_notifications_enabled, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      studentId,
      String(st.name).trim(),
      normalizedRoll,
      normalizedEmail,
      passwordHash,
      st.course,
      Number(st.semesterCount) || 6,
      Number(st.currentSemester) || 1,
      Number(st.preferredStudyDuration) || 45,
      Number(st.preferredBreakDuration) || 15,
      st.preferredPeriod || 'Evening',
      Number(st.dailyTargetMinutes) || 90,
      Number(st.reminderLeadMinutes) || 15,
      st.browserNotificationsEnabled ? 1 : 0,
      nowIso
    );

    const subjectIdSet = new Set<string>();
    const insertSub = db.prepare(
      `INSERT INTO subjects (
        id, owner_id, name, subject_code, difficulty, credits,
        confidence_level, exam_date, notes, is_sample
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const sub of workspace.subjects ?? []) {
      if (!sub?.id || !sub?.name) continue;
      subjectIdSet.add(sub.id);
      insertSub.run(
        sub.id,
        studentId,
        String(sub.name),
        String(sub.subjectCode ?? ''),
        sub.difficulty ?? 'Moderate',
        sub.credits !== null && sub.credits !== undefined ? Number(sub.credits) : null,
        sub.confidenceLevel ?? 'Average',
        sub.examDate ? String(sub.examDate) : null,
        String(sub.notes ?? ''),
        sub.isSample ? 1 : 0
      );
    }

    const insertTopic = db.prepare(
      `INSERT INTO topics (
        id, subject_id, owner_id, name, difficulty, completion_status,
        difficulty_reason, student_notes, last_studied_at,
        unit_title, chapter_title, subtopics_json, prerequisites,
        estimated_minutes, needs_practice, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const t of workspace.topics ?? []) {
      if (!t?.id || !t?.subjectId || !subjectIdSet.has(t.subjectId)) continue;
      insertTopic.run(
        t.id,
        t.subjectId,
        studentId,
        String(t.name),
        t.difficulty ?? 'Moderate',
        t.completionStatus ?? 'Not Started',
        String(t.difficultyReason ?? ''),
        String(t.studentNotes ?? ''),
        t.lastStudiedAt ? String(t.lastStudiedAt) : null,
        String(t.unitTitle ?? ''),
        String(t.chapterTitle ?? ''),
        JSON.stringify(Array.isArray(t.subtopics) ? t.subtopics : []),
        String(t.prerequisites ?? ''),
        Number(t.estimatedMinutes) || 45,
        t.needsPractice ? 1 : 0,
        t.source ?? 'manual'
      );
    }

    const insertExam = db.prepare(
      `INSERT INTO exams (id, subject_id, owner_id, exam_name, exam_date, exam_type, prep_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ex of workspace.exams ?? []) {
      if (!ex?.id || !ex?.subjectId || !subjectIdSet.has(ex.subjectId)) continue;
      insertExam.run(
        ex.id,
        ex.subjectId,
        studentId,
        String(ex.examName),
        String(ex.examDate),
        ex.examType ?? 'Midterm',
        ex.prepStatus ?? 'Not Started'
      );
    }

    const insertAvail = db.prepare(
      `INSERT INTO availability (id, owner_id, weekday, start_time, end_time, preferred_period)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const av of workspace.availability ?? []) {
      if (!av?.id || !av?.weekday) continue;
      insertAvail.run(
        av.id,
        studentId,
        av.weekday,
        String(av.startTime),
        String(av.endTime),
        av.preferredPeriod ?? 'Evening'
      );
    }

    const insertSession = db.prepare(
      `INSERT INTO study_sessions (
        id, owner_id, subject_id, topic_id, subject_name, topic_name,
        weekday, scheduled_date, start_time, end_time, duration_minutes,
        is_break, priority_score, priority_label, reason, study_objective,
        is_ai_recommended, status, completed_at, actual_duration_minutes, feedback
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of workspace.sessions ?? []) {
      if (!s?.id || (!s?.isBreak && (!s?.subjectId || !subjectIdSet.has(s.subjectId)))) continue;
      insertSession.run(
        s.id,
        studentId,
        s.subjectId,
        s.topicId ? String(s.topicId) : null,
        String(s.subjectName),
        String(s.topicName),
        s.weekday,
        String(s.scheduledDate),
        String(s.startTime),
        String(s.endTime),
        Number(s.durationMinutes) || 45,
        s.isBreak ? 1 : 0,
        Number(s.priorityScore) || 50,
        s.priorityLabel ?? 'Normal',
        String(s.reason ?? ''),
        String(s.studyObjective ?? ''),
        s.isAiRecommended ? 1 : 0,
        s.status ?? 'Pending',
        s.completedAt ? String(s.completedAt) : null,
        s.actualDurationMinutes !== null && s.actualDurationMinutes !== undefined
          ? Number(s.actualDurationMinutes)
          : null,
        String(s.feedback ?? '')
      );
    }

    const insertRes = db.prepare(
      `INSERT INTO saved_resources (
        id, owner_id, subject_id, topic_id, title, channel, url,
        thumbnail_url, duration, category, is_search_based, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of workspace.resources ?? []) {
      if (!r?.id || !r?.subjectId || !subjectIdSet.has(r.subjectId)) continue;
      insertRes.run(
        r.id,
        studentId,
        r.subjectId,
        r.topicId ? String(r.topicId) : null,
        String(r.title),
        String(r.channel ?? ''),
        String(r.url),
        r.thumbnailUrl ? String(r.thumbnailUrl) : null,
        r.duration ? String(r.duration) : null,
        r.category ?? 'Complete Topic Tutorials',
        r.isSearchBased ? 1 : 0,
        String(r.createdAt || nowIso)
      );
    }

    const insertNotif = db.prepare(
      `INSERT INTO notifications (id, owner_id, type, title, message, scheduled_time, read_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const n of workspace.notifications ?? []) {
      if (!n?.id || !n?.title) continue;
      insertNotif.run(
        n.id,
        studentId,
        n.type ?? 'session',
        String(n.title),
        String(n.message ?? ''),
        String(n.scheduledTime ?? nowIso),
        n.readStatus ? 1 : 0,
        String(n.createdAt || nowIso)
      );
    }

    const insertUpload = db.prepare(
      `INSERT INTO syllabus_uploads (
        id, owner_id, subject_id, method, file_name, file_size,
        extracted_topics_count, raw_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const u of workspace.syllabusUploads ?? []) {
      if (!u?.id || !u?.subjectId || !subjectIdSet.has(u.subjectId)) continue;
      insertUpload.run(
        u.id,
        studentId,
        u.subjectId,
        u.method ?? 'ai_generated',
        u.fileName ?? null,
        u.fileSize ?? null,
        Number(u.extractedTopicsCount ?? 0),
        String(u.rawSummary ?? ''),
        String(u.createdAt || nowIso)
      );
    }

    db.exec('COMMIT');
    return studentId;
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Restore workspace error:', err);
    return null;
  }
}

apiRouter.post('/auth/check-unique', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const rollNumber =
    typeof req.body?.rollNumber === 'string' ? req.body.rollNumber.trim() : '';

  const emailTaken = email
    ? Boolean(
        db
          .prepare(`SELECT id FROM students WHERE LOWER(email) = LOWER(?)`)
          .get(email)
      )
    : false;
  const rollTaken = rollNumber
    ? Boolean(
        db
          .prepare(`SELECT id FROM students WHERE LOWER(roll_number) = LOWER(?)`)
          .get(rollNumber)
      )
    : false;

  res.json({ emailTaken, rollTaken });
});

apiRouter.post('/auth/register', (req, res) => {
  try {
    const body = req.body ?? {};
    const step1 = validateSignupStep1({
      name: String(body.name ?? ''),
      rollNumber: String(body.rollNumber ?? ''),
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      confirmPassword: String(body.confirmPassword ?? ''),
      course: (body.course ?? '') as CourseType | '',
    });

    if (!step1.valid) {
      res.status(400).json({
        error: Object.values(step1.errors)[0] ?? 'Invalid registration details.',
        errors: step1.errors,
      });
      return;
    }

    const email = String(body.email).trim().toLowerCase();
    const rollNumber = String(body.rollNumber).trim();

    const existingEmail = db
      .prepare(`SELECT id FROM students WHERE LOWER(email) = LOWER(?)`)
      .get(email);
    if (existingEmail) {
      res
        .status(409)
        .json({ error: 'An account with this email address already exists.' });
      return;
    }

    const existingRoll = db
      .prepare(`SELECT id FROM students WHERE LOWER(roll_number) = LOWER(?)`)
      .get(rollNumber);
    if (existingRoll) {
      res
        .status(409)
        .json({ error: 'This university roll number is already registered.' });
      return;
    }

    const course = body.course as CourseType;
    const semCfg = getCourseSemesterConfig(
      course,
      Number(body.semesterCount) || undefined
    );
    const semesterCount = semCfg.allowCustomCount
      ? Math.min(
          semCfg.maxSemesters,
          Math.max(semCfg.minSemesters, Number(body.semesterCount) || semCfg.defaultSemesters)
        )
      : semCfg.defaultSemesters;

    const currentSemester = Math.min(
      semesterCount,
      Math.max(1, Number(body.currentSemester) || 1)
    );

    const preferredStudyDuration = Math.min(
      120,
      Math.max(20, Number(body.preferredStudyDuration) || 45)
    );
    const preferredBreakDuration = Math.min(
      30,
      Math.max(5, Number(body.preferredBreakDuration) || 15)
    );
    const preferredPeriod = (['Morning', 'Afternoon', 'Evening'].includes(
      String(body.preferredPeriod)
    )
      ? body.preferredPeriod
      : 'Evening') as StudentProfile['preferredPeriod'];

    const studentId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const passwordHash = hashPassword(String(body.password));

    const rawSubjects = Array.isArray(body.subjects) ? body.subjects : [];
    const rawExams = Array.isArray(body.exams) ? body.exams : [];
    const rawAvailability = Array.isArray(body.availability)
      ? body.availability
      : [];

    const subjectIdMap = new Map<string, string>();
    const persistedSubjects: Subject[] = [];
    const persistedTopics: Topic[] = [];
    const persistedExams: Exam[] = [];
    const persistedAvailability: AvailabilityWindow[] = [];

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO students (
          id, name, roll_number, email, password_hash, course,
          semester_count, current_semester, preferred_study_duration,
          preferred_break_duration, preferred_period, daily_target_minutes,
          reminder_lead_minutes, browser_notifications_enabled, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        studentId,
        String(body.name).trim(),
        rollNumber,
        email,
        passwordHash,
        course,
        semesterCount,
        currentSemester,
        preferredStudyDuration,
        preferredBreakDuration,
        preferredPeriod,
        Math.max(30, preferredStudyDuration * 2),
        15,
        0,
        nowIso
      );

      for (const s of rawSubjects) {
        const subName = String(s?.name ?? '').trim();
        if (!subName) continue;
        const newSubId = crypto.randomUUID();
        if (s?.id) subjectIdMap.set(String(s.id), newSubId);

        const subjectObj: Subject = {
          id: newSubId,
          ownerId: studentId,
          name: subName,
          subjectCode: String(s?.subjectCode ?? '').trim(),
          difficulty: (['Easy', 'Moderate', 'Hard'].includes(String(s?.difficulty))
            ? s.difficulty
            : 'Moderate') as Subject['difficulty'],
          credits: s?.credits ? Number(s.credits) : null,
          confidenceLevel: (['Strong', 'Average', 'Weak'].includes(
            String(s?.confidenceLevel)
          )
            ? s.confidenceLevel
            : 'Average') as Subject['confidenceLevel'],
          examDate: s?.examDate ? String(s.examDate) : null,
          notes: String(s?.notes ?? ''),
          isSample: Boolean(s?.isSample),
        };
        persistedSubjects.push(subjectObj);

        db.prepare(
          `INSERT INTO subjects (
            id, owner_id, name, subject_code, difficulty, credits,
            confidence_level, exam_date, notes, is_sample
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          subjectObj.id,
          studentId,
          subjectObj.name,
          subjectObj.subjectCode,
          subjectObj.difficulty,
          subjectObj.credits,
          subjectObj.confidenceLevel,
          subjectObj.examDate,
          subjectObj.notes,
          subjectObj.isSample ? 1 : 0
        );

        const subTopics = Array.isArray(s?.topics) ? s.topics : [];
        for (const t of subTopics) {
          const topName = String(t?.name ?? '').trim();
          if (!topName) continue;
          const topicObj: Topic = {
            id: crypto.randomUUID(),
            subjectId: newSubId,
            ownerId: studentId,
            name: topName,
            difficulty: (
              [
                'Very Easy',
                'Easy',
                'Moderate',
                'Difficult',
                'Very Difficult',
              ].includes(String(t?.difficulty))
                ? t.difficulty
                : 'Moderate'
            ) as Topic['difficulty'],
            completionStatus: 'Pending',
            difficultyReason: String(t?.difficultyReason ?? ''),
            studentNotes: String(t?.studentNotes ?? ''),
            lastStudiedAt: null,
          };
          persistedTopics.push(topicObj);

          db.prepare(
            `INSERT INTO topics (
              id, subject_id, owner_id, name, difficulty,
              completion_status, difficulty_reason, student_notes, last_studied_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            topicObj.id,
            topicObj.subjectId,
            studentId,
            topicObj.name,
            topicObj.difficulty,
            topicObj.completionStatus,
            topicObj.difficultyReason,
            topicObj.studentNotes,
            null
          );
        }
      }

      for (const e of rawExams) {
        const mappedSubId = subjectIdMap.get(String(e?.subjectId ?? ''));
        if (!mappedSubId || !e?.examName || !e?.examDate) continue;
        const examObj: Exam = {
          id: crypto.randomUUID(),
          subjectId: mappedSubId,
          ownerId: studentId,
          examName: String(e.examName).trim(),
          examDate: String(e.examDate),
          examType: (['Internal', 'Midterm', 'Final', 'Practical'].includes(
            String(e.examType)
          )
            ? e.examType
            : 'Midterm') as Exam['examType'],
          prepStatus: (['Not Started', 'In Progress', 'Revision', 'Ready'].includes(
            String(e.prepStatus)
          )
            ? e.prepStatus
            : 'Not Started') as Exam['prepStatus'],
        };
        persistedExams.push(examObj);

        db.prepare(
          `INSERT INTO exams (id, subject_id, owner_id, exam_name, exam_date, exam_type, prep_status)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          examObj.id,
          examObj.subjectId,
          studentId,
          examObj.examName,
          examObj.examDate,
          examObj.examType,
          examObj.prepStatus
        );
      }

      for (const a of rawAvailability) {
        if (!a?.weekday || !a?.startTime || !a?.endTime) continue;
        const availObj: AvailabilityWindow = {
          id: crypto.randomUUID(),
          ownerId: studentId,
          weekday: a.weekday,
          startTime: String(a.startTime),
          endTime: String(a.endTime),
          preferredPeriod: (['Morning', 'Afternoon', 'Evening'].includes(
            String(a.preferredPeriod)
          )
            ? a.preferredPeriod
            : preferredPeriod) as AvailabilityWindow['preferredPeriod'],
        };
        persistedAvailability.push(availObj);

        db.prepare(
          `INSERT INTO availability (id, owner_id, weekday, start_time, end_time, preferred_period)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          availObj.id,
          studentId,
          availObj.weekday,
          availObj.startTime,
          availObj.endTime,
          availObj.preferredPeriod
        );
      }

      const generatedPlan = generateWeeklyTimetable({
        ownerId: studentId,
        subjects: persistedSubjects,
        topics: persistedTopics,
        exams: persistedExams,
        availability: persistedAvailability,
        preferredStudyDuration,
        preferredBreakDuration,
        preferredPeriod,
      });

      const insertSessionStmt = db.prepare(
        `INSERT INTO study_sessions (
          id, owner_id, subject_id, topic_id, subject_name, topic_name,
          weekday, scheduled_date, start_time, end_time, duration_minutes,
          is_break, priority_score, priority_label, reason, study_objective,
          is_ai_recommended, status, completed_at, actual_duration_minutes, feedback
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const s of generatedPlan) {
        insertSessionStmt.run(
          crypto.randomUUID(),
          studentId,
          s.subjectId,
          s.topicId,
          s.subjectName,
          s.topicName,
          s.weekday,
          s.scheduledDate,
          s.startTime,
          s.endTime,
          s.durationMinutes,
          s.isBreak ? 1 : 0,
          s.priorityScore,
          s.priorityLabel,
          s.reason,
          s.studyObjective ?? '',
          s.isAiRecommended ? 1 : 0,
          s.status,
          s.completedAt,
          s.actualDurationMinutes,
          s.feedback
        );
      }

      db.prepare(
        `INSERT INTO notifications (id, owner_id, type, title, message, scheduled_time, read_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        studentId,
        'target',
        'Personalized Study Plan Ready',
        `Generated ${generatedPlan.filter((x) => !x.isBreak).length} prioritized study sessions for ${course} · Semester ${currentSemester}.`,
        nowIso,
        0,
        nowIso
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const rawToken = createAuthSession(studentId);
    const rememberDevice = body.rememberDevice !== false;
    const deviceToken = rememberDevice ? createDeviceToken(studentId) : null;
    setSessionCookie(req, res, rawToken);

    const workspace = loadStudentWorkspace(studentId);
    res.status(201).json({
      workspace,
      sessionToken: rawToken,
      deviceToken,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to complete student registration.' });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const identifier = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');
    const rememberDevice = req.body?.rememberDevice !== false;
    const backupWorkspace = req.body?.backupWorkspace as StudentWorkspace | undefined;
    const verifiedLocally = req.body?.verifiedLocally === true;

    if (!identifier || !password) {
      res
        .status(400)
        .json({ error: 'Email or roll number and password are required.' });
      return;
    }

    let row = db
      .prepare(
        `SELECT id, password_hash FROM students WHERE LOWER(email) = LOWER(?) OR LOWER(roll_number) = LOWER(?)`
      )
      .get(identifier, identifier) as
      | { id: string; password_hash: string }
      | undefined;

    if (!row && backupWorkspace && verifiedLocally) {
      const backupEmail = String(backupWorkspace.student?.email ?? '').trim().toLowerCase();
      const backupRoll = String(backupWorkspace.student?.rollNumber ?? '').trim().toLowerCase();
      const normId = identifier.toLowerCase();
      if (normId === backupEmail || normId === backupRoll) {
        const restoredId = restoreWorkspaceIntoDb(
          backupWorkspace,
          hashPassword(password)
        );
        if (restoredId) {
          row = db
            .prepare(`SELECT id, password_hash FROM students WHERE id = ?`)
            .get(restoredId) as { id: string; password_hash: string } | undefined;
        }
      }
    }

    if (!row) {
      res.status(401).json({ error: 'Invalid credentials. Please try again.' });
      return;
    }

    if (row.password_hash.startsWith('device_restored:')) {
      if (!verifiedLocally) {
        res.status(401).json({ error: 'Invalid credentials. Please try again.' });
        return;
      }
      db.prepare(`UPDATE students SET password_hash = ? WHERE id = ?`).run(
        hashPassword(password),
        row.id
      );
    } else if (!verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials. Please try again.' });
      return;
    }

    const rawToken = createAuthSession(row.id);
    const deviceToken = rememberDevice ? createDeviceToken(row.id) : null;
    setSessionCookie(req, res, rawToken);

    const workspace = loadStudentWorkspace(row.id);
    res.json({
      workspace,
      sessionToken: rawToken,
      deviceToken,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

apiRouter.post('/auth/quick-login', (req, res) => {
  try {
    const studentIdInput = String(req.body?.studentId ?? '').trim();
    const emailInput = String(req.body?.email ?? '').trim().toLowerCase();
    const deviceTokenInput = String(req.body?.deviceToken ?? '').trim();
    const backupWorkspace = req.body?.backupWorkspace as StudentWorkspace | undefined;

    if (!studentIdInput || !emailInput || !deviceTokenInput) {
      res.status(400).json({ error: 'Saved login credentials are incomplete.' });
      return;
    }

    const existing = db
      .prepare(`SELECT id FROM students WHERE id = ? OR LOWER(email) = LOWER(?)`)
      .get(studentIdInput, emailInput) as { id: string } | undefined;

    let targetStudentId: string | null = null;

    if (existing) {
      if (!verifyDeviceToken(existing.id, deviceTokenInput)) {
        res.status(401).json({
          error: 'Saved device login expired. Please sign in with your password.',
        });
        return;
      }
      targetStudentId = existing.id;
    } else if (
      backupWorkspace &&
      String(backupWorkspace.student?.email ?? '').trim().toLowerCase() === emailInput
    ) {
      // Server SQLite DB was reset (e.g., container restart): restore remembered student workspace
      const placeholderHash = `device_restored:${crypto.randomBytes(16).toString('hex')}`;
      targetStudentId = restoreWorkspaceIntoDb(backupWorkspace, placeholderHash);
    }

    if (!targetStudentId) {
      res.status(401).json({
        error: 'Saved account could not be verified. Please sign in with your password.',
      });
      return;
    }

    const rawToken = createAuthSession(targetStudentId);
    const newDeviceToken = createDeviceToken(targetStudentId);
    setSessionCookie(req, res, rawToken);

    const workspace = loadStudentWorkspace(targetStudentId);
    res.json({
      workspace,
      sessionToken: rawToken,
      deviceToken: newDeviceToken,
    });
  } catch (err) {
    console.error('Quick login error:', err);
    res.status(500).json({ error: 'Unable to complete quick sign in.' });
  }
});

apiRouter.post('/auth/forget-device', (req, res) => {
  const deviceToken = String(req.body?.deviceToken ?? '').trim();
  deleteDeviceToken(deviceToken);
  res.json({ ok: true });
});

apiRouter.post('/auth/logout', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  deleteAuthSession(extractBearerToken(req));
  deleteAuthSession(cookies[SESSION_COOKIE_NAME]);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

apiRouter.get('/auth/session', (req, res) => {
  const studentId = resolveSessionStudentId(req);
  if (!studentId) {
    res.json({ authenticated: false, workspace: null });
    return;
  }
  const workspace = loadStudentWorkspace(studentId);
  if (!workspace) {
    res.json({ authenticated: false, workspace: null });
    return;
  }
  res.json({ authenticated: true, workspace });
});

apiRouter.get('/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
  const workspace = loadStudentWorkspace(req.studentId!);
  if (!workspace) {
    res.status(404).json({ error: 'Student account not found.' });
    return;
  }
  res.json(workspace);
});

apiRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const body = req.body ?? {};
  const existing = db
    .prepare(`SELECT * FROM students WHERE id = ?`)
    .get(studentId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const name =
    typeof body.name === 'string' && body.name.trim()
      ? body.name.trim()
      : String(existing.name);
  const currentSemester = body.currentSemester
    ? Math.min(
        Number(existing.semester_count),
        Math.max(1, Number(body.currentSemester))
      )
    : Number(existing.current_semester);
  const preferredStudyDuration = body.preferredStudyDuration
    ? Math.min(120, Math.max(20, Number(body.preferredStudyDuration)))
    : Number(existing.preferred_study_duration);
  const preferredBreakDuration = body.preferredBreakDuration
    ? Math.min(30, Math.max(5, Number(body.preferredBreakDuration)))
    : Number(existing.preferred_break_duration);
  const preferredPeriod = ['Morning', 'Afternoon', 'Evening'].includes(
    String(body.preferredPeriod)
  )
    ? String(body.preferredPeriod)
    : String(existing.preferred_period);
  const dailyTargetMinutes = body.dailyTargetMinutes
    ? Math.min(600, Math.max(30, Number(body.dailyTargetMinutes)))
    : Number(existing.daily_target_minutes);
  const reminderLeadMinutes =
    body.reminderLeadMinutes !== undefined
      ? Math.min(120, Math.max(5, Number(body.reminderLeadMinutes)))
      : Number(existing.reminder_lead_minutes);
  const browserNotificationsEnabled =
    body.browserNotificationsEnabled !== undefined
      ? body.browserNotificationsEnabled
        ? 1
        : 0
      : Number(existing.browser_notifications_enabled);

  db.prepare(
    `UPDATE students SET
      name = ?,
      current_semester = ?,
      preferred_study_duration = ?,
      preferred_break_duration = ?,
      preferred_period = ?,
      daily_target_minutes = ?,
      reminder_lead_minutes = ?,
      browser_notifications_enabled = ?
     WHERE id = ?`
  ).run(
    name,
    currentSemester,
    preferredStudyDuration,
    preferredBreakDuration,
    preferredPeriod,
    dailyTargetMinutes,
    reminderLeadMinutes,
    browserNotificationsEnabled,
    studentId
  );

  res.json(loadStudentWorkspace(studentId));
});

// Subjects CRUD
apiRouter.post('/subjects', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const name = String(req.body?.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Subject name is required.' });
    return;
  }
  const duplicateSub = db
    .prepare(
      `SELECT id FROM subjects WHERE owner_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))`
    )
    .get(studentId, name);
  if (duplicateSub) {
    res
      .status(409)
      .json({ error: `A subject named "${name}" already exists in your plan.` });
    return;
  }

  const rawExamDate =
    typeof req.body?.examDate === 'string' ? req.body.examDate.trim() : '';
  if (rawExamDate && !isValidISODate(rawExamDate)) {
    res.status(400).json({ error: 'Exam date must be a valid YYYY-MM-DD date.' });
    return;
  }

  const initialTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
  const syllabusMeta = req.body?.syllabusMeta as
    | {
        method?: 'ai_generated' | 'pdf_upload';
        fileName?: string | null;
        fileSize?: number | null;
        rawSummary?: string;
      }
    | undefined;

  const subjectId = crypto.randomUUID();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO subjects (id, owner_id, name, subject_code, difficulty, credits, confidence_level, exam_date, notes, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      subjectId,
      studentId,
      name,
      String(req.body?.subjectCode ?? '').trim(),
      ['Easy', 'Moderate', 'Hard'].includes(String(req.body?.difficulty))
        ? String(req.body.difficulty)
        : 'Moderate',
      req.body?.credits ? Number(req.body.credits) : null,
      ['Strong', 'Average', 'Weak'].includes(String(req.body?.confidenceLevel))
        ? String(req.body.confidenceLevel)
        : 'Average',
      rawExamDate || null,
      String(req.body?.notes ?? ''),
      req.body?.isSample ? 1 : 0
    );

    const seenTopicNames = new Set<string>();
    let insertedCount = 0;
    const insertTopicStmt = db.prepare(
      `INSERT INTO topics (
        id, subject_id, owner_id, name, difficulty, completion_status,
        difficulty_reason, student_notes, last_studied_at,
        unit_title, chapter_title, subtopics_json, prerequisites,
        estimated_minutes, needs_practice, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const rawTopic of initialTopics) {
      const tName = String(rawTopic?.name ?? '').trim();
      if (!tName) continue;
      const normName = tName.toLowerCase();
      if (seenTopicNames.has(normName)) continue;
      seenTopicNames.add(normName);

      const diff = ALLOWED_TOPIC_DIFFICULTIES.includes(String(rawTopic?.difficulty))
        ? String(rawTopic.difficulty)
        : 'Moderate';
      const status = ALLOWED_TOPIC_STATUSES.includes(
        String(rawTopic?.completionStatus)
      )
        ? String(rawTopic.completionStatus)
        : 'Not Started';
      const subtopics = Array.isArray(rawTopic?.subtopics)
        ? rawTopic.subtopics.map((x: unknown) => String(x ?? '').trim()).filter(Boolean)
        : [];
      const estMins = Math.min(
        180,
        Math.max(15, Number(rawTopic?.estimatedMinutes) || 45)
      );
      const src =
        rawTopic?.source === 'ai' || rawTopic?.source === 'pdf'
          ? String(rawTopic.source)
          : syllabusMeta?.method === 'pdf_upload'
            ? 'pdf'
            : syllabusMeta?.method === 'ai_generated'
              ? 'ai'
              : 'manual';

      insertTopicStmt.run(
        crypto.randomUUID(),
        subjectId,
        studentId,
        tName,
        diff,
        status,
        String(rawTopic?.difficultyReason ?? ''),
        String(rawTopic?.studentNotes ?? ''),
        null,
        String(rawTopic?.unitTitle ?? '').trim(),
        String(rawTopic?.chapterTitle ?? '').trim(),
        JSON.stringify(subtopics),
        String(rawTopic?.prerequisites ?? '').trim(),
        estMins,
        rawTopic?.needsPractice ? 1 : 0,
        src
      );
      insertedCount++;
    }

    if (syllabusMeta && (syllabusMeta.method === 'ai_generated' || syllabusMeta.method === 'pdf_upload')) {
      db.prepare(
        `INSERT INTO syllabus_uploads (
          id, owner_id, subject_id, method, file_name, file_size,
          extracted_topics_count, raw_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        studentId,
        subjectId,
        syllabusMeta.method,
        syllabusMeta.fileName ? String(syllabusMeta.fileName) : null,
        syllabusMeta.fileSize ? Number(syllabusMeta.fileSize) : null,
        insertedCount,
        String(syllabusMeta.rawSummary ?? ''),
        new Date().toISOString()
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.status(201).json(loadStudentWorkspace(studentId));
});

apiRouter.patch(
  '/subjects/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const subjectId = String(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM subjects WHERE id = ? AND owner_id = ?`)
      .get(subjectId, studentId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const body = req.body ?? {};
    const nextName =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : String(existing.name);
    if (nextName.toLowerCase() !== String(existing.name).trim().toLowerCase()) {
      const duplicateSub = db
        .prepare(
          `SELECT id FROM subjects WHERE owner_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ?`
        )
        .get(studentId, nextName, subjectId);
      if (duplicateSub) {
        res
          .status(409)
          .json({ error: `A subject named "${nextName}" already exists.` });
        return;
      }
    }

    let nextExamDate: string | null = existing.exam_date
      ? String(existing.exam_date)
      : null;
    if (body.examDate !== undefined) {
      const candidate =
        typeof body.examDate === 'string' ? body.examDate.trim() : '';
      if (candidate && !isValidISODate(candidate)) {
        res
          .status(400)
          .json({ error: 'Exam date must be a valid YYYY-MM-DD date.' });
        return;
      }
      nextExamDate = candidate || null;
    }

    db.prepare(
      `UPDATE subjects SET
        name = ?, subject_code = ?, difficulty = ?, credits = ?,
        confidence_level = ?, exam_date = ?, notes = ?
       WHERE id = ? AND owner_id = ?`
    ).run(
      nextName,
      body.subjectCode !== undefined
        ? String(body.subjectCode).trim()
        : String(existing.subject_code ?? ''),
      ['Easy', 'Moderate', 'Hard'].includes(String(body.difficulty))
        ? String(body.difficulty)
        : String(existing.difficulty),
      body.credits !== undefined
        ? body.credits
          ? Number(body.credits)
          : null
        : existing.credits !== null && existing.credits !== undefined
          ? Number(existing.credits)
          : null,
      ['Strong', 'Average', 'Weak'].includes(String(body.confidenceLevel))
        ? String(body.confidenceLevel)
        : String(existing.confidence_level),
      nextExamDate,
      body.notes !== undefined
        ? String(body.notes)
        : String(existing.notes ?? ''),
      subjectId,
      studentId
    );
    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.delete(
  '/subjects/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const subjectId = String(req.params.id);
    const info = db
      .prepare(`DELETE FROM subjects WHERE id = ? AND owner_id = ?`)
      .run(subjectId, studentId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    db.prepare(
      `DELETE FROM study_sessions WHERE subject_id = ? AND owner_id = ? AND status = 'Pending'`
    ).run(subjectId, studentId);
    res.json(loadStudentWorkspace(studentId));
  }
);

// Bulk Topic Import (AI Syllabus Generator or PDF Upload) with duplicate filtering
apiRouter.post(
  '/subjects/:id/topics/bulk',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const subjectId = String(req.params.id);
    const sub = db
      .prepare(`SELECT id FROM subjects WHERE id = ? AND owner_id = ?`)
      .get(subjectId, studentId);
    if (!sub) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const rawTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
    const syllabusMeta = req.body?.syllabusMeta as
      | {
          method?: 'ai_generated' | 'pdf_upload';
          fileName?: string | null;
          fileSize?: number | null;
          rawSummary?: string;
        }
      | undefined;

    const existingTopicRows = db
      .prepare(`SELECT name FROM topics WHERE subject_id = ? AND owner_id = ?`)
      .all(subjectId, studentId) as { name: string }[];
    const seen = new Set(
      existingTopicRows.map((r) => r.name.trim().toLowerCase())
    );

    let addedCount = 0;
    let skippedDuplicates = 0;

    db.exec('BEGIN');
    try {
      const stmt = db.prepare(
        `INSERT INTO topics (
          id, subject_id, owner_id, name, difficulty, completion_status,
          difficulty_reason, student_notes, last_studied_at,
          unit_title, chapter_title, subtopics_json, prerequisites,
          estimated_minutes, needs_practice, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const rawTopic of rawTopics) {
        const tName = String(rawTopic?.name ?? '').trim();
        if (!tName) continue;
        const norm = tName.toLowerCase();
        if (seen.has(norm)) {
          skippedDuplicates++;
          continue;
        }
        seen.add(norm);

        const diff = ALLOWED_TOPIC_DIFFICULTIES.includes(
          String(rawTopic?.difficulty)
        )
          ? String(rawTopic.difficulty)
          : 'Moderate';
        const status = ALLOWED_TOPIC_STATUSES.includes(
          String(rawTopic?.completionStatus)
        )
          ? String(rawTopic.completionStatus)
          : 'Not Started';
        const subtopics = Array.isArray(rawTopic?.subtopics)
          ? rawTopic.subtopics.map((x: unknown) => String(x ?? '').trim()).filter(Boolean)
          : [];
        const estMins = Math.min(
          180,
          Math.max(15, Number(rawTopic?.estimatedMinutes) || 45)
        );
        const src =
          rawTopic?.source === 'ai' || rawTopic?.source === 'pdf'
            ? String(rawTopic.source)
            : syllabusMeta?.method === 'pdf_upload'
              ? 'pdf'
              : 'ai';

        stmt.run(
          crypto.randomUUID(),
          subjectId,
          studentId,
          tName,
          diff,
          status,
          String(rawTopic?.difficultyReason ?? ''),
          String(rawTopic?.studentNotes ?? ''),
          null,
          String(rawTopic?.unitTitle ?? '').trim(),
          String(rawTopic?.chapterTitle ?? '').trim(),
          JSON.stringify(subtopics),
          String(rawTopic?.prerequisites ?? '').trim(),
          estMins,
          rawTopic?.needsPractice ? 1 : 0,
          src
        );
        addedCount++;
      }

      if (
        syllabusMeta &&
        (syllabusMeta.method === 'ai_generated' ||
          syllabusMeta.method === 'pdf_upload')
      ) {
        db.prepare(
          `INSERT INTO syllabus_uploads (
            id, owner_id, subject_id, method, file_name, file_size,
            extracted_topics_count, raw_summary, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          studentId,
          subjectId,
          syllabusMeta.method,
          syllabusMeta.fileName ? String(syllabusMeta.fileName) : null,
          syllabusMeta.fileSize ? Number(syllabusMeta.fileSize) : null,
          addedCount,
          String(syllabusMeta.rawSummary ?? ''),
          new Date().toISOString()
        );
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      workspace: loadStudentWorkspace(studentId),
      addedCount,
      skippedDuplicates,
    });
  }
);

// Topics CRUD
apiRouter.post('/topics', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const subjectId = String(req.body?.subjectId ?? '');
  const name = String(req.body?.name ?? '').trim();
  const sub = db
    .prepare(`SELECT id FROM subjects WHERE id = ? AND owner_id = ?`)
    .get(subjectId, studentId);
  if (!sub || !name) {
    res.status(400).json({ error: 'Valid subject and topic name are required.' });
    return;
  }

  const duplicateTopic = db
    .prepare(
      `SELECT id FROM topics WHERE subject_id = ? AND owner_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))`
    )
    .get(subjectId, studentId, name);
  if (duplicateTopic) {
    res
      .status(409)
      .json({ error: `Topic "${name}" already exists in this subject.` });
    return;
  }

  const subtopics = Array.isArray(req.body?.subtopics)
    ? req.body.subtopics.map((x: unknown) => String(x ?? '').trim()).filter(Boolean)
    : [];

  db.prepare(
    `INSERT INTO topics (
      id, subject_id, owner_id, name, difficulty, completion_status,
      difficulty_reason, student_notes, last_studied_at,
      unit_title, chapter_title, subtopics_json, prerequisites,
      estimated_minutes, needs_practice, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    subjectId,
    studentId,
    name,
    ALLOWED_TOPIC_DIFFICULTIES.includes(String(req.body?.difficulty))
      ? String(req.body.difficulty)
      : 'Moderate',
    ALLOWED_TOPIC_STATUSES.includes(String(req.body?.completionStatus))
      ? String(req.body.completionStatus)
      : 'Not Started',
    String(req.body?.difficultyReason ?? ''),
    String(req.body?.studentNotes ?? ''),
    null,
    String(req.body?.unitTitle ?? '').trim(),
    String(req.body?.chapterTitle ?? '').trim(),
    JSON.stringify(subtopics),
    String(req.body?.prerequisites ?? '').trim(),
    Math.min(180, Math.max(15, Number(req.body?.estimatedMinutes) || 45)),
    req.body?.needsPractice ? 1 : 0,
    req.body?.source === 'ai' || req.body?.source === 'pdf'
      ? String(req.body.source)
      : 'manual'
  );
  res.status(201).json(loadStudentWorkspace(studentId));
});

apiRouter.patch(
  '/topics/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const topicId = String(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM topics WHERE id = ? AND owner_id = ?`)
      .get(topicId, studentId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const body = req.body ?? {};
    const nextName =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : String(existing.name);

    if (nextName.toLowerCase() !== String(existing.name).trim().toLowerCase()) {
      const duplicateTopic = db
        .prepare(
          `SELECT id FROM topics WHERE subject_id = ? AND owner_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ?`
        )
        .get(String(existing.subject_id), studentId, nextName, topicId);
      if (duplicateTopic) {
        res
          .status(409)
          .json({ error: `Topic "${nextName}" already exists in this subject.` });
        return;
      }
    }

    const nextSubtopicsJson =
      body.subtopics !== undefined
        ? JSON.stringify(
            Array.isArray(body.subtopics)
              ? body.subtopics.map((x: unknown) => String(x ?? '').trim()).filter(Boolean)
              : []
          )
        : String(existing.subtopics_json ?? '[]');

    db.prepare(
      `UPDATE topics SET
        name = ?, difficulty = ?, completion_status = ?,
        difficulty_reason = ?, student_notes = ?, last_studied_at = ?,
        unit_title = ?, chapter_title = ?, subtopics_json = ?,
        prerequisites = ?, estimated_minutes = ?, needs_practice = ?
       WHERE id = ? AND owner_id = ?`
    ).run(
      nextName,
      ALLOWED_TOPIC_DIFFICULTIES.includes(String(body.difficulty))
        ? String(body.difficulty)
        : String(existing.difficulty),
      ALLOWED_TOPIC_STATUSES.includes(String(body.completionStatus))
        ? String(body.completionStatus)
        : String(existing.completion_status),
      body.difficultyReason !== undefined
        ? String(body.difficultyReason)
        : String(existing.difficulty_reason ?? ''),
      body.studentNotes !== undefined
        ? String(body.studentNotes)
        : String(existing.student_notes ?? ''),
      body.lastStudiedAt !== undefined
        ? body.lastStudiedAt
          ? String(body.lastStudiedAt)
          : null
        : existing.last_studied_at
          ? String(existing.last_studied_at)
          : null,
      body.unitTitle !== undefined
        ? String(body.unitTitle).trim()
        : String(existing.unit_title ?? ''),
      body.chapterTitle !== undefined
        ? String(body.chapterTitle).trim()
        : String(existing.chapter_title ?? ''),
      nextSubtopicsJson,
      body.prerequisites !== undefined
        ? String(body.prerequisites).trim()
        : String(existing.prerequisites ?? ''),
      body.estimatedMinutes !== undefined
        ? Math.min(180, Math.max(15, Number(body.estimatedMinutes) || 45))
        : Number(existing.estimated_minutes ?? 45),
      body.needsPractice !== undefined
        ? body.needsPractice
          ? 1
          : 0
        : Number(existing.needs_practice ?? 0),
      topicId,
      studentId
    );
    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.delete(
  '/topics/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const topicId = String(req.params.id);
    const info = db
      .prepare(`DELETE FROM topics WHERE id = ? AND owner_id = ?`)
      .run(topicId, studentId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    res.json(loadStudentWorkspace(studentId));
  }
);

function syncSubjectExamDateFromExams(subjectId: string, studentId: string): void {
  const examsForSubject = db
    .prepare(
      `SELECT exam_date FROM exams WHERE subject_id = ? AND owner_id = ? ORDER BY exam_date ASC`
    )
    .all(subjectId, studentId) as { exam_date: string }[];
  if (examsForSubject.length > 0) {
    db.prepare(
      `UPDATE subjects SET exam_date = ? WHERE id = ? AND owner_id = ?`
    ).run(examsForSubject[0].exam_date, subjectId, studentId);
  }
}

// Exams CRUD
apiRouter.post('/exams', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const subjectId = String(req.body?.subjectId ?? '');
  const examName = String(req.body?.examName ?? '').trim();
  const examDate = String(req.body?.examDate ?? '').trim();
  const sub = db
    .prepare(`SELECT id FROM subjects WHERE id = ? AND owner_id = ?`)
    .get(subjectId, studentId);
  if (!sub || !examName || !examDate) {
    res
      .status(400)
      .json({ error: 'Subject, exam name, and exam date are required.' });
    return;
  }
  if (!isValidISODate(examDate)) {
    res.status(400).json({ error: 'Exam date must be a valid YYYY-MM-DD date.' });
    return;
  }

  db.prepare(
    `INSERT INTO exams (id, subject_id, owner_id, exam_name, exam_date, exam_type, prep_status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    subjectId,
    studentId,
    examName,
    examDate,
    ['Internal', 'Midterm', 'Final', 'Practical'].includes(
      String(req.body?.examType)
    )
      ? String(req.body.examType)
      : 'Midterm',
    ['Not Started', 'In Progress', 'Revision', 'Ready'].includes(
      String(req.body?.prepStatus)
    )
      ? String(req.body.prepStatus)
      : 'Not Started'
  );
  syncSubjectExamDateFromExams(subjectId, studentId);
  res.status(201).json(loadStudentWorkspace(studentId));
});

apiRouter.patch('/exams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const examId = String(req.params.id);
  const existing = db
    .prepare(`SELECT * FROM exams WHERE id = ? AND owner_id = ?`)
    .get(examId, studentId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Exam not found.' });
    return;
  }
  const prevSubjectId = String(existing.subject_id);
  const body = req.body ?? {};
  let nextSubjectId = prevSubjectId;
  if (typeof body.subjectId === 'string' && body.subjectId.trim()) {
    const ownedSub = db
      .prepare(`SELECT id FROM subjects WHERE id = ? AND owner_id = ?`)
      .get(body.subjectId.trim(), studentId);
    if (!ownedSub) {
      res.status(400).json({ error: 'Selected subject was not found.' });
      return;
    }
    nextSubjectId = body.subjectId.trim();
  }

  let nextExamDate = String(existing.exam_date);
  if (body.examDate !== undefined) {
    const candidate = String(body.examDate ?? '').trim();
    if (!candidate || !isValidISODate(candidate)) {
      res
        .status(400)
        .json({ error: 'Exam date must be a valid YYYY-MM-DD date.' });
      return;
    }
    nextExamDate = candidate;
  }

  db.prepare(
    `UPDATE exams SET subject_id = ?, exam_name = ?, exam_date = ?, exam_type = ?, prep_status = ?
     WHERE id = ? AND owner_id = ?`
  ).run(
    nextSubjectId,
    typeof body.examName === 'string' && body.examName.trim()
      ? body.examName.trim()
      : String(existing.exam_name),
    nextExamDate,
    ['Internal', 'Midterm', 'Final', 'Practical'].includes(String(body.examType))
      ? String(body.examType)
      : String(existing.exam_type),
    ['Not Started', 'In Progress', 'Revision', 'Ready'].includes(
      String(body.prepStatus)
    )
      ? String(body.prepStatus)
      : String(existing.prep_status),
    examId,
    studentId
  );
  syncSubjectExamDateFromExams(nextSubjectId, studentId);
  if (prevSubjectId !== nextSubjectId) {
    syncSubjectExamDateFromExams(prevSubjectId, studentId);
  }
  res.json(loadStudentWorkspace(studentId));
});

apiRouter.delete('/exams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const examId = String(req.params.id);
  const existing = db
    .prepare(`SELECT subject_id FROM exams WHERE id = ? AND owner_id = ?`)
    .get(examId, studentId) as { subject_id: string } | undefined;
  const info = db
    .prepare(`DELETE FROM exams WHERE id = ? AND owner_id = ?`)
    .run(examId, studentId);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Exam not found.' });
    return;
  }
  if (existing) {
    syncSubjectExamDateFromExams(existing.subject_id, studentId);
  }
  res.json(loadStudentWorkspace(studentId));
});

// Availability management
apiRouter.put(
  '/availability',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const windows = Array.isArray(req.body?.windows) ? req.body.windows : [];
    db.exec('BEGIN');
    try {
      db.prepare(`DELETE FROM availability WHERE owner_id = ?`).run(studentId);
      const stmt = db.prepare(
        `INSERT INTO availability (id, owner_id, weekday, start_time, end_time, preferred_period)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const w of windows) {
        if (!w?.weekday || !w?.startTime || !w?.endTime) continue;
        stmt.run(
          crypto.randomUUID(),
          studentId,
          String(w.weekday),
          String(w.startTime),
          String(w.endTime),
          ['Morning', 'Afternoon', 'Evening'].includes(String(w.preferredPeriod))
            ? String(w.preferredPeriod)
            : 'Evening'
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    res.json(loadStudentWorkspace(studentId));
  }
);

// Study Sessions & Weekly Timetable
apiRouter.post(
  '/sessions/regenerate',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const workspace = loadStudentWorkspace(studentId);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const regenerated = generateWeeklyTimetable({
      ownerId: studentId,
      subjects: workspace.subjects,
      topics: workspace.topics,
      exams: workspace.exams,
      availability: workspace.availability,
      existingSessions: workspace.sessions,
      preferredStudyDuration: workspace.student.preferredStudyDuration,
      preferredBreakDuration: workspace.student.preferredBreakDuration,
      preferredPeriod: workspace.student.preferredPeriod,
    });

    db.exec('BEGIN');
    try {
      // Remove non-completed sessions and insert newly generated slots
      db.prepare(
        `DELETE FROM study_sessions WHERE owner_id = ? AND status != 'Completed'`
      ).run(studentId);

      const insertStmt = db.prepare(
        `INSERT INTO study_sessions (
          id, owner_id, subject_id, topic_id, subject_name, topic_name,
          weekday, scheduled_date, start_time, end_time, duration_minutes,
          is_break, priority_score, priority_label, reason, study_objective,
          is_ai_recommended, status, completed_at, actual_duration_minutes, feedback
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const s of regenerated) {
        if (s.status === 'Completed') continue;
        insertStmt.run(
          crypto.randomUUID(),
          studentId,
          s.subjectId,
          s.topicId,
          s.subjectName,
          s.topicName,
          s.weekday,
          s.scheduledDate,
          s.startTime,
          s.endTime,
          s.durationMinutes,
          s.isBreak ? 1 : 0,
          s.priorityScore,
          s.priorityLabel,
          s.reason,
          s.studyObjective ?? '',
          s.isAiRecommended ? 1 : 0,
          s.status,
          s.completedAt,
          s.actualDurationMinutes,
          s.feedback
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.post('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const body = req.body ?? {};
  const isBreak = Boolean(body.isBreak);
  const subjectId = isBreak ? 'break' : String(body.subjectId ?? '');
  const topicId = !isBreak && body.topicId ? String(body.topicId) : null;

  let subjectName = isBreak ? 'Short Break' : String(body.subjectName ?? '');
  let topicName = isBreak ? 'Rest & Hydration' : String(body.topicName ?? '');

  if (!isBreak) {
    const sub = db
      .prepare(`SELECT name FROM subjects WHERE id = ? AND owner_id = ?`)
      .get(subjectId, studentId) as { name: string } | undefined;
    if (!sub) {
      res.status(400).json({ error: 'Valid subject is required.' });
      return;
    }
    subjectName = sub.name;
    if (topicId) {
      const top = db
        .prepare(`SELECT name FROM topics WHERE id = ? AND owner_id = ?`)
        .get(topicId, studentId) as { name: string } | undefined;
      if (top) topicName = top.name;
    }
    if (!topicName) topicName = 'Focused Revision';
  }

  const initialStatus = ['Pending', 'In Progress', 'Completed'].includes(
    String(body.status)
  )
    ? String(body.status)
    : 'Pending';
  const durationMinutes = Math.max(5, Number(body.durationMinutes) || 45);
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO study_sessions (
      id, owner_id, subject_id, topic_id, subject_name, topic_name,
      weekday, scheduled_date, start_time, end_time, duration_minutes,
      is_break, priority_score, priority_label, reason, study_objective,
      is_ai_recommended, status, completed_at, actual_duration_minutes, feedback
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    studentId,
    subjectId,
    topicId,
    subjectName,
    topicName,
    String(body.weekday ?? 'Monday'),
    String(body.scheduledDate ?? nowIso.slice(0, 10)),
    String(body.startTime ?? '17:00'),
    String(body.endTime ?? '17:45'),
    durationMinutes,
    isBreak ? 1 : 0,
    Number(body.priorityScore) || 50,
    String(body.priorityLabel ?? 'Medium'),
    String(body.reason ?? 'Added by student.'),
    String(body.studyObjective ?? ''),
    body.isAiRecommended ? 1 : 0,
    initialStatus,
    initialStatus === 'Completed' ? nowIso : null,
    initialStatus === 'Completed' ? durationMinutes : null,
    String(body.feedback ?? '')
  );

  if (topicId && !isBreak) {
    const topicRow = db
      .prepare(`SELECT completion_status FROM topics WHERE id = ? AND owner_id = ?`)
      .get(topicId, studentId) as { completion_status: string } | undefined;
    if (topicRow) {
      if (initialStatus === 'Completed') {
        const nextTopicStatus = advanceTopicStatusOnSessionComplete(
          topicRow.completion_status,
          body.markTopicCompleted === true
        );
        db.prepare(
          `UPDATE topics SET last_studied_at = ?, completion_status = ? WHERE id = ? AND owner_id = ?`
        ).run(nowIso, nextTopicStatus, topicId, studentId);
      } else if (
        initialStatus === 'In Progress' &&
        (topicRow.completion_status === 'Pending' ||
          topicRow.completion_status === 'Not Started')
      ) {
        db.prepare(
          `UPDATE topics SET completion_status = 'In Progress' WHERE id = ? AND owner_id = ?`
        ).run(topicId, studentId);
      }
    }
  }

  res.status(201).json(loadStudentWorkspace(studentId));
});

apiRouter.patch(
  '/sessions/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const sessionId = String(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM study_sessions WHERE id = ? AND owner_id = ?`)
      .get(sessionId, studentId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Study session not found.' });
      return;
    }

    const body = req.body ?? {};
    let subjectId = String(existing.subject_id);
    let subjectName = String(existing.subject_name);
    let topicId = existing.topic_id ? String(existing.topic_id) : null;
    let topicName = String(existing.topic_name);

    if (body.subjectId && body.subjectId !== 'break') {
      const sub = db
        .prepare(`SELECT id, name FROM subjects WHERE id = ? AND owner_id = ?`)
        .get(String(body.subjectId), studentId) as
        | { id: string; name: string }
        | undefined;
      if (sub) {
        subjectId = sub.id;
        subjectName = sub.name;
      }
    }
    if (body.topicId !== undefined) {
      if (body.topicId === null || body.topicId === '') {
        topicId = null;
        if (typeof body.topicName === 'string' && body.topicName.trim()) {
          topicName = body.topicName.trim();
        }
      } else {
        const top = db
          .prepare(`SELECT id, name FROM topics WHERE id = ? AND owner_id = ?`)
          .get(String(body.topicId), studentId) as
          | { id: string; name: string }
          | undefined;
        if (top) {
          topicId = top.id;
          topicName = top.name;
        }
      }
    } else if (typeof body.topicName === 'string' && body.topicName.trim()) {
      topicName = body.topicName.trim();
    }

    const status = [
      'Pending',
      'In Progress',
      'Completed',
      'Missed',
      'Skipped',
    ].includes(String(body.status))
      ? String(body.status)
      : String(existing.status);

    const completedAt: string | null =
      status === 'Completed'
        ? (body.completedAt ? String(body.completedAt) : null) ??
          (existing.completed_at ? String(existing.completed_at) : null) ??
          new Date().toISOString()
        : status === 'Pending'
          ? null
          : existing.completed_at
            ? String(existing.completed_at)
            : null;

    const durationMinutes = body.durationMinutes
      ? Math.max(5, Number(body.durationMinutes))
      : Number(existing.duration_minutes);

    const actualDurationMinutes: number | null =
      body.actualDurationMinutes !== undefined
        ? body.actualDurationMinutes !== null
          ? Number(body.actualDurationMinutes)
          : null
        : status === 'Completed' && existing.actual_duration_minutes === null
          ? durationMinutes
          : existing.actual_duration_minutes !== null &&
              existing.actual_duration_minutes !== undefined
            ? Number(existing.actual_duration_minutes)
            : null;

    db.prepare(
      `UPDATE study_sessions SET
        subject_id = ?, topic_id = ?, subject_name = ?, topic_name = ?,
        weekday = ?, scheduled_date = ?, start_time = ?, end_time = ?,
        duration_minutes = ?, study_objective = ?, status = ?, completed_at = ?,
        actual_duration_minutes = ?, feedback = ?
       WHERE id = ? AND owner_id = ?`
    ).run(
      subjectId,
      topicId,
      subjectName,
      topicName,
      body.weekday ? String(body.weekday) : String(existing.weekday),
      body.scheduledDate
        ? String(body.scheduledDate)
        : String(existing.scheduled_date),
      body.startTime ? String(body.startTime) : String(existing.start_time),
      body.endTime ? String(body.endTime) : String(existing.end_time),
      durationMinutes,
      body.studyObjective !== undefined
        ? String(body.studyObjective)
        : String(existing.study_objective ?? ''),
      status,
      completedAt,
      actualDurationMinutes,
      body.feedback !== undefined
        ? String(body.feedback)
        : String(existing.feedback ?? ''),
      sessionId,
      studentId
    );

    if (topicId) {
      const topicRow = db
        .prepare(`SELECT completion_status FROM topics WHERE id = ? AND owner_id = ?`)
        .get(topicId, studentId) as { completion_status: string } | undefined;

      if (topicRow) {
        if (status === 'Completed') {
          const nextTopicStatus = advanceTopicStatusOnSessionComplete(
            topicRow.completion_status,
            body.markTopicCompleted === true
          );
          db.prepare(
            `UPDATE topics SET last_studied_at = ?, completion_status = ? WHERE id = ? AND owner_id = ?`
          ).run(new Date().toISOString(), nextTopicStatus, topicId, studentId);
        } else if (
          status === 'In Progress' &&
          (topicRow.completion_status === 'Pending' ||
            topicRow.completion_status === 'Not Started')
        ) {
          db.prepare(
            `UPDATE topics SET completion_status = 'In Progress' WHERE id = ? AND owner_id = ?`
          ).run(topicId, studentId);
        }
      }
    }

    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.delete(
  '/sessions/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const sessionId = String(req.params.id);
    const info = db
      .prepare(`DELETE FROM study_sessions WHERE id = ? AND owner_id = ?`)
      .run(sessionId, studentId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    res.json(loadStudentWorkspace(studentId));
  }
);

// Resources CRUD
apiRouter.post('/resources', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.studentId!;
  const body = req.body ?? {};
  const subjectId = String(body.subjectId ?? '');
  const title = String(body.title ?? '').trim();
  const url = String(body.url ?? '').trim();

  const sub = db
    .prepare(`SELECT id FROM subjects WHERE id = ? AND owner_id = ?`)
    .get(subjectId, studentId);
  if (!sub || !title || !url) {
    res.status(400).json({ error: 'Subject, title, and URL are required.' });
    return;
  }

  let parsedProtocol = '';
  try {
    parsedProtocol = new URL(url).protocol;
  } catch {
    res.status(400).json({ error: 'Resource URL must be valid.' });
    return;
  }
  if (parsedProtocol !== 'https:' && parsedProtocol !== 'http:') {
    res.status(400).json({ error: 'Only http and https URLs are permitted.' });
    return;
  }

  db.prepare(
    `INSERT INTO saved_resources (
      id, owner_id, subject_id, topic_id, title, channel, url,
      thumbnail_url, duration, category, is_search_based, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    studentId,
    subjectId,
    body.topicId ? String(body.topicId) : null,
    title,
    String(body.channel ?? 'YouTube Search'),
    url,
    body.thumbnailUrl ? String(body.thumbnailUrl) : null,
    body.duration ? String(body.duration) : null,
    String(body.category ?? 'Complete Topic Tutorials'),
    body.isSearchBased ? 1 : 0,
    new Date().toISOString()
  );

  res.status(201).json(loadStudentWorkspace(studentId));
});

apiRouter.delete(
  '/resources/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const resourceId = String(req.params.id);
    db.prepare(`DELETE FROM saved_resources WHERE id = ? AND owner_id = ?`).run(
      resourceId,
      studentId
    );
    res.json(loadStudentWorkspace(studentId));
  }
);

// Notifications
apiRouter.patch(
  '/notifications/:id',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const notifId = String(req.params.id);
    db.prepare(
      `UPDATE notifications SET read_status = ? WHERE id = ? AND owner_id = ?`
    ).run(req.body?.readStatus ? 1 : 0, notifId, studentId);
    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.post(
  '/notifications/mark-all-read',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    db.prepare(`UPDATE notifications SET read_status = 1 WHERE owner_id = ?`).run(
      studentId
    );
    res.json(loadStudentWorkspace(studentId));
  }
);

apiRouter.post(
  '/notifications/sync',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const nowIso = new Date().toISOString();
    const existingRows = db
      .prepare(`SELECT title, scheduled_time FROM notifications WHERE owner_id = ?`)
      .all(studentId) as { title: string; scheduled_time: string }[];
    const seen = new Set(
      existingRows.map((r) => `${r.title}::${r.scheduled_time}`)
    );

    const insertStmt = db.prepare(
      `INSERT INTO notifications (id, owner_id, type, title, message, scheduled_time, read_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    );

    for (const item of items.slice(0, 10)) {
      const title = String(item?.title ?? '').trim();
      const message = String(item?.message ?? '').trim();
      const scheduledTime = String(item?.scheduledTime ?? nowIso);
      const key = `${title}::${scheduledTime}`;
      if (!title || !message || seen.has(key)) continue;
      seen.add(key);
      insertStmt.run(
        crypto.randomUUID(),
        studentId,
        String(item?.type ?? 'session'),
        title,
        message,
        scheduledTime,
        nowIso
      );
    }

    res.json(loadStudentWorkspace(studentId));
  }
);

// Direct YouTube search URL recommendations (no external paid API or API key required)
apiRouter.get(
  '/youtube/search',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const subjectName = String(req.query.subject ?? '').trim();
    const topicName = String(req.query.topic ?? '').trim();
    const category = (String(req.query.category ?? 'Complete Topic Tutorials') ||
      'Complete Topic Tutorials') as ResourceCategory;

    const query = buildYouTubeSearchQuery(subjectName, topicName, category);
    const searchUrl = buildYouTubeSearchUrl(subjectName, topicName, category);

    res.json({
      searchUrl,
      query,
    });
  }
);

// AI Automatic Syllabus Generator (Option A)
apiRouter.post(
  '/ai/generate-syllabus',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const subjectName = String(req.body?.subjectName ?? '').trim();
    if (!subjectName) {
      res.status(400).json({ error: 'Please enter a subject name first.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        configured: false,
        error:
          'Gemini API key is not configured on the server. Set GEMINI_API_KEY in AI Studio Secrets or enter topics manually.',
      });
      return;
    }

    const workspace = loadStudentWorkspace(studentId);
    const course =
      String(req.body?.course ?? workspace?.student.course ?? 'B.Tech').trim();
    const semester =
      Number(req.body?.currentSemester ?? workspace?.student.currentSemester ?? 1);

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate a structured, realistic college syllabus for the subject "${subjectName}" for a ${course} student currently in Semester ${semester}.
Organize into logical units (Unit 1, Unit 2, etc.), chapters, specific study topics, concrete subtopics, realistic difficulty ratings ('Very Easy', 'Easy', 'Moderate', 'Difficult', or 'Very Difficult'), estimatedMinutes (25-90), and any prerequisite topic name within this subject (or empty string if foundational).
Produce 8 to 18 distinct, specific, non-duplicate topics tailored specifically to ${subjectName} at ${course} Semester ${semester} level.`,
        config: {
          systemInstruction:
            'You are an expert university curriculum designer. Generate an accurate, practical, duplicate-free college syllabus organized by units, chapters, topics, and subtopics. Return valid JSON matching the schema.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedSubjectCode: { type: Type.STRING },
              summary: { type: Type.STRING },
              topics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    unitTitle: { type: Type.STRING },
                    chapterTitle: { type: Type.STRING },
                    name: { type: Type.STRING },
                    subtopics: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    difficulty: { type: Type.STRING },
                    estimatedMinutes: { type: Type.INTEGER },
                    prerequisites: { type: Type.STRING },
                  },
                  required: [
                    'unitTitle',
                    'chapterTitle',
                    'name',
                    'subtopics',
                    'difficulty',
                    'estimatedMinutes',
                    'prerequisites',
                  ],
                },
              },
            },
            required: ['suggestedSubjectCode', 'summary', 'topics'],
          },
        },
      });

      const rawJson = response.text?.trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'AI returned an empty syllabus response. Please try again or add topics manually.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        suggestedSubjectCode?: string;
        summary?: string;
        topics?: Array<Record<string, unknown>>;
      };

      const seen = new Set<string>();
      const cleanedTopics = (parsed.topics ?? [])
        .map((t) => {
          const name = String(t.name ?? '').trim();
          const diff = ALLOWED_TOPIC_DIFFICULTIES.includes(String(t.difficulty))
            ? String(t.difficulty)
            : 'Moderate';
          return {
            unitTitle: String(t.unitTitle ?? 'Unit 1').trim(),
            chapterTitle: String(t.chapterTitle ?? '').trim(),
            name,
            subtopics: Array.isArray(t.subtopics)
              ? t.subtopics
                  .map((s) => String(s ?? '').trim())
                  .filter(Boolean)
                  .slice(0, 6)
              : [],
            difficulty: diff,
            estimatedMinutes: Math.min(
              120,
              Math.max(20, Number(t.estimatedMinutes) || 45)
            ),
            prerequisites: String(t.prerequisites ?? '').trim(),
          };
        })
        .filter((t) => {
          if (!t.name) return false;
          const norm = t.name.toLowerCase();
          if (seen.has(norm)) return false;
          seen.add(norm);
          return true;
        });

      if (cleanedTopics.length === 0) {
        res.status(422).json({
          error:
            'Could not produce structured topics for this subject. Please verify the subject name or add topics manually.',
        });
        return;
      }

      res.json({
        subjectName,
        suggestedSubjectCode: String(parsed.suggestedSubjectCode ?? '').trim(),
        summary: String(
          parsed.summary ??
            `Structured ${cleanedTopics.length}-topic syllabus for ${subjectName}.`
        ),
        topics: cleanedTopics,
      });
    } catch (err) {
      console.error('Generate syllabus error:', err);
      res.status(502).json({
        error:
          'Unable to generate syllabus from AI right now. Check your Gemini API key or add topics manually.',
      });
    }
  }
);

// AI Syllabus PDF Extraction (Option B)
apiRouter.post(
  '/ai/parse-syllabus-pdf',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const fileName = String(req.body?.fileName ?? 'syllabus.pdf').trim();
    const rawBase64 = String(req.body?.base64Data ?? '').trim();
    const subjectNameHint = String(req.body?.subjectNameHint ?? '').trim();

    if (!rawBase64) {
      res.status(400).json({
        error: 'No PDF file content was received. Please select a valid PDF file.',
      });
      return;
    }

    const base64Clean = rawBase64.replace(/^data:application\/pdf;base64,/i, '');
    let pdfBytes: Buffer;
    try {
      pdfBytes = Buffer.from(base64Clean, 'base64');
    } catch {
      res.status(400).json({ error: 'Uploaded file is not valid base64 PDF data.' });
      return;
    }

    if (pdfBytes.length < 100 || pdfBytes.length > 10 * 1024 * 1024) {
      res.status(400).json({
        error: 'PDF file must be between 100 bytes and 10 MB.',
      });
      return;
    }

    if (!pdfBytes.subarray(0, 8).toString('utf8').includes('%PDF')) {
      res.status(400).json({
        error:
          'The uploaded file does not appear to be a valid PDF document. Please upload a .pdf syllabus or add topics manually.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        configured: false,
        error:
          'Gemini API key is not configured on the server, so PDF syllabus extraction cannot run. Set GEMINI_API_KEY in AI Studio Secrets or enter topics manually.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Clean,
            },
          },
          {
            text: `Extract the structured college syllabus from this uploaded PDF file ("${fileName}"${subjectNameHint ? `, subject hint: "${subjectNameHint}"` : ''}).
Identify:
1. Subject name and subject code if visible in the document.
2. Units, chapters, topics, and subtopics preserving the syllabus's original unit/chapter structure.
3. Deduplicate repeated topic names and ignore administrative boilerplate (credit tables, grading rubrics, attendance rules, textbook ISBN lists).
4. Assign realistic difficulty ('Very Easy', 'Easy', 'Moderate', 'Difficult', 'Very Difficult'), estimatedMinutes (25-90), and any prerequisite topic name.`,
          },
        ],
        config: {
          systemInstruction:
            'You are a careful academic syllabus parser. Extract real units, chapters, topics, and subtopics directly from the attached PDF. Never invent unrelated topics. If the PDF contains no readable syllabus topics, return an empty topics array.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedSubjectName: { type: Type.STRING },
              detectedSubjectCode: { type: Type.STRING },
              summary: { type: Type.STRING },
              topics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    unitTitle: { type: Type.STRING },
                    chapterTitle: { type: Type.STRING },
                    name: { type: Type.STRING },
                    subtopics: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    difficulty: { type: Type.STRING },
                    estimatedMinutes: { type: Type.INTEGER },
                    prerequisites: { type: Type.STRING },
                  },
                  required: [
                    'unitTitle',
                    'chapterTitle',
                    'name',
                    'subtopics',
                    'difficulty',
                    'estimatedMinutes',
                    'prerequisites',
                  ],
                },
              },
            },
            required: [
              'detectedSubjectName',
              'detectedSubjectCode',
              'summary',
              'topics',
            ],
          },
        },
      });

      const rawJson = response.text?.trim();
      if (!rawJson) {
        res.status(422).json({
          error:
            'Unable to extract readable text from this PDF. It may be blank or scanned as low-contrast images — please add topics manually.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        detectedSubjectName?: string;
        detectedSubjectCode?: string;
        summary?: string;
        topics?: Array<Record<string, unknown>>;
      };

      const seen = new Set<string>();
      const cleanedTopics = (parsed.topics ?? [])
        .map((t) => {
          const name = String(t.name ?? '').trim();
          const diff = ALLOWED_TOPIC_DIFFICULTIES.includes(String(t.difficulty))
            ? String(t.difficulty)
            : 'Moderate';
          return {
            unitTitle: String(t.unitTitle ?? 'Unit 1').trim(),
            chapterTitle: String(t.chapterTitle ?? '').trim(),
            name,
            subtopics: Array.isArray(t.subtopics)
              ? t.subtopics
                  .map((s) => String(s ?? '').trim())
                  .filter(Boolean)
                  .slice(0, 8)
              : [],
            difficulty: diff,
            estimatedMinutes: Math.min(
              120,
              Math.max(20, Number(t.estimatedMinutes) || 45)
            ),
            prerequisites: String(t.prerequisites ?? '').trim(),
          };
        })
        .filter((t) => {
          if (!t.name) return false;
          const norm = t.name.toLowerCase();
          if (seen.has(norm)) return false;
          seen.add(norm);
          return true;
        });

      if (cleanedTopics.length === 0) {
        res.status(422).json({
          error:
            'No syllabus topics could be extracted from this PDF. Please verify the file contains readable syllabus units or enter topics manually.',
        });
        return;
      }

      res.json({
        detectedSubjectName: String(
          parsed.detectedSubjectName || subjectNameHint || ''
        ).trim(),
        detectedSubjectCode: String(parsed.detectedSubjectCode ?? '').trim(),
        summary: String(
          parsed.summary ??
            `Extracted ${cleanedTopics.length} topics from ${fileName}.`
        ),
        topics: cleanedTopics,
      });
    } catch (err) {
      console.error('Parse PDF syllabus error:', err);
      res.status(502).json({
        error:
          'Failed to extract syllabus from the PDF right now. You can retry or enter topics manually below.',
      });
    }
  }
);

// Gemini AI Study Assistant (strictly grounded in authenticated student's syllabus, weaknesses & daily plan)
apiRouter.post(
  '/ai/assistant',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const studentId = req.studentId!;
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please enter a study question.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        configured: false,
        error:
          'Gemini API access is not configured on the server. Set GEMINI_API_KEY in AI Studio Secrets to enable the AI Study Assistant.',
      });
      return;
    }

    const workspace = loadStudentWorkspace(studentId);
    if (!workspace) {
      res.status(404).json({ error: 'Student workspace not found.' });
      return;
    }

    const weaknessReport = generateWeaknessReport(
      workspace.subjects,
      workspace.topics,
      workspace.exams,
      workspace.sessions
    );
    const syllabusProgress = computeSyllabusProgress(
      workspace.subjects,
      workspace.topics
    );
    const dailyRecs = generateDailyRecommendations({
      subjects: workspace.subjects,
      topics: workspace.topics,
      exams: workspace.exams,
      availability: workspace.availability,
      sessions: workspace.sessions,
      dailyTargetMinutes: workspace.student.dailyTargetMinutes,
      preferredStudyDuration: workspace.student.preferredStudyDuration,
    });

    const contextPayload = {
      today: {
        date: dailyRecs.dateISO,
        weekday: dailyRecs.weekday,
        targetMinutes: dailyRecs.targetMinutes,
        completedTodayMinutes: dailyRecs.completedTodayMinutes,
      },
      student: {
        name: workspace.student.name,
        course: workspace.student.course,
        currentSemester: workspace.student.currentSemester,
        preferredPeriod: workspace.student.preferredPeriod,
        preferredStudyDurationMinutes: workspace.student.preferredStudyDuration,
      },
      syllabusProgress,
      dailyRecommendations: dailyRecs.recommendations,
      syllabusBySubject: workspace.subjects.map((s) => ({
        name: s.name,
        code: s.subjectCode,
        difficulty: s.difficulty,
        confidenceLevel: s.confidenceLevel,
        examDate: s.examDate,
        topics: workspace.topics
          .filter((t) => t.subjectId === s.id)
          .map((t) => ({
            unitTitle: t.unitTitle || undefined,
            chapterTitle: t.chapterTitle || undefined,
            name: t.name,
            difficulty: t.difficulty,
            status: t.completionStatus,
            needsPractice: Boolean(t.needsPractice),
            subtopics: t.subtopics?.length ? t.subtopics : undefined,
            prerequisites: t.prerequisites || undefined,
          })),
      })),
      prioritizedTopics: weaknessReport.prioritizedTopics.slice(0, 12),
      exams: workspace.exams.map((e) => ({
        examName: e.examName,
        examDate: e.examDate,
        examType: e.examType,
        prepStatus: e.prepStatus,
        subject:
          workspace.subjects.find((s) => s.id === e.subjectId)?.name ?? 'Subject',
      })),
      availability: workspace.availability.map((a) => ({
        weekday: a.weekday,
        startTime: a.startTime,
        endTime: a.endTime,
      })),
      upcomingSessions: workspace.sessions
        .filter((s) => !s.isBreak && s.status === 'Pending')
        .slice(0, 10)
        .map((s) => ({
          weekday: s.weekday,
          scheduledDate: s.scheduledDate,
          startTime: s.startTime,
          endTime: s.endTime,
          subjectName: s.subjectName,
          topicName: s.topicName,
          priorityLabel: s.priorityLabel,
          studyObjective: s.studyObjective,
          reason: s.reason,
        })),
      completedSessionsCount: workspace.sessions.filter(
        (s) => !s.isBreak && s.status === 'Completed'
      ).length,
      missedSessionsCount: workspace.sessions.filter(
        (s) => !s.isBreak && s.status === 'Missed'
      ).length,
    };

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Student context JSON:\n${JSON.stringify(contextPayload, null, 2)}\n\nStudent Question: ${question}`,
        config: {
          systemInstruction:
            'You are a syllabus-aware personal AI study mentor for the AI-Based Study Planner. Ground all recommendations, schedules, progress counts, and next-step advice strictly in the provided student context JSON (enrolled subjects, unit/topic syllabus, completion statuses, needsPractice flags, difficulty levels, exams, availability, and daily recommendations). You can also clearly explain concepts from any syllabus topic, generate focused practice questions with brief answer hints, produce concise revision notes, break down difficult topics, and advise on revision priority. Never invent fake exams, enrolled subjects, or progress numbers.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        configured: true,
        answer:
          response.text?.trim() ||
          'I could not generate a study recommendation right now. Please try rephrasing your question.',
      });
    } catch (err) {
      console.error('Gemini assistant error:', err);
      res.status(502).json({
        configured: true,
        error:
          'Unable to reach the Gemini service right now. Please verify your GEMINI_API_KEY configuration and try again.',
      });
    }
  }
);
