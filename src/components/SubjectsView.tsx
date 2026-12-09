import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ExternalLink,
  FileText,
  Flame,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  Exam,
  GeneratedSyllabusTopicDraft,
  StudentWorkspace,
  Subject,
  SubjectDifficulty,
  Topic,
  TopicDifficulty,
  TopicStatus,
} from '../types/study';
import {
  TOPIC_STATUS_OPTIONS,
  formatDisplayDate,
  formatTime12h,
  getDaysUntilDate,
  isTopicCompleted,
  normalizeTopicStatus,
} from '../utils/academic';
import { computeSyllabusProgress } from '../utils/planner';
import { ExamDateInput } from './ExamDateInput';
import {
  SyllabusBuilderPanel,
  type SyllabusDraftMeta,
} from './SyllabusBuilderPanel';

interface SubjectsViewProps {
  workspace: StudentWorkspace;
  onCreateSubject: (
    payload: Omit<Subject, 'id' | 'ownerId'> & {
      topics?: Array<Partial<Topic> & { name: string }>;
      syllabusMeta?: SyllabusDraftMeta;
    }
  ) => Promise<boolean | void>;
  onBulkAddTopics: (
    subjectId: string,
    payload: {
      topics: Array<Partial<Topic> & { name: string }>;
      syllabusMeta?: SyllabusDraftMeta;
    }
  ) => Promise<boolean | void>;
  onUpdateSubject: (
    id: string,
    patch: Partial<Subject>
  ) => Promise<boolean | void>;
  onDeleteSubject: (id: string) => Promise<boolean | void>;
  onCreateTopic: (
    payload: Omit<Topic, 'id' | 'ownerId' | 'lastStudiedAt'>
  ) => Promise<boolean | void>;
  onUpdateTopic: (id: string, patch: Partial<Topic>) => Promise<boolean | void>;
  onDeleteTopic: (id: string) => Promise<boolean | void>;
  onUpdateExam: (id: string, patch: Partial<Exam>) => Promise<boolean | void>;
}

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  workspace,
  onCreateSubject,
  onBulkAddTopics,
  onUpdateSubject,
  onDeleteSubject,
  onCreateTopic,
  onUpdateTopic,
  onDeleteTopic,
  onUpdateExam,
}) => {
  const { student, subjects, topics, exams, sessions, resources } = workspace;
  const syllabusUploads = workspace.syllabusUploads ?? [];

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState<
    'All' | ConfidenceLevel
  >('All');

  // Add/Edit Subject form
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDifficulty, setSubDifficulty] =
    useState<SubjectDifficulty>('Moderate');
  const [subConfidence, setSubConfidence] =
    useState<ConfidenceLevel>('Average');
  const [subCredits, setSubCredits] = useState('4');
  const [subExamDate, setSubExamDate] = useState('');
  const [subNotes, setSubNotes] = useState('');
  const [modalDrafts, setModalDrafts] = useState<GeneratedSyllabusTopicDraft[]>(
    []
  );
  const [modalMeta, setModalMeta] = useState<SyllabusDraftMeta | null>(null);

  // Import Syllabus inside Subject Detail view
  const [showDetailSyllabusBuilder, setShowDetailSyllabusBuilder] =
    useState(false);
  const [detailDrafts, setDetailDrafts] = useState<
    GeneratedSyllabusTopicDraft[]
  >([]);
  const [detailMeta, setDetailMeta] = useState<SyllabusDraftMeta | null>(null);
  const [savingDetailSyllabus, setSavingDetailSyllabus] = useState(false);

  // Add Manual Topic form inside detail page
  const [topicUnit, setTopicUnit] = useState('');
  const [topicName, setTopicName] = useState('');
  const [topicDifficulty, setTopicDifficulty] =
    useState<TopicDifficulty>('Moderate');
  const [topicReason, setTopicReason] = useState('');
  const [topicNotes, setTopicNotes] = useState('');

  const syllabusProgress = useMemo(
    () => computeSyllabusProgress(subjects, topics),
    [subjects, topics]
  );

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const matchesSearch =
        !searchQuery.trim() ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.subjectCode.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesConf =
        confidenceFilter === 'All' || s.confidenceLevel === confidenceFilter;
      return matchesSearch && matchesConf;
    });
  }, [subjects, searchQuery, confidenceFilter]);

  const getNearestSubjectExam = (subjectId: string) =>
    exams
      .filter((e) => e.subjectId === subjectId)
      .sort((a, b) => a.examDate.localeCompare(b.examDate))[0];

  const openNewSubjectForm = () => {
    setEditingSubject(null);
    setSubName('');
    setSubCode('');
    setSubDifficulty('Moderate');
    setSubConfidence('Average');
    setSubCredits('4');
    setSubExamDate('');
    setSubNotes('');
    setModalDrafts([]);
    setModalMeta(null);
    setShowSubjectForm(true);
  };

  const openEditSubjectForm = (sub: Subject) => {
    const nearestExam = getNearestSubjectExam(sub.id);
    setEditingSubject(sub);
    setSubName(sub.name);
    setSubCode(sub.subjectCode);
    setSubDifficulty(sub.difficulty);
    setSubConfidence(sub.confidenceLevel);
    setSubCredits(sub.credits !== null ? String(sub.credits) : '');
    setSubExamDate(sub.examDate || nearestExam?.examDate || '');
    setSubNotes(sub.notes);
    setModalDrafts([]);
    setModalMeta(null);
    setShowSubjectForm(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    let ok: boolean | void = true;
    if (editingSubject) {
      const nearestExam = getNearestSubjectExam(editingSubject.id);
      ok = await onUpdateSubject(editingSubject.id, {
        name: subName.trim(),
        subjectCode: subCode.trim(),
        difficulty: subDifficulty,
        confidenceLevel: subConfidence,
        credits: subCredits ? Number(subCredits) : null,
        examDate: subExamDate || null,
        notes: subNotes.trim(),
      });
      if (
        ok !== false &&
        nearestExam &&
        subExamDate &&
        nearestExam.examDate !== subExamDate
      ) {
        ok = await onUpdateExam(nearestExam.id, { examDate: subExamDate });
      }
    } else {
      const confirmedTopics = modalDrafts
        .filter((d) => d.selected && d.name.trim())
        .map((d) => ({
          name: d.name.trim(),
          unitTitle: d.unitTitle.trim(),
          chapterTitle: d.chapterTitle.trim(),
          subtopics: d.subtopics,
          difficulty: d.difficulty,
          estimatedMinutes: d.estimatedMinutes,
          prerequisites: d.prerequisites.trim(),
          completionStatus: 'Not Started' as TopicStatus,
          source:
            modalMeta?.method === 'pdf_upload'
              ? ('pdf' as const)
              : modalMeta?.method === 'ai_generated'
                ? ('ai' as const)
                : ('manual' as const),
        }));

      ok = await onCreateSubject({
        name: subName.trim(),
        subjectCode: subCode.trim(),
        difficulty: subDifficulty,
        confidenceLevel: subConfidence,
        credits: subCredits ? Number(subCredits) : null,
        examDate: subExamDate || null,
        notes: subNotes.trim(),
        topics: confirmedTopics.length > 0 ? confirmedTopics : undefined,
        syllabusMeta:
          confirmedTopics.length > 0 && modalMeta ? modalMeta : undefined,
      });
    }
    if (ok !== false) {
      setShowSubjectForm(false);
      setEditingSubject(null);
      setModalDrafts([]);
      setModalMeta(null);
    }
  };

  const handleSaveDetailSyllabus = async () => {
    if (!selectedSubject) return;
    const confirmed = detailDrafts
      .filter((d) => d.selected && d.name.trim())
      .map((d) => ({
        name: d.name.trim(),
        unitTitle: d.unitTitle.trim(),
        chapterTitle: d.chapterTitle.trim(),
        subtopics: d.subtopics,
        difficulty: d.difficulty,
        estimatedMinutes: d.estimatedMinutes,
        prerequisites: d.prerequisites.trim(),
        completionStatus: 'Not Started' as TopicStatus,
        source:
          detailMeta?.method === 'pdf_upload'
            ? ('pdf' as const)
            : detailMeta?.method === 'ai_generated'
              ? ('ai' as const)
              : ('manual' as const),
      }));
    if (confirmed.length === 0) return;

    setSavingDetailSyllabus(true);
    try {
      const ok = await onBulkAddTopics(selectedSubject.id, {
        topics: confirmed,
        syllabusMeta: detailMeta ?? undefined,
      });
      if (ok !== false) {
        setDetailDrafts([]);
        setDetailMeta(null);
        setShowDetailSyllabusBuilder(false);
      }
    } finally {
      setSavingDetailSyllabus(false);
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || !topicName.trim()) return;
    const ok = await onCreateTopic({
      subjectId: selectedSubject.id,
      name: topicName.trim(),
      unitTitle: topicUnit.trim(),
      difficulty: topicDifficulty,
      completionStatus: 'Not Started',
      difficultyReason: topicReason.trim(),
      studentNotes: topicNotes.trim(),
      source: 'manual',
    });
    if (ok !== false) {
      setTopicUnit('');
      setTopicName('');
      setTopicReason('');
      setTopicNotes('');
    }
  };

  if (selectedSubject) {
    const subTopics = topics.filter((t) => t.subjectId === selectedSubject.id);
    const subProgress = syllabusProgress.bySubject.find(
      (s) => s.subjectId === selectedSubject.id
    );
    const subExams = exams.filter((e) => e.subjectId === selectedSubject.id);
    const subSessions = sessions.filter(
      (s) => !s.isBreak && s.subjectId === selectedSubject.id
    );
    const subResources = resources.filter(
      (r) => r.subjectId === selectedSubject.id
    );
    const subUploads = syllabusUploads.filter(
      (u) => u.subjectId === selectedSubject.id
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setSelectedSubjectId(null);
              setShowDetailSyllabusBuilder(false);
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to All Subjects
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDetailDrafts([]);
                setDetailMeta(null);
                setShowDetailSyllabusBuilder((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-xs font-semibold text-white"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {showDetailSyllabusBuilder
                ? 'Hide Syllabus Importer'
                : 'Import Syllabus (AI / PDF)'}
            </button>
            <button
              type="button"
              onClick={() => openEditSubjectForm(selectedSubject)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Subject
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteSubject(selectedSubject.id);
                setSelectedSubjectId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Subject
            </button>
          </div>
        </div>

        {/* Subject Header Card with Live Progress Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">
                {selectedSubject.subjectCode || 'Course Subject'} · Difficulty:{' '}
                {selectedSubject.difficulty}
                {selectedSubject.credits
                  ? ` · ${selectedSubject.credits} credits`
                  : ''}
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
                {selectedSubject.name}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="detail-confidence"
                className="text-xs font-medium text-slate-600"
              >
                Confidence:
              </label>
              <select
                id="detail-confidence"
                value={selectedSubject.confidenceLevel}
                onChange={(e) =>
                  onUpdateSubject(selectedSubject.id, {
                    confidenceLevel: e.target.value as ConfidenceLevel,
                  })
                }
                className="px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-300 bg-white"
              >
                <option value="Strong">Strong</option>
                <option value="Average">Average</option>
                <option value="Weak">Weak</option>
              </select>
            </div>
          </div>

          {subProgress && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  Subject Syllabus Completion
                </span>
                <span className="font-mono font-bold text-teal-800 tabular-nums">
                  {subProgress.completionPct}% ({subProgress.completedTopics}/
                  {subProgress.totalTopics} completed ·{' '}
                  {subProgress.remainingTopics} remaining)
                </span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-teal-600 to-emerald-600 rounded-full transition-all"
                  style={{ width: `${subProgress.completionPct}%` }}
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="subject-notes-area"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Personal Subject Notes
            </label>
            <textarea
              id="subject-notes-area"
              rows={2}
              defaultValue={selectedSubject.notes}
              onBlur={(e) => {
                if (e.target.value !== selectedSubject.notes) {
                  onUpdateSubject(selectedSubject.id, {
                    notes: e.target.value,
                  });
                }
              }}
              placeholder="Add textbook chapters, syllabus priorities, or exam tips..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </section>

        {/* Inline AI / PDF Syllabus Importer for Existing Subject */}
        {showDetailSyllabusBuilder && (
          <section className="bg-white border border-teal-200 rounded-xl p-6 space-y-4">
            <SyllabusBuilderPanel
              subjectName={selectedSubject.name}
              course={student.course}
              currentSemester={student.currentSemester}
              existingTopicNames={subTopics.map((t) => t.name)}
              drafts={detailDrafts}
              onChangeDrafts={setDetailDrafts}
              syllabusMeta={detailMeta}
              onChangeSyllabusMeta={setDetailMeta}
              mode="standalone-import"
            />
            {detailDrafts.some((d) => d.selected) && (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDetailSyllabusBuilder(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingDetailSyllabus}
                  onClick={handleSaveDetailSyllabus}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {savingDetailSyllabus
                    ? 'Saving Topics...'
                    : `Save ${detailDrafts.filter((d) => d.selected).length} Selected Topics to ${selectedSubject.name}`}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Topics CRUD */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Syllabus Topics ({subTopics.length})
            </h2>
            {subUploads.length > 0 && (
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  Last syllabus import:{' '}
                  {subUploads[0].method === 'pdf_upload'
                    ? `PDF (${subUploads[0].fileName ?? 'document'})`
                    : 'AI Syllabus Generator'}{' '}
                  · {subUploads[0].extractedTopicsCount} topics
                </span>
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddTopic}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200"
          >
            <input
              type="text"
              aria-label="Unit or chapter"
              value={topicUnit}
              onChange={(e) => setTopicUnit(e.target.value)}
              placeholder="Unit (optional)"
              className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            />
            <input
              type="text"
              aria-label="New topic name"
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              placeholder="Add topic name..."
              className="md:col-span-3 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            />
            <select
              aria-label="Topic difficulty"
              value={topicDifficulty}
              onChange={(e) =>
                setTopicDifficulty(e.target.value as TopicDifficulty)
              }
              className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            >
              <option value="Very Easy">Very Easy</option>
              <option value="Easy">Easy</option>
              <option value="Moderate">Moderate</option>
              <option value="Difficult">Difficult</option>
              <option value="Very Difficult">Very Difficult</option>
            </select>
            <input
              type="text"
              aria-label="Difficulty note"
              value={topicReason}
              onChange={(e) => setTopicReason(e.target.value)}
              placeholder="What is difficult about this topic?"
              className="md:col-span-3 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
            />
            <button
              type="submit"
              className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Add Topic
            </button>
          </form>

          {subTopics.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No topics added under this subject yet. Use &quot;Import Syllabus (AI / PDF)&quot; or add topics manually above.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {subTopics.map((topic) => {
                const canonicalStatus = normalizeTopicStatus(
                  topic.completionStatus
                );
                return (
                  <div
                    key={topic.id}
                    className="p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      {(topic.unitTitle || topic.chapterTitle || topic.source !== 'manual') && (
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          {topic.unitTitle && (
                            <span className="font-semibold text-teal-800">
                              {topic.unitTitle}
                            </span>
                          )}
                          {topic.unitTitle && topic.chapterTitle && (
                            <span aria-hidden="true">·</span>
                          )}
                          {topic.chapterTitle && (
                            <span>{topic.chapterTitle}</span>
                          )}
                          {topic.estimatedMinutes ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                ~{topic.estimatedMinutes} min
                              </span>
                            </>
                          ) : null}
                        </div>
                      )}
                      <div className="font-semibold text-sm text-slate-900">
                        {topic.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        Difficulty: {topic.difficulty}
                        {topic.prerequisites
                          ? ` · Prereq: ${topic.prerequisites}`
                          : ''}
                        {topic.difficultyReason
                          ? ` · "${topic.difficultyReason}"`
                          : ''}
                      </div>
                      {topic.subtopics && topic.subtopics.length > 0 && (
                        <div className="text-xs text-slate-600">
                          Subtopics: {topic.subtopics.join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTopic(topic.id, {
                            needsPractice: !topic.needsPractice,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          topic.needsPractice
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Flame className="w-3.5 h-3.5" />
                        {topic.needsPractice ? 'Needs Practice' : 'Flag Practice'}
                      </button>
                      <select
                        aria-label={`Difficulty for ${topic.name}`}
                        value={topic.difficulty}
                        onChange={(e) =>
                          onUpdateTopic(topic.id, {
                            difficulty: e.target.value as TopicDifficulty,
                          })
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Very Easy">Very Easy</option>
                        <option value="Easy">Easy</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Difficult">Difficult</option>
                        <option value="Very Difficult">Very Difficult</option>
                      </select>
                      <select
                        aria-label={`Completion status for ${topic.name}`}
                        value={canonicalStatus}
                        onChange={(e) =>
                          onUpdateTopic(topic.id, {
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
                      <button
                        type="button"
                        aria-label={`Delete topic ${topic.name}`}
                        onClick={() => onDeleteTopic(topic.id)}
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
        </section>

        {/* Subject Exams, Study History & Saved Resources */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Study History ({subSessions.length})
            </h2>
            {subSessions.length === 0 ? (
              <p className="text-sm text-slate-500">
                No study sessions logged for this subject yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {subSessions.slice(0, 6).map((s) => (
                  <li key={s.id} className="py-2.5 text-sm flex justify-between">
                    <div>
                      <div className="font-medium text-slate-900">
                        {s.topicName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {s.weekday} · {formatTime12h(s.startTime)}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-teal-700">
                      {s.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Saved Learning Resources & Exams
            </h2>
            {subExams.length > 0 && (
              <div className="space-y-2 pb-3 border-b border-slate-200">
                {subExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 bg-teal-50/50 border border-teal-100 rounded-lg px-3 py-2"
                  >
                    <div>
                      Exam: <span className="font-semibold">{ex.examName}</span>{' '}
                      ({ex.examType})
                    </div>
                    <ExamDateInput
                      id={`detail-exam-date-${ex.id}`}
                      labelPrefix={`Exam date for ${ex.examName}`}
                      value={ex.examDate}
                      onChange={(nextDate) => {
                        if (nextDate) {
                          onUpdateExam(ex.id, { examDate: nextDate });
                        }
                      }}
                      compact
                    />
                  </div>
                ))}
              </div>
            )}
            {subResources.length === 0 ? (
              <p className="text-sm text-slate-500">
                No saved resources yet. Visit Learning Resources to save lecture
                links to {selectedSubject.name}.
              </p>
            ) : (
              <ul className="space-y-2">
                {subResources.map((r) => (
                  <li key={r.id}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"
                    >
                      <span>{r.title}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <div className="text-xs text-slate-500">
                      {r.category} · {r.channel}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            My Subjects & Syllabus
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Generate structured syllabi with AI, upload syllabus PDFs, and track
            real topic completion across every subject.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewSubjectForm}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold shrink-0 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Add Subject & Syllabus
        </button>
      </div>

      {/* Overall Real Syllabus Completion Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900">
            Overall Syllabus Progress
          </span>
          <span className="text-slate-600 tabular-nums">
            <strong className="text-teal-800">
              {syllabusProgress.overallCompletionPct}%
            </strong>{' '}
            complete · {syllabusProgress.completedTopics} completed ·{' '}
            {syllabusProgress.inProgressTopics} in progress ·{' '}
            {syllabusProgress.needsRevisionTopics} needs revision ·{' '}
            {syllabusProgress.remainingTopics} remaining
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-teal-600 to-emerald-600 rounded-full transition-all"
            style={{ width: `${syllabusProgress.overallCompletionPct}%` }}
          />
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search subjects"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by subject name or code..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-teal-50/80 border border-teal-100 rounded-lg shrink-0">
          {(['All', 'Weak', 'Average', 'Strong'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setConfidenceFilter(lvl)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                confidenceFilter === lvl
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Subject Grid */}
      {filteredSubjects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600">
            No matching subjects found. Add a subject to generate its AI syllabus
            or upload your college syllabus PDF.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSubjects.map((sub) => {
            const subTopics = topics.filter((t) => t.subjectId === sub.id);
            const completed = subTopics.filter((t) =>
              isTopicCompleted(t.completionStatus)
            ).length;
            const remaining = subTopics.length - completed;
            const completionPct =
              subTopics.length > 0
                ? Math.round((completed / subTopics.length) * 100)
                : 0;
            const subExam = getNearestSubjectExam(sub.id);
            const examDateLabel = subExam?.examDate || sub.examDate || null;
            const daysLeft = examDateLabel
              ? getDaysUntilDate(examDateLabel)
              : null;

            return (
              <article
                key={sub.id}
                className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-teal-400 transition-colors shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {sub.subjectCode || 'Subject'} · {sub.difficulty}
                    </span>
                    <span
                      className={`font-semibold ${
                        sub.confidenceLevel === 'Weak'
                          ? 'text-red-700'
                          : sub.confidenceLevel === 'Average'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {sub.confidenceLevel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedSubjectId(sub.id)}
                    className="text-left font-display text-lg font-bold text-slate-900 hover:text-teal-700 flex items-center gap-2"
                  >
                    <BookOpen className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>{sub.name}</span>
                  </button>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 mb-1">
                      <span>Completion</span>
                      <span className="font-mono font-semibold tabular-nums text-teal-800">
                        {completionPct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full transition-all"
                        style={{ width: `${completionPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-slate-50 rounded-lg p-2">
                      <div className="text-slate-500">Total Topics</div>
                      <div className="font-semibold text-slate-900 tabular-nums">
                        {subTopics.length}
                      </div>
                    </div>
                    <div className="bg-emerald-50/70 rounded-lg p-2">
                      <div className="text-slate-600">Completed</div>
                      <div className="font-semibold text-emerald-700 tabular-nums">
                        {completed}
                      </div>
                    </div>
                    <div className="bg-amber-50/70 rounded-lg p-2">
                      <div className="text-slate-600">Remaining</div>
                      <div className="font-semibold text-amber-700 tabular-nums">
                        {remaining}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Calendar
                      className="w-3.5 h-3.5 text-teal-600"
                      aria-hidden="true"
                    />
                    {examDateLabel
                      ? `${formatDisplayDate(examDateLabel) || examDateLabel}${daysLeft !== null && daysLeft >= 0 ? ` (${daysLeft}d)` : ''}`
                      : 'No exam date'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedSubjectId(sub.id)}
                      className="px-2.5 py-1 rounded-md bg-teal-50 text-teal-900 border border-teal-200 text-xs font-semibold hover:bg-teal-100"
                    >
                      Open Topics
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${sub.name}`}
                      onClick={() => openEditSubjectForm(sub)}
                      className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${sub.name}`}
                      onClick={() => onDeleteSubject(sub.id)}
                      className="p-1.5 rounded-md border border-slate-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add/Edit Subject Dialog */}
      {showSubjectForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingSubject ? 'Edit Subject' : 'Add Subject'}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {editingSubject
                ? 'Edit Subject'
                : 'Add New Subject & Build Syllabus'}
            </h2>
            <form onSubmit={handleSaveSubject} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-sub-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Subject Name *
                  </label>
                  <input
                    id="modal-sub-name"
                    type="text"
                    required
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    placeholder="e.g., Engineering Mathematics"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-sub-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Subject Code
                  </label>
                  <input
                    id="modal-sub-code"
                    type="text"
                    value={subCode}
                    onChange={(e) => setSubCode(e.target.value)}
                    placeholder="e.g., MA201"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-sub-diff"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Difficulty
                  </label>
                  <select
                    id="modal-sub-diff"
                    value={subDifficulty}
                    onChange={(e) =>
                      setSubDifficulty(e.target.value as SubjectDifficulty)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="modal-sub-conf"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Confidence Level
                  </label>
                  <select
                    id="modal-sub-conf"
                    value={subConfidence}
                    onChange={(e) =>
                      setSubConfidence(e.target.value as ConfidenceLevel)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Strong">Strong</option>
                    <option value="Average">Average</option>
                    <option value="Weak">Weak</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="modal-sub-credits"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Credits
                  </label>
                  <input
                    id="modal-sub-credits"
                    type="number"
                    value={subCredits}
                    onChange={(e) => setSubCredits(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="modal-sub-exam"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Exam Date (Day · Month · Year)
                  </label>
                  <ExamDateInput
                    id="modal-sub-exam"
                    labelPrefix="Subject exam date"
                    value={subExamDate}
                    onChange={setSubExamDate}
                    optional
                  />
                </div>
              </div>

              {!editingSubject && (
                <SyllabusBuilderPanel
                  subjectName={subName}
                  course={student.course}
                  currentSemester={student.currentSemester}
                  drafts={modalDrafts}
                  onChangeDrafts={setModalDrafts}
                  syllabusMeta={modalMeta}
                  onChangeSyllabusMeta={setModalMeta}
                  onDetectedSubjectInfo={(info) => {
                    if (info.subjectName && !subName.trim()) {
                      setSubName(info.subjectName);
                    }
                    if (info.subjectCode && !subCode.trim()) {
                      setSubCode(info.subjectCode);
                    }
                  }}
                />
              )}

              <div>
                <label
                  htmlFor="modal-sub-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="modal-sub-notes"
                  rows={2}
                  value={subNotes}
                  onChange={(e) => setSubNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubjectForm(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold"
                >
                  {editingSubject
                    ? 'Save Changes'
                    : modalDrafts.some((d) => d.selected)
                      ? `Create Subject (${modalDrafts.filter((d) => d.selected).length} Topics)`
                      : 'Create Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
