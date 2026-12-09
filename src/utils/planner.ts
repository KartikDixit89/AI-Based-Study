import type {
  AvailabilityWindow,
  Exam,
  PriorityLabel,
  StudyPeriod,
  StudySession,
  Subject,
  Topic,
  TopicStatus,
  Weekday,
} from '../types/study.ts';
import {
  WEEKDAYS,
  getDateForWeekdayInWeek,
  getDaysUntilDate,
  getTodayWeekday,
  getWeekStartMonday,
  isTopicCompleted,
  minutesToHHMM,
  normalizeTopicStatus,
  parseTimeToMinutes,
  toISODate,
} from './academic.ts';

export interface TopicPriorityAssessment {
  topicId: string;
  subjectId: string;
  subjectName: string;
  topicName: string;
  priorityScore: number;
  priorityLabel: PriorityLabel;
  reason: string;
  daysToExam: number | null;
}

export interface SubjectWeaknessSummary {
  subject: Subject;
  weaknessScore: number;
  totalTopics: number;
  completedTopics: number;
  pendingTopics: number;
  difficultTopicsCount: number;
  nearestExamDays: number | null;
  nearestExamName: string | null;
  recommendation: string;
}

export interface WeaknessAnalysisReport {
  strongSubjects: SubjectWeaknessSummary[];
  averageSubjects: SubjectWeaknessSummary[];
  weakSubjects: SubjectWeaknessSummary[];
  prioritizedTopics: TopicPriorityAssessment[];
  topicsNeedingRevision: TopicPriorityAssessment[];
  approachingExamSubjects: SubjectWeaknessSummary[];
  topRecommendation: string;
}

export interface SubjectProgressSummary {
  subjectId: string;
  subjectName: string;
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  needsRevisionTopics: number;
  notStartedTopics: number;
  remainingTopics: number;
  needsPracticeTopics: number;
  completionPct: number;
}

export interface SyllabusProgressSummary {
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  needsRevisionTopics: number;
  notStartedTopics: number;
  remainingTopics: number;
  needsPracticeTopics: number;
  overallCompletionPct: number;
  bySubject: SubjectProgressSummary[];
}

export interface DailyTopicRecommendation {
  topicId: string;
  subjectId: string;
  subjectName: string;
  topicName: string;
  unitTitle: string;
  chapterTitle: string;
  completionStatus: ReturnType<typeof normalizeTopicStatus>;
  needsPractice: boolean;
  priorityScore: number;
  priorityLabel: PriorityLabel;
  recommendedMinutes: number;
  reason: string;
  studyObjective: string;
  daysToExam: number | null;
}

export interface DailyRecommendationsResult {
  dateISO: string;
  weekday: Weekday;
  availableTodayMinutes: number;
  targetMinutes: number;
  completedTodayMinutes: number;
  remainingTargetMinutes: number;
  recommendations: DailyTopicRecommendation[];
}

export function computeSyllabusProgress(
  subjects: Subject[],
  topics: Topic[]
): SyllabusProgressSummary {
  let completedTopics = 0;
  let inProgressTopics = 0;
  let needsRevisionTopics = 0;
  let notStartedTopics = 0;
  let needsPracticeTopics = 0;

  const bySubject: SubjectProgressSummary[] = subjects.map((subject) => {
    const subTopics = topics.filter((t) => t.subjectId === subject.id);
    let subCompleted = 0;
    let subInProgress = 0;
    let subNeedsRevision = 0;
    let subNotStarted = 0;
    let subPractice = 0;

    for (const t of subTopics) {
      const st = normalizeTopicStatus(t.completionStatus);
      if (st === 'Completed') subCompleted++;
      else if (st === 'In Progress') subInProgress++;
      else if (st === 'Needs Revision') subNeedsRevision++;
      else subNotStarted++;
      if (t.needsPractice && st !== 'Completed') subPractice++;
    }

    const total = subTopics.length;
    const remaining = total - subCompleted;
    const completionPct =
      total > 0 ? Math.round((subCompleted / total) * 100) : 0;

    completedTopics += subCompleted;
    inProgressTopics += subInProgress;
    needsRevisionTopics += subNeedsRevision;
    notStartedTopics += subNotStarted;
    needsPracticeTopics += subPractice;

    return {
      subjectId: subject.id,
      subjectName: subject.name,
      totalTopics: total,
      completedTopics: subCompleted,
      inProgressTopics: subInProgress,
      needsRevisionTopics: subNeedsRevision,
      notStartedTopics: subNotStarted,
      remainingTopics: remaining,
      needsPracticeTopics: subPractice,
      completionPct,
    };
  });

  const totalTopics = topics.length;
  const remainingTopics = Math.max(0, totalTopics - completedTopics);
  const overallCompletionPct =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    inProgressTopics,
    needsRevisionTopics,
    notStartedTopics,
    remainingTopics,
    needsPracticeTopics,
    overallCompletionPct,
    bySubject,
  };
}

