import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  NavSection,
  StudentWorkspace,
  StudySession,
  Weekday,
} from '../types/study';
import {
  WEEKDAYS,
  formatTime12h,
  getDaysUntilDate,
  getTodayWeekday,
  toISODate,
} from '../utils/academic';
import {
  computeSyllabusProgress,
  generateDailyRecommendations,
  type DailyTopicRecommendation,
} from '../utils/planner';

interface DashboardViewProps {
  workspace: StudentWorkspace;
  onUpdateSession: (
    id: string,
    patch: Partial<StudySession> & { markTopicCompleted?: boolean }
  ) => Promise<void>;
  onCreateSession: (
    payload: Partial<StudySession> & { markTopicCompleted?: boolean }
  ) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  onUpdateSession,
  onCreateSession,
  onNavigate,
}) => {
  const { student, subjects, topics, exams, availability, sessions } = workspace;
  const today = useMemo(() => new Date(), []);
  const todayISO = toISODate(today);
  const todayWeekday = getTodayWeekday(today);

  // Active focus timer state
  const [activeTimerSessionId, setActiveTimerSessionId] = useState<string | null>(
    null
  );
  const [activeRecFocus, setActiveRecFocus] =
    useState<DailyTopicRecommendation | null>(null);
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<StudySession | null>(
    null
  );
  const [rescheduleWeekday, setRescheduleWeekday] = useState<Weekday>('Monday');
  const [rescheduleStart, setRescheduleStart] = useState('17:00');
  const [rescheduleEnd, setRescheduleEnd] = useState('17:45');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!timerRunning || (!activeTimerSessionId && !activeRecFocus)) return;
    const interval = window.setInterval(() => {
      setTimerSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, activeTimerSessionId, activeRecFocus]);

  const studySessions = useMemo(
    () => sessions.filter((s) => !s.isBreak),
    [sessions]
  );

  const completedSessions = useMemo(
    () => studySessions.filter((s) => s.status === 'Completed'),
    [studySessions]
  );

  const totalCompletedMinutes = useMemo(
    () =>
      completedSessions.reduce(
        (sum, s) => sum + (s.actualDurationMinutes ?? s.durationMinutes),
        0
      ),
    [completedSessions]
  );

  const weeklyPlannedMinutes = useMemo(
    () => studySessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    [studySessions]
  );

  const weakSubjectsCount = useMemo(
    () => subjects.filter((s) => s.confidenceLevel === 'Weak').length,
    [subjects]
  );

  const syllabusProgress = useMemo(
    () => computeSyllabusProgress(subjects, topics),
    [subjects, topics]
  );

  const dailyRecommendations = useMemo(
    () =>
      generateDailyRecommendations({
        subjects,
        topics,
        exams,
        availability,
        sessions,
        dailyTargetMinutes: student.dailyTargetMinutes,
        preferredStudyDuration: student.preferredStudyDuration,
        now: today,
      }),
    [
      subjects,
      topics,
      exams,
      availability,
      sessions,
      student.dailyTargetMinutes,
      student.preferredStudyDuration,
      today,
    ]
  );

  const upcomingExamsList = useMemo(() => {
    return [...exams]
      .map((e) => ({
        exam: e,
        days: getDaysUntilDate(e.examDate, today),
        subject: subjects.find((s) => s.id === e.subjectId),
      }))
      .filter((x) => x.days !== null && x.days >= 0)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  }, [exams, subjects, today]);

  const nearestExam = upcomingExamsList[0] ?? null;

  const todayCompletedMinutes = useMemo(
    () =>
      completedSessions
        .filter((s) => s.scheduledDate === todayISO || s.weekday === todayWeekday)
        .reduce(
          (sum, s) => sum + (s.actualDurationMinutes ?? s.durationMinutes),
          0
        ),
    [completedSessions, todayISO, todayWeekday]
  );

  const overallProgressPct = useMemo(() => {
    if (topics.length === 0 && studySessions.length === 0) return 0;
    if (topics.length > 0) {
      return syllabusProgress.overallCompletionPct;
    }
    return studySessions.length > 0
      ? Math.round((completedSessions.length / studySessions.length) * 100)
      : 0;
  }, [topics.length, syllabusProgress.overallCompletionPct, studySessions.length, completedSessions.length]);

  const todaySchedule = useMemo(() => {
    const exactToday = studySessions.filter(
      (s) => s.scheduledDate === todayISO || s.weekday === todayWeekday
    );
    if (exactToday.length > 0) {
      return { isToday: true, weekday: todayWeekday, items: exactToday };
    }
    const nextPending = studySessions.find((s) => s.status === 'Pending');
    if (nextPending) {
      return {
        isToday: false,
        weekday: nextPending.weekday,
        items: studySessions.filter((s) => s.weekday === nextPending.weekday),
      };
    }
    return { isToday: true, weekday: todayWeekday, items: [] };
  }, [studySessions, todayISO, todayWeekday]);

  const handleStartStudying = async (session: StudySession) => {
    setActiveRecFocus(null);
    setActiveTimerSessionId(session.id);
    setTimerSecondsLeft(session.durationMinutes * 60);
    setTimerRunning(true);
    if (session.status === 'Pending') {
      await onUpdateSession(session.id, { status: 'In Progress' });
    }
  };

  const handleStartRecommendedTopic = async (rec: DailyTopicRecommendation) => {
    setBusyId(rec.topicId);
    try {
      const existingToday = studySessions.find(
        (s) =>
          s.topicId === rec.topicId &&
          s.status !== 'Completed' &&
          (s.scheduledDate === todayISO || s.weekday === todayWeekday)
      );
      if (existingToday) {
        await handleStartStudying(existingToday);
        return;
      }

      const now = new Date();
      const startH = String(now.getHours()).padStart(2, '0');
      const startM = String(now.getMinutes()).padStart(2, '0');
      const endDate = new Date(
        now.getTime() + rec.recommendedMinutes * 60 * 1000
      );
      const endH = String(endDate.getHours()).padStart(2, '0');
      const endM = String(endDate.getMinutes()).padStart(2, '0');

      setActiveTimerSessionId(null);
      setActiveRecFocus(rec);
      setTimerSecondsLeft(rec.recommendedMinutes * 60);
      setTimerRunning(true);

      await onCreateSession({
        subjectId: rec.subjectId,
        topicId: rec.topicId,
        subjectName: rec.subjectName,
        topicName: rec.topicName,
        weekday: todayWeekday,
        scheduledDate: todayISO,
        startTime: `${startH}:${startM}`,
        endTime: `${endH}:${endM}`,
        durationMinutes: rec.recommendedMinutes,
        priorityScore: rec.priorityScore,
        priorityLabel: rec.priorityLabel,
        reason: rec.reason,
        studyObjective: rec.studyObjective,
        isAiRecommended: true,
        status: 'In Progress',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteRecommendedTopic = async (
    rec: DailyTopicRecommendation
  ) => {
    setBusyId(rec.topicId);
    try {
      const matchingSession = studySessions.find(
        (s) =>
          s.topicId === rec.topicId &&
          s.status !== 'Completed' &&
          (s.scheduledDate === todayISO || s.weekday === todayWeekday)
      );
      if (matchingSession) {
        await onUpdateSession(matchingSession.id, {
          status: 'Completed',
          completedAt: new Date().toISOString(),
          actualDurationMinutes: matchingSession.durationMinutes,
          markTopicCompleted: true,
        });
      } else {
        const now = new Date();
        const startH = String(now.getHours()).padStart(2, '0');
        const startM = String(now.getMinutes()).padStart(2, '0');
        const endDate = new Date(
          now.getTime() + rec.recommendedMinutes * 60 * 1000
        );
        const endH = String(endDate.getHours()).padStart(2, '0');
        const endM = String(endDate.getMinutes()).padStart(2, '0');
        await onCreateSession({
          subjectId: rec.subjectId,
          topicId: rec.topicId,
          subjectName: rec.subjectName,
          topicName: rec.topicName,
          weekday: todayWeekday,
          scheduledDate: todayISO,
          startTime: `${startH}:${startM}`,
          endTime: `${endH}:${endM}`,
          durationMinutes: rec.recommendedMinutes,
          priorityScore: rec.priorityScore,
          priorityLabel: rec.priorityLabel,
          reason: rec.reason,
          studyObjective: rec.studyObjective,
          isAiRecommended: true,
          status: 'Completed',
          markTopicCompleted: true,
        });
      }
      if (activeRecFocus?.topicId === rec.topicId) {
        setTimerRunning(false);
        setActiveRecFocus(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkComplete = async (session: StudySession) => {
    setBusyId(session.id);
    try {
      await onUpdateSession(session.id, {
        status: 'Completed',
        completedAt: new Date().toISOString(),
        actualDurationMinutes: session.durationMinutes,
      });
      if (activeTimerSessionId === session.id) {
        setTimerRunning(false);
        setActiveTimerSessionId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSkip = async (session: StudySession) => {
    setBusyId(session.id);
    try {
      await onUpdateSession(session.id, { status: 'Skipped' });
      if (activeTimerSessionId === session.id) {
        setTimerRunning(false);
        setActiveTimerSessionId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const openReschedule = (session: StudySession) => {
    setRescheduleTarget(session);
    setRescheduleWeekday(session.weekday);
    setRescheduleStart(session.startTime);
    setRescheduleEnd(session.endTime);
  };

  const submitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBusyId(rescheduleTarget.id);
    try {
      await onUpdateSession(rescheduleTarget.id, {
        weekday: rescheduleWeekday,
        startTime: rescheduleStart,
        endTime: rescheduleEnd,
        status: 'Pending',
      });
      setRescheduleTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const activeTimerSession = activeTimerSessionId
    ? studySessions.find((s) => s.id === activeTimerSessionId)
    : null;

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Top Student Overview Banner */}
      <section className="bg-gradient-to-r from-[#04212b] via-[#0a3c4a] to-[#115e59] rounded-xl p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-cyan-200">
              {student.course} · Semester {student.currentSemester} of{' '}
              {student.semesterCount} ·{' '}
              {today.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              Welcome back, {student.name}
            </h1>
            <p className="text-sm text-teal-100 mt-1">
              Roll No: {student.rollNumber} · Today&apos;s target:{' '}
              <span className="font-semibold text-white tabular-nums">
                {todayCompletedMinutes}/{student.dailyTargetMinutes} min
              </span>{' '}
              · Syllabus:{' '}
              <span className="font-semibold text-white tabular-nums">
                {syllabusProgress.completedTopics}/{syllabusProgress.totalTopics} topics completed
              </span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 bg-white/10 border border-white/15 rounded-xl p-4 shrink-0">
            <div>
              <div className="text-xs text-cyan-200">Hours Completed</div>
              <div className="font-display text-xl font-bold tabular-nums mt-0.5">
                {(totalCompletedMinutes / 60).toFixed(1)}h
              </div>
            </div>
            <div>
              <div className="text-xs text-cyan-200">Next Exam</div>
              <div className="font-display text-xl font-bold tabular-nums mt-0.5">
                {nearestExam ? `${nearestExam.days}d` : 'None'}
              </div>
            </div>
            <div>
              <div className="text-xs text-cyan-200">Syllabus Progress</div>
              <div className="font-display text-xl font-bold tabular-nums mt-0.5">
                {overallProgressPct}%
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Active Study Focus Timer Bar */}
      {(activeTimerSession || activeRecFocus) && (
        <section className="bg-teal-50 border border-teal-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-teal-700 shrink-0" />
            <div>
              <div className="text-sm font-bold text-teal-950">
                Active Focus Session:{' '}
                {activeTimerSession
                  ? `${activeTimerSession.subjectName} — ${activeTimerSession.topicName}`
                  : `${activeRecFocus!.subjectName} — ${activeRecFocus!.topicName}`}
              </div>
              <div className="text-xs text-teal-800">
                Keep going! Mark complete when finished to advance topic
                progress and log your study time.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-2xl font-bold text-teal-950 tabular-nums">
              {formatTimer(timerSecondsLeft)}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-white text-xs font-semibold text-teal-900 hover:bg-teal-100"
            >
              {timerRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" /> Resume
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                activeTimerSession
                  ? handleMarkComplete(activeTimerSession)
                  : handleCompleteRecommendedTopic(activeRecFocus!)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Complete Now
            </button>
          </div>
        </section>
      )}

      {/* 6 Summary Cards */}
      <section
        aria-label="Study summary metrics"
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4"
      >
        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Subjects</span>
            <BookOpen className="w-4 h-4 text-teal-600" aria-hidden="true" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {subjects.length}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Weak Subjects</span>
            <AlertTriangle className="w-4 h-4 text-red-600" aria-hidden="true" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {weakSubjectsCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Remaining Topics</span>
            <Target className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {syllabusProgress.remainingTopics}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Completed Sessions</span>
            <CheckCircle2
              className="w-4 h-4 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {completedSessions.length}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Weekly Study Hours</span>
            <TrendingUp className="w-4 h-4 text-cyan-700" aria-hidden="true" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {(weeklyPlannedMinutes / 60).toFixed(1)}h
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Upcoming Exams</span>
            <Calendar className="w-4 h-4 text-teal-600" aria-hidden="true" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {upcomingExamsList.length}
          </div>
        </div>
      </section>

      {/* Remaining Syllabus Progress Indicator */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900">
            Remaining Syllabus Indicator
          </span>
          <span className="text-slate-600 tabular-nums">
            {syllabusProgress.completedTopics} completed ·{' '}
            {syllabusProgress.inProgressTopics} in progress ·{' '}
            {syllabusProgress.needsRevisionTopics} needs revision ·{' '}
            <strong className="text-slate-900">
              {syllabusProgress.remainingTopics} remaining
            </strong>{' '}
            of {syllabusProgress.totalTopics} topics
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-teal-600 to-emerald-600 rounded-full transition-all"
            style={{ width: `${syllabusProgress.overallCompletionPct}%` }}
          />
        </div>
      </section>

      {/* AI Recommended Topics for Today */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-700" aria-hidden="true" />
              AI Recommended Topics for Today ({todayWeekday})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Prioritized for {todayWeekday}, {todayISO} from your weak subjects,
              approaching exams, topic difficulty, and pending syllabus (
              {dailyRecommendations.remainingTargetMinutes} min remaining today).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
          >
            Manage Syllabus Topics →
          </button>
        </div>

        {dailyRecommendations.recommendations.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm text-slate-600">
              {topics.length === 0
                ? 'Add topics under My Subjects (or generate an AI syllabus) to receive personalized daily recommendations.'
                : 'All active syllabus topics are completed or revised for today! Flag a topic as "Needs Revision" if you want extra exam drills.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 text-white text-xs font-semibold"
            >
              Open My Subjects
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dailyRecommendations.recommendations.map((rec) => (
              <div
                key={rec.topicId}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">
                      {rec.subjectName}
                    </span>
                    {rec.unitTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{rec.unitTitle}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      ~{rec.recommendedMinutes} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        rec.priorityLabel === 'Critical'
                          ? 'text-red-700'
                          : rec.priorityLabel === 'High'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {rec.priorityLabel} Priority
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{rec.completionStatus}</span>
                  </div>

                  <div className="font-display text-base font-bold text-slate-900">
                    {rec.topicName}
                  </div>
                  <p className="text-xs text-teal-900 font-medium">
                    Objective: {rec.studyObjective}
                  </p>
                  <p className="text-xs text-slate-600">{rec.reason}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === rec.topicId}
                    onClick={() => handleStartRecommendedTopic(rec)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Start Studying
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rec.topicId}
                    onClick={() => handleCompleteRecommendedTopic(rec)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Mark Completed
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Today's Study Schedule */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Today&apos;s Study Schedule
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {todaySchedule.isToday
                ? `Sessions scheduled for ${todaySchedule.weekday}`
                : `No slots set for ${todayWeekday} — showing next scheduled day (${todaySchedule.weekday})`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
          >
            Open Full Weekly Timetable →
          </button>
        </div>

        {todaySchedule.items.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              No study sessions scheduled yet. Configure your weekly availability
              and generate your study plan.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
            >
              Generate Weekly Plan
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {todaySchedule.items.map((session) => (
              <div
                key={session.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700 tabular-nums">
                      {formatTime12h(session.startTime)} –{' '}
                      {formatTime12h(session.endTime)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {session.durationMinutes} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        session.priorityLabel === 'Critical'
                          ? 'text-red-700'
                          : session.priorityLabel === 'High'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      Priority: {session.priorityLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        session.status === 'Completed'
                          ? 'text-emerald-700'
                          : session.status === 'Skipped' ||
                              session.status === 'Missed'
                            ? 'text-slate-500'
                            : 'text-slate-700'
                      }`}
                    >
                      {session.status}
                    </span>
                  </div>

                  <div className="font-display text-base font-bold text-slate-900">
                    {session.subjectName} — {session.topicName}
                  </div>
                  {session.studyObjective && (
                    <p className="text-xs text-teal-900 font-medium">
                      Objective: {session.studyObjective}
                    </p>
                  )}
                  <p className="text-xs text-slate-600">{session.reason}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {session.status !== 'Completed' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === session.id}
                        onClick={() => handleStartStudying(session)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        Start Studying
                      </button>
                      <button
                        type="button"
                        disabled={busyId === session.id}
                        onClick={() => handleMarkComplete(session)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Mark Complete
                      </button>
                      <button
                        type="button"
                        disabled={busyId === session.id}
                        onClick={() => openReschedule(session)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        disabled={busyId === session.id}
                        onClick={() => handleSkip(session)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium whitespace-nowrap"
                      >
                        <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                        Skip Session
                      </button>
                    </>
                  )}
                  {session.status === 'Completed' && (
                    <span className="text-xs font-semibold text-emerald-700">
                      Completed
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reschedule Study Session"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-6">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Reschedule Session
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {rescheduleTarget.subjectName} — {rescheduleTarget.topicName}
            </p>
            <form onSubmit={submitReschedule} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="resched-day"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Weekday
                </label>
                <select
                  id="resched-day"
                  value={rescheduleWeekday}
                  onChange={(e) =>
                    setRescheduleWeekday(e.target.value as Weekday)
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="resched-start"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Start Time
                  </label>
                  <input
                    id="resched-start"
                    type="time"
                    value={rescheduleStart}
                    onChange={(e) => setRescheduleStart(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label
                    htmlFor="resched-end"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    End Time
                  </label>
                  <input
                    id="resched-end"
                    type="time"
                    value={rescheduleEnd}
                    onChange={(e) => setRescheduleEnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
