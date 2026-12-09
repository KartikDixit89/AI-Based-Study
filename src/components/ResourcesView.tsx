import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import type { ResourceCategory, StudentWorkspace } from '../types/study';
import {
  RESOURCE_CATEGORIES,
  buildYouTubeSearchQuery,
  buildYouTubeSearchUrl,
} from '../utils/academic';
import { generateWeaknessReport } from '../utils/planner';

interface ResourcesViewProps {
  workspace: StudentWorkspace;
  onSaveResource: (payload: {
    subjectId: string;
    topicId: string | null;
    title: string;
    channel: string;
    url: string;
    thumbnailUrl?: string | null;
    duration?: string | null;
    category: ResourceCategory;
    isSearchBased: boolean;
  }) => Promise<void>;
  onDeleteResource: (id: string) => Promise<void>;
}

export const ResourcesView: React.FC<ResourcesViewProps> = ({
  workspace,
  onSaveResource,
  onDeleteResource,
}) => {
  const { subjects, topics, exams, sessions, resources } = workspace;

  const weaknessReport = useMemo(
    () => generateWeaknessReport(subjects, topics, exams, sessions),
    [subjects, topics, exams, sessions]
  );

  // Dynamically generate direct YouTube search recommendations from the student's actual weak subjects & difficult topics
  const recommendedTargets = useMemo(() => {
    if (weaknessReport.prioritizedTopics.length > 0) {
      return weaknessReport.prioritizedTopics.slice(0, 8).map((p) => {
        const subjectObj = subjects.find((s) => s.id === p.subjectId);
        const topicObj = topics.find((t) => t.id === p.topicId);
        const defaultCategory: ResourceCategory =
          topicObj?.difficulty === 'Very Difficult' ||
          topicObj?.difficulty === 'Difficult'
            ? 'Complete Topic Tutorials'
            : 'Practice Problems';
        const query = buildYouTubeSearchQuery(
          p.subjectName,
          p.topicName,
          defaultCategory
        );
        const url = buildYouTubeSearchUrl(
          p.subjectName,
          p.topicName,
          defaultCategory
        );
        return {
          subjectId: p.subjectId,
          topicId: p.topicId,
          subjectName: p.subjectName,
          topicName: p.topicName,
          subjectConfidence: subjectObj?.confidenceLevel ?? 'Average',
          topicDifficulty: topicObj?.difficulty ?? 'Moderate',
          priorityLabel: p.priorityLabel,
          category: defaultCategory,
          query,
          url,
        };
      });
    }

    return subjects.map((s) => {
      const cat: ResourceCategory =
        s.confidenceLevel === 'Weak'
          ? 'Beginner Lectures'
          : 'Complete Topic Tutorials';
      return {
        subjectId: s.id,
        topicId: null,
        subjectName: s.name,
        topicName: 'Core Concepts',
        subjectConfidence: s.confidenceLevel,
        topicDifficulty: s.difficulty,
        priorityLabel: s.confidenceLevel === 'Weak' ? 'High' : 'Medium',
        category: cat,
        query: buildYouTubeSearchQuery(s.name, '', cat),
        url: buildYouTubeSearchUrl(s.name, '', cat),
      };
    });
  }, [weaknessReport, subjects, topics]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    recommendedTargets[0]?.subjectId ?? subjects[0]?.id ?? ''
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    recommendedTargets[0]?.topicId ?? ''
  );
  const [category, setCategory] = useState<ResourceCategory>(
    'Complete Topic Tutorials'
  );

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);
  const subjectTopics = topics.filter((t) => t.subjectId === selectedSubjectId);
  const activeTopic = topics.find((t) => t.id === selectedTopicId);

  const customQuery = activeSubject
    ? buildYouTubeSearchQuery(
        activeSubject.name,
        activeTopic?.name ?? '',
        category
      )
    : '';
  const customSearchUrl = activeSubject
    ? buildYouTubeSearchUrl(
        activeSubject.name,
        activeTopic?.name ?? '',
        category
      )
    : '';

  const priorityAccentClass = (label: string) => {
    switch (label) {
      case 'Critical':
        return 'text-red-700';
      case 'High':
        return 'text-amber-700';
      default:
        return 'text-teal-700';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          YouTube Learning Resources
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Direct YouTube tutorial links generated dynamically from your weak
          subjects and difficult topics.
        </p>
      </div>

      {/* Personalized Resource Cards From Weakness Analysis */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Recommended Tutorials for Your Weak &amp; Difficult Topics
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Prioritized automatically from your subject confidence and topic
              difficulty ratings.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {recommendedTargets.length}{' '}
            {recommendedTargets.length === 1 ? 'topic' : 'topics'}
          </span>
        </div>

        {recommendedTargets.length === 0 ? (
          <p className="text-sm text-slate-500">
            Add subjects and topics in My Subjects to receive personalized
            YouTube study recommendations.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recommendedTargets.map((target, idx) => {
              const isSelected =
                target.subjectId === selectedSubjectId &&
                (target.topicId ?? '') === selectedTopicId;
              return (
                <article
                  key={`${target.subjectId}-${target.topicId ?? idx}`}
                  className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/50'
                      : 'border-slate-200 bg-white hover:border-teal-300'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-600 truncate">
                        {target.subjectName} · {target.subjectConfidence}
                      </span>
                      <span
                        className={`font-semibold shrink-0 ${priorityAccentClass(
                          target.priorityLabel
                        )}`}
                      >
                        {target.priorityLabel} Priority
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {target.topicName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Difficulty: {target.topicDifficulty} · {target.category}
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                        Recommended Search Query
                      </div>
                      <div className="text-xs font-mono text-slate-800 mt-0.5 break-words">
                        {target.query}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={target.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Youtube className="w-4 h-4" aria-hidden="true" />
                      <span>Watch on YouTube</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubjectId(target.subjectId);
                          setSelectedTopicId(target.topicId ?? '');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        More Formats
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveResource({
                            subjectId: target.subjectId,
                            topicId: target.topicId,
                            title: `${target.subjectName} — ${target.topicName} (${target.category})`,
                            channel: `Search: ${target.query}`,
                            url: target.url,
                            category: target.category,
                            isSearchBased: true,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Custom Subject & Topic Explorer Across All Study Formats */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Explore Study Formats by Subject &amp; Topic
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Select any registered subject and topic to generate targeted YouTube
            search links for lectures, practice problems, or revision.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="res-subject"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Subject
            </label>
            <select
              id="res-subject"
              value={selectedSubjectId}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setSelectedTopicId('');
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="res-topic"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Topic
            </label>
            <select
              id="res-topic"
              value={selectedTopicId}
              onChange={(e) => setSelectedTopicId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              <option value="">General Subject Overview</option>
              {subjectTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.difficulty})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="res-category"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Primary Learning Format
            </label>
            <select
              id="res-category"
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as ResourceCategory)
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              {RESOURCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeSubject && (
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Selected Focus
                </div>
                <div className="font-display text-base font-bold text-slate-900">
                  {activeSubject.name}
                  {activeTopic ? ` — ${activeTopic.name}` : ''}
                </div>
                <div className="text-xs font-mono text-slate-600 mt-0.5">
                  Query: {customQuery}
                </div>
              </div>
              <a
                href={customSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Watch on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {RESOURCE_CATEGORIES.map((cat) => {
                const query = buildYouTubeSearchQuery(
                  activeSubject.name,
                  activeTopic?.name ?? '',
                  cat
                );
                const url = buildYouTubeSearchUrl(
                  activeSubject.name,
                  activeTopic?.name ?? '',
                  cat
                );
                const title = `${activeSubject.name}${
                  activeTopic ? ` — ${activeTopic.name}` : ''
                } (${cat})`;
                return (
                  <article
                    key={cat}
                    className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                      cat === category
                        ? 'border-teal-400 bg-teal-50/50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-teal-700">
                          {cat}
                        </span>
                        <span className="text-slate-500 truncate">
                          {activeSubject.name}
                        </span>
                      </div>
                      <h3 className="font-semibold text-sm text-slate-900">
                        {activeTopic ? activeTopic.name : activeSubject.name}
                      </h3>
                      <p className="text-xs font-mono text-slate-600 break-words">
                        Search: {query}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <Youtube className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Watch on YouTube</span>
                        <ExternalLink
                          className="w-3 h-3"
                          aria-hidden="true"
                        />
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveResource({
                            subjectId: activeSubject.id,
                            topicId: activeTopic?.id ?? null,
                            title,
                            channel: `Search: ${query}`,
                            url,
                            category: cat,
                            isSearchBased: true,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save to Subject</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Saved Resources */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Saved Study Resources ({resources.length})
        </h2>
        {resources.length === 0 ? (
          <p className="text-sm text-slate-500">
            No saved resources yet. Click &ldquo;Save&rdquo; or &ldquo;Save to
            Subject&rdquo; on any recommendation above.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {resources.map((res) => {
              const sub = subjects.find((s) => s.id === res.subjectId);
              return (
                <div
                  key={res.id}
                  className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-sm text-teal-700 hover:underline"
                    >
                      <span>{res.title}</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {sub?.name ?? 'Subject'} · {res.category} · {res.channel}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove saved resource ${res.title}`}
                    onClick={() => onDeleteResource(res.id)}
                    className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 self-start sm:self-auto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
