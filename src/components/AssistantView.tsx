import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  HelpCircle,
  Lightbulb,
  Send,
  Sparkles,
} from 'lucide-react';
import type { StudentWorkspace } from '../types/study';
import { api } from '../utils/api';

interface AssistantViewProps {
  workspace: StudentWorkspace;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTED_PROMPTS = [
  'What should I study today?',
  'Which subject is my weakest?',
  'How should I prepare for my next examination?',
  'Explain why you scheduled this topic.',
  'Suggest a revision strategy.',
  'Give me a revision plan for the next seven days.',
];

export const AssistantView: React.FC<AssistantViewProps> = ({ workspace }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    workspace.subjects[0]?.id ?? ''
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string>('');

  const subjectTopics = useMemo(
    () =>
      workspace.topics.filter((t) => t.subjectId === selectedSubjectId),
    [workspace.topics, selectedSubjectId]
  );

  const activeSubject = useMemo(
    () =>
      workspace.subjects.find((s) => s.id === selectedSubjectId) ??
      workspace.subjects[0] ??
      null,
    [workspace.subjects, selectedSubjectId]
  );

  const activeTopic = useMemo(
    () =>
      subjectTopics.find((t) => t.id === selectedTopicId) ??
      subjectTopics[0] ??
      null,
    [subjectTopics, selectedTopicId]
  );

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setSetupError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await api.askAssistant(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer ?? '',
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach AI Study Assistant.';
      setSetupError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleTopicTool = (
    action: 'explain' | 'practice' | 'notes' | 'next'
  ) => {
    if (action === 'next') {
      sendQuestion(
        'Based on my remaining syllabus, weak subjects, topic difficulty, and upcoming exams, what exact topic should I study next and why?'
      );
      return;
    }
    const subLabel = activeSubject?.name ?? 'my enrolled subject';
    const topLabel = activeTopic?.name ?? 'my highest-priority difficult topic';

    if (action === 'explain') {
      sendQuestion(
        `Explain the syllabus topic "${topLabel}" (${subLabel}) step by step, breaking down difficult concepts and key prerequisites.`
      );
    } else if (action === 'practice') {
      sendQuestion(
        `Generate 4 targeted practice questions with brief solution hints for "${topLabel}" in ${subLabel} based on my syllabus.`
      );
    } else {
      sendQuestion(
        `Create concise, high-yield exam revision notes and a quick recall checklist for "${topLabel}" (${subLabel}).`
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          AI Study Assistant
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Syllabus-aware mentor grounded in your {workspace.student.course}{' '}
          subjects, topic progress, difficult topics, exam deadlines, and daily
          plan.
        </p>
      </div>

      {setupError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <div className="font-semibold">AI Assistant Notice</div>
            <p className="mt-0.5">{setupError}</p>
          </div>
        </div>
      )}

      {/* Syllabus-Aware Topic Study Tools */}
      {workspace.subjects.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-800">
            Syllabus Topic Study Tools
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Select syllabus subject"
              value={activeSubject?.id ?? ''}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setSelectedTopicId('');
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-medium"
            >
              {workspace.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.confidenceLevel})
                </option>
              ))}
            </select>
            <select
              aria-label="Select syllabus topic"
              value={activeTopic?.id ?? ''}
              onChange={(e) => setSelectedTopicId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-medium"
            >
              {subjectTopics.length === 0 ? (
                <option value="">No topics added under this subject yet</option>
              ) : (
                subjectTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.completionStatus})
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleTopicTool('explain')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
            >
              <Lightbulb className="w-3.5 h-3.5 text-teal-700" />
              Explain Topic
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleTopicTool('practice')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
            >
              <HelpCircle className="w-3.5 h-3.5 text-teal-700" />
              Practice Questions
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleTopicTool('notes')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
            >
              <FileText className="w-3.5 h-3.5 text-teal-700" />
              Revision Notes
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleTopicTool('next')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-xs font-semibold text-teal-900"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-700" />
              Recommend Next Topic
            </button>
          </div>
        </section>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendQuestion(prompt)}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-950 text-xs font-semibold transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Conversation Thread */}
      <section className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[420px]">
        <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[540px]">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
              <Sparkles className="w-8 h-8 text-teal-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Ask anything about your syllabus or study plan
              </h2>
              <p className="text-sm text-slate-500 max-w-md">
                Use the topic tools above for explanations, practice problems,
                and revision notes, or type any question below.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-gradient-to-r from-teal-700 to-cyan-700 text-white'
                      : 'bg-slate-100 text-slate-900 border border-slate-200'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="text-xs text-slate-500">
              Analyzing your syllabus, progress, exams, and timetable...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          className="p-4 border-t border-slate-200 flex gap-3"
        >
          <input
            type="text"
            aria-label="Ask AI Study Assistant"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about a topic, request practice problems, revision notes, or today's schedule..."
            className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </section>
    </div>
  );
};
