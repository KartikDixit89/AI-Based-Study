import React, { useState } from 'react';
import { LogOut, Save } from 'lucide-react';
import type { StudentProfile, StudentWorkspace } from '../types/study';
import { buildSemesterList } from '../utils/academic';

interface ProfileViewProps {
  workspace: StudentWorkspace;
  onUpdateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
  onLogout: () => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  workspace,
  onUpdateProfile,
  onLogout,
}) => {
  const { student } = workspace;
  const [name, setName] = useState(student.name);
  const [currentSemester, setCurrentSemester] = useState(
    student.currentSemester
  );
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState(
    student.dailyTargetMinutes
  );
  const [saved, setSaved] = useState(false);

  const semesterNumbers = buildSemesterList(student.semesterCount);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await onUpdateProfile({
      name: name.trim() || student.name,
      currentSemester,
      dailyTargetMinutes,
    });
    setSaved(true);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Profile & Settings
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your student account details, current semester, and daily study
          targets.
        </p>
      </div>

      {saved && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800"
        >
          Profile settings updated.
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-200 text-sm">
          <div>
            <div className="text-xs text-slate-500">University Roll Number</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {student.rollNumber}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Email Address</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {student.email}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Course / Degree</div>
            <div className="font-semibold text-teal-800 mt-0.5">
              {student.course} ({student.semesterCount} Semesters)
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="prof-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label
                htmlFor="prof-sem"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Current Semester
              </label>
              <select
                id="prof-sem"
                value={currentSemester}
                onChange={(e) => setCurrentSemester(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white"
              >
                {semesterNumbers.map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="prof-target"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Daily Study Target (minutes)
              </label>
              <input
                id="prof-target"
                type="number"
                min={30}
                max={600}
                step={15}
                value={dailyTargetMinutes}
                onChange={(e) => setDailyTargetMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-semibold shadow-xs"
            >
              <Save className="w-4 h-4" />
              Save Settings
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-semibold"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