function buildStudyObjective(
  topic: Topic | null,
  subject: Subject,
  nearestExamDays: number | null,
  isRevision: boolean
): string {
  if (!topic) {
    if (nearestExamDays !== null && nearestExamDays <= 7) {
      return `Targeted exam revision and past-paper drill for ${subject.name}`;
    }
    return `Review foundational concepts and core problem sets in ${subject.name}`;
  }
  const subtopicHint =
    topic.subtopics && topic.subtopics.length > 0
      ? ` (${topic.subtopics.slice(0, 2).join(', ')})`
      : '';

  if (isRevision || normalizeTopicStatus(topic.completionStatus) === 'Needs Revision') {
    return `Quick recall, error review, and timed practice questions on ${topic.name}${subtopicHint}`;
  }
  if (topic.needsPractice || topic.difficulty === 'Very Difficult' || topic.difficulty === 'Difficult') {
    return `Break down core concepts and solve 5–8 practice problems on ${topic.name}${subtopicHint}`;
  }
  if (normalizeTopicStatus(topic.completionStatus) === 'In Progress') {
    return `Finish remaining derivations, notes, and checkpoint quiz for ${topic.name}${subtopicHint}`;
  }
  return `Learn core fundamentals, summarize key takeaways, and try starter problems for ${topic.name}${subtopicHint}`;
}

function hasUnmetPrerequisite(topic: Topic, subjectTopics: Topic[]): boolean {
  const prereqText = (topic.prerequisites ?? '').trim().toLowerCase();
  if (!prereqText) return false;
  return subjectTopics.some(
    (other) =>
      other.id !== topic.id &&
      !isTopicCompleted(other.completionStatus) &&
      prereqText.includes(other.name.trim().toLowerCase())
  );
}

