import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type {
  SessionStatus,
  StudentWorkspace,
  StudySession,
} from '../types/study';
import { WEEKDAYS, formatTime12h } from '../utils/academic';

interface HistoryViewProps {
  workspace: StudentWorkspace;
  onUpdateSession: (id: string, patch: Partial<StudySession>) => Promise<void>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  workspace,
  onUpdateSession,
}) => {
  const { sessions } = workspace;
  const [statusFilter, setStatusFilter] = useState<'All' | SessionStatus>(
    'All'
  );
  const [editingFeedbackId, setEditingFeedbackId] = useState<string | null>(
    null
  );
  const [feedbackDraft, setFeedbackDraft] = useState('');

  const studySessions = useMemo(
    () => sessions.filter((s) => !s.isBreak),
    [sessions]
  );

  const completed = useMemo(
    () => studySessions.filter((s) => s.status === 'Completed'),
    [studySessions]
  );
  const missed = useMemo(
    () =>
      studySessions.filter(
        (s) => s.status === 'Missed' || s.status === 'Skipped'
      ),
    [studySessions]
  );
  const pending = useMemo(
    () =>
      studySessions.filter(
        (s) => s.status === 'Pending' || s.status === 'In Progress'
      ),
    [studySessions]
  );

  const totalCompletedMinutes = useMemo(
    () =>
      completed.reduce(
        (sum, s) => sum + (s.actualDurationMinutes ?? s.durationMinutes),
        0
      ),
    [completed]
  );

  const weeklyChartData = useMemo(() => {
    return WEEKDAYS.map((day) => {
      const dayItems = studySessions.filter((s) => s.weekday === day);
      const completedMins = dayItems
        .filter((s) => s.status === 'Completed')
        .reduce(
          (sum, s) => sum + (s.actualDurationMinutes ?? s.durationMinutes),
          0
        );
      const plannedMins = dayItems.reduce(
        (sum, s) => sum + s.durationMinutes,
        0
      );
      return { day: day.slice(0, 3), completedMins, plannedMins };
    });
  }, [studySessions]);

  const maxChartMins = Math.max(
    60,
    ...weeklyChartData.map((d) => Math.max(d.completedMins, d.plannedMins))
  );

  const filteredSessions = useMemo(() => {
    if (statusFilter === 'All') return studySessions;
    return studySessions.filter((s) => s.status === statusFilter);
  }, [studySessions, statusFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Study Session History
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect completed, missed, and pending revision sessions along with
          total study time and weekly progress.
        </p>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Completed Sessions</div>
          <div className="font-display text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {completed.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Missed / Skipped</div>
          <div className="font-display text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {missed.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Sessions</div>
          <div className="font-display text-2xl font-bold text-teal-700 mt-1 tabular-nums">
            {pending.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Study Time</div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {(totalCompletedMinutes / 60).toFixed(1)} hrs
          </div>
        </div>
      </section>

      {/* Weekly Activity Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Weekly Study Activity (Completed vs Planned Minutes)
          </h2>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-teal-600 inline-block" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-slate-200 inline-block" />
              Planned
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4">
          {weeklyChartData.map((d) => {
            const plannedHeight = Math.round(
              (d.plannedMins / maxChartMins) * 120
            );
            const completedHeight = Math.round(
              (d.completedMins / maxChartMins) * 120
            );
            return (
              <div key={d.day} className="flex flex-col items-center gap-1.5">
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {d.completedMins}m
                </div>
                <div className="w-full max-w-[44px] h-32 bg-teal-50/40 rounded-lg flex items-end justify-center gap-1 p-1">
                  <div
                    className="w-3.5 rounded-t bg-slate-200"
                    style={{ height: `${Math.max(4, plannedHeight)}px` }}
                    title={`Planned: ${d.plannedMins} min`}
                  />
                  <div
                    className="w-3.5 rounded-t bg-gradient-to-t from-teal-700 to-cyan-500"
                    style={{ height: `${Math.max(4, completedHeight)}px` }}
                    title={`Completed: ${d.completedMins} min`}
                  />
                </div>
                <div className="text-xs font-medium text-slate-700">{d.day}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filter & Sessions Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Session Log ({filteredSessions.length})
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              ['All', 'Completed', 'Pending', 'Missed', 'Skipped'] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No sessions match this filter yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {filteredSessions.map((s) => (
              <div
                key={s.id}
                className="p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {s.weekday} ({s.scheduledDate})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {s.actualDurationMinutes ?? s.durationMinutes} min
                    </span>
                    {s.completedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Completed{' '}
                          {new Date(s.completedAt).toLocaleDateString()}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="font-semibold text-sm text-slate-900">
                    {s.subjectName} — {s.topicName}
                  </div>
                  {s.feedback && (
                    <p className="text-xs text-slate-600">
                      Notes: &ldquo;{s.feedback}&rdquo;
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      s.status === 'Completed'
                        ? 'text-emerald-700'
                        : s.status === 'Missed' || s.status === 'Skipped'
                          ? 'text-red-700'
                          : 'text-teal-700'
                    }`}
                  >
                    {s.status === 'Completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : s.status === 'Missed' || s.status === 'Skipped' ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    {s.status}
                  </span>

                  {s.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSession(s.id, {
                          status: 'Completed',
                          completedAt: new Date().toISOString(),
                          actualDurationMinutes: s.durationMinutes,
                        })
                      }
                      className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold"
                    >
                      Mark Complete
                    </button>
                  )}

                  {editingFeedbackId === s.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label="Session feedback"
                        value={feedbackDraft}
                        onChange={(e) => setFeedbackDraft(e.target.value)}
                        placeholder="Add reflection..."
                        className="px-2.5 py-1 text-xs rounded-md border border-slate-300"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateSession(s.id, {
                            feedback: feedbackDraft,
                          });
                          setEditingFeedbackId(null);
                        }}
                        className="px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFeedbackId(s.id);
                        setFeedbackDraft(s.feedback || '');
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      {s.feedback ? 'Edit Feedback' : 'Add Feedback'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
