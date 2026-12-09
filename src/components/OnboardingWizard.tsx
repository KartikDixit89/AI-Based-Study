import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  LogIn,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  CourseType,
  ExamPrepStatus,
  ExamType,
  StudentWorkspace,
  StudyPeriod,
  SubjectDifficulty,
  TopicDifficulty,
  Weekday,
} from '../types/study';
import {
  COURSE_OPTIONS,
  SAMPLE_SUBJECT_TEMPLATES,
  WEEKDAYS,
  buildSemesterList,
  formatDisplayDate,
  formatTime12h,
  getCourseSemesterConfig,
  getDaysUntilDate,
  inferStudyPeriod,
  isValidISODate,
  parseTimeToMinutes,
  validateSignupStep1,
} from '../utils/academic';
import { api } from '../utils/api';
import {
  loadSavedAccounts,
  type SavedStudentAccount,
} from '../utils/rememberedAccounts';
import { ExamDateInput } from './ExamDateInput';

interface DraftTopic {
  id: string;
  name: string;
  difficulty: TopicDifficulty;
  difficultyReason: string;
}

interface DraftSubject {
  id: string;
  name: string;
  subjectCode: string;
  difficulty: SubjectDifficulty;
  credits: number | null;
  confidenceLevel: ConfidenceLevel;
  examDate: string;
  notes: string;
  isSample: boolean;
  topics: DraftTopic[];
}

interface DraftAvailability {
  id: string;
  weekday: Weekday;
  startTime: string;
  endTime: string;
  preferredPeriod: StudyPeriod;
}

interface DraftExam {
  id: string;
  subjectId: string;
  examName: string;
  examDate: string;
  examType: ExamType;
  prepStatus: ExamPrepStatus;
}

interface OnboardingWizardProps {
  onAuthenticated: (workspace: StudentWorkspace) => void;
}

