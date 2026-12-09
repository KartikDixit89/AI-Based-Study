import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  buildISODateFromParts,
  getDaysInMonth,
  parseISODateParts,
} from '../utils/academic';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_HEADERS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

interface ExamDateInputProps {
  id?: string;
  labelPrefix: string;
  value: string;
  onChange: (nextIsoDate: string) => void;
  optional?: boolean;
  compact?: boolean;
}

export const ExamDateInput: React.FC<ExamDateInputProps> = ({
  id,
  labelPrefix,
  value,
  onChange,
  optional = false,
  compact = false,
}) => {
  const now = useMemo(() => new Date(), []);
  const parsed = useMemo(() => parseISODateParts(value), [value]);

  const [draftYear, setDraftYear] = useState<number>(
    parsed?.year ?? now.getFullYear()
  );
  const [draftMonth, setDraftMonth] = useState<number>(
    parsed?.month ?? now.getMonth() + 1
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(
    parsed?.year ?? now.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(
    parsed?.month ?? now.getMonth() + 1
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (parsed) {
      setDraftYear(parsed.year);
      setDraftMonth(parsed.month);
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [parsed]);

  useEffect(() => {
    if (!calendarOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setCalendarOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [calendarOpen]);

  const activeYear = parsed ? parsed.year : draftYear;
  const activeMonth = parsed ? parsed.month : draftMonth;
  const activeDay = parsed ? parsed.day : null;

  const daysInSelectedMonth = getDaysInMonth(activeYear, activeMonth);
  const yearOptions = useMemo(() => {
    const baseStart = Math.min(2024, now.getFullYear() - 1, activeYear);
    const baseEnd = Math.max(2031, now.getFullYear() + 5, activeYear);
    const list: number[] = [];
    for (let y = baseStart; y <= baseEnd; y++) {
      list.push(y);
    }
    return list;
  }, [now, activeYear]);

  const handleDayChange = (dayStr: string) => {
    if (!dayStr) {
      if (optional) onChange('');
      return;
    }
    const dayNum = Number(dayStr);
    onChange(buildISODateFromParts(activeYear, activeMonth, dayNum));
  };

  const handleMonthChange = (monthStr: string) => {
    const monthNum = Number(monthStr);
    setDraftMonth(monthNum);
    setViewMonth(monthNum);
    if (activeDay !== null) {
      onChange(buildISODateFromParts(activeYear, monthNum, activeDay));
    }
  };

  const handleYearChange = (yearStr: string) => {
    const yearNum = Number(yearStr);
    setDraftYear(yearNum);
    setViewYear(yearNum);
    if (activeDay !== null) {
      onChange(buildISODateFromParts(yearNum, activeMonth, activeDay));
    }
  };

  const shiftCalendarMonth = (delta: number) => {
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setViewMonth(nextM);
    setViewYear(nextY);
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    // Monday = 0 .. Sunday = 6
    const leadingBlanks = (firstWeekday + 6) % 7;
    const totalDays = getDaysInMonth(viewYear, viewMonth);
    const cells: (number | null)[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const selectCls = compact
    ? 'px-1.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600'
    : 'px-2 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600';

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1.5">
        <select
          id={id}
          aria-label={`${labelPrefix} Day`}
          value={activeDay !== null ? String(activeDay) : ''}
          onChange={(e) => handleDayChange(e.target.value)}
          className={`${selectCls} min-w-[4.2rem]`}
        >
          <option value="">Day</option>
          {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
            (d) => (
              <option key={d} value={String(d)}>
                {String(d).padStart(2, '0')}
              </option>
            )
          )}
        </select>

        <select
          aria-label={`${labelPrefix} Month`}
          value={String(activeMonth)}
          onChange={(e) => handleMonthChange(e.target.value)}
          className={`${selectCls} min-w-[4.6rem]`}
        >
          {MONTHS.map((label, idx) => (
            <option key={label} value={String(idx + 1)}>
              {label}
            </option>
          ))}
        </select>

        <select
          aria-label={`${labelPrefix} Year`}
          value={String(activeYear)}
          onChange={(e) => handleYearChange(e.target.value)}
          className={`${selectCls} min-w-[4.8rem]`}
        >
          {yearOptions.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>

        <button
          type="button"
          aria-label={`Open calendar for ${labelPrefix}`}
          aria-expanded={calendarOpen}
          onClick={() => {
            setViewYear(activeYear);
            setViewMonth(activeMonth);
            setCalendarOpen((prev) => !prev);
          }}
          className={`inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-teal-700 hover:bg-teal-50 hover:border-teal-300 transition-colors shrink-0 ${
            compact ? 'p-1.5' : 'p-2'
          }`}
          title="Pick date from calendar"
        >
          <Calendar className="w-4 h-4" aria-hidden="true" />
        </button>

        {optional && value && (
          <button
            type="button"
            aria-label={`Clear ${labelPrefix}`}
            onClick={() => onChange('')}
            className={`inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0 ${
              compact ? 'p-1.5' : 'p-2'
            }`}
            title="Clear date"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {calendarOpen && (
        <div
          role="dialog"
          aria-label={`${labelPrefix} calendar picker`}
          className="absolute right-0 sm:left-0 mt-2 z-50 w-72 rounded-xl border border-teal-200 bg-white p-3.5 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftCalendarMonth(-1)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-900"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="font-display text-sm font-bold text-slate-900">
              {MONTHS[viewMonth - 1]} {viewYear}
            </div>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftCalendarMonth(1)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-900"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 mb-1.5">
            {WEEKDAY_HEADERS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((dayCell, idx) => {
              if (dayCell === null) {
                return <div key={`blank-${idx}`} className="h-8" />;
              }
              const cellIso = buildISODateFromParts(viewYear, viewMonth, dayCell);
              const isSelected = cellIso === value;
              return (
                <button
                  key={cellIso}
                  type="button"
                  onClick={() => {
                    onChange(cellIso);
                    setCalendarOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                    isSelected
                      ? 'bg-gradient-to-r from-teal-700 to-cyan-700 text-white font-bold shadow-xs'
                      : 'text-slate-700 hover:bg-teal-50 hover:text-teal-900'
                  }`}
                >
                  {dayCell}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                const todayIso = buildISODateFromParts(
                  now.getFullYear(),
                  now.getMonth() + 1,
                  now.getDate()
                );
                onChange(todayIso);
                setCalendarOpen(false);
              }}
              className="font-semibold text-teal-700 hover:text-teal-900"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setCalendarOpen(false)}
              className="text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
