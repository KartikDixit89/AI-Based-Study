import React, { useState } from 'react';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import type { StudentProfile, StudentWorkspace } from '../types/study';
import { generateContextualReminders } from '../utils/academic';

interface NotificationsViewProps {
  workspace: StudentWorkspace;
  onUpdateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
  onMarkRead: (id: string, readStatus: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onSyncNotifications: (
    items: {
      type: string;
      title: string;
      message: string;
      scheduledTime: string;
    }[]
  ) => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  workspace,
  onUpdateProfile,
  onMarkRead,
  onMarkAllRead,
  onSyncNotifications,
}) => {
  const { student, subjects, topics, exams, sessions, notifications } =
    workspace;

  const [leadMinutes, setLeadMinutes] = useState(student.reminderLeadMinutes);
  const [browserStatus, setBrowserStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
  });

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserStatus('unsupported');
      return;
    }
    const perm = await window.Notification.requestPermission();
    setBrowserStatus(perm);
    await onUpdateProfile({
      browserNotificationsEnabled: perm === 'granted',
    });
    if (perm === 'granted') {
      new window.Notification('AI-Based Study Planner', {
        body: 'In-session study reminders are now enabled while the app is open.',
      });
    }
  };

  const handleRefreshReminders = async () => {
    const generated = generateContextualReminders({
      ownerId: student.id,
      subjects,
      topics,
      exams,
      sessions,
      dailyTargetMinutes: student.dailyTargetMinutes,
      reminderLeadMinutes: leadMinutes,
    });
    await onSyncNotifications(generated);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Daily Study Reminders & Notifications
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Stay ahead of upcoming sessions, exam deadlines, difficult topics,
            and missed study slots.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshReminders}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Reminders
          </button>
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold shadow-xs"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </button>
        </div>
      </div>

      {/* Settings Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label
            htmlFor="reminder-lead"
            className="block text-sm font-semibold text-slate-900 mb-1"
          >
            Session Reminder Lead Time
          </label>
          <p className="text-xs text-slate-500 mb-3">
            How early to notify you before a scheduled study session begins.
          </p>
          <div className="flex items-center gap-3">
            <select
              id="reminder-lead"
              value={leadMinutes}
              onChange={(e) => {
                const val = Number(e.target.value);
                setLeadMinutes(val);
                onUpdateProfile({ reminderLeadMinutes: val });
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              <option value={5}>5 minutes before</option>
              <option value={10}>10 minutes before</option>
              <option value={15}>15 minutes before</option>
              <option value={30}>30 minutes before</option>
              <option value={60}>60 minutes before</option>
            </select>
          </div>
        </div>

        <div>
          <div className="text-sm font-semibold text-slate-900 mb-1">
            Browser Notification Permission
          </div>
          <p className="text-xs text-slate-500 mb-3">
            {browserStatus === 'granted'
              ? 'Browser notifications are permitted while this tab is open. In-app reminders also appear below.'
              : browserStatus === 'denied'
                ? 'Browser notifications were blocked. In-app reminders will continue working inside the notification center.'
                : browserStatus === 'unsupported'
                  ? 'Browser notifications are unsupported in this browser. In-app reminders remain active.'
                  : 'Enable browser notifications for active-session alerts (in-app reminders always work even without permission).'}
          </p>
          {browserStatus !== 'granted' && browserStatus !== 'unsupported' && (
            <button
              type="button"
              onClick={handleRequestBrowserPermission}
              className="px-4 py-2 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold"
            >
              Enable Browser Notifications
            </button>
          )}
        </div>
      </section>

      {/* Notification Feed */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            In-App Notification Center ({notifications.length})
          </h2>
        </div>

        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No reminders yet. Click &ldquo;Refresh Reminders&rdquo; to generate
            alerts from your current schedule and upcoming exams.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  n.readStatus ? 'bg-white' : 'bg-teal-50/50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Bell
                    className={`w-4 h-4 mt-1 shrink-0 ${
                      n.readStatus ? 'text-slate-400' : 'text-teal-700'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {n.title}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkRead(n.id, !n.readStatus)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 shrink-0 self-start sm:self-auto"
                >
                  {n.readStatus ? 'Mark Unread' : 'Mark Read'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
