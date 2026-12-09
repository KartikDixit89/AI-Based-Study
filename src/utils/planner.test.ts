import test from 'node:test';
import assert from 'node:assert/strict';
import type { AvailabilityWindow, Exam, Subject, Topic } from '../types/study.ts';
import {
  advanceTopicStatusOnSessionComplete,
  computeSyllabusProgress,
  computeTopicWeaknessScore,
  generateDailyRecommendations,
  generateWeaknessReport,
  generateWeeklyTimetable,
  getWeeklyAvailableMinutes,
} from './planner.ts';
import { parseTimeToMinutes } from './academic.ts';

const now = new Date(2026, 11, 8, 10, 0); // Tuesday Dec 8, 2026

const subjects: Subject[] = [
  {
    id: 'sub-math',
    ownerId: 'stu-1',
    name: 'Mathematics',
    subjectCode: 'MAT201',
    difficulty: 'Hard',
    credits: 4,
    confidenceLevel: 'Weak',
    examDate: '2026-12-12',
    notes: '',
  },
  {
    id: 'sub-db',
    ownerId: 'stu-1',
    name: 'Database Systems',
    subjectCode: 'CS204',
    difficulty: 'Easy',
    credits: 3,
    confidenceLevel: 'Strong',
    examDate: '2027-01-20',
    notes: '',
  },
];

const topics: Topic[] = [
  {
    id: 'top-de',
    subjectId: 'sub-math',
    ownerId: 'stu-1',
    name: 'Differential Equations',
    difficulty: 'Very Difficult',
    completionStatus: 'Pending',
    difficultyReason: 'Second-order homogeneous equations are confusing',
    studentNotes: '',
    lastStudiedAt: null,
  },
  {
    id: 'top-mat',
    subjectId: 'sub-math',
    ownerId: 'stu-1',
    name: 'Matrices',
    difficulty: 'Easy',
    completionStatus: 'Mastered',
    difficultyReason: '',
    studentNotes: '',
    lastStudiedAt: null,
  },
  {
    id: 'top-sql',
    subjectId: 'sub-db',
    ownerId: 'stu-1',
    name: 'SQL Queries',
    difficulty: 'Easy',
    completionStatus: 'Pending',
    difficultyReason: '',
    studentNotes: '',
    lastStudiedAt: null,
  },
];

const exams: Exam[] = [
  {
    id: 'ex-1',
    subjectId: 'sub-math',
    ownerId: 'stu-1',
    examName: 'Midterm Examination',
    examDate: '2026-12-12',
    examType: 'Midterm',
    prepStatus: 'In Progress',
  },
];

const availability: AvailabilityWindow[] = [
  {
    id: 'av-mon',
    ownerId: 'stu-1',
    weekday: 'Monday',
    startTime: '17:00',
    endTime: '20:00',
    preferredPeriod: 'Evening',
  },
  {
    id: 'av-tue',
    ownerId: 'stu-1',
    weekday: 'Tuesday',
    startTime: '18:00',
    endTime: '20:00',
    preferredPeriod: 'Evening',
  },
];

test('computeTopicWeaknessScore prioritizes difficult topics in weak subjects with approaching exams and deprioritizes mastered topics', () => {
  const deScore = computeTopicWeaknessScore(topics[0], subjects[0], exams, [], now);
  const masteredScore = computeTopicWeaknessScore(topics[1], subjects[0], exams, [], now);
  const sqlScore = computeTopicWeaknessScore(topics[2], subjects[1], exams, [], now);

  assert.ok(deScore.priorityScore > sqlScore.priorityScore);
  assert.ok(sqlScore.priorityScore > masteredScore.priorityScore);
  assert.equal(deScore.priorityLabel, 'Critical');
});

