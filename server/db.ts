import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'study_planner.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    roll_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    course TEXT NOT NULL,
    semester_count INTEGER NOT NULL,
    current_semester INTEGER NOT NULL,
    preferred_study_duration INTEGER NOT NULL DEFAULT 45,
    preferred_break_duration INTEGER NOT NULL DEFAULT 15,
    preferred_period TEXT NOT NULL DEFAULT 'Evening',
    daily_target_minutes INTEGER NOT NULL DEFAULT 120,
    reminder_lead_minutes INTEGER NOT NULL DEFAULT 15,
    browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS device_tokens (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    subject_code TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'Moderate',
    credits INTEGER,
    confidence_level TEXT NOT NULL DEFAULT 'Average',
    exam_date TEXT,
    notes TEXT NOT NULL DEFAULT '',
    is_sample INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS topics (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    difficulty TEXT NOT NULL DEFAULT 'Moderate',
    completion_status TEXT NOT NULL DEFAULT 'Pending',
    difficulty_reason TEXT NOT NULL DEFAULT '',
    student_notes TEXT NOT NULL DEFAULT '',
    last_studied_at TEXT,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    exam_name TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    exam_type TEXT NOT NULL,
    prep_status TEXT NOT NULL DEFAULT 'Not Started',
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS availability (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    weekday TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    preferred_period TEXT NOT NULL DEFAULT 'Evening',
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS study_sessions (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    topic_id TEXT,
    subject_name TEXT NOT NULL,
    topic_name TEXT NOT NULL,
    weekday TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    is_break INTEGER NOT NULL DEFAULT 0,
    priority_score INTEGER NOT NULL DEFAULT 50,
    priority_label TEXT NOT NULL DEFAULT 'Normal',
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    completed_at TEXT,
    actual_duration_minutes INTEGER,
    feedback TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_resources (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    topic_id TEXT,
    title TEXT NOT NULL,
    channel TEXT NOT NULL,
    url TEXT NOT NULL,
    thumbnail_url TEXT,
    duration TEXT,
    category TEXT NOT NULL,
    is_search_based INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    scheduled_time TEXT NOT NULL,
    read_status INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS syllabus_uploads (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    method TEXT NOT NULL,
    file_name TEXT,
    file_size INTEGER,
    extracted_topics_count INTEGER NOT NULL DEFAULT 0,
    raw_summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  );
`);

function ensureColumn(tableName: string, columnName: string, definition: string): void {
  const columns = db
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as { name: string }[];
  if (!columns.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
  }
}

ensureColumn('topics', 'unit_title', `TEXT NOT NULL DEFAULT ''`);
ensureColumn('topics', 'chapter_title', `TEXT NOT NULL DEFAULT ''`);
ensureColumn('topics', 'subtopics_json', `TEXT NOT NULL DEFAULT '[]'`);
ensureColumn('topics', 'prerequisites', `TEXT NOT NULL DEFAULT ''`);
ensureColumn('topics', 'estimated_minutes', `INTEGER NOT NULL DEFAULT 45`);
ensureColumn('topics', 'needs_practice', `INTEGER NOT NULL DEFAULT 0`);
ensureColumn('topics', 'source', `TEXT NOT NULL DEFAULT 'manual'`);

ensureColumn('study_sessions', 'study_objective', `TEXT NOT NULL DEFAULT ''`);
ensureColumn('study_sessions', 'is_ai_recommended', `INTEGER NOT NULL DEFAULT 0`);

