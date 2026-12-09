import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CourseType,
  GeneratedSyllabusTopicDraft,
  TopicDifficulty,
} from '../types/study';
import { api } from '../utils/api';

export interface SyllabusDraftMeta {
  method: 'ai_generated' | 'pdf_upload';
  fileName?: string | null;
  fileSize?: number | null;
  rawSummary?: string;
}

interface SyllabusBuilderPanelProps {
  subjectName: string;
  course: CourseType;
  currentSemester: number;
  existingTopicNames?: string[];
  drafts: GeneratedSyllabusTopicDraft[];
  onChangeDrafts: (next: GeneratedSyllabusTopicDraft[]) => void;
  syllabusMeta: SyllabusDraftMeta | null;
  onChangeSyllabusMeta: (meta: SyllabusDraftMeta | null) => void;
  onDetectedSubjectInfo?: (info: {
    subjectName?: string;
    subjectCode?: string;
  }) => void;
  mode?: 'inline-modal' | 'standalone-import';
}

export const SyllabusBuilderPanel: React.FC<SyllabusBuilderPanelProps> = ({
  subjectName,
  course,
  currentSemester,
  existingTopicNames = [],
  drafts,
  onChangeDrafts,
  syllabusMeta,
  onChangeSyllabusMeta,
  onDetectedSubjectInfo,
  mode = 'inline-modal',
}) => {
  const [activeOption, setActiveOption] = useState<'ai' | 'pdf' | 'manual'>('ai');
  const [loadingAI, setLoadingAI] = useState(false);
  const [loadingPDF, setLoadingPDF] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summaryText, setSummaryText] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Manual draft topic inputs
  const [manualUnit, setManualUnit] = useState('Unit 1');
  const [manualChapter, setManualChapter] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualSubtopics, setManualSubtopics] = useState('');
  const [manualDiff, setManualDiff] = useState<TopicDifficulty>('Moderate');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingSet = useMemo(
    () => new Set(existingTopicNames.map((n) => n.trim().toLowerCase())),
    [existingTopicNames]
  );

  const selectedCount = useMemo(
    () => drafts.filter((d) => d.selected).length,
    [drafts]
  );

  const mergeIncomingTopics = (
    incoming: Array<Omit<GeneratedSyllabusTopicDraft, 'tempId' | 'selected'>>,
    meta: SyllabusDraftMeta
  ) => {
    const seen = new Set(existingSet);
    const nextDrafts: GeneratedSyllabusTopicDraft[] = [];
    for (const item of incoming) {
      const cleanName = item.name.trim();
      if (!cleanName) continue;
      const norm = cleanName.toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      nextDrafts.push({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: cleanName,
        unitTitle: item.unitTitle || 'Unit 1',
        chapterTitle: item.chapterTitle || '',
        subtopics: Array.isArray(item.subtopics) ? item.subtopics : [],
        difficulty: item.difficulty || 'Moderate',
        estimatedMinutes: item.estimatedMinutes || 45,
        prerequisites: item.prerequisites || '',
        selected: true,
      });
    }
    onChangeDrafts(nextDrafts);
    onChangeSyllabusMeta(meta);
  };

  const handleGenerateAI = async () => {
    const targetName = subjectName.trim();
    if (!targetName) {
      setErrorMsg('Enter the Subject Name above first so AI can generate its syllabus.');
      return;
    }
    setErrorMsg(null);
    setLoadingAI(true);
    try {
      const result = await api.generateSyllabus({
        subjectName: targetName,
        course,
        currentSemester,
      });
      setSummaryText(result.summary);
      if (result.suggestedSubjectCode && onDetectedSubjectInfo) {
        onDetectedSubjectInfo({ subjectCode: result.suggestedSubjectCode });
      }
      mergeIncomingTopics(result.topics, {
        method: 'ai_generated',
        rawSummary: result.summary,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to generate syllabus topics right now. You can add topics manually below.'
      );
    } finally {
      setLoadingAI(false);
    }
  };

  const handlePdfSelected = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Please select a valid PDF (.pdf) syllabus document.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('PDF file exceeds the 10 MB size limit.');
      return;
    }

    setUploadedFileName(file.name);
    setLoadingPDF(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read selected PDF file.'));
        reader.readAsDataURL(file);
      });

      const result = await api.parseSyllabusPdf({
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/pdf',
        base64Data,
        subjectNameHint: subjectName.trim() || undefined,
      });

      setSummaryText(result.summary);
      if (onDetectedSubjectInfo) {
        onDetectedSubjectInfo({
          subjectName: result.detectedSubjectName || undefined,
          subjectCode: result.detectedSubjectCode || undefined,
        });
      }
      mergeIncomingTopics(result.topics, {
        method: 'pdf_upload',
        fileName: file.name,
        fileSize: file.size,
        rawSummary: result.summary,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'PDF syllabus extraction failed. Please check the file or switch to Manual Entry.'
      );
    } finally {
      setLoadingPDF(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleAddManualDraft = () => {
    const clean = manualName.trim();
    if (!clean) return;
    const norm = clean.toLowerCase();
    const existsInDrafts = drafts.some(
      (d) => d.name.trim().toLowerCase() === norm
    );
    if (existsInDrafts || existingSet.has(norm)) {
      setErrorMsg(`Topic "${clean}" is already in the syllabus list.`);
      return;
    }
    setErrorMsg(null);
    const next: GeneratedSyllabusTopicDraft = {
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: clean,
      unitTitle: manualUnit.trim() || 'Unit 1',
      chapterTitle: manualChapter.trim(),
      subtopics: manualSubtopics
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      difficulty: manualDiff,
      estimatedMinutes: 45,
      prerequisites: '',
      selected: true,
    };
    onChangeDrafts([...drafts, next]);
    setManualName('');
    setManualChapter('');
    setManualSubtopics('');
  };

  const updateDraft = (
    tempId: string,
    patch: Partial<GeneratedSyllabusTopicDraft>
  ) => {
    onChangeDrafts(
      drafts.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const removeDraft = (tempId: string) => {
    onChangeDrafts(drafts.filter((d) => d.tempId !== tempId));
  };

  const toggleAll = (selected: boolean) => {
    onChangeDrafts(drafts.map((d) => ({ ...d, selected })));
  };

  return (
    <div className="border border-teal-200 bg-teal-50/35 rounded-xl p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">
            Smart Syllabus Setup
          </h3>
          <p className="text-xs text-slate-600">
            {mode === 'inline-modal'
              ? 'Auto-generate topics with AI, upload your college syllabus PDF, or enter topics manually.'
              : 'Import structured units and topics for this subject and review them before saving.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveOption('ai')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeOption === 'ai'
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Generate
          </button>
          <button
            type="button"
            onClick={() => setActiveOption('pdf')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeOption === 'pdf'
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileUp className="w-3.5 h-3.5" />
            Upload Syllabus PDF
          </button>
          <button
            type="button"
            onClick={() => setActiveOption('manual')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeOption === 'manual'
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Manual
          </button>
        </div>
      </div>

      {/* Option A: AI Topic Generator */}
      {activeOption === 'ai' && (
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Generate units, chapters, topics, subtopics, and estimated study durations tailored to{' '}
            <span className="font-semibold text-slate-900">
              {subjectName.trim() || 'your subject'}
            </span>{' '}
            ({course} · Sem {currentSemester}).
          </div>
          <button
            type="button"
            disabled={loadingAI}
            onClick={handleGenerateAI}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold shrink-0 disabled:opacity-60"
          >
            {loadingAI ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {loadingAI ? 'Generating Syllabus...' : 'Generate AI Syllabus'}
          </button>
        </div>
      )}

      {/* Option B: Upload Syllabus PDF */}
      {activeOption === 'pdf' && (
        <div className="bg-white border border-dashed border-teal-300 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-900">
              Upload College Syllabus PDF (.pdf, max 10 MB)
            </div>
            <p className="text-xs text-slate-500">
              AI extracts subject names, units, chapters, and topics while removing duplicate boilerplate.
              {uploadedFileName ? ` Last selected: ${uploadedFileName}` : ''}
            </p>
          </div>
          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              aria-label="Upload Syllabus PDF"
              onChange={(e) => handlePdfSelected(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <button
              type="button"
              disabled={loadingPDF}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs font-semibold disabled:opacity-60"
            >
              {loadingPDF ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5" />
              )}
              {loadingPDF ? 'Extracting PDF...' : 'Choose Syllabus PDF'}
            </button>
          </div>
        </div>
      )}

      {/* Error Message with Instant Manual Fallback */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {activeOption !== 'manual' && (
            <button
              type="button"
              onClick={() => setActiveOption('manual')}
              className="px-2.5 py-1 rounded bg-white border border-red-200 text-red-800 font-semibold shrink-0 hover:bg-red-100"
            >
              Switch to Manual Entry
            </button>
          )}
        </div>
      )}

      {summaryText && (
        <div className="text-xs text-teal-900 bg-white border border-teal-200 rounded-lg px-3 py-2">
          <span className="font-semibold">
            {syllabusMeta?.method === 'pdf_upload'
              ? 'PDF Syllabus Extracted:'
              : 'AI Syllabus Preview:'}
          </span>{' '}
          {summaryText}
        </div>
      )}

      {/* Editable Syllabus Review Checklist */}
      {drafts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 tabular-nums">
              Verify & Edit Syllabus ({selectedCount} of {drafts.length} selected)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleAll(true)}
                className="text-teal-700 hover:underline font-medium"
              >
                Select All
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => toggleAll(false)}
                className="text-slate-600 hover:underline font-medium"
              >
                Deselect All
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-200">
            {drafts.map((item) => (
              <div
                key={item.tempId}
                className={`p-3 flex flex-col gap-2 ${
                  item.selected ? 'bg-white' : 'bg-slate-50/70 opacity-70'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    aria-label={
                      item.selected
                        ? `Deselect ${item.name}`
                        : `Select ${item.name}`
                    }
                    onClick={() =>
                      updateDraft(item.tempId, { selected: !item.selected })
                    }
                    className="mt-1 text-teal-700 shrink-0"
                  >
                    {item.selected ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      aria-label="Unit title"
                      value={item.unitTitle}
                      onChange={(e) =>
                        updateDraft(item.tempId, { unitTitle: e.target.value })
                      }
                      placeholder="Unit"
                      className="sm:col-span-3 px-2 py-1 text-xs rounded border border-slate-300"
                    />
                    <input
                      type="text"
                      aria-label="Topic name"
                      value={item.name}
                      onChange={(e) =>
                        updateDraft(item.tempId, { name: e.target.value })
                      }
                      placeholder="Topic name"
                      className="sm:col-span-5 px-2 py-1 text-xs font-semibold rounded border border-slate-300"
                    />
                    <select
                      aria-label={`Difficulty for ${item.name}`}
                      value={item.difficulty}
                      onChange={(e) =>
                        updateDraft(item.tempId, {
                          difficulty: e.target.value as TopicDifficulty,
                        })
                      }
                      className="sm:col-span-3 px-2 py-1 text-xs rounded border border-slate-300 bg-white"
                    >
                      <option value="Very Easy">Very Easy</option>
                      <option value="Easy">Easy</option>
                      <option value="Moderate">Moderate</option>
                      <option value="Difficult">Difficult</option>
                      <option value="Very Difficult">Very Difficult</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => removeDraft(item.tempId)}
                      className="sm:col-span-1 flex items-center justify-center p-1 text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="pl-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label={`Subtopics for ${item.name}`}
                    value={item.subtopics.join(', ')}
                    onChange={(e) =>
                      updateDraft(item.tempId, {
                        subtopics: e.target.value
                          .split(',')
                          .map((x) => x.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Subtopics (comma-separated)"
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 text-slate-600"
                  />
                  <input
                    type="text"
                    aria-label={`Prerequisites for ${item.name}`}
                    value={item.prerequisites}
                    onChange={(e) =>
                      updateDraft(item.tempId, { prerequisites: e.target.value })
                    }
                    placeholder="Prerequisite topic (optional)"
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 text-slate-600"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual Addition Row (Always reachable so students can add extra topics to AI/PDF or from scratch) */}
      {(activeOption === 'manual' || drafts.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-700">
            Add Topic to Syllabus List
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              aria-label="Draft unit"
              value={manualUnit}
              onChange={(e) => setManualUnit(e.target.value)}
              placeholder="Unit 1"
              className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded border border-slate-300"
            />
            <input
              type="text"
              aria-label="Draft topic name"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Topic name (e.g., Eigenvalues & Eigenvectors)"
              className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded border border-slate-300"
            />
            <input
              type="text"
              aria-label="Draft subtopics"
              value={manualSubtopics}
              onChange={(e) => setManualSubtopics(e.target.value)}
              placeholder="Subtopics (comma-separated)"
              className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded border border-slate-300"
            />
            <select
              aria-label="Draft topic difficulty"
              value={manualDiff}
              onChange={(e) =>
                setManualDiff(e.target.value as TopicDifficulty)
              }
              className="sm:col-span-2 px-2 py-1.5 text-xs rounded border border-slate-300 bg-white"
            >
              <option value="Very Easy">Very Easy</option>
              <option value="Easy">Easy</option>
              <option value="Moderate">Moderate</option>
              <option value="Difficult">Difficult</option>
              <option value="Very Difficult">Very Difficult</option>
            </select>
            <button
              type="button"
              onClick={handleAddManualDraft}
              className="sm:col-span-1 inline-flex items-center justify-center px-2.5 py-1.5 rounded bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