export function computeTopicWeaknessScore(
  topic: Topic,
  subject: Subject,
  exams: Exam[],
  sessions: StudySession[],
  now: Date = new Date()
): TopicPriorityAssessment {
  let score = 0;
  const reasons: string[] = [];
  const normalizedStatus = normalizeTopicStatus(topic.completionStatus);

  // 1. Topic self-reported difficulty
  switch (topic.difficulty) {
    case 'Very Difficult':
      score += 36;
      reasons.push(`${topic.name} is marked Very Difficult`);
      break;
    case 'Difficult':
      score += 27;
      reasons.push(`${topic.name} is marked Difficult`);
      break;
    case 'Moderate':
      score += 17;
      break;
    case 'Easy':
      score += 9;
      break;
    case 'Very Easy':
      score += 4;
      break;
  }

  // 2. Subject confidence level
  switch (subject.confidenceLevel) {
    case 'Weak':
      score += 28;
      reasons.push(`${subject.name} needs extra attention (Weak)`);
      break;
    case 'Average':
      score += 15;
      break;
    case 'Strong':
      score += 4;
      break;
  }

  // 3. Subject difficulty
  switch (subject.difficulty) {
    case 'Hard':
      score += 12;
      break;
    case 'Moderate':
      score += 7;
      break;
    case 'Easy':
      score += 2;
      break;
  }

  // 4. Examination proximity
  const subjectExams = exams
    .filter((e) => e.subjectId === subject.id)
    .map((e) => ({ exam: e, days: getDaysUntilDate(e.examDate, now) }))
    .filter((x) => x.days !== null && x.days >= 0)
    .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));

  let nearestExamDays: number | null =
    subjectExams.length > 0 ? subjectExams[0].days : null;
  if (nearestExamDays === null && subject.examDate) {
    const subDays = getDaysUntilDate(subject.examDate, now);
    if (subDays !== null && subDays >= 0) {
      nearestExamDays = subDays;
    }
  }

  if (nearestExamDays !== null) {
    if (nearestExamDays <= 3) {
      score += 30;
      reasons.push(
        `examination is ${nearestExamDays === 0 ? 'today' : `in ${nearestExamDays} days`}`
      );
    } else if (nearestExamDays <= 7) {
      score += 23;
      reasons.push(`examination is approaching (${nearestExamDays} days left)`);
    } else if (nearestExamDays <= 14) {
      score += 15;
      reasons.push(`exam scheduled in ${nearestExamDays} days`);
    } else if (nearestExamDays <= 30) {
      score += 7;
    }
  }

  // 5. Completion status
  switch (normalizedStatus) {
    case 'Needs Revision':
      score += 14;
      reasons.push('flagged for revision');
      break;
    case 'Not Started':
      score += 10;
      break;
    case 'In Progress':
      score += 7;
      break;
    case 'Completed':
      score -= 60;
      break;
  }

  // 6. Explicit practice flag
  if (topic.needsPractice && normalizedStatus !== 'Completed') {
    score += 12;
    reasons.push('marked as needs practice');
  }

  // 7. Previous session performance for this topic
  const topicSessions = sessions.filter(
    (s) => !s.isBreak && s.topicId === topic.id
  );
  const missedCount = topicSessions.filter((s) => s.status === 'Missed').length;
  const completedCount = topicSessions.filter(
    (s) => s.status === 'Completed'
  ).length;

  if (missedCount > 0) {
    score += Math.min(16, missedCount * 8);
    reasons.push(`${missedCount} missed session${missedCount > 1 ? 's' : ''}`);
  }
  if (completedCount > 0 && normalizedStatus !== 'Needs Revision') {
    score -= Math.min(18, completedCount * 6);
  }

  const rawNormalized = Math.max(1, Math.min(100, Math.round(score)));
  const normalizedScore =
    normalizedStatus === 'Completed'
      ? Math.min(15, rawNormalized)
      : rawNormalized;
  let priorityLabel: PriorityLabel = 'Normal';
  if (normalizedScore >= 72) priorityLabel = 'Critical';
  else if (normalizedScore >= 52) priorityLabel = 'High';
  else if (normalizedScore >= 32) priorityLabel = 'Medium';

  const reasonText =
    reasons.length > 0
      ? reasons.slice(0, 3).join('; ') + '.'
      : `${subject.name} scheduled to keep steady topic coverage.`;

  return {
    topicId: topic.id,
    subjectId: subject.id,
    subjectName: subject.name,
    topicName: topic.name,
    priorityScore: normalizedScore,
    priorityLabel,
    reason: reasonText.charAt(0).toUpperCase() + reasonText.slice(1),
    daysToExam: nearestExamDays,
  };
}

