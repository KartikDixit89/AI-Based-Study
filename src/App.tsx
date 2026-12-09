import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Calendar,
  CalendarDays,
  Clock,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  X,
  Youtube,
} from 'lucide-react';
import type { NavSection, StudentWorkspace } from './types/study';
import { api } from './utils/api';
import { generateContextualReminders } from './utils/academic';
import {
  getActiveRememberedStudentId,
  loadSavedAccounts,
  syncSavedAccountWorkspace,
} from './utils/rememberedAccounts';
import { OnboardingWizard } from './components/OnboardingWizard';
import { DashboardView } from './components/DashboardView';
import { SubjectsView } from './components/SubjectsView';
import { WeaknessView } from './components/WeaknessView';
import { WeeklyPlannerView } from './components/WeeklyPlannerView';
import { ExamsView } from './components/ExamsView';
import { ResourcesView } from './components/ResourcesView';
import { HistoryView } from './components/HistoryView';
import { AvailabilityView } from './components/AvailabilityView';
import { AssistantView } from './components/AssistantView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'subjects', label: 'My Subjects', icon: BookOpen },
  { id: 'weakness', label: 'Weakness Analysis', icon: Activity },
  { id: 'planner', label: 'Weekly Study Plan', icon: CalendarDays },
  { id: 'exams', label: 'Exams & Deadlines', icon: Calendar },
  { id: 'resources', label: 'Learning Resources', icon: Youtube },
  { id: 'history', label: 'Study History', icon: History },
  { id: 'availability', label: 'Availability', icon: Clock },
  { id: 'assistant', label: 'AI Study Assistant', icon: MessageSquareText },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile & Settings', icon: Settings },
];

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [workspace, setWorkspace] = useState<StudentWorkspace | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const session = await api.getSession();
      if (session.authenticated && session.workspace) {
        syncSavedAccountWorkspace(session.workspace);
        setWorkspace(session.workspace);
        return;
      }

      const activeStudentId = getActiveRememberedStudentId();
      if (activeStudentId) {
        const savedAccount = loadSavedAccounts().find(
          (account) => account.studentId === activeStudentId
        );
        if (savedAccount) {
          try {
            const restoredWorkspace = await api.quickLogin(savedAccount);
            setWorkspace(restoredWorkspace);
            return;
          } catch {
            // Fall through to sign-in screen if quick login could not be restored
          }
        }
      }

      setWorkspace(null);
    } catch {
      setWorkspace(null);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Sync contextual reminders once on authentication
  useEffect(() => {
    if (!workspace) return;
    const reminders = generateContextualReminders({
      ownerId: workspace.student.id,
      subjects: workspace.subjects,
      topics: workspace.topics,
      exams: workspace.exams,
      sessions: workspace.sessions,
      dailyTargetMinutes: workspace.student.dailyTargetMinutes,
      reminderLeadMinutes: workspace.student.reminderLeadMinutes,
    });
    if (reminders.length > 0 && workspace.notifications.length <= 1) {
      api
        .syncNotifications(reminders)
        .then((updated) => setWorkspace(updated))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.student.id]);

  const unreadCount = useMemo(
    () =>
      workspace
        ? workspace.notifications.filter((n) => !n.readStatus).length
        : 0,
    [workspace]
  );

  const runMutation = async (
    fn: () => Promise<StudentWorkspace>
  ): Promise<boolean> => {
    setActionError(null);
    try {
      const updated = await fn();
      setWorkspace(updated);
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save changes.'
      );
      return false;
    }
  };

  const runVoidMutation = async (
    fn: () => Promise<StudentWorkspace>
  ): Promise<void> => {
    await runMutation(fn);
  };

  const handleLogout = async () => {
    await api.logout();
    setWorkspace(null);
    setActiveNav('dashboard');
    setMobileNavOpen(false);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#f4f7f8] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-teal-900">
          Loading AI-Based Study Planner...
        </div>
      </div>
    );
  }

  // Protected route gate: first page is always Multi-Step Student Signup / Auth
  if (!workspace) {
    return (
      <OnboardingWizard
        onAuthenticated={(ws) => {
          setWorkspace(ws);
          setActiveNav('dashboard');
        }}
      />
    );
  }

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeNav);

  return (
    <div className="min-h-screen bg-[#f4f7f8] text-slate-900 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-gradient-to-b from-[#041e27] via-[#072e3b] to-[#0b3e4f] text-cyan-50 shrink-0 border-r border-teal-900/70">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-teal-400 via-cyan-500 to-emerald-500 flex items-center justify-center text-slate-950 shadow-sm shrink-0">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-white truncate">
              AI-Based Study Planner
            </div>
            <div className="text-xs text-cyan-200/80 truncate">
              {workspace.student.course} · Sem {workspace.student.currentSemester}
            </div>
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 p-3 space-y-1 overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-teal-600 to-cyan-700 text-white shadow-sm'
                    : 'text-cyan-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-cyan-100/85 hover:bg-white/10 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 bg-gradient-to-b from-[#041e27] via-[#072e3b] to-[#0b3e4f] text-cyan-50 flex flex-col h-full">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-white">
                AI-Based Study Planner
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg text-cyan-100 hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav
              aria-label="Mobile navigation"
              className="flex-1 p-3 space-y-1 overflow-y-auto"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-gradient-to-r from-teal-600 to-cyan-700 text-white shadow-sm'
                        : 'text-cyan-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="text-xs font-mono font-bold text-emerald-300">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-cyan-100/85 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb / Section Title | Quick Action */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-600 truncate">
              <span className="font-semibold text-slate-900">
                {activeNavItem?.label ?? 'Dashboard'}
              </span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="text-slate-500">
                {workspace.student.name} ({workspace.student.rollNumber})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('planner')}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs"
            >
              Weekly Plan
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {actionError && (
            <div
              role="alert"
              className="mb-6 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {actionError}
            </div>
          )}

          {activeNav === 'dashboard' && (
            <DashboardView
              workspace={workspace}
              onUpdateSession={(id, patch) =>
                runVoidMutation(() => api.updateSession(id, patch))
              }
              onCreateSession={(payload) =>
                runVoidMutation(() => api.createSession(payload))
              }
              onNavigate={setActiveNav}
            />
          )}

          {activeNav === 'subjects' && (
            <SubjectsView
              workspace={workspace}
              onCreateSubject={(payload) =>
                runMutation(() => api.createSubject(payload))
              }
              onBulkAddTopics={(subjectId, payload) =>
                runMutation(async () => {
                  const res = await api.bulkAddSubjectTopics(subjectId, payload);
                  return res.workspace;
                })
              }
              onUpdateSubject={(id, patch) =>
                runMutation(() => api.updateSubject(id, patch))
              }
              onDeleteSubject={(id) =>
                runMutation(() => api.deleteSubject(id))
              }
              onCreateTopic={(payload) =>
                runMutation(() => api.createTopic(payload))
              }
              onUpdateTopic={(id, patch) =>
                runMutation(() => api.updateTopic(id, patch))
              }
              onDeleteTopic={(id) => runMutation(() => api.deleteTopic(id))}
              onUpdateExam={(id, patch) =>
                runMutation(() => api.updateExam(id, patch))
              }
            />
          )}

          {activeNav === 'weakness' && (
            <WeaknessView
              workspace={workspace}
              onUpdateSubject={(id, patch) =>
                runVoidMutation(() => api.updateSubject(id, patch))
              }
              onUpdateTopic={(id, patch) =>
                runVoidMutation(() => api.updateTopic(id, patch))
              }
              onRegeneratePlan={() => runVoidMutation(() => api.regeneratePlan())}
            />
          )}

          {activeNav === 'planner' && (
            <WeeklyPlannerView
              workspace={workspace}
              onRegeneratePlan={() => runVoidMutation(() => api.regeneratePlan())}
              onCreateSession={(payload) =>
                runVoidMutation(() => api.createSession(payload))
              }
              onUpdateSession={(id, patch) =>
                runVoidMutation(() => api.updateSession(id, patch))
              }
              onDeleteSession={(id) =>
                runVoidMutation(() => api.deleteSession(id))
              }
            />
          )}

          {activeNav === 'exams' && (
            <ExamsView
              workspace={workspace}
              onCreateExam={(payload) =>
                runMutation(() => api.createExam(payload))
              }
              onUpdateExam={(id, patch) =>
                runMutation(() => api.updateExam(id, patch))
              }
              onDeleteExam={(id) => runMutation(() => api.deleteExam(id))}
            />
          )}

          {activeNav === 'resources' && (
            <ResourcesView
              workspace={workspace}
              onSaveResource={(payload) =>
                runVoidMutation(() => api.saveResource(payload))
              }
              onDeleteResource={(id) =>
                runVoidMutation(() => api.deleteResource(id))
              }
            />
          )}

          {activeNav === 'history' && (
            <HistoryView
              workspace={workspace}
              onUpdateSession={(id, patch) =>
                runVoidMutation(() => api.updateSession(id, patch))
              }
            />
          )}

          {activeNav === 'availability' && (
            <AvailabilityView
              workspace={workspace}
              onSaveAvailability={(windows) =>
                runVoidMutation(() => api.saveAvailability(windows))
              }
              onUpdateProfile={(patch) =>
                runVoidMutation(() => api.updateProfile(patch))
              }
              onRegeneratePlan={() => runVoidMutation(() => api.regeneratePlan())}
            />
          )}

          {activeNav === 'assistant' && <AssistantView workspace={workspace} />}

          {activeNav === 'notifications' && (
            <NotificationsView
              workspace={workspace}
              onUpdateProfile={(patch) =>
                runVoidMutation(() => api.updateProfile(patch))
              }
              onMarkRead={(id, readStatus) =>
                runVoidMutation(() => api.markNotificationRead(id, readStatus))
              }
              onMarkAllRead={() =>
                runVoidMutation(() => api.markAllNotificationsRead())
              }
              onSyncNotifications={(items) =>
                runVoidMutation(() => api.syncNotifications(items))
              }
            />
          )}

          {activeNav === 'profile' && (
            <ProfileView
              workspace={workspace}
              onUpdateProfile={(patch) =>
                runVoidMutation(() => api.updateProfile(patch))
              }
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>
    </div>
  );
}
