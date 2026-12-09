export type CourseType =
  | 'B.Tech'
  | 'BCA'
  | 'BBA'
  | 'B.Sc'
  | 'B.Com'
  | 'BA'
  | 'MCA'
  | 'M.Tech'
  | 'Other';

export type ConfidenceLevel = 'Strong' | 'Average' | 'Weak';
export type SubjectDifficulty = 'Easy' | 'Moderate' | 'Hard';
export type TopicDifficulty =
  | 'Very Easy'
  | 'Easy'
  | 'Moderate'
  | 'Difficult'
  | 'Very Difficult';
export type TopicStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Needs Revision'
  | 'Pending'
  | 'Mastered';
export type ExamType = 'Internal' | 'Midterm' | 'Final' | 'Practical';
export type ExamPrepStatus = 'Not Started' | 'In Progress' | 'Revision' | 'Ready';

export type Weekday =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type StudyPeriod = 'Morning' | 'Afternoon' | 'Evening';

export type SessionStatus =
  | 'Pending'
  | 'In Progress'
  | 'Completed'
  | 'Missed'
  | 'Skipped';

export type PriorityLabel = 'Critical' | 'High' | 'Medium' | 'Normal';

export type ResourceCategory =
  | 'Beginner Lectures'
  | 'Complete Topic Tutorials'
  | 'Practice Problems'
  | 'Revision Videos'
  | 'Previous Year Questions';

export type NotificationType = 'session' | 'exam' | 'topic' | 'missed' | 'target';

export interface StudentProfile {
  id: string;
  name: string;
  rollNumber: string;
  email: string;
  course: CourseType;
  semesterCount: number;
  currentSemester: number;
  preferredStudyDuration: number;
  preferredBreakDuration: number;
  preferredPeriod: StudyPeriod;
  dailyTargetMinutes: number;
  reminderLeadMinutes: number;
  browserNotificationsEnabled: boolean;
  createdAt: string;
}

export interface Subject {
  id: string;
  ownerId: string;
  name: string;
  subjectCode: string;
  difficulty: SubjectDifficulty;
  credits: number | null;
  confidenceLevel: ConfidenceLevel;
  examDate: string | null;
  notes: string;
  isSample?: boolean;
}

export interface Topic {
  id: string;
  subjectId: string;
  ownerId: string;
  name: string;
  difficulty: TopicDifficulty;
  completionStatus: TopicStatus;
  difficultyReason: string;
  studentNotes: string;
  lastStudiedAt: string | null;
  unitTitle?: string;
  chapterTitle?: string;
  subtopics?: string[];
  prerequisites?: string;
  estimatedMinutes?: number;
  needsPractice?: boolean;
  source?: 'manual' | 'ai' | 'pdf';
}

export interface GeneratedSyllabusTopicDraft {
  tempId: string;
  name: string;
  unitTitle: string;
  chapterTitle: string;
  subtopics: string[];
  difficulty: TopicDifficulty;
  estimatedMinutes: number;
  prerequisites: string;
  selected: boolean;
}

export interface SyllabusUploadRecord {
  id: string;
  ownerId: string;
  subjectId: string;
  method: 'ai_generated' | 'pdf_upload';
  fileName: string | null;
  fileSize: number | null;
  extractedTopicsCount: number;
  rawSummary: string;
  createdAt: string;
}

export interface Exam {
  id: string;
  subjectId: string;
  ownerId: string;
  examName: string;
  examDate: string;
  examType: ExamType;
  prepStatus: ExamPrepStatus;
}

export interface AvailabilityWindow {
  id: string;
  ownerId: string;
  weekday: Weekday;
  startTime: string; // HH:MM (24-hour)
  endTime: string;   // HH:MM (24-hour)
  preferredPeriod: StudyPeriod;
}

export interface StudySession {
  id: string;
  ownerId: string;
  subjectId: string;
  topicId: string | null;
  subjectName: string;
  topicName: string;
  weekday: Weekday;
  scheduledDate: string; // YYYY-MM-DD
  startTime: string;     // HH:MM
  endTime: string;       // HH:MM
  durationMinutes: number;
  isBreak: boolean;
  priorityScore: number;
  priorityLabel: PriorityLabel;
  reason: string;
  studyObjective?: string;
  isAiRecommended?: boolean;
  status: SessionStatus;
  completedAt: string | null;
  actualDurationMinutes: number | null;
  feedback: string;
}

export interface SavedResource {
  id: string;
  ownerId: string;
  subjectId: string;
  topicId: string | null;
  title: string;
  channel: string;
  url: string;
  thumbnailUrl: string | null;
  duration: string | null;
  category: ResourceCategory;
  isSearchBased: boolean;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  ownerId: string;
  type: NotificationType;
  title: string;
  message: string;
  scheduledTime: string;
  readStatus: boolean;
  createdAt: string;
}

export interface StudentWorkspace {
  student: StudentProfile;
  subjects: Subject[];
  topics: Topic[];
  exams: Exam[];
  availability: AvailabilityWindow[];
  sessions: StudySession[];
  resources: SavedResource[];
  notifications: AppNotification[];
  syllabusUploads?: SyllabusUploadRecord[];
}

export type NavSection =
  | 'dashboard'
  | 'subjects'
  | 'weakness'
  | 'planner'
  | 'exams'
  | 'resources'
  | 'history'
  | 'availability'
  | 'assistant'
  | 'notifications'
  | 'profile';