export function generateDailyRecommendations(params: {
  subjects: Subject[];
  topics: Topic[];
  exams: Exam[];
  availability: AvailabilityWindow[];
  sessions: StudySession[];
  dailyTargetMinutes: number;
  preferredStudyDuration: number;
  now?: Date;
  maxItems?: number;
}): DailyRecommendationsResult {
  const now = params.now ?? new Date();
  const dateISO = toISODate(now);
  const weekday = getTodayWeekday(now);
  const maxItems = params.maxItems ?? 4;

  const availableTodayMinutes = params.availability
    .filter((a) => a.weekday === weekday)
    .reduce(
      (sum, a) =>
        sum + Math.max(0, parseTimeToMinutes(a.endTime) - parseTimeToMinutes(a.startTime)),
      0
    );

  const targetMinutes =
    availableTodayMinutes > 0
      ? availableTodayMinutes
      : Math.max(30, params.dailyTargetMinutes || params.preferredStudyDuration * 2 || 90);

  const completedTodayMinutes = params.sessions
    .filter(
      (s) =>
        !s.isBreak &&
        s.status === 'Completed' &&
        (s.scheduledDate === dateISO || s.weekday === weekday)
    )
    .reduce((sum, s) => sum + (s.actualDurationMinutes ?? s.durationMinutes), 0);

  const completedTodayTopicIds = new Set(
    params.sessions
      .filter(
        (s) =>
          !s.isBreak &&
          s.status === 'Completed' &&
          s.topicId &&
          (s.scheduledDate === dateISO || s.weekday === weekday)
      )
      .map((s) => s.topicId as string)
  );

  const remainingTargetMinutes = Math.max(0, targetMinutes - completedTodayMinutes);

  const candidates: DailyTopicRecommendation[] = [];

  for (const topic of params.topics) {
    const subject = params.subjects.find((s) => s.id === topic.subjectId);
    if (!subject) continue;

    const status = normalizeTopicStatus(topic.completionStatus);
    const subjectTopics = params.topics.filter((t) => t.subjectId === subject.id);

    const assessment = computeTopicWeaknessScore(
      topic,
      subject,
      params.exams,
      params.sessions,
      now
    );

    const examUrgentForRevision =
      assessment.daysToExam !== null &&
      assessment.daysToExam >= 0 &&
      assessment.daysToExam <= 5 &&
      subjectTopics.every((t) => isTopicCompleted(t.completionStatus));

    // Never recommend completed topics unless marked Needs Revision or urgent final exam revision
    if (status === 'Completed' && !examUrgentForRevision) {
      continue;
    }

    // Skip topics the student already completed in a session today
    if (completedTodayTopicIds.has(topic.id) && status !== 'Needs Revision') {
      continue;
    }

    let adjustedScore = assessment.priorityScore;
    let reason = assessment.reason;

    if (status === 'In Progress') {
      adjustedScore += 4;
      reason = `Continue in-progress work — ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
    } else if (status === 'Needs Revision') {
      adjustedScore += 8;
    }

    if (hasUnmetPrerequisite(topic, subjectTopics)) {
      adjustedScore -= 10;
      reason = `${reason.replace(/\.$/, '')}; prerequisite "${topic.prerequisites}" should come first.`;
    }

    const baseDuration =
      topic.estimatedMinutes && topic.estimatedMinutes >= 20
        ? Math.min(90, topic.estimatedMinutes)
        : Math.min(90, Math.max(25, params.preferredStudyDuration || 45));

    const finalScore = Math.max(1, Math.min(100, adjustedScore));
    const priorityLabel: PriorityLabel =
      finalScore >= 72
        ? 'Critical'
        : finalScore >= 52
          ? 'High'
          : finalScore >= 32
            ? 'Medium'
            : 'Normal';

    candidates.push({
      topicId: topic.id,
      subjectId: subject.id,
      subjectName: subject.name,
      topicName: topic.name,
      unitTitle: topic.unitTitle ?? '',
      chapterTitle: topic.chapterTitle ?? '',
      completionStatus: status,
      needsPractice: Boolean(topic.needsPractice),
      priorityScore: finalScore,
      priorityLabel,
      recommendedMinutes: baseDuration,
      reason,
      studyObjective: buildStudyObjective(
        topic,
        subject,
        assessment.daysToExam,
        status === 'Needs Revision' || examUrgentForRevision
      ),
      daysToExam: assessment.daysToExam,
    });
  }

  candidates.sort((a, b) => b.priorityScore - a.priorityScore);

  // Pick a balanced set fitting daily study budget while guaranteeing diversity across subjects when scores are close
  const chosen: DailyTopicRecommendation[] = [];
  const usedSubjects = new Map<string, number>();
  let budgetLeft = remainingTargetMinutes > 0 ? remainingTargetMinutes : targetMinutes;

  const pool = [...candidates];
  while (pool.length > 0 && chosen.length < maxItems) {
    pool.sort((a, b) => {
      const aCount = usedSubjects.get(a.subjectId) ?? 0;
      const bCount = usedSubjects.get(b.subjectId) ?? 0;
      return b.priorityScore - bCount * 10 - (a.priorityScore - aCount * 10);
    });
    const next = pool.shift()!;
    if (chosen.length > 0 && budgetLeft < 20) break;
    chosen.push(next);
    usedSubjects.set(next.subjectId, (usedSubjects.get(next.subjectId) ?? 0) + 1);
    budgetLeft -= next.recommendedMinutes;
  }

  return {
    dateISO,
    weekday,
    availableTodayMinutes,
    targetMinutes,
    completedTodayMinutes,
    remainingTargetMinutes,
    recommendations: chosen,
  };
}

export function generateWeaknessReport(
  subjects: Subject[],
  topics: Topic[],
  exams: Exam[],
  sessions: StudySession[],
  now: Date = new Date()
): WeaknessAnalysisReport {
  const prioritizedTopics: TopicPriorityAssessment[] = [];

  for (const topic of topics) {
    const subject = subjects.find((s) => s.id === topic.subjectId);
    if (!subject) continue;
    prioritizedTopics.push(
      computeTopicWeaknessScore(topic, subject, exams, sessions, now)
    );
  }

  prioritizedTopics.sort((a, b) => b.priorityScore - a.priorityScore);

  const subjectSummaries: SubjectWeaknessSummary[] = subjects.map((subject) => {
    const subTopics = topics.filter((t) => t.subjectId === subject.id);
    const subAssessments = prioritizedTopics.filter(
      (a) => a.subjectId === subject.id
    );
    const completedTopics = subTopics.filter((t) =>
      isTopicCompleted(t.completionStatus)
    ).length;
    const pendingTopics = subTopics.length - completedTopics;
    const difficultTopicsCount = subTopics.filter(
      (t) =>
        (t.difficulty === 'Very Difficult' ||
          t.difficulty === 'Difficult' ||
          t.needsPractice) &&
        !isTopicCompleted(t.completionStatus)
    ).length;

    const subExams = exams
      .filter((e) => e.subjectId === subject.id)
      .map((e) => ({ exam: e, days: getDaysUntilDate(e.examDate, now) }))
      .filter((x) => x.days !== null && x.days >= 0)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));

    const nearestExamDays =
      subExams.length > 0
        ? subExams[0].days
        : subject.examDate
          ? getDaysUntilDate(subject.examDate, now)
          : null;
    const nearestExamName = subExams.length > 0 ? subExams[0].exam.examName : null;

    let baseScore =
      subject.confidenceLevel === 'Weak'
        ? 65
        : subject.confidenceLevel === 'Average'
          ? 40
          : 15;
    if (subject.difficulty === 'Hard') baseScore += 12;
    else if (subject.difficulty === 'Moderate') baseScore += 6;
    if (nearestExamDays !== null && nearestExamDays >= 0 && nearestExamDays <= 14) {
      baseScore += 15;
    }

    const avgTopicScore =
      subAssessments.length > 0
        ? subAssessments.reduce((acc, a) => acc + a.priorityScore, 0) /
          subAssessments.length
        : baseScore;

    const weaknessScore = Math.max(
      5,
      Math.min(100, Math.round(baseScore * 0.45 + avgTopicScore * 0.55))
    );

    const topSubTopic =
      subAssessments.find((a) => {
        const raw = subTopics.find((t) => t.id === a.topicId);
        return raw ? !isTopicCompleted(raw.completionStatus) : true;
      }) ?? subAssessments[0];

    let recommendation = `${subject.name} is on track with steady revision.`;
    if (subject.confidenceLevel === 'Weak' || weaknessScore >= 60) {
      if (topSubTopic && nearestExamDays !== null && nearestExamDays <= 21) {
        recommendation = `Your ${subject.name} subject needs more attention. ${topSubTopic.topicName} is prioritized (${topSubTopic.priorityLabel}), and your examination is in ${nearestExamDays} days. Allocate additional revision sessions to this topic.`;
      } else if (topSubTopic) {
        recommendation = `Focus first on ${topSubTopic.topicName} in ${subject.name} to turn weak fundamentals into confident exam readiness.`;
      } else {
        recommendation = `${subject.name} is marked Weak. Add specific difficult topics so the planner can target them directly.`;
      }
    } else if (difficultTopicsCount > 0 && topSubTopic) {
      recommendation = `Overall ${subject.name} confidence is ${subject.confidenceLevel}, but ${topSubTopic.topicName} needs targeted practice.`;
    }

    return {
      subject,
      weaknessScore,
      totalTopics: subTopics.length,
      completedTopics,
      pendingTopics,
      difficultTopicsCount,
      nearestExamDays,
      nearestExamName,
      recommendation,
    };
  });

  subjectSummaries.sort((a, b) => b.weaknessScore - a.weaknessScore);

  const strongSubjects = subjectSummaries.filter(
    (s) => s.subject.confidenceLevel === 'Strong'
  );
  const averageSubjects = subjectSummaries.filter(
    (s) => s.subject.confidenceLevel === 'Average'
  );
  const weakSubjects = subjectSummaries.filter(
    (s) => s.subject.confidenceLevel === 'Weak'
  );

  const topicsNeedingRevision = prioritizedTopics.filter((a) => {
    const raw = topics.find((t) => t.id === a.topicId);
    if (!raw) return false;
    const st = normalizeTopicStatus(raw.completionStatus);
    return (
      (st === 'Needs Revision' ||
        st === 'Not Started' ||
        raw.needsPractice ||
        raw.difficulty === 'Difficult' ||
        raw.difficulty === 'Very Difficult') &&
      st !== 'Completed'
    );
  });

  const approachingExamSubjects = subjectSummaries
    .filter(
      (s) =>
        s.nearestExamDays !== null &&
        s.nearestExamDays >= 0 &&
        s.nearestExamDays <= 21
    )
    .sort((a, b) => (a.nearestExamDays ?? 999) - (b.nearestExamDays ?? 999));

  const topTopic = prioritizedTopics.find((p) => {
    const raw = topics.find((t) => t.id === p.topicId);
    return raw ? !isTopicCompleted(raw.completionStatus) : false;
  });

  let topRecommendation =
    'Add your subjects, topics, and study availability to receive tailored study recommendations.';
  if (topTopic) {
    const subSummary = subjectSummaries.find(
      (s) => s.subject.id === topTopic.subjectId
    );
    topRecommendation =
      subSummary?.recommendation ??
      `Start with ${topTopic.subjectName} — ${topTopic.topicName} (${topTopic.reason})`;
  } else if (subjectSummaries.length > 0) {
    topRecommendation = subjectSummaries[0].recommendation;
  }

  return {
    strongSubjects,
    averageSubjects,
    weakSubjects,
    prioritizedTopics,
    topicsNeedingRevision,
    approachingExamSubjects,
    topRecommendation,
  };
}

export interface GenerateWeeklyPlanInput {
  ownerId: string;
  subjects: Subject[];
  topics: Topic[];
  exams: Exam[];
  availability: AvailabilityWindow[];
  existingSessions?: StudySession[];
  preferredStudyDuration: number;
  preferredBreakDuration: number;
  preferredPeriod?: StudyPeriod;
  now?: Date;
}

interface CandidateSlot {
  subject: Subject;
  topic: Topic | null;
  topicName: string;
  baseScore: number;
  priorityLabel: PriorityLabel;
  reason: string;
  studyObjective: string;
  isCompleted: boolean;
  hasUnmetPrereq: boolean;
}

export function generateWeeklyTimetable(
  input: GenerateWeeklyPlanInput
): StudySession[] {
  const now = input.now ?? new Date();
  const weekMonday = getWeekStartMonday(now);
  const studyDur = Math.min(120, Math.max(20, input.preferredStudyDuration || 45));
  const breakDur = Math.min(30, Math.max(5, input.preferredBreakDuration || 15));

  if (input.subjects.length === 0 || input.availability.length === 0) {
    return (input.existingSessions ?? []).filter((s) => s.status === 'Completed');
  }

  // Keep completed sessions from this week so user progress is preserved on regeneration
  const preservedCompleted = (input.existingSessions ?? []).filter(
    (s) => s.status === 'Completed' && !s.isBreak
  );

  // Build candidate pool from topics (or subject-level fallback if a subject has 0 topics)
  const candidates: CandidateSlot[] = [];
  for (const subject of input.subjects) {
    const subTopics = input.topics.filter((t) => t.subjectId === subject.id);
    if (subTopics.length === 0) {
      let score =
        subject.confidenceLevel === 'Weak'
          ? 70
          : subject.confidenceLevel === 'Average'
            ? 45
            : 22;
      if (subject.difficulty === 'Hard') score += 14;
      const days = subject.examDate
        ? getDaysUntilDate(subject.examDate, now)
        : null;
      if (days !== null && days >= 0 && days <= 14) score += 20;
      const priorityLabel: PriorityLabel =
        score >= 72
          ? 'Critical'
          : score >= 52
            ? 'High'
            : score >= 32
              ? 'Medium'
              : 'Normal';
      candidates.push({
        subject,
        topic: null,
        topicName: 'Core Concepts & Revision',
        baseScore: score,
        priorityLabel,
        reason: `${subject.name} is marked ${subject.confidenceLevel} (${subject.difficulty} difficulty).`,
        studyObjective: buildStudyObjective(null, subject, days, false),
        isCompleted: false,
        hasUnmetPrereq: false,
      });
    } else {
      for (const topic of subTopics) {
        const assessment = computeTopicWeaknessScore(
          topic,
          subject,
          input.exams,
          input.existingSessions ?? [],
          now
        );
        const unmetPrereq = hasUnmetPrerequisite(topic, subTopics);
        const completed = isTopicCompleted(topic.completionStatus);
        candidates.push({
          subject,
          topic,
          topicName: topic.name,
          baseScore: unmetPrereq
            ? Math.max(1, assessment.priorityScore - 8)
            : assessment.priorityScore,
          priorityLabel: assessment.priorityLabel,
          reason: assessment.reason,
          studyObjective: buildStudyObjective(
            topic,
            subject,
            assessment.daysToExam,
            normalizeTopicStatus(topic.completionStatus) === 'Needs Revision'
          ),
          isCompleted: completed,
          hasUnmetPrereq: unmetPrereq,
        });
      }
    }
  }

  const uncompleted = candidates.filter((c) => !c.isCompleted);
  const activePool = uncompleted.length > 0 ? uncompleted : candidates;

  // Track how many times each candidate has been scheduled this week to balance + emphasize high priority
  const assignedCount = new Map<string, number>();
  const keyOf = (c: CandidateSlot) => `${c.subject.id}::${c.topic?.id ?? 'core'}`;

  // Sort availability windows chronologically by weekday then start time
  const sortedWindows = [...input.availability].sort((a, b) => {
    const dayDiff = WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday);
    if (dayDiff !== 0) return dayDiff;
    return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
  });

  // Merge/normalize overlapping availability windows per weekday so generated sessions never overlap
  const normalizedWindowsByDay = new Map<
    Weekday,
    { startMin: number; endMin: number; preferredPeriod: StudyPeriod }[]
  >();
  for (const w of sortedWindows) {
    const startMin = parseTimeToMinutes(w.startTime);
    const endMin = parseTimeToMinutes(w.endTime);
    if (endMin - startMin < 15) continue;
    const list = normalizedWindowsByDay.get(w.weekday) ?? [];
    const last = list[list.length - 1];
    if (last && startMin <= last.endMin) {
      last.endMin = Math.max(last.endMin, endMin);
    } else {
      list.push({ startMin, endMin, preferredPeriod: w.preferredPeriod });
    }
    normalizedWindowsByDay.set(w.weekday, list);
  }

  const generated: StudySession[] = [...preservedCompleted];
  let seq = 1;

  for (const weekday of WEEKDAYS) {
    const dayWindows = normalizedWindowsByDay.get(weekday);
    if (!dayWindows || dayWindows.length === 0) continue;

    const scheduledDate = getDateForWeekdayInWeek(weekday, weekMonday);
    const completedOnDay = preservedCompleted
      .filter((s) => s.weekday === weekday || s.scheduledDate === scheduledDate)
      .map((s) => ({
        startMin: parseTimeToMinutes(s.startTime),
        endMin: parseTimeToMinutes(s.endTime),
      }));

    const dayTopicCounts = new Map<string, number>();
    let lastSubjectIdOnDay: string | null = null;

    for (const win of dayWindows) {
      let cursor = win.startMin;

      while (cursor + 15 <= win.endMin) {
        // Skip any interval already occupied by a preserved completed session
        const overlap = completedOnDay.find(
          (occ) => cursor < occ.endMin && cursor + studyDur > occ.startMin
        );
        if (overlap) {
          cursor = overlap.endMin;
          continue;
        }

        const remaining = win.endMin - cursor;
        const blockDuration = Math.min(studyDur, remaining);
        if (blockDuration < 15) break;

        // Pick best candidate using dynamic effective score (encourages variety while honoring priority)
        const ranked = [...activePool].sort((a, b) => {
          const aKey = keyOf(a);
          const bKey = keyOf(b);
          const aWeekPenalty = (assignedCount.get(aKey) ?? 0) * 18;
          const bWeekPenalty = (assignedCount.get(bKey) ?? 0) * 18;
          const aDayPenalty = (dayTopicCounts.get(aKey) ?? 0) * 28;
          const bDayPenalty = (dayTopicCounts.get(bKey) ?? 0) * 28;
          const aRepeatSubPenalty =
            activePool.length > 1 && lastSubjectIdOnDay === a.subject.id ? 10 : 0;
          const bRepeatSubPenalty =
            activePool.length > 1 && lastSubjectIdOnDay === b.subject.id ? 10 : 0;

          const aEff = a.baseScore - aWeekPenalty - aDayPenalty - aRepeatSubPenalty;
          const bEff = b.baseScore - bWeekPenalty - bDayPenalty - bRepeatSubPenalty;
          return bEff - aEff;
        });

        const chosen = ranked[0];
        const chosenKey = keyOf(chosen);
        assignedCount.set(chosenKey, (assignedCount.get(chosenKey) ?? 0) + 1);
        dayTopicCounts.set(chosenKey, (dayTopicCounts.get(chosenKey) ?? 0) + 1);
        lastSubjectIdOnDay = chosen.subject.id;

        const sessionEnd = cursor + blockDuration;
        generated.push({
          id: `plan-${scheduledDate}-${seq++}`,
          ownerId: input.ownerId,
          subjectId: chosen.subject.id,
          topicId: chosen.topic?.id ?? null,
          subjectName: chosen.subject.name,
          topicName: chosen.topicName,
          weekday,
          scheduledDate,
          startTime: minutesToHHMM(cursor),
          endTime: minutesToHHMM(sessionEnd),
          durationMinutes: blockDuration,
          isBreak: false,
          priorityScore: chosen.baseScore,
          priorityLabel: chosen.priorityLabel,
          reason: chosen.reason,
          studyObjective: chosen.studyObjective,
          isAiRecommended: true,
          status: 'Pending',
          completedAt: null,
          actualDurationMinutes: null,
          feedback: '',
        });

        cursor = sessionEnd;

        // Insert a break if enough time remains for both the break and at least one 15-min study block
        if (cursor + breakDur + 15 <= win.endMin) {
          const breakOverlap = completedOnDay.find(
            (occ) => cursor < occ.endMin && cursor + breakDur > occ.startMin
          );
          if (!breakOverlap) {
            generated.push({
              id: `break-${scheduledDate}-${seq++}`,
              ownerId: input.ownerId,
              subjectId: 'break',
              topicId: null,
              subjectName: 'Short Break',
              topicName: 'Rest & Hydration',
              weekday,
              scheduledDate,
              startTime: minutesToHHMM(cursor),
              endTime: minutesToHHMM(cursor + breakDur),
              durationMinutes: breakDur,
              isBreak: true,
              priorityScore: 0,
              priorityLabel: 'Normal',
              reason: 'Scheduled recovery break to maintain focus.',
              studyObjective: 'Step away from screens, stretch, and hydrate before the next block.',
              isAiRecommended: false,
              status: 'Pending',
              completedAt: null,
              actualDurationMinutes: null,
              feedback: '',
            });
            cursor += breakDur;
          }
        }
      }
    }
  }

  return generated.sort((a, b) => {
    const dayDiff = WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday);
    if (dayDiff !== 0) return dayDiff;
    return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
  });
}

export function getWeeklyAvailableMinutes(
  availability: AvailabilityWindow[]
): number {
  return availability.reduce((sum, w) => {
    const diff = parseTimeToMinutes(w.endTime) - parseTimeToMinutes(w.startTime);
    return sum + Math.max(0, diff);
  }, 0);
}

export function advanceTopicStatusOnSessionComplete(
  currentStatus: TopicStatus | string,
  forceCompleted = false
): 'Not Started' | 'In Progress' | 'Completed' | 'Needs Revision' {
  if (forceCompleted) return 'Completed';
  const norm = normalizeTopicStatus(currentStatus);
  if (norm === 'Not Started') return 'In Progress';
  if (norm === 'In Progress' || norm === 'Needs Revision') return 'Completed';
  return 'Completed';
}
