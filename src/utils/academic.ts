import type {
  AppNotification,
  ConfidenceLevel,
  CourseType,
  Exam,
  ResourceCategory,
  StudyPeriod,
  StudySession,
  Subject,
  SubjectDifficulty,
  Topic,
  TopicDifficulty,
  TopicStatus,
  Weekday,
} from '../types/study.ts';

export const TOPIC_STATUS_OPTIONS: Array<
  'Not Started' | 'In Progress' | 'Completed' | 'Needs Revision'
> = ['Not Started', 'In Progress', 'Completed', 'Needs Revision'];

export function normalizeTopicStatus(
  status: TopicStatus | string | null | undefined
): 'Not Started' | 'In Progress' | 'Completed' | 'Needs Revision' {
  if (status === 'Completed' || status === 'Mastered') return 'Completed';
  if (status === 'In Progress') return 'In Progress';
  if (status === 'Needs Revision') return 'Needs Revision';
  return 'Not Started';
}

export function isTopicCompleted(
  status: TopicStatus | string | null | undefined
): boolean {
  return status === 'Completed' || status === 'Mastered';
}

export function isTopicNotStarted(
  status: TopicStatus | string | null | undefined
): boolean {
  return status === 'Not Started' || status === 'Pending' || !status;
}

export const COURSE_OPTIONS: CourseType[] = [
  'B.Tech',
  'BCA',
  'BBA',
  'B.Sc',
  'B.Com',
  'BA',
  'MCA',
  'M.Tech',
  'Other',
];

export const WEEKDAYS: Weekday[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const RESOURCE_CATEGORIES: ResourceCategory[] = [
  'Beginner Lectures',
  'Complete Topic Tutorials',
  'Practice Problems',
  'Revision Videos',
  'Previous Year Questions',
];

export interface CourseSemesterConfig {
  course: CourseType;
  defaultSemesters: number;
  allowCustomCount: boolean;
  minSemesters: number;
  maxSemesters: number;
  description: string;
}

export function getCourseSemesterConfig(
  course: CourseType,
  customCount?: number
): CourseSemesterConfig {
  switch (course) {
    case 'B.Tech':
      return {
        course,
        defaultSemesters: 8,
        allowCustomCount: false,
        minSemesters: 8,
        maxSemesters: 8,
        description: '4-year Engineering undergraduate program (8 semesters)',
      };
    case 'BCA':
      return {
        course,
        defaultSemesters: 6,
        allowCustomCount: false,
        minSemesters: 6,
        maxSemesters: 6,
        description: '3-year Computer Applications program (6 semesters)',
      };
    case 'BBA':
      return {
        course,
        defaultSemesters: 6,
        allowCustomCount: false,
        minSemesters: 6,
        maxSemesters: 6,
        description: '3-year Business Administration program (6 semesters)',
      };
    case 'B.Com':
      return {
        course,
        defaultSemesters: 6,
        allowCustomCount: false,
        minSemesters: 6,
        maxSemesters: 6,
        description: '3-year Commerce undergraduate program (6 semesters)',
      };
    case 'BA':
      return {
        course,
        defaultSemesters: 6,
        allowCustomCount: false,
        minSemesters: 6,
        maxSemesters: 6,
        description: '3-year Arts undergraduate program (6 semesters)',
      };
    case 'MCA':
      return {
        course,
        defaultSemesters: 4,
        allowCustomCount: false,
        minSemesters: 4,
        maxSemesters: 4,
        description: '2-year Master of Computer Applications (4 semesters)',
      };
    case 'M.Tech':
      return {
        course,
        defaultSemesters: 4,
        allowCustomCount: false,
        minSemesters: 4,
        maxSemesters: 4,
        description: '2-year Master of Technology (4 semesters)',
      };
    case 'B.Sc': {
      const clamped = customCount
        ? Math.min(10, Math.max(4, customCount))
        : 6;
      return {
        course,
        defaultSemesters: clamped,
        allowCustomCount: true,
        minSemesters: 4,
        maxSemesters: 10,
        description:
          'Science undergraduate program (configure 6 semesters for 3-year or 8 for 4-year Honours)',
      };
    }
    case 'Other':
    default: {
      const clamped = customCount
        ? Math.min(12, Math.max(2, customCount))
        : 4;
      return {
        course: 'Other',
        defaultSemesters: clamped,
        allowCustomCount: true,
        minSemesters: 2,
        maxSemesters: 12,
        description: 'Configure total semesters according to your institution',
      };
    }
  }
}

export function buildSemesterList(count: number): number[] {
  const safeCount = Math.min(12, Math.max(1, Math.floor(count)));
  return Array.from({ length: safeCount }, (_, i) => i + 1);
}

export interface Step1Input {
  name: string;
  rollNumber: string;
  email: string;
  password: string;
  confirmPassword: string;
  course: CourseType | '';
}

export interface Step1ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof Step1Input, string>>;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
}

