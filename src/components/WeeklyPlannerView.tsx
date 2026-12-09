import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { StudentWorkspace, StudySession, Weekday } from '../types/study';
import {
  WEEKDAYS,
  formatDisplayDate,
  formatTime12h,
  getDateForWeekdayInWeek,
  getWeekStartMonday,
  parseTimeToMinutes,
} from '../utils/academic';
import { getWeeklyAvailableMinutes } from '../utils/planner';

interface WeeklyPlannerViewProps {
  workspace: StudentWorkspace;
  onRegeneratePlan: () => Promise<void>;
  onCreateSession: (payload: Partial<StudySession>) => Promise<void>;
  onUpdateSession: (id: string, patch: Partial<StudySession>) => Promise<void>;
  onDeleteSession: (id: string) => Promise<void>;
}

export const WeeklyPlannerView: React.FC<WeeklyPlannerViewProps> = ({
  workspace,
  onRegeneratePlan,
  onCreateSession,
  onUpdateSession,
  onDeleteSession,
}) => {
  const { subjects, topics, availability, sessions } = workspace;

  const [selectedDayFilter, setSelectedDayFilter] = useState<'All' | Weekday>(
    'All'
  );
  const [regenerating, setRegenerating] = useState(false);

  // Add/Edit Session Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(
    null
  );
  const [formWeekday, setFormWeekday] = useState<Weekday>('Monday');
  const [formSubjectId, setFormSubjectId] = useState<string>(
    subjects[0]?.id ?? ''
  );
  const [formTopicId, setFormTopicId] = useState<string>('');
  const [formStartTime, setFormStartTime] = useState('17:00');
  const [formEndTime, setFormEndTime] = useState('17:45');
  const [formError, setFormError] = useState<string | null>(null);

  const weeklyAvailableMins = useMemo(
    () => getWeeklyAvailableMinutes(availability),
    [availability]
  );

  const weeklyScheduledStudyMins = useMemo(
    () =>
      sessions
        .filter((s) => !s.isBreak)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [sessions]
  );

  const daysToDisplay = useMemo(
    () => (selectedDayFilter === 'All' ? WEEKDAYS : [selectedDayFilter]),
    [selectedDayFilter]
  );

  const openAddModal = (defaultDay: Weekday = 'Monday') => {
    setEditingSession(null);
    setFormWeekday(defaultDay);
    setFormSubjectId(subjects[0]?.id ?? '');
    setFormTopicId('');
    setFormStartTime('17:00');
    setFormEndTime('17:45');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (session: StudySession) => {
    setEditingSession(session);
    setFormWeekday(session.weekday);
    setFormSubjectId(
      session.subjectId === 'break' ? subjects[0]?.id ?? '' : session.subjectId
    );
    setFormTopicId(session.topicId ?? '');
    setFormStartTime(session.startTime);
    setFormEndTime(session.endTime);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const startMin = parseTimeToMinutes(formStartTime);
    const endMin = parseTimeToMinutes(formEndTime);
    if (endMin <= startMin) {
      setFormError('End time must be after start time.');
      return;
    }
    const durationMinutes = endMin - startMin;

    // Overlap check against other sessions on same weekday
    const overlap = sessions.some(
      (s) =>
        s.id !== editingSession?.id &&
        s.weekday === formWeekday &&
        startMin < parseTimeToMinutes(s.endTime) &&
        endMin > parseTimeToMinutes(s.startTime)
    );
    if (overlap) {
      setFormError(
        `This time overlaps another scheduled session on ${formWeekday}.`
      );
      return;
    }

    const weekMonday = getWeekStartMonday(new Date());
    const scheduledDate = getDateForWeekdayInWeek(formWeekday, weekMonday);

    if (editingSession) {
      await onUpdateSession(editingSession.id, {
        weekday: formWeekday,
        scheduledDate,
        subjectId: editingSession.isBreak ? 'break' : formSubjectId,
        topicId: editingSession.isBreak ? null : formTopicId || null,
        startTime: formStartTime,
        endTime: formEndTime,
        durationMinutes,
      });
    } else {
      if (!formSubjectId) {
        setFormError('Please select a subject.');
        return;
      }
      await onCreateSession({
        weekday: formWeekday,
        scheduledDate,
        subjectId: formSubjectId,
        topicId: formTopicId || null,
        startTime: formStartTime,
        endTime: formEndTime,
        durationMinutes,
        isBreak: false,
      });
    }

    setModalOpen(false);
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      await onRegeneratePlan();
    } finally {
      setRegenerating(false);
    }
  };

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === formSubjectId),
    [topics, formSubjectId]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            AI Weekly Study Planner
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Generated strictly within your weekly availability windows (
            <span className="font-semibold text-slate-800 tabular-nums">
              {(weeklyScheduledStudyMins / 60).toFixed(1)}h
            </span>{' '}
            scheduled of{' '}
            <span className="font-semibold text-slate-800 tabular-nums">
              {(weeklyAvailableMins / 60).toFixed(1)}h
            </span>{' '}
            available).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openAddModal('Monday')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Session
          </button>
          <button
            type="button"
            disabled={regenerating}
            onClick={handleRegenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold disabled:opacity-60 shadow-xs"
          >
            <RefreshCw
              className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`}
            />
            {regenerating ? 'Regenerating...' : 'Regenerate Weekly Plan'}
          </button>
        </div>
      </div>

      {/* Day Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-teal-50/80 border border-teal-100 rounded-lg overflow-x-auto">
        <button
          type="button"
          onClick={() => setSelectedDayFilter('All')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            selectedDayFilter === 'All'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Weekdays
        </button>
        {WEEKDAYS.map((day) => (
          <button
            key={day}
            type="button"
            onClick={() => setSelectedDayFilter(day)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              selectedDayFilter === day
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {day}
          </button>
        ))}
      </div>

      {/* Timetable by Weekday */}
      <div className="space-y-4">
        {daysToDisplay.map((day) => {
          const daySessions = sessions
            .filter((s) => s.weekday === day)
            .sort(
              (a, b) =>
                parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
            );
          const dayWindows = availability.filter((a) => a.weekday === day);

          return (
            <section
              key={day}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-teal-50/40 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {day}
                    {daySessions[0]?.scheduledDate
                      ? ` · ${formatDisplayDate(daySessions[0].scheduledDate)}`
                      : ''}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {dayWindows.length > 0
                      ? dayWindows
                          .map(
                            (w) =>
                              `${formatTime12h(w.startTime)} – ${formatTime12h(w.endTime)}`
                          )
                          .join(', ')
                      : 'No study hours configured'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openAddModal(day)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 self-start sm:self-auto"
                >
                  + Add {day} Slot
                </button>
              </div>

              {daySessions.length === 0 ? (
                <div className="p-5 text-xs text-slate-500">
                  No sessions scheduled on {day}.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {daySessions.map((session) => (
                    <div
                      key={session.id}
                      className={`px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        session.isBreak ? 'bg-slate-50/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums min-w-[148px] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-teal-600" />
                          <span>
                            {formatTime12h(session.startTime)} –{' '}
                            {formatTime12h(session.endTime)}
                          </span>
                        </div>

                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {session.subjectName} — {session.topicName}
                          </div>
                          {!session.isBreak && (
                            <div className="text-xs text-slate-500 mt-0.5 space-y-0.5">
                              <div>
                                {session.durationMinutes} min · Priority:{' '}
                                <span
                                  className={
                                    session.priorityLabel === 'Critical'
                                      ? 'text-red-700 font-semibold'
                                      : session.priorityLabel === 'High'
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-teal-700 font-medium'
                                  }
                                >
                                  {session.priorityLabel}
                                </span>{' '}
                                · {session.reason}
                              </div>
                              {session.studyObjective && (
                                <div className="text-teal-900 font-medium">
                                  Objective: {session.studyObjective}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!session.isBreak && session.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSession(session.id, {
                                status: 'Completed',
                                completedAt: new Date().toISOString(),
                                actualDurationMinutes: session.durationMinutes,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Complete
                          </button>
                        )}
                        {session.status === 'Completed' && (
                          <span className="text-xs font-semibold text-emerald-700 px-2">
                            Completed
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`Edit ${session.subjectName} session on ${day}`}
                          onClick={() => openEditModal(session)}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${session.subjectName} session on ${day}`}
                          onClick={() => onDeleteSession(session.id)}
                          className="p-1.5 rounded-md border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Add/Edit Session Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingSession ? 'Edit Study Session' : 'Add Study Session'}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {editingSession ? 'Edit Study Session' : 'Add Study Session'}
            </h2>
            {formError && (
              <div
                role="alert"
                className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {formError}
              </div>
            )}
            <form onSubmit={handleSaveSession} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="plan-weekday"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Weekday
                </label>
                <select
                  id="plan-weekday"
                  value={formWeekday}
                  onChange={(e) => setFormWeekday(e.target.value as Weekday)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {!editingSession?.isBreak && (
                <>
                  <div>
                    <label
                      htmlFor="plan-subject"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Subject
                    </label>
                    <select
                      id="plan-subject"
                      value={formSubjectId}
                      onChange={(e) => {
                        setFormSubjectId(e.target.value);
                        setFormTopicId('');
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="plan-topic"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Topic (Optional)
                    </label>
                    <select
                      id="plan-topic"
                      value={formTopicId}
                      onChange={(e) => setFormTopicId(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">Core Concepts & Revision</option>
                      {subjectTopics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.difficulty})
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="plan-start"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Start Time
                  </label>
                  <input
                    id="plan-start"
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label
                    htmlFor="plan-end"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    End Time
                  </label>
                  <input
                    id="plan-end"
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold"
                >
                  Save Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
