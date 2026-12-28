import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  DEMO_ACCOUNTS,
  DEPARTMENTS,
  INITIAL_DOCUMENTS,
  INITIAL_STUDENTS,
  createAcademicMetrics,
} from '../src/data/mockRecords.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DB_PATH =
  process.env.ADAPT_DB_PATH || path.join(__dirname, 'adapt.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function normalizeTransactionRef(value = '') {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Computes a deterministic SHA-256 hash of uploaded receipt/certificate bytes
 * (falling back cleanly to null when no real file binary is attached).
 */
export function computeReceiptHash({ previewDataUrl = '' } = {}) {
  if (typeof previewDataUrl !== 'string' || !previewDataUrl.startsWith('data:')) {
    return null;
  }
  const commaIdx = previewDataUrl.indexOf(',');
  const base64Body = commaIdx > 0 ? previewDataUrl.slice(commaIdx + 1) : '';
  if (!base64Body) return null;
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length === 0) return null;
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Detects duplicate SHA-256 receipt file hashes or normalized UTR/reference IDs,
 * distinguishing cross-USN duplicates (blocked) from same-USN re-submissions.
 */
export function findDuplicateReceiptOrUtr({
  fileHash = null,
  normalizedUtr = '',
  studentUsn = '',
  excludeDocId = null,
} = {}) {
  const targetUsn = String(studentUsn || '').trim().toUpperCase();
  const rows = db
    .prepare(
      'SELECT id, student_usn, student_name, title, category, status, utr_number, file_hash, normalized_utr FROM documents'
    )
    .all();

  let crossUsnMatch = null;
  let sameUsnMatch = null;

  for (const row of rows) {
    if (excludeDocId && row.id === excludeDocId) continue;

    const rowHash = row.file_hash || '';
    const rowNormUtr = row.normalized_utr || normalizeTransactionRef(row.utr_number);
    const hashMatches = Boolean(fileHash && rowHash && fileHash === rowHash);
    const utrMatches = Boolean(
      normalizedUtr &&
        normalizedUtr.length >= 6 &&
        rowNormUtr &&
        normalizedUtr === rowNormUtr
    );

    if (!hashMatches && !utrMatches) continue;

    const reason =
      hashMatches && utrMatches
        ? 'Both uploaded receipt image (SHA-256) and transaction UTR match'
        : hashMatches
        ? 'Identical receipt/document image (SHA-256 file hash match)'
        : `Duplicate normalized transaction/credential ID (${row.utr_number || normalizedUtr})`;

    const matchObj = {
      reason,
      hashMatches,
      utrMatches,
      matchedDoc: {
        id: row.id,
        studentUsn: row.student_usn,
        studentName: row.student_name,
        title: row.title,
        category: row.category,
        status: row.status,
        utrNumber: row.utr_number,
      },
    };

    if (row.student_usn && targetUsn && row.student_usn.toUpperCase() !== targetUsn) {
      crossUsnMatch = matchObj;
      break;
    } else if (!sameUsnMatch && row.status !== 'rejected') {
      sameUsnMatch = matchObj;
    }
  }

  return {
    hasDuplicate: Boolean(crossUsnMatch || sameUsnMatch),
    isCrossUsn: Boolean(crossUsnMatch),
    match: crossUsnMatch || sameUsnMatch || null,
  };
}

function addDaysIso(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function ensureColumn(tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = cols.some((c) => c.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS students (
      usn TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      department TEXT NOT NULL,
      semester TEXT NOT NULL,
      cgpa TEXT NOT NULL,
      total_fee_required INTEGER NOT NULL,
      avatar_initials TEXT NOT NULL,
      phone TEXT,
      section TEXT,
      batch_year TEXT,
      proctor_name TEXT,
      guardian_phone TEXT,
      address TEXT,
      profile_json TEXT,
      marks_json TEXT NOT NULL,
      attendance_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      staff_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      department TEXT NOT NULL,
      avatar_initials TEXT NOT NULL,
      phone TEXT,
      designation TEXT,
      cabin TEXT,
      qualification TEXT,
      profile_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      student_usn TEXT NOT NULL,
      student_name TEXT NOT NULL,
      category TEXT NOT NULL,
      sub_type TEXT NOT NULL,
      title TEXT NOT NULL,
      semester TEXT NOT NULL,
      amount INTEGER,
      utr_number TEXT,
      payment_mode TEXT,
      issuer TEXT,
      submitted_at TEXT NOT NULL,
      status TEXT NOT NULL,
      rejection_note TEXT,
      verified_by TEXT,
      verified_at TEXT,
      stamp_hash TEXT,
      file_name TEXT,
      file_size TEXT,
      file_type TEXT,
      file_hash TEXT,
      normalized_utr TEXT,
      preview_data_url TEXT,
      banner_gradient TEXT,
      details_json TEXT,
      sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deadlines (
      id TEXT PRIMARY KEY,
      department TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      category TEXT NOT NULL,
      due_date TEXT NOT NULL,
      due_soon_days INTEGER NOT NULL DEFAULT 3,
      escalation_rule TEXT NOT NULL DEFAULT 'Notify Student & Flag Proctor',
      created_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing adapt.db instances
  ensureColumn('students', 'section', 'TEXT');
  ensureColumn('students', 'batch_year', 'TEXT');
  ensureColumn('students', 'proctor_name', 'TEXT');
  ensureColumn('students', 'guardian_phone', 'TEXT');
  ensureColumn('students', 'address', 'TEXT');
  ensureColumn('students', 'profile_json', 'TEXT');
  ensureColumn('students', 'last_login_at', 'TEXT');
  ensureColumn('students', 'login_count', 'INTEGER DEFAULT 0');
  ensureColumn('students', 'account_source', 'TEXT');

  ensureColumn('teachers', 'phone', 'TEXT');
  ensureColumn('teachers', 'designation', 'TEXT');
  ensureColumn('teachers', 'cabin', 'TEXT');
  ensureColumn('teachers', 'qualification', 'TEXT');
  ensureColumn('teachers', 'profile_json', 'TEXT');

  ensureColumn('documents', 'file_hash', 'TEXT');
  ensureColumn('documents', 'normalized_utr', 'TEXT');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_documents_file_hash ON documents(file_hash);
    CREATE INDEX IF NOT EXISTS idx_documents_normalized_utr ON documents(normalized_utr);
  `);

  const studentCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM students')
    .get();

  // Ensure all INITIAL_STUDENTS (including newly added departments) exist idempotently
  const defaultPassHash = hashPassword('demo1234');
  const seedIso = new Date().toISOString();
  const insertStudentIgnore = db.prepare(`
    INSERT OR IGNORE INTO students (
      usn, name, email, password_hash, department, semester, cgpa,
      total_fee_required, avatar_initials, phone, section, batch_year,
      proctor_name, guardian_phone, address, profile_json,
      marks_json, attendance_json, created_at, last_login_at, login_count, account_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const st of INITIAL_STUDENTS) {
    const fallback = createAcademicMetrics(st.department, 0);
    insertStudentIgnore.run(
      st.usn,
      st.name,
      st.email,
      defaultPassHash,
      st.department,
      st.semester,
      st.cgpa,
      st.totalFeeRequired,
      st.avatarInitials,
      st.phone || '+91 98000 00000',
      st.section || 'A',
      st.batchYear || '2022–2026',
      st.proctorName || 'Dr. Kavita Menon',
      st.guardianPhone || '',
      st.address || '',
      JSON.stringify({}),
      JSON.stringify(st.marks || fallback.marks),
      JSON.stringify(st.attendance || fallback.attendance),
      seedIso,
      null,
      0,
      'Campus Ledger'
    );
  }

  db.prepare(
    "UPDATE students SET account_source = 'Campus Ledger' WHERE account_source IS NULL"
  ).run();

  if (studentCountRow.count === 0) {
    const nowIso = new Date().toISOString();

    const insertStudent = db.prepare(`
      INSERT INTO students (
        usn, name, email, password_hash, department, semester, cgpa,
        total_fee_required, avatar_initials, phone, section, batch_year,
        proctor_name, guardian_phone, address, profile_json,
        marks_json, attendance_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const st of INITIAL_STUDENTS) {
      const fallback = createAcademicMetrics(st.department, 0);
      insertStudent.run(
        st.usn,
        st.name,
        st.email,
        defaultPassHash,
        st.department,
        st.semester,
        st.cgpa,
        st.totalFeeRequired,
        st.avatarInitials,
        st.phone || '+91 98000 00000',
        st.section || 'A',
        st.batchYear || '2022–2026',
        st.proctorName || 'Dr. Kavita Menon',
        st.guardianPhone || '',
        st.address || '',
        JSON.stringify({}),
        JSON.stringify(st.marks || fallback.marks),
        JSON.stringify(st.attendance || fallback.attendance),
        nowIso
      );
    }

    const insertTeacher = db.prepare(`
      INSERT INTO teachers (
        staff_id, name, email, password_hash, department, avatar_initials,
        phone, designation, cabin, qualification, profile_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertTeacher.run(
      DEMO_ACCOUNTS.teacher.identifier,
      DEMO_ACCOUNTS.teacher.name,
      DEMO_ACCOUNTS.teacher.email,
      defaultPassHash,
      DEMO_ACCOUNTS.teacher.department,
      DEMO_ACCOUNTS.teacher.avatarInitials,
      '+91 98451 10203',
      'Associate Professor & Clearance Officer',
      'CSE Block • Cabin 304',
      'Ph.D. Computer Science',
      JSON.stringify({}),
      nowIso
    );

    const insertDoc = db.prepare(`
      INSERT INTO documents (
        id, student_usn, student_name, category, sub_type, title, semester,
        amount, utr_number, payment_mode, issuer, submitted_at, status,
        rejection_note, verified_by, verified_at, stamp_hash, file_name,
        file_size, file_type, file_hash, normalized_utr, preview_data_url,
        banner_gradient, details_json, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    INITIAL_DOCUMENTS.forEach((doc, idx) => {
      const details = {};
      if (doc.feeBreakdown) details.feeBreakdown = doc.feeBreakdown;
      if (doc.certificateDetails) details.certificateDetails = doc.certificateDetails;
      if (doc.marksheetRows) details.marksheetRows = doc.marksheetRows;
      if (doc.sgpa) details.sgpa = doc.sgpa;
      if (doc.cgpa) details.cgpa = doc.cgpa;
      if (doc.memoBody) details.memoBody = doc.memoBody;

      const normUtr = normalizeTransactionRef(doc.utrNumber);
      const fileHash = computeReceiptHash({ previewDataUrl: doc.previewDataUrl });

      insertDoc.run(
        doc.id,
        doc.studentUsn,
        doc.studentName,
        doc.category,
        doc.subType || doc.category,
        doc.title,
        doc.semester,
        doc.amount ?? null,
        doc.utrNumber || null,
        doc.paymentMode || null,
        doc.issuer || null,
        doc.submittedAt,
        doc.status,
        doc.rejectionNote || '',
        doc.verifiedBy || null,
        doc.verifiedAt || null,
        doc.stampHash || null,
        doc.fileName || null,
        doc.fileSize || null,
        doc.fileType || null,
        fileHash,
        normUtr || null,
        doc.previewDataUrl || null,
        doc.bannerGradient || null,
        JSON.stringify(details),
        INITIAL_DOCUMENTS.length - idx
      );
    });

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'verified_today_count',
      '1'
    );
  }

  // Backfill normalized_utr & file_hash for any legacy rows in adapt.db
  const legacyDocs = db
    .prepare(
      'SELECT id, utr_number, preview_data_url, file_hash, normalized_utr FROM documents WHERE normalized_utr IS NULL OR (preview_data_url IS NOT NULL AND file_hash IS NULL)'
    )
    .all();
  if (legacyDocs.length > 0) {
    const patchStmt = db.prepare(
      'UPDATE documents SET normalized_utr = COALESCE(normalized_utr, ?), file_hash = COALESCE(file_hash, ?) WHERE id = ?'
    );
    for (const row of legacyDocs) {
      patchStmt.run(
        normalizeTransactionRef(row.utr_number) || null,
        computeReceiptHash({ previewDataUrl: row.preview_data_url }),
        row.id
      );
    }
  }

  // Seed default Deadlines & Escalation Rules per department (idempotent for newly added departments)
  const insertDeadline = db.prepare(`
    INSERT OR IGNORE INTO deadlines (
      id, department, doc_type, category, due_date, due_soon_days,
      escalation_rule, created_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updatedIso = new Date().toISOString();
  DEPARTMENTS.forEach((dept, idx) => {
    insertDeadline.run(
      `DL-${idx + 1}-EXAM`,
      dept,
      'Exam Fee Receipt',
      'Fee Bills',
      addDaysIso(2),
      3,
      'Block Exam Hall Ticket & Notify Student',
      'FAC-CS-104',
      updatedIso
    );
    insertDeadline.run(
      `DL-${idx + 1}-INTERN`,
      dept,
      'Internship Certificate',
      'Certificates',
      addDaysIso(-3),
      3,
      'Auto-Escalate to Proctor & HOD Defaulter List',
      'FAC-CS-104',
      updatedIso
    );
    insertDeadline.run(
      `DL-${idx + 1}-TUITION`,
      dept,
      'Semester Tuition Fee Receipt',
      'Fee Bills',
      addDaysIso(12),
      4,
      'Notify Student & Flag Proctor',
      'FAC-CS-104',
      updatedIso
    );
  });
}

export function mapStudentRow(row) {
  if (!row) return null;
  const extra = row.profile_json ? JSON.parse(row.profile_json) : {};
  return {
    ...extra,
    usn: row.usn,
    name: row.name,
    email: row.email,
    department: row.department,
    semester: row.semester,
    cgpa: row.cgpa,
    totalFeeRequired: row.total_fee_required,
    avatarInitials: row.avatar_initials,
    phone: row.phone || '',
    section: row.section || '',
    batchYear: row.batch_year || '',
    proctorName: row.proctor_name || '',
    guardianPhone: row.guardian_phone || '',
    address: row.address || '',
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
    loginCount: Number(row.login_count) || 0,
    accountSource: row.account_source || 'Campus Ledger',
    marks: JSON.parse(row.marks_json),
    attendance: JSON.parse(row.attendance_json),
  };
}

export function mapTeacherRow(row) {
  if (!row) return null;
  const extra = row.profile_json ? JSON.parse(row.profile_json) : {};
  return {
    ...extra,
    role: 'teacher',
    identifier: row.staff_id,
    name: row.name,
    email: row.email,
    department: row.department,
    avatarInitials: row.avatar_initials,
    phone: row.phone || '',
    designation: row.designation || '',
    cabin: row.cabin || '',
    qualification: row.qualification || '',
    createdAt: row.created_at,
  };
}

export function mapDocumentRow(row) {
  if (!row) return null;
  const details = row.details_json ? JSON.parse(row.details_json) : {};
  return {
    id: row.id,
    studentUsn: row.student_usn,
    studentName: row.student_name,
    category: row.category,
    subType: row.sub_type,
    title: row.title,
    semester: row.semester,
    amount: row.amount,
    utrNumber: row.utr_number,
    paymentMode: row.payment_mode,
    issuer: row.issuer,
    submittedAt: row.submitted_at,
    status: row.status,
    rejectionNote: row.rejection_note || '',
    verifiedBy: row.verified_by,
    verifiedAt: row.verified_at,
    stampHash: row.stamp_hash,
    fileName: row.file_name,
    fileSize: row.file_size,
    fileType: row.file_type,
    fileHash: row.file_hash || null,
    normalizedUtr: row.normalized_utr || '',
    previewDataUrl: row.preview_data_url,
    bannerGradient: row.banner_gradient,
    ...details,
  };
}

export function mapDeadlineRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    department: row.department,
    docType: row.doc_type,
    category: row.category,
    dueDate: row.due_date,
    dueSoonDays: Number(row.due_soon_days) || 3,
    escalationRule: row.escalation_rule || 'Notify Student & Flag Proctor',
    createdBy: row.created_by || '',
    updatedAt: row.updated_at,
  };
}

export default db;