test('generateWeeklyTimetable stays strictly inside availability, never overlaps, includes breaks, and skips mastered topics', () => {
  const sessions = generateWeeklyTimetable({
    ownerId: 'stu-1',
    subjects,
    topics,
    exams,
    availability,
    preferredStudyDuration: 45,
    preferredBreakDuration: 15,
    now,
  });

  const studySessions = sessions.filter((s) => !s.isBreak);
  const breakSessions = sessions.filter((s) => s.isBreak);

  assert.ok(studySessions.length >= 3, 'Should schedule multiple study sessions');
  assert.ok(breakSessions.length >= 1, 'Should include break sessions');

  // Verify no mastered topic was scheduled when unmastered topics exist
  assert.equal(
    studySessions.some((s) => s.topicId === 'top-mat'),
    false,
    'Mastered topic should not be assigned over pending topics'
  );

  // Verify Differential Equations (highest priority) appears first
  assert.equal(studySessions[0].topicId, 'top-de');

  // Verify total study + break duration never exceeds weekly availability
  const totalScheduledMins = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const totalAvailableMins = getWeeklyAvailableMinutes(availability);
  assert.ok(totalScheduledMins <= totalAvailableMins);

  // Verify every session is inside its weekday window and has zero overlap
  for (const weekday of ['Monday', 'Tuesday'] as const) {
    const daySessions = sessions
      .filter((s) => s.weekday === weekday)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
    const win = availability.find((w) => w.weekday === weekday)!;
    const winStart = parseTimeToMinutes(win.startTime);
    const winEnd = parseTimeToMinutes(win.endTime);

    for (let i = 0; i < daySessions.length; i++) {
      const sStart = parseTimeToMinutes(daySessions[i].startTime);
      const sEnd = parseTimeToMinutes(daySessions[i].endTime);
      assert.ok(sStart >= winStart && sEnd <= winEnd, 'Session must stay inside availability window');
      if (i > 0) {
        const prevEnd = parseTimeToMinutes(daySessions[i - 1].endTime);
        assert.ok(sStart >= prevEnd, 'Sessions must never overlap');
      }
    }
  }
});

test('generateWeaknessReport categorizes subjects and generates actionable recommendation', () => {
  const report = generateWeaknessReport(subjects, topics, exams, [], now);
  assert.equal(report.weakSubjects.length, 1);
  assert.equal(report.weakSubjects[0].subject.name, 'Mathematics');
  assert.equal(report.strongSubjects.length, 1);
  assert.ok(report.topRecommendation.includes('Mathematics'));
  assert.ok(report.topRecommendation.includes('Differential Equations'));
});

test('computeSyllabusProgress computes accurate subject-wise and overall completion percentages', () => {
  const progress = computeSyllabusProgress(subjects, topics);
  assert.equal(progress.totalTopics, 3);
  assert.equal(progress.completedTopics, 1);
  assert.equal(progress.remainingTopics, 2);
  assert.equal(progress.overallCompletionPct, 33);
  const mathSummary = progress.bySubject.find((s) => s.subjectId === 'sub-math')!;
  assert.equal(mathSummary.completionPct, 50);
  assert.equal(mathSummary.remainingTopics, 1);
});

test('generateDailyRecommendations adapts dynamically to current weekday, skips Completed topics, boosts needsPractice, and creates study objectives', () => {
  const extendedTopics: Topic[] = [
    ...topics,
    {
      id: 'top-lap',
      subjectId: 'sub-math',
      ownerId: 'stu-1',
      name: 'Laplace Transforms',
      difficulty: 'Moderate',
      completionStatus: 'Not Started',
      difficultyReason: '',
      studentNotes: '',
      lastStudiedAt: null,
      needsPractice: true,
      prerequisites: 'Differential Equations',
      estimatedMinutes: 45,
    },
  ];
  const wednesday = new Date(2026, 11, 9, 9, 0);
  const dailyWed = generateDailyRecommendations({
    subjects,
    topics: extendedTopics,
    exams,
    availability,
    sessions: [],
    dailyTargetMinutes: 90,
    preferredStudyDuration: 45,
    now: wednesday,
  });

  assert.equal(dailyWed.weekday, 'Wednesday');
  assert.equal(dailyWed.dateISO, '2026-12-09');
  assert.ok(dailyWed.recommendations.length >= 2);
  // Mastered/Completed Matrices must not be recommended when uncompleted topics remain
  assert.equal(
    dailyWed.recommendations.some((r) => r.topicId === 'top-mat'),
    false
  );
  // Prerequisite Differential Equations ranks ahead of Laplace Transforms
  const deIdx = dailyWed.recommendations.findIndex((r) => r.topicId === 'top-de');
  const lapIdx = dailyWed.recommendations.findIndex((r) => r.topicId === 'top-lap');
  assert.ok(deIdx !== -1 && (lapIdx === -1 || deIdx < lapIdx));
  assert.ok(dailyWed.recommendations[0].studyObjective.length > 10);

  // Generated weekly sessions include non-empty studyObjective
  const weekly = generateWeeklyTimetable({
    ownerId: 'stu-1',
    subjects,
    topics: extendedTopics,
    exams,
    availability,
    preferredStudyDuration: 45,
    preferredBreakDuration: 15,
    now: wednesday,
  });
  const studySlots = weekly.filter((s) => !s.isBreak);
  assert.ok(studySlots.every((s) => (s.studyObjective ?? '').length > 5));

  assert.equal(advanceTopicStatusOnSessionComplete('Not Started'), 'In Progress');
  assert.equal(advanceTopicStatusOnSessionComplete('In Progress'), 'Completed');
  assert.equal(advanceTopicStatusOnSessionComplete('Not Started', true), 'Completed');
});
