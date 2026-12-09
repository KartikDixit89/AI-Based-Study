import React, { useMemo, useState } from 'react';
import { Clock, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import type {
  AvailabilityWindow,
  StudentProfile,
  StudentWorkspace,
  StudyPeriod,
  Weekday,
} from '../types/study';
import {
  WEEKDAYS,
  formatTime12h,
  inferStudyPeriod,
  parseTimeToMinutes,
} from '../utils/academic';

interface AvailabilityViewProps {
  workspace: StudentWorkspace;
  onSaveAvailability: (
    windows: Omit<AvailabilityWindow, 'id' | 'ownerId'>[]
  ) => Promise<void>;
  onUpdateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
  onRegeneratePlan: () => Promise<void>;
}

export const AvailabilityView: React.FC<AvailabilityViewProps> = ({
  workspace,
  onSaveAvailability,
  onUpdateProfile,
  onRegeneratePlan,
}) => {
  const { student, availability } = workspace;

  const [windows, setWindows] = useState<
    {
      id: string;
      weekday: Weekday;
      startTime: string;
      endTime: string;
      preferredPeriod: StudyPeriod;
    }[]
  >(() => availability.map((a) => ({ ...a })));

  const [studyDuration, setStudyDuration] = useState(
    student.preferredStudyDuration
  );
  const [breakDuration, setBreakDuration] = useState(
    student.preferredBreakDuration
  );
  const [preferredPeriod, setPreferredPeriod] = useState<StudyPeriod>(
    student.preferredPeriod
  );

  const [newWeekday, setNewWeekday] = useState<Weekday>('Monday');
  const [newStart, setNewStart] = useState('17:00');
  const [newEnd, setNewEnd] = useState('19:00');
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const totalWeeklyHours = useMemo(() => {
    const mins = windows.reduce(
      (sum, w) =>
        sum +
        Math.max(
          0,
          parseTimeToMinutes(w.endTime) - parseTimeToMinutes(w.startTime)
        ),
      0
    );
    return (mins / 60).toFixed(1);
  }, [windows]);

  const handleAddWindow = () => {
    setError(null);
    setSavedMsg(null);
    const startMin = parseTimeToMinutes(newStart);
    const endMin = parseTimeToMinutes(newEnd);
    if (endMin - startMin < 20) {
      setError('End time must be at least 20 minutes after start time.');
      return;
    }
    const overlap = windows.some(
      (w) =>
        w.weekday === newWeekday &&
        startMin < parseTimeToMinutes(w.endTime) &&
        endMin > parseTimeToMinutes(w.startTime)
    );
    if (overlap) {
      setError(`This overlaps another availability slot on ${newWeekday}.`);
      return;
    }
    setWindows((prev) => [
      ...prev,
      {
        id: `win-${Date.now()}`,
        weekday: newWeekday,
        startTime: newStart,
        endTime: newEnd,
        preferredPeriod: inferStudyPeriod(newStart),
      },
    ]);
  };

  const handleSave = async (andRegenerate: boolean) => {
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await onUpdateProfile({
        preferredStudyDuration: studyDuration,
        preferredBreakDuration: breakDuration,
        preferredPeriod,
      });
      await onSaveAvailability(
        windows.map(({ weekday, startTime, endTime, preferredPeriod: p }) => ({
          weekday,
          startTime,
          endTime,
          preferredPeriod: p,
        }))
      );
      if (andRegenerate) {
        await onRegeneratePlan();
        setSavedMsg(
          'Availability saved and weekly timetable regenerated with your updated hours.'
        );
      } else {
        setSavedMsg('Study availability preferences saved.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Study Availability Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Configure your weekly study hours and session durations. Total
            available:{' '}
            <span className="font-semibold text-teal-700 tabular-nums">
              {totalWeeklyHours} hrs/week
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800"
          >
            <Save className="w-4 h-4" />
            Save Only
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold shadow-xs"
          >
            <RefreshCw className="w-4 h-4" />
            Save & Regenerate Plan
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      {savedMsg && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800"
        >
          {savedMsg}
        </div>
      )}

      {/* Session & Break Duration Settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="av-study-dur"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Study Session Duration
          </label>
          <select
            id="av-study-dur"
            value={studyDuration}
            onChange={(e) => setStudyDuration(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value={30}>30 minutes</option>
            <option value={45}>45 minutes</option>
            <option value={60}>60 minutes</option>
            <option value={90}>90 minutes</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="av-break-dur"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Break Duration
          </label>
          <select
            id="av-break-dur"
            value={breakDuration}
            onChange={(e) => setBreakDuration(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value={5}>5 minutes</option>
            <option value={10}>10 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={20}>20 minutes</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="av-pref-period"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Preferred Study Period
          </label>
          <select
            id="av-pref-period"
            value={preferredPeriod}
            onChange={(e) =>
              setPreferredPeriod(e.target.value as StudyPeriod)
            }
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="Morning">Morning</option>
            <option value="Afternoon">Afternoon</option>
            <option value="Evening">Evening</option>
          </select>
        </div>
      </section>

      {/* Add Availability Window */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900">
          Weekday Study Windows
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor="new-av-day"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Weekday
            </label>
            <select
              id="new-av-day"
              value={newWeekday}
              onChange={(e) => setNewWeekday(e.target.value as Weekday)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              {WEEKDAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="new-av-start"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Start Time
            </label>
            <input
              id="new-av-start"
              type="time"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label
              htmlFor="new-av-end"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              End Time
            </label>
            <input
              id="new-av-end"
              type="time"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
            />
          </div>
          <button
            type="button"
            onClick={handleAddWindow}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Slot
          </button>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {windows.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              No availability windows configured. Add at least one slot above.
            </div>
          ) : (
            windows.map((w) => (
              <div
                key={w.id}
                className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 text-sm">
                  <Clock className="w-4 h-4 text-teal-600" />
                  <span className="font-semibold text-slate-900 min-w-[92px]">
                    {w.weekday}
                  </span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    {formatTime12h(w.startTime)} – {formatTime12h(w.endTime)}
                  </span>
                  <span className="text-xs text-slate-500">
                    · {w.preferredPeriod}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    aria-label={`Edit start time for ${w.weekday}`}
                    value={w.startTime}
                    onChange={(e) =>
                      setWindows((prev) =>
                        prev.map((item) =>
                          item.id === w.id
                            ? {
                                ...item,
                                startTime: e.target.value,
                                preferredPeriod: inferStudyPeriod(
                                  e.target.value
                                ),
                              }
                            : item
                        )
                      )
                    }
                    className="px-2 py-1 text-xs rounded-md border border-slate-300"
                  />
                  <input
                    type="time"
                    aria-label={`Edit end time for ${w.weekday}`}
                    value={w.endTime}
                    onChange={(e) =>
                      setWindows((prev) =>
                        prev.map((item) =>
                          item.id === w.id
                            ? { ...item, endTime: e.target.value }
                            : item
                        )
                      )
                    }
                    className="px-2 py-1 text-xs rounded-md border border-slate-300"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${w.weekday} availability`}
                    onClick={() =>
                      setWindows((prev) =>
                        prev.filter((item) => item.id !== w.id)
                      )
                    }
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
