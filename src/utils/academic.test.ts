import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildISODateFromParts,
  buildSemesterList,
  buildYouTubeSearchQuery,
  buildYouTubeSearchUrl,
  formatDisplayDate,
  getCourseSemesterConfig,
  getDaysInMonth,
  getDaysUntilDate,
  isTopicCompleted,
  isTopicNotStarted,
  isValidISODate,
  normalizeTopicStatus,
  parseISODateParts,
  validateSignupStep1,
} from './academic.ts';

test('B.Tech provides exactly 8 semesters while BCA/BBA provide 6 and MCA/M.Tech provide 4', () => {
  const btech = getCourseSemesterConfig('B.Tech');
  assert.equal(btech.defaultSemesters, 8);
  assert.equal(btech.allowCustomCount, false);
  assert.deepEqual(buildSemesterList(btech.defaultSemesters), [1, 2, 3, 4, 5, 6, 7, 8]);

  const bca = getCourseSemesterConfig('BCA');
  assert.equal(bca.defaultSemesters, 6);
  assert.equal(bca.allowCustomCount, false);
  assert.deepEqual(buildSemesterList(bca.defaultSemesters), [1, 2, 3, 4, 5, 6]);

  const bba = getCourseSemesterConfig('BBA');
  assert.equal(bba.defaultSemesters, 6);

  const mca = getCourseSemesterConfig('MCA');
  assert.equal(mca.defaultSemesters, 4);

  const bscCustom = getCourseSemesterConfig('B.Sc', 8);
  assert.equal(bscCustom.allowCustomCount, true);
  assert.equal(bscCustom.defaultSemesters, 8);

  const otherCustom = getCourseSemesterConfig('Other', 10);
  assert.equal(otherCustom.allowCustomCount, true);
  assert.equal(otherCustom.defaultSemesters, 10);
});

test('Step 1 signup validation catches invalid inputs and accepts valid data', () => {
  const invalid = validateSignupStep1({
    name: '',
    rollNumber: 'x',
    email: 'not-an-email',
    password: 'weak',
    confirmPassword: 'different',
    course: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.rollNumber);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.password);
  assert.ok(invalid.errors.confirmPassword);
  assert.ok(invalid.errors.course);

  const valid = validateSignupStep1({
    name: 'Aarav Sharma',
    rollNumber: 'BT2026001',
    email: 'aarav@university.edu',
    password: 'StudyPlan2026!',
    confirmPassword: 'StudyPlan2026!',
    course: 'B.Tech',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('getDaysUntilDate computes accurate positive and negative day deltas', () => {
  const ref = new Date(2026, 11, 8, 15, 30); // Dec 8, 2026
  assert.equal(getDaysUntilDate('2026-12-08', ref), 0);
  assert.equal(getDaysUntilDate('2026-12-13', ref), 5);
  assert.equal(getDaysUntilDate('2026-12-06', ref), -2);
  assert.equal(getDaysUntilDate(null, ref), null);
});

test('isValidISODate accepts any valid calendar date regardless of day 12', () => {
  assert.equal(isValidISODate('2026-12-01'), true);
  assert.equal(isValidISODate('2026-12-05'), true);
  assert.equal(isValidISODate('2026-12-12'), true);
  assert.equal(isValidISODate('2026-12-28'), true);
  assert.equal(isValidISODate('2027-01-15'), true);
  assert.equal(isValidISODate('2028-02-29'), true);
  assert.equal(isValidISODate('2026-02-29'), false);
  assert.equal(isValidISODate('2026-13-01'), false);
  assert.equal(isValidISODate('12-12-2026'), false);
  assert.equal(isValidISODate(''), false);
});

test('parseISODateParts, getDaysInMonth, buildISODateFromParts, and formatDisplayDate handle any day/month/year cleanly', () => {
  assert.deepEqual(parseISODateParts('2026-12-12'), {
    year: 2026,
    month: 12,
    day: 12,
  });
  assert.equal(parseISODateParts(''), null);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(getDaysInMonth(2028, 2), 29);
  assert.equal(getDaysInMonth(2026, 12), 31);
  assert.equal(buildISODateFromParts(2026, 12, 19), '2026-12-19');
  assert.equal(buildISODateFromParts(2026, 2, 31), '2026-02-28');
  assert.equal(buildISODateFromParts(2027, 1, 5), '2027-01-05');
  assert.equal(formatDisplayDate('2026-12-12'), '12 Dec 2026');
  assert.equal(formatDisplayDate('2027-01-05'), '5 Jan 2027');
});

test('buildYouTubeSearchQuery and buildYouTubeSearchUrl generate accurate direct YouTube search links', () => {
  const query = buildYouTubeSearchQuery(
    'Java',
    '2D Arrays',
    'Complete Topic Tutorials'
  );
  assert.equal(query, 'Java 2D Arrays tutorials');
  const url = buildYouTubeSearchUrl(
    'Java',
    '2D Arrays',
    'Complete Topic Tutorials'
  );
  assert.equal(
    url,
    'https://www.youtube.com/results?search_query=Java%202D%20Arrays%20tutorials'
  );
});

test('topic status helpers map legacy Pending/Mastered and canonical statuses consistently', () => {
  assert.equal(normalizeTopicStatus('Pending'), 'Not Started');
  assert.equal(normalizeTopicStatus('Not Started'), 'Not Started');
  assert.equal(normalizeTopicStatus('Mastered'), 'Completed');
  assert.equal(normalizeTopicStatus('Completed'), 'Completed');
  assert.equal(normalizeTopicStatus('In Progress'), 'In Progress');
  assert.equal(normalizeTopicStatus('Needs Revision'), 'Needs Revision');
  assert.equal(isTopicCompleted('Completed'), true);
  assert.equal(isTopicCompleted('Mastered'), true);
  assert.equal(isTopicCompleted('In Progress'), false);
  assert.equal(isTopicNotStarted('Pending'), true);
  assert.equal(isTopicNotStarted('Not Started'), true);
  assert.equal(isTopicNotStarted('In Progress'), false);
});