export function validateSignupStep1(input: Step1Input): Step1ValidationResult {
  const errors: Partial<Record<keyof Step1Input, string>> = {};

  if (!input.name.trim()) {
    errors.name = 'Full name is required.';
  } else if (input.name.trim().length < 2) {
    errors.name = 'Full name must be at least 2 characters.';
  }

  if (!input.rollNumber.trim()) {
    errors.rollNumber = 'University roll number is required.';
  } else if (!/^[a-zA-Z0-9\-_/]{3,32}$/.test(input.rollNumber.trim())) {
    errors.rollNumber =
      'Roll number must be 3–32 characters (letters, numbers, -, _, /).';
  }

  if (!input.email.trim()) {
    errors.email = 'Email address is required.';
  } else if (!isValidEmail(input.email)) {
    errors.email = 'Enter a valid email address.';
  }

  const pwdError = validatePasswordStrength(input.password);
  if (pwdError) {
    errors.password = pwdError;
  }

  if (input.confirmPassword !== input.password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  if (!input.course) {
    errors.course = 'Please select your course or degree.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface SampleSubjectTemplate {
  name: string;
  subjectCode: string;
  difficulty: SubjectDifficulty;
  credits: number;
  confidenceLevel: ConfidenceLevel;
  sampleTopics: { name: string; difficulty: TopicDifficulty }[];
}

export const SAMPLE_SUBJECT_TEMPLATES: SampleSubjectTemplate[] = [
  {
    name: 'Mathematics',
    subjectCode: 'SAMPLE-MATH',
    difficulty: 'Hard',
    credits: 4,
    confidenceLevel: 'Average',
    sampleTopics: [
      { name: 'Matrices & Linear Systems', difficulty: 'Moderate' },
      { name: 'Differential Equations', difficulty: 'Difficult' },
      { name: 'Integral Calculus', difficulty: 'Difficult' },
    ],
  },
  {
    name: 'Programming & Algorithms',
    subjectCode: 'SAMPLE-CS',
    difficulty: 'Moderate',
    credits: 4,
    confidenceLevel: 'Average',
    sampleTopics: [
      { name: 'Arrays & Recursion', difficulty: 'Moderate' },
      { name: 'Trees & Graph Traversal', difficulty: 'Difficult' },
      { name: 'Time Complexity Analysis', difficulty: 'Easy' },
    ],
  },
  {
    name: 'Database Management Systems',
    subjectCode: 'SAMPLE-DB',
    difficulty: 'Moderate',
    credits: 3,
    confidenceLevel: 'Strong',
    sampleTopics: [
      { name: 'ER Modeling & Normalization', difficulty: 'Moderate' },
      { name: 'SQL Joins & Indexing', difficulty: 'Easy' },
    ],
  },
  {
    name: 'Applied Physics / Quantitative Methods',
    subjectCode: 'SAMPLE-SCI',
    difficulty: 'Hard',
    credits: 3,
    confidenceLevel: 'Weak',
    sampleTopics: [
      { name: 'Numerical Problem Solving', difficulty: 'Very Difficult' },
      { name: 'Core Derivations', difficulty: 'Difficult' },
    ],
  },
];

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function isValidISODate(dateStr: string): boolean {
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function getDaysInMonth(year: number, month: number): number {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  return new Date(Date.UTC(year, safeMonth, 0)).getUTCDate();
}

export function parseISODateParts(
  dateStr: string | null | undefined
): { year: number; month: number; day: number } | null {
  if (!dateStr || !isValidISODate(dateStr)) return null;
  const [yStr, mStr, dStr] = dateStr.trim().split('-');
  return {
    year: Number(yStr),
    month: Number(mStr),
    day: Number(dStr),
  };
}

export function buildISODateFromParts(
  year: number,
  month: number,
  day: number
): string {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  const maxDay = getDaysInMonth(year, safeMonth);
  const safeDay = Math.min(maxDay, Math.max(1, Math.floor(day)));
  return `${String(year).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDisplayDate(dateStr: string | null | undefined): string {
  const parts = parseISODateParts(dateStr);
  if (!parts) return '';
  return `${parts.day} ${SHORT_MONTH_NAMES[parts.month - 1]} ${parts.year}`;
}

export function getDaysUntilDate(
  dateStr: string | null,
  fromDate: Date = new Date()
): number | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const todayMidnight = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  const diffMs = parsed.getTime() - todayMidnight.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function inferStudyPeriod(startTime: string): StudyPeriod {
  const mins = parseTimeToMinutes(startTime);
  if (mins < 12 * 60) return 'Morning';
  if (mins < 17 * 60) return 'Afternoon';
  return 'Evening';
}

export function getTodayWeekday(date: Date = new Date()): Weekday {
  const dayIndex = date.getDay(); // 0 = Sun .. 6 = Sat
  const map: Weekday[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return map[dayIndex];
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekStartMonday(refDate: Date = new Date()): Date {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getDateForWeekdayInWeek(
  weekday: Weekday,
  weekMonday: Date
): string {
  const offset = WEEKDAYS.indexOf(weekday);
  const d = new Date(weekMonday);
  d.setDate(weekMonday.getDate() + (offset >= 0 ? offset : 0));
  return toISODate(d);
}

export function buildYouTubeSearchQuery(
  subjectName: string,
  topicName: string,
  category: ResourceCategory
): string {
  const suffixMap: Record<ResourceCategory, string> = {
    'Beginner Lectures': 'beginner lecture introduction',
    'Complete Topic Tutorials': 'tutorials',
    'Practice Problems': 'practice problems solved examples',
    'Revision Videos': 'quick revision summary',
    'Previous Year Questions': 'previous year questions exam solutions',
  };
  return `${subjectName} ${topicName} ${suffixMap[category]}`
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildYouTubeSearchUrl(
  subjectName: string,
  topicName: string,
  category: ResourceCategory
): string {
  const query = buildYouTubeSearchQuery(subjectName, topicName, category);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export function generateContextualReminders(params: {
  ownerId: string;
  subjects: Subject[];
  topics: Topic[];
  exams: Exam[];
  sessions: StudySession[];
  dailyTargetMinutes: number;
  reminderLeadMinutes: number;
  now?: Date;
}): Omit<AppNotification, 'id' | 'readStatus' | 'createdAt'>[] {
  const now = params.now ?? new Date();
  const todayStr = toISODate(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const reminders: Omit<AppNotification, 'id' | 'readStatus' | 'createdAt'>[] = [];

  // 1. Upcoming sessions today
  const todayPending = params.sessions.filter(
    (s) => !s.isBreak && s.scheduledDate === todayStr && s.status === 'Pending'
  );
  for (const s of todayPending.slice(0, 3)) {
    const startMins = parseTimeToMinutes(s.startTime);
    const diff = startMins - nowMins;
    if (diff >= 0 && diff <= Math.max(60, params.reminderLeadMinutes)) {
      reminders.push({
        ownerId: params.ownerId,
        type: 'session',
        title: `Upcoming ${s.subjectName} Session`,
        message: `Your ${s.subjectName} (${s.topicName}) revision session starts in ${diff === 0 ? 'less than a minute' : `${diff} minutes`} at ${formatTime12h(s.startTime)}.`,
        scheduledTime: `${s.scheduledDate}T${s.startTime}`,
      });
    } else if (diff > 0) {
      reminders.push({
        ownerId: params.ownerId,
        type: 'session',
        title: `Scheduled Today: ${s.subjectName}`,
        message: `${s.topicName} is scheduled for ${formatTime12h(s.startTime)} – ${formatTime12h(s.endTime)}.`,
        scheduledTime: `${s.scheduledDate}T${s.startTime}`,
      });
    }
  }

  // 2. Approaching examinations
  const sortedExams = [...params.exams]
    .map((exam) => ({
      exam,
      days: getDaysUntilDate(exam.examDate, now),
      subject: params.subjects.find((sub) => sub.id === exam.subjectId),
    }))
    .filter((item) => item.days !== null && item.days >= 0 && item.days <= 14)
    .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));

  for (const { exam, days, subject } of sortedExams.slice(0, 3)) {
    reminders.push({
      ownerId: params.ownerId,
      type: 'exam',
      title: `Exam Alert: ${subject?.name ?? 'Subject'}`,
      message: `${exam.examName} (${exam.examType}) is ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}. Current preparation: ${exam.prepStatus}.`,
      scheduledTime: exam.examDate,
    });
  }

  // 3. Difficult pending topics
  const urgentTopics = params.topics.filter(
    (t) =>
      (t.difficulty === 'Very Difficult' || t.difficulty === 'Difficult' || t.needsPractice) &&
      !isTopicCompleted(t.completionStatus)
  );
  if (urgentTopics.length > 0) {
    const first = urgentTopics[0];
    const sub = params.subjects.find((s) => s.id === first.subjectId);
    reminders.push({
      ownerId: params.ownerId,
      type: 'topic',
      title: 'Priority Difficult Topic Pending',
      message: `${sub?.name ?? 'Subject'} — ${first.name} is marked ${first.difficulty} (${first.completionStatus}). Schedule focused practice today.`,
      scheduledTime: todayStr,
    });
  }

  // 4. Missed sessions
  const missed = params.sessions.filter(
    (s) => !s.isBreak && s.status === 'Missed'
  );
  if (missed.length > 0) {
    reminders.push({
      ownerId: params.ownerId,
      type: 'missed',
      title: `${missed.length} Missed Study ${missed.length === 1 ? 'Session' : 'Sessions'}`,
      message: `You have ${missed.length} missed revision ${missed.length === 1 ? 'slot' : 'slots'} (${missed[0].subjectName}: ${missed[0].topicName}). Reschedule or regenerate your plan.`,
      scheduledTime: todayStr,
    });
  }

  // 5. Daily target check
  const completedTodayMins = params.sessions
    .filter((s) => !s.isBreak && s.scheduledDate === todayStr && s.status === 'Completed')
    .reduce((acc, s) => acc + (s.actualDurationMinutes ?? s.durationMinutes), 0);

  if (params.dailyTargetMinutes > 0 && completedTodayMins < params.dailyTargetMinutes) {
    const remaining = params.dailyTargetMinutes - completedTodayMins;
    reminders.push({
      ownerId: params.ownerId,
      type: 'target',
      title: 'Daily Study Target Progress',
      message: `${completedTodayMins} of ${params.dailyTargetMinutes} minutes completed today. ${remaining} minutes remaining to hit your target.`,
      scheduledTime: todayStr,
    });
  }

  return reminders;
}
