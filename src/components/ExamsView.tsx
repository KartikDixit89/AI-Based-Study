import React, { useMemo, useState } from 'react';
import { Calendar, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  Exam,
  ExamPrepStatus,
  ExamType,
  StudentWorkspace,
} from '../types/study';
import {
  formatDisplayDate,
  getDaysUntilDate,
  isValidISODate,
} from '../utils/academic';
import { ExamDateInput } from './ExamDateInput';

interface ExamsViewProps {
  workspace: StudentWorkspace;
  onCreateExam: (
    payload: Omit<Exam, 'id' | 'ownerId'>
  ) => Promise<boolean | void>;
  onUpdateExam: (id: string, patch: Partial<Exam>) => Promise<boolean | void>;
  onDeleteExam: (id: string) => Promise<boolean | void>;
}

export const ExamsView: React.FC<ExamsViewProps> = ({
  workspace,
  onCreateExam,
  onUpdateExam,
  onDeleteExam,
}) => {
  const { subjects, exams } = workspace;

  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [examName, setExamName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examType, setExamType] = useState<ExamType>('Midterm');
  const [prepStatus, setPrepStatus] = useState<ExamPrepStatus>('Not Started');
  const [error, setError] = useState<string | null>(null);
  const [savingNew, setSavingNew] = useState(false);

  // Inline edit state per exam card
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editExamName, setEditExamName] = useState('');
  const [editExamDate, setEditExamDate] = useState('');
  const [editExamType, setEditExamType] = useState<ExamType>('Midterm');
  const [editPrepStatus, setEditPrepStatus] =
    useState<ExamPrepStatus>('Not Started');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const sortedExams = useMemo(
    () => [...exams].sort((a, b) => a.examDate.localeCompare(b.examDate)),
    [exams]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const chosenSub = subjectId || subjects[0]?.id;
    if (!chosenSub || !examName.trim() || !examDate) {
      setError('Subject, exam name, and exam date are required.');
      return;
    }
    if (!isValidISODate(examDate)) {
      setError('Please choose a valid examination date.');
      return;
    }
    setSavingNew(true);
    try {
      const ok = await onCreateExam({
        subjectId: chosenSub,
        examName: examName.trim(),
        examDate,
        examType,
        prepStatus,
      });
      if (ok !== false) {
        setExamName('');
        setExamDate('');
      } else {
        setError('Could not add exam. Please try again.');
      }
    } finally {
      setSavingNew(false);
    }
  };

  const startEditing = (exam: Exam) => {
    setEditingExamId(exam.id);
    setEditSubjectId(exam.subjectId);
    setEditExamName(exam.examName);
    setEditExamDate(exam.examDate);
    setEditExamType(exam.examType);
    setEditPrepStatus(exam.prepStatus);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent, examId: string) => {
    e.preventDefault();
    setEditError(null);
    if (!editSubjectId || !editExamName.trim() || !editExamDate) {
      setEditError('Subject, exam name, and exam date are required.');
      return;
    }
    if (!isValidISODate(editExamDate)) {
      setEditError('Please choose a valid date.');
      return;
    }
    setSavingEdit(true);
    try {
      const ok = await onUpdateExam(examId, {
        subjectId: editSubjectId,
        examName: editExamName.trim(),
        examDate: editExamDate,
        examType: editExamType,
        prepStatus: editPrepStatus,
      });
      if (ok !== false) {
        setEditingExamId(null);
      } else {
        setEditError('Unable to save changes. Please verify and try again.');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Exams &amp; Deadlines
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Track examination dates and countdowns across all subjects. Pick any
          day, month, and year freely, and approaching deadlines boost priority
          in your study timetable.
        </p>
      </div>

      {/* Add Exam Form */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-6 shadow-xs">
        <h2 className="font-display text-base font-bold text-slate-900 mb-4">
          Add Examination
        </h2>
        {error && (
          <div
            role="alert"
            className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
          >
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label
                htmlFor="exams-subject"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Subject
              </label>
              <select
                id="exams-subject"
                value={subjectId || subjects[0]?.id || ''}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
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
                htmlFor="exams-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Examination Name
              </label>
              <input
                id="exams-name"
                type="text"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="e.g., Final Theory Exam"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="md:col-span-4">
              <label
                htmlFor="exams-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Exam Date (Day · Month · Year)
              </label>
              <ExamDateInput
                id="exams-date"
                labelPrefix="New exam date"
                value={examDate}
                onChange={setExamDate}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label
                htmlFor="exams-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Exam Type
              </label>
              <select
                id="exams-type"
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Internal">Internal</option>
                <option value="Midterm">Midterm</option>
                <option value="Final">Final</option>
                <option value="Practical">Practical</option>
              </select>
            </div>
            <div className="sm:col-span-4">
              <label
                htmlFor="exams-prep"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Preparation Status
              </label>
              <select
                id="exams-prep"
                aria-label="Preparation status"
                value={prepStatus}
                onChange={(e) =>
                  setPrepStatus(e.target.value as ExamPrepStatus)
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Revision">Revision</option>
                <option value="Ready">Ready</option>
              </select>
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                disabled={savingNew}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold shadow-xs disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {savingNew ? 'Adding...' : 'Add Exam'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Countdown Cards */}
      {sortedExams.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-xl p-10 text-center text-sm text-slate-500">
          No upcoming examinations registered yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedExams.map((exam) => {
            const sub = subjects.find((s) => s.id === exam.subjectId);
            const days = getDaysUntilDate(exam.examDate);
            const urgent = days !== null && days >= 0 && days <= 7;
            const isEditing = editingExamId === exam.id;

            if (isEditing) {
              return (
                <article
                  key={exam.id}
                  className="bg-white border border-teal-400 rounded-xl p-5 shadow-sm"
                >
                  <form
                    onSubmit={(e) => handleSaveEdit(e, exam.id)}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-teal-950">
                        Edit Examination
                      </h3>
                      <button
                        type="button"
                        aria-label={`Cancel editing ${exam.examName}`}
                        onClick={() => setEditingExamId(null)}
                        className="p-1 rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {editError && (
                      <div
                        role="alert"
                        className="p-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                      >
                        {editError}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor={`edit-sub-${exam.id}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Subject
                      </label>
                      <select
                        id={`edit-sub-${exam.id}`}
                        value={editSubjectId}
                        onChange={(e) => setEditSubjectId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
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
                        htmlFor={`edit-name-${exam.id}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Exam Name
                      </label>
                      <input
                        id={`edit-name-${exam.id}`}
                        type="text"
                        value={editExamName}
                        onChange={(e) => setEditExamName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`edit-date-${exam.id}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Exam Date (Day · Month · Year)
                      </label>
                      <ExamDateInput
                        id={`edit-date-${exam.id}`}
                        labelPrefix={`Edit date for ${exam.examName}`}
                        value={editExamDate}
                        onChange={setEditExamDate}
                        compact
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor={`edit-type-${exam.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Type
                        </label>
                        <select
                          id={`edit-type-${exam.id}`}
                          value={editExamType}
                          onChange={(e) =>
                            setEditExamType(e.target.value as ExamType)
                          }
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="Internal">Internal</option>
                          <option value="Midterm">Midterm</option>
                          <option value="Final">Final</option>
                          <option value="Practical">Practical</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-prep-${exam.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Prep Status
                        </label>
                        <select
                          id={`edit-prep-${exam.id}`}
                          value={editPrepStatus}
                          onChange={(e) =>
                            setEditPrepStatus(e.target.value as ExamPrepStatus)
                          }
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="Not Started">Not Started</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Revision">Revision</option>
                          <option value="Ready">Ready</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingExamId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {savingEdit ? 'Saving...' : 'Save Date'}
                      </button>
                    </div>
                  </form>
                </article>
              );
            }

            return (
              <article
                key={exam.id}
                className="bg-white border border-slate-200/90 hover:border-teal-300 transition-colors rounded-xl p-5 flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {exam.examType} · {formatDisplayDate(exam.examDate) || exam.examDate}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        urgent ? 'text-red-700' : 'text-teal-700'
                      }`}
                    >
                      {days === null
                        ? ''
                        : days === 0
                          ? 'Today'
                          : days > 0
                            ? `${days} days left`
                            : 'Completed'}
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>{exam.examName}</span>
                  </h3>
                  <p className="text-sm text-slate-600">
                    Subject: {sub?.name ?? 'Unknown Subject'}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <select
                    aria-label={`Prep status for ${exam.examName}`}
                    value={exam.prepStatus}
                    onChange={(e) =>
                      onUpdateExam(exam.id, {
                        prepStatus: e.target.value as ExamPrepStatus,
                      })
                    }
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Revision">Revision</option>
                    <option value="Ready">Ready</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Edit ${exam.examName}`}
                      onClick={() => startEditing(exam)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100 text-xs font-semibold"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${exam.examName}`}
                      onClick={() => onDeleteExam(exam.id)}
                      className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