const STEPS = [
  { num: 1, label: 'Student Info' },
  { num: 2, label: 'Semester' },
  { num: 3, label: 'Subjects' },
  { num: 4, label: 'Weaknesses' },
  { num: 5, label: 'Availability' },
  { num: 6, label: 'Exams & Plan' },
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  onAuthenticated,
}) => {
  const [savedAccounts, setSavedAccounts] = useState<SavedStudentAccount[]>(() =>
    loadSavedAccounts()
  );
  const [authMode, setAuthMode] = useState<'signup' | 'login'>(() =>
    loadSavedAccounts().length > 0 ? 'login' : 'signup'
  );
  const [step, setStep] = useState<number>(1);
  const [showConfirmSummary, setShowConfirmSummary] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [quickSigningInId, setQuickSigningInId] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // Login & remember preference state
  const [loginIdentifier, setLoginIdentifier] = useState(
    () => loadSavedAccounts()[0]?.email ?? ''
  );
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);

  // Step 1 state
  const [name, setName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [course, setCourse] = useState<CourseType | ''>('');
  const [step1Errors, setStep1Errors] = useState<Record<string, string>>({});

  // Step 2 state
  const [customSemesterCount, setCustomSemesterCount] = useState<number>(6);
  const [currentSemester, setCurrentSemester] = useState<number>(1);

  // Step 3 & 4 state
  const [subjects, setSubjects] = useState<DraftSubject[]>([]);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDifficulty, setSubDifficulty] =
    useState<SubjectDifficulty>('Moderate');
  const [subCredits, setSubCredits] = useState('4');
  const [subExamDate, setSubExamDate] = useState('');
  const [subNotes, setSubNotes] = useState('');
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4 topic input map per subject
  const [topicInputs, setTopicInputs] = useState<
    Record<string, { name: string; difficulty: TopicDifficulty; reason: string }>
  >({});

  // Step 5 state
  const [availability, setAvailability] = useState<DraftAvailability[]>([
    {
      id: 'av-mon',
      weekday: 'Monday',
      startTime: '17:00',
      endTime: '20:00',
      preferredPeriod: 'Evening',
    },
    {
      id: 'av-tue',
      weekday: 'Tuesday',
      startTime: '18:00',
      endTime: '21:00',
      preferredPeriod: 'Evening',
    },
    {
      id: 'av-wed',
      weekday: 'Wednesday',
      startTime: '16:00',
      endTime: '19:00',
      preferredPeriod: 'Afternoon',
    },
  ]);
  const [newWeekday, setNewWeekday] = useState<Weekday>('Thursday');
  const [newStartTime, setNewStartTime] = useState('17:00');
  const [newEndTime, setNewEndTime] = useState('19:30');
  const [preferredStudyDuration, setPreferredStudyDuration] =
    useState<number>(45);
  const [preferredBreakDuration, setPreferredBreakDuration] =
    useState<number>(15);
  const [preferredPeriod, setPreferredPeriod] =
    useState<StudyPeriod>('Evening');
  const [step5Error, setStep5Error] = useState<string | null>(null);

  // Step 6 state
  const [exams, setExams] = useState<DraftExam[]>([]);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examSubjectId, setExamSubjectId] = useState<string>('');
  const [examName, setExamName] = useState<string>('');
  const [examDate, setExamDate] = useState<string>('');
  const [examType, setExamType] = useState<ExamType>('Midterm');
  const [examPrepStatus, setExamPrepStatus] =
    useState<ExamPrepStatus>('In Progress');
  const [step6Error, setStep6Error] = useState<string | null>(null);

  const semesterConfig = useMemo(() => {
    const selectedCourse = (course || 'B.Tech') as CourseType;
    return getCourseSemesterConfig(selectedCourse, customSemesterCount);
  }, [course, customSemesterCount]);

  const semesterNumbers = useMemo(
    () => buildSemesterList(semesterConfig.defaultSemesters),
    [semesterConfig]
  );

  const totalWeeklyHours = useMemo(() => {
    const mins = availability.reduce((sum, w) => {
      return sum + Math.max(0, parseTimeToMinutes(w.endTime) - parseTimeToMinutes(w.startTime));
    }, 0);
    return (mins / 60).toFixed(1);
  }, [availability]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      setServerError('Please enter your email (or roll number) and password.');
      return;
    }
    setSubmitting(true);
    try {
      const workspace = await api.login(
        loginIdentifier.trim(),
        loginPassword,
        rememberDevice
      );
      setSavedAccounts(loadSavedAccounts());
      onAuthenticated(workspace);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to sign in.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickLogin = async (account: SavedStudentAccount) => {
    setServerError(null);
    setQuickSigningInId(account.studentId);
    try {
      const workspace = await api.quickLogin(account);
      setSavedAccounts(loadSavedAccounts());
      onAuthenticated(workspace);
    } catch (err) {
      setLoginIdentifier(account.email);
      setServerError(
        err instanceof Error
          ? err.message
          : 'Saved login expired. Please sign in with your password.'
      );
    } finally {
      setQuickSigningInId(null);
    }
  };

  const handleForgetAccount = async (account: SavedStudentAccount) => {
    const next = await api.forgetSavedAccount(account);
    setSavedAccounts(next);
    if (
      loginIdentifier.trim().toLowerCase() === account.email.toLowerCase() ||
      loginIdentifier.trim().toLowerCase() === account.rollNumber.toLowerCase()
    ) {
      setLoginIdentifier(next[0]?.email ?? '');
    }
  };

  const handleStep1Continue = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const result = validateSignupStep1({
      name,
      rollNumber,
      email,
      password,
      confirmPassword,
      course,
    });
    if (!result.valid) {
      setStep1Errors(result.errors as Record<string, string>);
      return;
    }
    setStep1Errors({});
    setSubmitting(true);
    try {
      const check = await api.checkUnique({
        email: email.trim(),
        rollNumber: rollNumber.trim(),
      });
      const errs: Record<string, string> = {};
      if (check.emailTaken) {
        errs.email = 'An account with this email address already exists.';
      }
      if (check.rollTaken) {
        errs.rollNumber = 'This university roll number is already registered.';
      }
      if (Object.keys(errs).length > 0) {
        setStep1Errors(errs);
        return;
      }

      const cfg = getCourseSemesterConfig(course as CourseType);
      setCustomSemesterCount(cfg.defaultSemesters);
      if (currentSemester > cfg.defaultSemesters) {
        setCurrentSemester(1);
      }
      setStep(2);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to validate account.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    setStep3Error(null);
    if (!subName.trim()) {
      setStep3Error('Please enter a subject name.');
      return;
    }
    if (subExamDate && !isValidISODate(subExamDate)) {
      setStep3Error('Please enter a valid exam date (YYYY-MM-DD).');
      return;
    }
    const parsedCredits = subCredits.trim() ? Number(subCredits) : null;
    if (editingSubjectId) {
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === editingSubjectId
            ? {
                ...s,
                name: subName.trim(),
                subjectCode: subCode.trim(),
                difficulty: subDifficulty,
                credits: parsedCredits,
                examDate: subExamDate,
                notes: subNotes.trim(),
              }
            : s
        )
      );
      setEditingSubjectId(null);
    } else {
      const newSub: DraftSubject = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: subName.trim(),
        subjectCode: subCode.trim(),
        difficulty: subDifficulty,
        credits: parsedCredits,
        confidenceLevel: 'Average',
        examDate: subExamDate,
        notes: subNotes.trim(),
        isSample: false,
        topics: [],
      };
      setSubjects((prev) => [...prev, newSub]);
    }
    setSubName('');
    setSubCode('');
    setSubDifficulty('Moderate');
    setSubCredits('4');
    setSubExamDate('');
    setSubNotes('');
  };

  const handleEditSubject = (sub: DraftSubject) => {
    setEditingSubjectId(sub.id);
    setSubName(sub.name);
    setSubCode(sub.subjectCode);
    setSubDifficulty(sub.difficulty);
    setSubCredits(sub.credits !== null ? String(sub.credits) : '');
    setSubExamDate(sub.examDate);
    setSubNotes(sub.notes);
  };

  const handleImportSampleSubjects = () => {
    setStep3Error(null);
    const existingNames = new Set(subjects.map((s) => s.name.toLowerCase()));
    const imported: DraftSubject[] = SAMPLE_SUBJECT_TEMPLATES.filter(
      (t) => !existingNames.has(t.name.toLowerCase())
    ).map((tpl, idx) => ({
      id: `sample-${Date.now()}-${idx}`,
      name: tpl.name,
      subjectCode: tpl.subjectCode,
      difficulty: tpl.difficulty,
      credits: tpl.credits,
      confidenceLevel: tpl.confidenceLevel,
      examDate: '',
      notes: 'Sample editable subject (not official university curriculum)',
      isSample: true,
      topics: tpl.sampleTopics.map((st, tIdx) => ({
        id: `sample-topic-${Date.now()}-${idx}-${tIdx}`,
        name: st.name,
        difficulty: st.difficulty,
        difficultyReason: '',
      })),
    }));
    if (imported.length === 0) {
      setStep3Error('All sample subjects are already added.');
      return;
    }
    setSubjects((prev) => [...prev, ...imported]);
  };

  const handleAddTopicToSubject = (subjectId: string) => {
    const draft = topicInputs[subjectId];
    if (!draft || !draft.name.trim()) return;
    const newTopic: DraftTopic = {
      id: `top-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: draft.name.trim(),
      difficulty: draft.difficulty || 'Moderate',
      difficultyReason: draft.reason?.trim() || '',
    };
    setSubjects((prev) =>
      prev.map((s) =>
        s.id === subjectId ? { ...s, topics: [...s.topics, newTopic] } : s
      )
    );
    setTopicInputs((prev) => ({
      ...prev,
      [subjectId]: { name: '', difficulty: 'Moderate', reason: '' },
    }));
  };

  const handleAddAvailabilityWindow = () => {
    setStep5Error(null);
    const startMin = parseTimeToMinutes(newStartTime);
    const endMin = parseTimeToMinutes(newEndTime);
    if (endMin - startMin < 20) {
      setStep5Error('End time must be at least 20 minutes after start time.');
      return;
    }
    const overlap = availability.some(
      (a) =>
        a.weekday === newWeekday &&
        startMin < parseTimeToMinutes(a.endTime) &&
        endMin > parseTimeToMinutes(a.startTime)
    );
    if (overlap) {
      setStep5Error(
        `This overlaps an existing availability slot on ${newWeekday}.`
      );
      return;
    }
    setAvailability((prev) => [
      ...prev,
      {
        id: `av-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        weekday: newWeekday,
        startTime: newStartTime,
        endTime: newEndTime,
        preferredPeriod: inferStudyPeriod(newStartTime),
      },
    ]);
  };

  const handleAddExam = (e: React.FormEvent) => {
    e.preventDefault();
    setStep6Error(null);
    const chosenSubjectId = examSubjectId || subjects[0]?.id || '';
    if (!chosenSubjectId) {
      setStep6Error('Please select a subject.');
      return;
    }
    if (!examName.trim() || !examDate) {
      setStep6Error('Examination name and date are required.');
      return;
    }
    if (!isValidISODate(examDate)) {
      setStep6Error('Please enter a valid examination date.');
      return;
    }
    if (editingExamId) {
      setExams((prev) =>
        prev.map((item) =>
          item.id === editingExamId
            ? {
                ...item,
                subjectId: chosenSubjectId,
                examName: examName.trim(),
                examDate,
                examType,
                prepStatus: examPrepStatus,
              }
            : item
        )
      );
      setEditingExamId(null);
    } else {
      setExams((prev) => [
        ...prev,
        {
          id: `ex-${Date.now()}`,
          subjectId: chosenSubjectId,
          examName: examName.trim(),
          examDate,
          examType,
          prepStatus: examPrepStatus,
        },
      ]);
    }
    setExamName('');
    setExamDate('');
  };

  const handleEditExam = (ex: DraftExam) => {
    setEditingExamId(ex.id);
    setExamSubjectId(ex.subjectId);
    setExamName(ex.examName);
    setExamDate(ex.examDate);
    setExamType(ex.examType);
    setExamPrepStatus(ex.prepStatus);
    setStep6Error(null);
  };

  const handleCompleteOnboarding = async () => {
    setServerError(null);
    setSubmitting(true);
    try {
      const workspace = await api.register(
        {
          name: name.trim(),
          rollNumber: rollNumber.trim(),
          email: email.trim(),
          password,
          confirmPassword,
          course,
          semesterCount: semesterConfig.defaultSemesters,
          currentSemester,
          preferredStudyDuration,
          preferredBreakDuration,
          preferredPeriod,
          subjects,
          exams,
          availability,
        },
        rememberDevice
      );
      setSavedAccounts(loadSavedAccounts());
      onAuthenticated(workspace);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : 'Unable to create your study plan.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7f8] text-slate-900 flex flex-col">
      {/* Top Bar Contract: Brand | Auth Switch | Help */}
      <header className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-3.5 sm:py-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#062730] via-[#0c5663] to-emerald-500 flex items-center justify-center text-white shadow-sm">
              <GraduationCap className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              AI-Based Study Planner
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-teal-50/90 border border-teal-100 rounded-lg w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setServerError(null);
              }}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                authMode === 'signup'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              New Student Signup
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setServerError(null);
              }}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                authMode === 'login'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              Student Sign In
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-8">
        <div className="max-w-5xl mx-auto">
          {authMode === 'login' ? (
            <div className="max-w-lg mx-auto bg-white border border-slate-200/90 rounded-xl shadow-sm p-6 sm:p-8 mt-6">
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Welcome back
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Sign in with your saved student profile or enter your university
                email or roll number to load your study timetable and progress.
              </p>

              {savedAccounts.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Saved Student Accounts on This Device
                  </div>
                  <div className="space-y-2">
                    {savedAccounts.map((acc) => {
                      const isLoadingQuick = quickSigningInId === acc.studentId;
                      return (
                        <div
                          key={acc.studentId}
                          className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 truncate">
                              <UserCheck
                                className="w-4 h-4 text-teal-700 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{acc.name}</span>
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5 truncate">
                              {acc.course} · Sem {acc.currentSemester} ·{' '}
                              {acc.rollNumber}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {acc.email}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={submitting || quickSigningInId !== null}
                              onClick={() => handleQuickLogin(acc)}
                              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                            >
                              {isLoadingQuick ? 'Signing in...' : 'Quick Sign In'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setLoginIdentifier(acc.email)}
                              aria-label={`Fill email for ${acc.name}`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
                            >
                              Fill
                            </button>
                            <button
                              type="button"
                              aria-label={`Forget saved login for ${acc.name}`}
                              onClick={() => handleForgetAccount(acc)}
                              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-500 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {serverError && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Email Address or Roll Number
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="student@university.edu or BT2026001"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>

                <label
                  htmlFor="login-remember-device"
                  className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer select-none"
                >
                  <input
                    id="login-remember-device"
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    Remember my login and study data on this device for 1-click
                    sign-in next time
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting || quickSigningInId !== null}
                  className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing in...' : 'Sign In to Dashboard'}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Hero & Progress Indicator */}
              <div className="bg-gradient-to-r from-[#04212b] via-[#0a3c4a] to-[#115e59] rounded-xl p-6 sm:p-8 text-white shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-cyan-200">
                      Step {step} of 6 · Student Onboarding
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
                      Build Your Personalized Academic Study Plan
                    </h1>
                    <p className="text-sm text-teal-100 mt-1 max-w-2xl">
                      Map your degree semester, subjects, topic weaknesses,
                      weekly study hours, and upcoming exam dates into a
                      realistic, editable revision timetable.
                    </p>
                  </div>
                  {course && (
                    <div className="bg-white/10 border border-white/15 rounded-lg px-4 py-3 text-sm shrink-0">
                      <div className="text-xs text-cyan-200">Active Setup</div>
                      <div className="font-semibold text-white">
                        {course}
                        {step >= 2 ? ` · Semester ${currentSemester}` : ''}
                      </div>
                    </div>
                  )}
                </div>

                {/* Progress Stepper */}
                <nav aria-label="Registration steps" className="mt-6">
                  <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {STEPS.map((s) => {
                      const isDone = step > s.num;
                      const isCurrent = step === s.num;
                      return (
                        <li
                          key={s.num}
                          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                            isCurrent
                              ? 'bg-white text-teal-950 shadow-xs'
                              : isDone
                                ? 'bg-teal-700/80 text-white'
                                : 'bg-white/10 text-cyan-100'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              isCurrent
                                ? 'bg-teal-700 text-white'
                                : isDone
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-white/15 text-cyan-100'
                            }`}
                          >
                            {isDone ? (
                              <Check className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              s.num
                            )}
                          </span>
                          <span className="truncate">{s.label}</span>
                        </li>
                      );
                    })}
                  </ol>
                </nav>
              </div>

              {serverError && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              {/* STEP 1: Student Information */}
              {step === 1 && (
                <section className="bg-white border border-slate-200/90 rounded-xl shadow-sm p-6 sm:p-8">
                  {savedAccounts.length > 0 && (
                    <div className="mb-5 p-3.5 rounded-xl bg-teal-50 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-sm text-teal-950">
                        Returning student? Saved login found on this device for{' '}
                        <span className="font-semibold">
                          {savedAccounts[0].name}
                        </span>{' '}
                        ({savedAccounts[0].rollNumber}).
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setServerError(null);
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Go to Quick Sign In
                      </button>
                    </div>
                  )}

                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Step 1: Student Information
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Create your student profile. Your roll number and email
                    uniquely identify your private study records.
                  </p>

                  <form
                    onSubmit={handleStep1Continue}
                    noValidate
                    className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5"
                  >
                    <div>
                      <label
                        htmlFor="signup-name"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Full Name
                      </label>
                      <input
                        id="signup-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g., Aarav Sharma"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {step1Errors.name && (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-roll"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        University Roll Number
                      </label>
                      <input
                        id="signup-roll"
                        type="text"
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value)}
                        placeholder="e.g., BT2026001"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {step1Errors.rollNumber && (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.rollNumber}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-email"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Email Address
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@university.edu"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {step1Errors.email && (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.email}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-course"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Course / Degree
                      </label>
                      <select
                        id="signup-course"
                        value={course}
                        onChange={(e) =>
                          setCourse(e.target.value as CourseType | '')
                        }
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        <option value="">Select your degree program</option>
                        {COURSE_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {step1Errors.course && (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.course}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-password"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Password
                      </label>
                      <input
                        id="signup-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 chars, upper, lower & number"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {step1Errors.password ? (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.password}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-slate-500">
                          At least 8 characters with uppercase, lowercase, and a
                          digit.
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-confirm-password"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="signup-confirm-password"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {step1Errors.confirmPassword && (
                        <p className="mt-1 text-xs text-red-600">
                          {step1Errors.confirmPassword}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                      <label
                        htmlFor="signup-remember-device"
                        className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none"
                      >
                        <input
                          id="signup-remember-device"
                          type="checkbox"
                          checked={rememberDevice}
                          onChange={(e) => setRememberDevice(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <span>
                          Remember my login and study data on this device
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        <span>
                          {submitting ? 'Validating...' : 'Continue to Semester'}
                        </span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* STEP 2: Dynamic Semester Selection */}
              {step === 2 && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        Step 2: Semester Selection
                      </h2>
                      <p className="text-sm text-slate-600 mt-1">
                        {semesterConfig.description}
                      </p>
                    </div>
                    <div className="text-sm font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2 shrink-0">
                      {course} · Semester {currentSemester} of{' '}
                      {semesterConfig.defaultSemesters}
                    </div>
                  </div>

                  {semesterConfig.allowCustomCount && (
                    <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <label
                          htmlFor="custom-sem-count"
                          className="text-sm font-medium text-slate-800 block"
                        >
                          Total Semesters in Your Institution ({course})
                        </label>
                        <p className="text-xs text-slate-500">
                          Adjust according to your university curriculum (
                          {semesterConfig.minSemesters}–
                          {semesterConfig.maxSemesters} semesters).
                        </p>
                      </div>
                      <select
                        id="custom-sem-count"
                        value={customSemesterCount}
                        onChange={(e) => {
                          const nextCount = Number(e.target.value);
                          setCustomSemesterCount(nextCount);
                          if (currentSemester > nextCount) {
                            setCurrentSemester(nextCount);
                          }
                        }}
                        className="px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        {Array.from(
                          {
                            length:
                              semesterConfig.maxSemesters -
                              semesterConfig.minSemesters +
                              1,
                          },
                          (_, idx) => semesterConfig.minSemesters + idx
                        ).map((count) => (
                          <option key={count} value={count}>
                            {count} Semesters
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="mt-6">
                    <p className="text-sm font-medium text-slate-700 mb-3">
                      Select Your Current Semester
                    </p>
                    <div
                      data-testid="semester-grid"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-3"
                    >
                      {semesterNumbers.map((semNum) => {
                        const selected = currentSemester === semNum;
                        return (
                          <button
                            key={semNum}
                            type="button"
                            onClick={() => setCurrentSemester(semNum)}
                            aria-pressed={selected}
                            className={`p-4 rounded-xl border text-left transition-colors ${
                              selected
                                ? 'border-teal-700 bg-teal-50 text-teal-950 ring-2 ring-teal-600/20'
                                : 'border-slate-200 bg-white hover:border-teal-300 text-slate-800'
                            }`}
                          >
                            <div className="text-xs text-slate-500">
                              {course}
                            </div>
                            <div className="font-display text-base font-bold mt-0.5">
                              Semester {semNum}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-8 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      Continue to Subjects
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              {/* STEP 3: Subjects Registration */}
              {step === 3 && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        Step 3: Register {course} Semester {currentSemester}{' '}
                        Subjects
                      </h2>
                      <p className="text-sm text-slate-600 mt-1">
                        Add your actual enrolled subjects below, or load editable
                        sample subjects to get started quickly.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleImportSampleSubjects}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold shrink-0"
                    >
                      <Layers className="w-4 h-4" aria-hidden="true" />
                      Import Sample Subjects (Editable)
                    </button>
                  </div>

                  {step3Error && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
                    >
                      {step3Error}
                    </div>
                  )}

                  <form
                    onSubmit={handleSaveSubject}
                    className="mt-6 p-5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                  >
                    <div>
                      <label
                        htmlFor="sub-name"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Subject Name *
                      </label>
                      <input
                        id="sub-name"
                        type="text"
                        value={subName}
                        onChange={(e) => setSubName(e.target.value)}
                        placeholder="e.g., Engineering Mathematics"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sub-code"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Subject Code (Optional)
                      </label>
                      <input
                        id="sub-code"
                        type="text"
                        value={subCode}
                        onChange={(e) => setSubCode(e.target.value)}
                        placeholder="e.g., MAT201"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sub-difficulty"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Difficulty Level
                      </label>
                      <select
                        id="sub-difficulty"
                        value={subDifficulty}
                        onChange={(e) =>
                          setSubDifficulty(e.target.value as SubjectDifficulty)
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="sub-credits"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Credits (Optional)
                      </label>
                      <input
                        id="sub-credits"
                        type="number"
                        min={1}
                        max={10}
                        value={subCredits}
                        onChange={(e) => setSubCredits(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sub-exam-date"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Exam Date (Optional)
                      </label>
                      <ExamDateInput
                        id="sub-exam-date"
                        labelPrefix="Subject exam date"
                        value={subExamDate}
                        onChange={setSubExamDate}
                        optional
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sub-notes"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Personal Notes
                      </label>
                      <input
                        id="sub-notes"
                        type="text"
                        value={subNotes}
                        onChange={(e) => setSubNotes(e.target.value)}
                        placeholder="Syllabus or textbook notes"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-3">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        {editingSubjectId ? 'Update Subject' : 'Add Subject'}
                      </button>
                      {editingSubjectId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSubjectId(null);
                            setSubName('');
                            setSubCode('');
                            setSubDifficulty('Moderate');
                            setSubCredits('4');
                            setSubExamDate('');
                            setSubNotes('');
                          }}
                          className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>
                  </form>

                  {/* Registered subjects list */}
                  <div className="mt-6">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-semibold text-slate-800">
                        Registered Subjects ({subjects.length})
                      </h3>
                      {subjects.some((s) => s.isSample) && (
                        <span className="text-xs text-slate-500">
                          Includes clearly labeled editable sample subjects
                        </span>
                      )}
                    </div>

                    {subjects.length === 0 ? (
                      <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-sm text-slate-500">
                        No subjects added yet. Add at least one subject above or
                        import sample subjects.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                        {subjects.map((sub) => (
                          <div
                            key={sub.id}
                            className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-semibold text-slate-900">
                                {sub.name}
                                {sub.isSample && (
                                  <span className="ml-2 text-xs font-normal text-teal-700">
                                    (Sample Subject — Editable)
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                                <span>
                                  {sub.subjectCode || 'No code'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Difficulty: {sub.difficulty}</span>
                                {sub.credits && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{sub.credits} credits</span>
                                  </>
                                )}
                                {sub.examDate && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>Exam: {sub.examDate}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditSubject(sub)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${sub.name}`}
                                onClick={() =>
                                  setSubjects((prev) =>
                                    prev.filter((item) => item.id !== sub.id)
                                  )
                                }
                                className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-8 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (subjects.length === 0) {
                          setStep3Error(
                            'Please add at least one subject before assessing strengths and topics.'
                          );
                          return;
                        }
                        setStep(4);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      Continue to Weakness Assessment
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              {/* STEP 4: Subject Strength & Topic-Level Weakness Assessment */}
              {step === 4 && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Step 4: Subject Strength & Topic Weakness Assessment
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Rate your confidence in each subject and add individual
                    topics with their difficulty. Weak subjects and difficult
                    topics receive higher priority in your weekly study plan.
                  </p>

                  <div className="mt-6 space-y-6">
                    {subjects.map((sub) => {
                      const topicDraft = topicInputs[sub.id] ?? {
                        name: '',
                        difficulty: 'Moderate' as TopicDifficulty,
                        reason: '',
                      };
                      return (
                        <div
                          key={sub.id}
                          className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 space-y-4"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div>
                              <h3 className="font-display text-lg font-bold text-slate-900">
                                {sub.name}
                              </h3>
                              <p className="text-xs text-slate-500">
                                {sub.subjectCode || 'Subject'} · {sub.difficulty}{' '}
                                difficulty
                              </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {(
                                [
                                  {
                                    level: 'Strong',
                                    desc: 'I understand this subject well',
                                  },
                                  {
                                    level: 'Average',
                                    desc: 'Need revision on some concepts',
                                  },
                                  {
                                    level: 'Weak',
                                    desc: 'I struggle to understand this',
                                  },
                                ] as const
                              ).map((opt) => {
                                const active = sub.confidenceLevel === opt.level;
                                return (
                                  <button
                                    key={opt.level}
                                    type="button"
                                    aria-label={`${sub.name} confidence ${opt.level}`}
                                    aria-pressed={active}
                                    onClick={() =>
                                      setSubjects((prev) =>
                                        prev.map((item) =>
                                          item.id === sub.id
                                            ? {
                                                ...item,
                                                confidenceLevel: opt.level,
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                                      active
                                        ? opt.level === 'Weak'
                                          ? 'border-red-600 bg-red-50 text-red-900'
                                          : opt.level === 'Average'
                                            ? 'border-amber-600 bg-amber-50 text-amber-900'
                                            : 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <div className="text-xs font-bold">
                                      {opt.level}
                                    </div>
                                    <div className="text-[11px] opacity-85">
                                      {opt.desc}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Topics list under this subject */}
                          <div className="pt-3 border-t border-slate-200 space-y-3">
                            <div className="text-xs font-semibold text-slate-700">
                              Topics under {sub.name} ({sub.topics.length})
                            </div>

                            {sub.topics.length > 0 && (
                              <div className="space-y-2">
                                {sub.topics.map((topic) => (
                                  <div
                                    key={topic.id}
                                    className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                  >
                                    <div>
                                      <div className="text-sm font-medium text-slate-900">
                                        {topic.name}
                                      </div>
                                      <div className="text-xs text-slate-500">
                                        Difficulty: {topic.difficulty}
                                        {topic.difficultyReason
                                          ? ` · "${topic.difficultyReason}"`
                                          : ''}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <select
                                        aria-label={`Difficulty for ${topic.name}`}
                                        value={topic.difficulty}
                                        onChange={(e) =>
                                          setSubjects((prev) =>
                                            prev.map((item) =>
                                              item.id === sub.id
                                                ? {
                                                    ...item,
                                                    topics: item.topics.map(
                                                      (t) =>
                                                        t.id === topic.id
                                                          ? {
                                                              ...t,
                                                              difficulty: e
                                                                .target
                                                                .value as TopicDifficulty,
                                                            }
                                                          : t
                                                    ),
                                                  }
                                                : item
                                            )
                                          )
                                        }
                                        className="px-2.5 py-1 text-xs rounded-md border border-slate-300 bg-white"
                                      >
                                        <option value="Very Easy">
                                          Very Easy
                                        </option>
                                        <option value="Easy">Easy</option>
                                        <option value="Moderate">
                                          Moderate
                                        </option>
                                        <option value="Difficult">
                                          Difficult
                                        </option>
                                        <option value="Very Difficult">
                                          Very Difficult
                                        </option>
                                      </select>
                                      <button
                                        type="button"
                                        aria-label={`Remove topic ${topic.name}`}
                                        onClick={() =>
                                          setSubjects((prev) =>
                                            prev.map((item) =>
                                              item.id === sub.id
                                                ? {
                                                    ...item,
                                                    topics: item.topics.filter(
                                                      (t) => t.id !== topic.id
                                                    ),
                                                  }
                                                : item
                                            )
                                          )
                                        }
                                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Add Topic inline form */}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                              <input
                                type="text"
                                aria-label={`New topic name for ${sub.name}`}
                                value={topicDraft.name}
                                onChange={(e) =>
                                  setTopicInputs((prev) => ({
                                    ...prev,
                                    [sub.id]: {
                                      ...topicDraft,
                                      name: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="Topic name (e.g., Differential Equations)"
                                className="sm:col-span-4 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                              <select
                                aria-label={`Topic difficulty for ${sub.name}`}
                                value={topicDraft.difficulty}
                                onChange={(e) =>
                                  setTopicInputs((prev) => ({
                                    ...prev,
                                    [sub.id]: {
                                      ...topicDraft,
                                      difficulty: e.target
                                        .value as TopicDifficulty,
                                    },
                                  }))
                                }
                                className="sm:col-span-3 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                              >
                                <option value="Very Easy">Very Easy</option>
                                <option value="Easy">Easy</option>
                                <option value="Moderate">Moderate</option>
                                <option value="Difficult">Difficult</option>
                                <option value="Very Difficult">
                                  Very Difficult
                                </option>
                              </select>
                              <input
                                type="text"
                                aria-label={`Difficulty note for ${sub.name}`}
                                value={topicDraft.reason}
                                onChange={(e) =>
                                  setTopicInputs((prev) => ({
                                    ...prev,
                                    [sub.id]: {
                                      ...topicDraft,
                                      reason: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="What exactly do you find difficult?"
                                className="sm:col-span-3 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddTopicToSubject(sub.id)}
                                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add Topic
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-8 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(5)}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      Continue to Study Availability
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              {/* STEP 5: Study Availability */}
              {step === 5 && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        Step 5: Weekly Study Availability
                      </h2>
                      <p className="text-sm text-slate-600 mt-1">
                        Set different study hours for each weekday along with
                        your preferred session and break durations.
                      </p>
                    </div>
                    <div className="text-sm font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2 tabular-nums shrink-0">
                      {totalWeeklyHours} hrs / week available
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <label
                        htmlFor="pref-study-dur"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Preferred Study Duration
                      </label>
                      <select
                        id="pref-study-dur"
                        value={preferredStudyDuration}
                        onChange={(e) =>
                          setPreferredStudyDuration(Number(e.target.value))
                        }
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
                        htmlFor="pref-break-dur"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Preferred Break Duration
                      </label>
                      <select
                        id="pref-break-dur"
                        value={preferredBreakDuration}
                        onChange={(e) =>
                          setPreferredBreakDuration(Number(e.target.value))
                        }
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
                        htmlFor="pref-period"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Study Preference
                      </label>
                      <select
                        id="pref-period"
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
                  </div>

                  {step5Error && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
                    >
                      {step5Error}
                    </div>
                  )}

                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label
                        htmlFor="avail-weekday"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Weekday
                      </label>
                      <select
                        id="avail-weekday"
                        value={newWeekday}
                        onChange={(e) =>
                          setNewWeekday(e.target.value as Weekday)
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                      >
                        {WEEKDAYS.map((day) => (
                          <option key={day} value={day}>
                            {day}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="avail-start"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Start Time
                      </label>
                      <input
                        id="avail-start"
                        type="time"
                        value={newStartTime}
                        onChange={(e) => setNewStartTime(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="avail-end"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        End Time
                      </label>
                      <input
                        id="avail-end"
                        type="time"
                        value={newEndTime}
                        onChange={(e) => setNewEndTime(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleAddAvailabilityWindow}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      Add Schedule
                    </button>
                  </div>

                  <div className="mt-5 divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {availability.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-500">
                        Add at least one weekday study window above.
                      </div>
                    ) : (
                      availability.map((slot) => (
                        <div
                          key={slot.id}
                          className="p-3.5 bg-white flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3 text-sm">
                            <Clock
                              className="w-4 h-4 text-teal-600"
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-slate-900">
                              {slot.weekday}
                            </span>
                            <span className="text-slate-600 tabular-nums">
                              {formatTime12h(slot.startTime)} –{' '}
                              {formatTime12h(slot.endTime)}
                            </span>
                            <span className="text-xs text-slate-500">
                              · {slot.preferredPeriod}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${slot.weekday} ${slot.startTime}`}
                            onClick={() =>
                              setAvailability((prev) =>
                                prev.filter((item) => item.id !== slot.id)
                              )
                            }
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="mt-8 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (availability.length === 0) {
                          setStep5Error(
                            'Please add at least one study availability window.'
                          );
                          return;
                        }
                        if (!examSubjectId && subjects[0]) {
                          setExamSubjectId(subjects[0].id);
                        }
                        setStep(6);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      Continue to Examination Details
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              {/* STEP 6: Examination Details & Final Confirmation */}
              {step === 6 && !showConfirmSummary && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Step 6: Examination Details
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Add upcoming examinations so the planner prioritizes subjects
                    with closer deadlines.
                  </p>

                  {step6Error && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
                    >
                      {step6Error}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddExam}
                    className="mt-5 p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      <div className="md:col-span-4">
                        <label
                          htmlFor="exam-subject"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Subject
                        </label>
                        <select
                          id="exam-subject"
                          value={examSubjectId || subjects[0]?.id || ''}
                          onChange={(e) => setExamSubjectId(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-4">
                        <label
                          htmlFor="exam-name"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Examination Name
                        </label>
                        <input
                          id="exam-name"
                          type="text"
                          value={examName}
                          onChange={(e) => setExamName(e.target.value)}
                          placeholder="e.g., Midterm Exam"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                        />
                      </div>

                      <div className="md:col-span-4">
                        <label
                          htmlFor="exam-date"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Examination Date (Day · Month · Year)
                        </label>
                        <ExamDateInput
                          id="exam-date"
                          labelPrefix="Examination date"
                          value={examDate}
                          onChange={setExamDate}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-4">
                        <label
                          htmlFor="exam-type"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Exam Type
                        </label>
                        <select
                          id="exam-type"
                          aria-label="Examination type"
                          value={examType}
                          onChange={(e) =>
                            setExamType(e.target.value as ExamType)
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="Internal">Internal</option>
                          <option value="Midterm">Midterm</option>
                          <option value="Final">Final</option>
                          <option value="Practical">Practical</option>
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <label
                          htmlFor="exam-prep"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Preparation Status
                        </label>
                        <select
                          id="exam-prep"
                          aria-label="Preparation status"
                          value={examPrepStatus}
                          onChange={(e) =>
                            setExamPrepStatus(e.target.value as ExamPrepStatus)
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="Not Started">Not Started</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Revision">Revision</option>
                          <option value="Ready">Ready</option>
                        </select>
                      </div>
                      <div className="sm:col-span-4 flex items-center gap-2">
                        <button
                          type="submit"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          {editingExamId ? 'Update Exam' : 'Add Exam'}
                        </button>
                        {editingExamId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExamId(null);
                              setExamName('');
                              setExamDate('');
                            }}
                            className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </form>

                  <div className="mt-5">
                    {exams.length === 0 ? (
                      <div className="p-5 rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 text-center">
                        No examinations added yet. You can add upcoming exam
                        dates above or continue and add them later.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                        {exams.map((ex) => {
                          const sub = subjects.find(
                            (s) => s.id === ex.subjectId
                          );
                          const days = getDaysUntilDate(ex.examDate);
                          return (
                            <div
                              key={ex.id}
                              className="p-4 bg-white flex items-center justify-between gap-4"
                            >
                              <div>
                                <div className="font-semibold text-slate-900 text-sm">
                                  {sub?.name ?? 'Subject'} — {ex.examName}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {ex.examType} · {formatDisplayDate(ex.examDate) || ex.examDate} ·{' '}
                                  {days !== null
                                    ? days === 0
                                      ? 'Today'
                                      : days > 0
                                        ? `${days} days remaining`
                                        : 'Past date'
                                    : ''}{' '}
                                  · Prep: {ex.prepStatus}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Edit ${ex.examName}`}
                                  onClick={() => handleEditExam(ex)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100 text-xs font-semibold"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${ex.examName}`}
                                  onClick={() => {
                                    if (editingExamId === ex.id) {
                                      setEditingExamId(null);
                                      setExamName('');
                                      setExamDate('');
                                    }
                                    setExams((prev) =>
                                      prev.filter((item) => item.id !== ex.id)
                                    );
                                  }}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="mt-8 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(5)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowConfirmSummary(true)}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold"
                    >
                      Review Confirmation Summary
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              {/* CONFIRMATION PAGE */}
              {step === 6 && showConfirmSummary && (
                <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-900">
                        Confirm Your Study Profile & Generate Plan
                      </h2>
                      <p className="text-sm text-slate-600 mt-1">
                        Review your details before generating your personalized
                        weekly study timetable and dashboard.
                      </p>
                    </div>
                    <CheckCircle2
                      className="w-8 h-8 text-teal-600 shrink-0"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Student Information
                      </h3>
                      <div className="mt-2 space-y-1 text-sm">
                        <div className="font-semibold text-slate-900">
                          {name}
                        </div>
                        <div className="text-slate-600">
                          Roll No: {rollNumber} · {email}
                        </div>
                        <div className="text-teal-800 font-medium">
                          {course} · Semester {currentSemester} of{' '}
                          {semesterConfig.defaultSemesters}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Study Availability
                      </h3>
                      <div className="mt-2 text-sm text-slate-700 space-y-1">
                        <div className="font-semibold text-slate-900 tabular-nums">
                          {availability.length} weekly slots · {totalWeeklyHours}{' '}
                          hours/week
                        </div>
                        <div>
                          {preferredStudyDuration}m study blocks ·{' '}
                          {preferredBreakDuration}m breaks · Preferred:{' '}
                          {preferredPeriod}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Registered Subjects & Weak Areas
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {subjects.map((s) => (
                          <li
                            key={s.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-slate-900 flex items-center gap-1.5">
                              <BookOpen
                                className="w-3.5 h-3.5 text-teal-600"
                                aria-hidden="true"
                              />
                              {s.name} ({s.topics.length} topics)
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                s.confidenceLevel === 'Weak'
                                  ? 'text-red-700'
                                  : s.confidenceLevel === 'Average'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {s.confidenceLevel}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Upcoming Examinations ({exams.length})
                      </h3>
                      {exams.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-500">
                          No examinations registered yet.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-sm">
                          {exams.map((ex) => {
                            const sub = subjects.find(
                              (s) => s.id === ex.subjectId
                            );
                            const days = getDaysUntilDate(ex.examDate);
                            return (
                              <li
                                key={ex.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="text-slate-900 flex items-center gap-1.5">
                                  <Calendar
                                    className="w-3.5 h-3.5 text-teal-600"
                                    aria-hidden="true"
                                  />
                                  {sub?.name}: {ex.examName}
                                </span>
                                <span className="text-xs font-medium text-teal-800 tabular-nums">
                                  {days !== null ? `${days}d left` : ex.examDate}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowConfirmSummary(false)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Edit Examinations
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCompleteOnboarding}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-gradient-to-r from-teal-700 via-cyan-700 to-emerald-600 hover:from-teal-800 hover:via-cyan-800 hover:to-emerald-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      {submitting
                        ? 'Generating Study Plan...'
                        : 'Generate My Study Plan'}
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
