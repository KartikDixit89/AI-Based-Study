import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Flame,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  StudentWorkspace,
  Subject,
  Topic,
  TopicDifficulty,
  TopicStatus,
} from '../types/study';
import { TOPIC_STATUS_OPTIONS, normalizeTopicStatus } from '../utils/academic';
import { generateWeaknessReport } from '../utils/planner';

interface WeaknessViewProps {
  workspace: StudentWorkspace;
  onUpdateSubject: (id: string, patch: Partial<Subject>) => Promise<void>;
  onUpdateTopic: (id: string, patch: Partial<Topic>) => Promise<void>;
  onRegeneratePlan: () => Promise<void>;
}

export const WeaknessView: React.FC<WeaknessViewProps> = ({
  workspace,
  onUpdateSubject,
  onUpdateTopic,
  onRegeneratePlan,
}) => {
  const { subjects, topics, exams, sessions } = workspace;

  const report = useMemo(
    () => generateWeaknessReport(subjects, topics, exams, sessions),
    [subjects, topics, exams, sessions]
  );

  const allSummaries = useMemo(
    () => [
      ...report.weakSubjects,
      ...report.averageSubjects,
      ...report.strongSubjects,
    ],
    [report]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            AI-Powered Weakness Analyzer
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Dynamic priority scoring combining your topic difficulty, subject
            confidence, exam proximity, and past session completion.
          </p>
        </div>
        <button
          type="button"
          onClick={onRegeneratePlan}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold shrink-0 shadow-xs"
        >
          <Sparkles className="w-4 h-4" />
          Sync Priorities to Timetable
        </button>
      </div>

      {/* Primary Recommendation Callout */}
      <section className="bg-gradient-to-r from-[#04212b] via-[#0a3c4a] to-[#115e59] rounded-xl p-6 text-white shadow-sm">
        <div className="text-xs font-semibold text-cyan-200 uppercase tracking-wider">
          Top Study Priority Recommendation
        </div>
        <p className="text-base sm:text-lg font-medium mt-2 leading-relaxed">
          {report.topRecommendation}
        </p>
      </section>

      {/* Strong / Average / Weak Subject Groups */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Weak Subjects ({report.weakSubjects.length})
            </h2>
          </div>
          {report.weakSubjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No subjects currently marked Weak.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.weakSubjects.map((item) => (
                <li
                  key={item.subject.id}
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm"
                >
                  <div className="font-semibold text-slate-900 flex justify-between">
                    <span>{item.subject.name}</span>
                    <span className="tabular-nums text-red-700">
                      Risk {item.weaknessScore}/100
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {item.difficultTopicsCount} difficult topics ·{' '}
                    {item.pendingTopics} pending
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-amber-700 flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            Average Subjects ({report.averageSubjects.length})
          </h2>
          {report.averageSubjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No subjects marked Average.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.averageSubjects.map((item) => (
                <li
                  key={item.subject.id}
                  className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm"
                >
                  <div className="font-semibold text-slate-900 flex justify-between">
                    <span>{item.subject.name}</span>
                    <span className="tabular-nums text-amber-800">
                      Score {item.weaknessScore}/100
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {item.completedTopics}/{item.totalTopics} topics completed
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Strong Subjects ({report.strongSubjects.length})
          </h2>
          {report.strongSubjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              Update confidence as you complete topics.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.strongSubjects.map((item) => (
                <li
                  key={item.subject.id}
                  className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm"
                >
                  <div className="font-semibold text-slate-900 flex justify-between">
                    <span>{item.subject.name}</span>
                    <span className="tabular-nums text-emerald-700">
                      Score {item.weaknessScore}/100
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {item.completedTopics}/{item.totalTopics} topics completed
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Subject Weakness Risk Chart & Live Confidence Editor */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Subject Weakness Index & Live Confidence Controls
        </h2>
        {allSummaries.length === 0 ? (
          <p className="text-sm text-slate-500">
            Add subjects to view weakness scores.
          </p>
        ) : (
          <div className="space-y-4">
            {allSummaries.map((item) => (
              <div
                key={item.subject.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {item.subject.name}
                    </div>
                    <div className="text-xs text-slate-600">
                      {item.recommendation}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {item.weaknessScore}/100
                    </span>
                    <select
                      aria-label={`Update confidence for ${item.subject.name}`}
                      value={item.subject.confidenceLevel}
                      onChange={(e) =>
                        onUpdateSubject(item.subject.id, {
                          confidenceLevel: e.target.value as ConfidenceLevel,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-medium"
                    >
                      <option value="Weak">Weak</option>
                      <option value="Average">Average</option>
                      <option value="Strong">Strong</option>
                    </select>
                  </div>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.weaknessScore >= 65
                        ? 'bg-red-600'
                        : item.weaknessScore >= 40
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${item.weaknessScore}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Topic-Level Priority Ranking & Approaching Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Topics Ordered by Priority (Study First)
          </h2>
          {report.prioritizedTopics.length === 0 ? (
            <p className="text-sm text-slate-500">
              Add topics inside your subjects to calculate topic-level priority
              scores.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {report.prioritizedTopics.map((tp, idx) => {
                const rawTopic = topics.find((t) => t.id === tp.topicId);
                return (
                  <div
                    key={tp.topicId}
                    className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-teal-700 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{tp.subjectName}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            tp.priorityLabel === 'Critical'
                              ? 'text-red-700'
                              : tp.priorityLabel === 'High'
                                ? 'text-amber-700'
                                : 'text-teal-700'
                          }`}
                        >
                          {tp.priorityLabel} ({tp.priorityScore})
                        </span>
                      </div>
                      <div className="font-semibold text-sm text-slate-900">
                        {tp.topicName}
                      </div>
                      <p className="text-xs text-slate-600">{tp.reason}</p>
                    </div>
                    {rawTopic && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTopic(rawTopic.id, {
                              needsPractice: !rawTopic.needsPractice,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            rawTopic.needsPractice
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Flame className="w-3.5 h-3.5" />
                          {rawTopic.needsPractice ? 'Needs Practice' : 'Flag Practice'}
                        </button>
                        <select
                          aria-label={`Difficulty for ${tp.topicName}`}
                          value={rawTopic.difficulty}
                          onChange={(e) =>
                            onUpdateTopic(rawTopic.id, {
                              difficulty: e.target.value as TopicDifficulty,
                            })
                          }
                          className="px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="Very Easy">Very Easy</option>
                          <option value="Easy">Easy</option>
                          <option value="Moderate">Moderate</option>
                          <option value="Difficult">Difficult</option>
                          <option value="Very Difficult">Very Difficult</option>
                        </select>
                        <select
                          aria-label={`Status for ${tp.topicName}`}
                          value={normalizeTopicStatus(rawTopic.completionStatus)}
                          onChange={(e) =>
                            onUpdateTopic(rawTopic.id, {
                              completionStatus: e.target.value as TopicStatus,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                        >
                          {TOPIC_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-teal-600" />
            Approaching Exams
          </h2>
          {report.approachingExamSubjects.length === 0 ? (
            <p className="text-sm text-slate-500">
              No exams within the next 21 days.
            </p>
          ) : (
            <ul className="space-y-3">
              {report.approachingExamSubjects.map((item) => (
                <li
                  key={item.subject.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50"
                >
                  <div className="flex justify-between text-sm font-semibold text-slate-900">
                    <span>{item.subject.name}</span>
                    <span className="text-red-700 tabular-nums">
                      {item.nearestExamDays} days left
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {item.nearestExamName ?? 'Scheduled Examination'} ·
                    Confidence: {item.subject.confidenceLevel}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
