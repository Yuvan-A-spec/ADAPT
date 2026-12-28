import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  SEMESTER_FEE_SCHEDULE,
  createAcademicMetrics,
} from '../src/data/mockRecords.js';
import {
  computeReceiptHash,
  hashPassword,
  normalizeTransactionRef,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROCTOR_DB_PATH =
  process.env.ADAPT_PROCTOR_DB_PATH || path.join(__dirname, 'proctor.db');

fs.mkdirSync(path.dirname(PROCTOR_DB_PATH), { recursive: true });

const proctorDb = new DatabaseSync(PROCTOR_DB_PATH);
proctorDb.exec('PRAGMA journal_mode = WAL;');
proctorDb.exec('PRAGMA foreign_keys = ON;');

export const SONALI_PROCTOR_TEACHER = {
  staffId: 'FAC-CS-201',
  name: 'Sonali Mishra',
  email: 'sonali.mishra@adapt.edu.in',
  department: 'Computer Science & Engg.',
  avatarInitials: 'SM',
  designation: 'Faculty Proctor (CSE Sec A & B)',
  cabin: 'CS-Block 308',
  qualification: 'M.Tech, Ph.D.',
};

const SONALI_STUDENTS_CSV = `usn,name,email,semester,section,phone,cgpa
1ZZ24CS001,Rahul Reddy,rahul.reddy1@example.com,5,A,9000000001,6.34
1ZZ24CS002,Harini Rao,harini.rao2@example.com,5,A,9000000002,8.54
1ZZ24CS003,Shreya Iyer,shreya.iyer3@example.com,5,A,9000000003,8.88
1ZZ24CS004,Arjun Bhat,arjun.bhat4@example.com,5,A,9000000004,8.21
1ZZ24CS005,Bhavana Rao,bhavana.rao5@example.com,5,A,9000000005,9.26
1ZZ24CS006,Deepak Acharya,deepak.acharya6@example.com,5,A,9000000006,7.30
1ZZ24CS007,Sahana Kulkarni,sahana.kulkarni7@example.com,5,A,9000000007,8.63
1ZZ24CS008,Arjun Reddy,arjun.reddy8@example.com,5,A,9000000008,8.28
1ZZ24CS009,Lakshmi Reddy,lakshmi.reddy9@example.com,5,A,9000000009,8.23
1ZZ24CS010,Ananya Kulkarni,ananya.kulkarni10@example.com,5,A,9000000010,7.80
1ZZ24CS011,Chirag Nair,chirag.nair11@example.com,5,A,9000000011,9.14
1ZZ24CS012,Suhas Shetty,suhas.shetty12@example.com,5,A,9000000012,9.51
1ZZ24CS013,Sneha Shetty,sneha.shetty13@example.com,5,A,9000000013,7.86
1ZZ24CS014,Bhavana Murthy,bhavana.murthy14@example.com,5,A,9000000014,8.52
1ZZ24CS015,Meghana Kulkarni,meghana.kulkarni15@example.com,5,A,9000000015,6.41
1ZZ24CS016,Chirag Shetty,chirag.shetty16@example.com,5,A,9000000016,8.66
1ZZ24CS017,Suhas Gowda,suhas.gowda17@example.com,5,A,9000000017,8.46
1ZZ24CS018,Arjun Shetty,arjun.shetty18@example.com,5,A,9000000018,9.68
1ZZ24CS019,Divya Patil,divya.patil19@example.com,5,A,9000000019,9.08
1ZZ24CS020,Manish Iyer,manish.iyer20@example.com,5,A,9000000020,7.20
1ZZ24CS021,Arjun Prasad,arjun.prasad21@example.com,5,A,9000000021,7.55
1ZZ24CS022,Shreya Kulkarni,shreya.kulkarni22@example.com,5,A,9000000022,8.54
1ZZ24CS023,Arjun Gowda,arjun.gowda23@example.com,5,A,9000000023,6.28
1ZZ24CS024,Manish Gowda,manish.gowda24@example.com,5,A,9000000024,7.82
1ZZ24CS025,Ananya Prasad,ananya.prasad25@example.com,5,A,9000000025,6.79
1ZZ24CS026,Ganesh Nair,ganesh.nair26@example.com,5,A,9000000026,6.61
1ZZ24CS027,Pooja Nair,pooja.nair27@example.com,5,A,9000000027,6.41
1ZZ24CS028,Sneha Sharma,sneha.sharma28@example.com,5,A,9000000028,8.89
1ZZ24CS029,Harini Hegde,harini.hegde29@example.com,5,A,9000000029,6.65
1ZZ24CS030,Divya Nair,divya.nair30@example.com,5,A,9000000030,7.07
1ZZ24CS031,Prajwal Reddy,prajwal.reddy31@example.com,5,B,9000000031,7.57
1ZZ24CS032,Kavya Naik,kavya.naik32@example.com,5,B,9000000032,9.25
1ZZ24CS033,Deepak Naik,deepak.naik33@example.com,5,B,9000000033,6.48
1ZZ24CS034,Kiran Acharya,kiran.acharya34@example.com,5,B,9000000034,7.77
1ZZ24CS035,Sahana Sharma,sahana.sharma35@example.com,5,B,9000000035,8.12
1ZZ24CS036,Deepak Hegde,deepak.hegde36@example.com,5,B,9000000036,9.29
1ZZ24CS037,Bhavana Acharya,bhavana.acharya37@example.com,5,B,9000000037,9.07
1ZZ24CS038,Arjun Sharma,arjun.sharma38@example.com,5,B,9000000038,9.22
1ZZ24CS039,Lakshmi Gowda,lakshmi.gowda39@example.com,5,B,9000000039,7.17
1ZZ24CS040,Yashas Shetty,yashas.shetty40@example.com,5,B,9000000040,7.65
1ZZ24CS041,Suhas Kamath,suhas.kamath41@example.com,5,B,9000000041,7.46
1ZZ24CS042,Rahul Bhat,rahul.bhat42@example.com,5,B,9000000042,9.29
1ZZ24CS043,Varsha Shetty,varsha.shetty43@example.com,5,B,9000000043,9.55
1ZZ24CS044,Varsha Acharya,varsha.acharya44@example.com,5,B,9000000044,6.73
1ZZ24CS045,Sahana Gowda,sahana.gowda45@example.com,5,B,9000000045,6.82
1ZZ24CS046,Prajwal Gowda,prajwal.gowda46@example.com,5,B,9000000046,7.01
1ZZ24CS047,Meghana Patil,meghana.patil47@example.com,5,B,9000000047,7.02
1ZZ24CS048,Kavya Nair,kavya.nair48@example.com,5,B,9000000048,7.90
1ZZ24CS049,Meghana Naik,meghana.naik49@example.com,5,B,9000000049,8.26
1ZZ24CS050,Chirag Hegde,chirag.hegde50@example.com,5,B,9000000050,7.12
1ZZ24CS051,Prajwal Hegde,prajwal.hegde51@example.com,5,B,9000000051,6.21
1ZZ24CS052,Yashas Rao,yashas.rao52@example.com,5,B,9000000052,7.67
1ZZ24CS053,Ramya Prasad,ramya.prasad53@example.com,5,B,9000000053,7.49
1ZZ24CS054,Tejas Reddy,tejas.reddy54@example.com,5,B,9000000054,8.18
1ZZ24CS055,Pooja Kulkarni,pooja.kulkarni55@example.com,5,B,9000000055,9.54
1ZZ24CS056,Ishaan Nair,ishaan.nair56@example.com,5,B,9000000056,8.62
1ZZ24CS057,Ramya Patil,ramya.patil57@example.com,5,B,9000000057,8.00
1ZZ24CS058,Harini Reddy,harini.reddy58@example.com,5,B,9000000058,8.36
1ZZ24CS059,Yashas Iyer,yashas.iyer59@example.com,5,B,9000000059,8.57
1ZZ24CS060,Sneha Prasad,sneha.prasad60@example.com,5,B,9000000060,6.39`;

export function normalizeNameKey(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function initProctorDatabase() {
  proctorDb.exec(`
    CREATE TABLE IF NOT EXISTS proctor_teachers (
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

    CREATE TABLE IF NOT EXISTS proctor_students (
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
      proctor_name TEXT NOT NULL,
      guardian_phone TEXT,
      address TEXT,
      profile_json TEXT,
      marks_json TEXT NOT NULL,
      attendance_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_login_at TEXT,
      login_count INTEGER DEFAULT 0,
      account_source TEXT
    );

    CREATE TABLE IF NOT EXISTS proctor_documents (
      id TEXT PRIMARY KEY,
      student_usn TEXT NOT NULL,
      student_name TEXT NOT NULL,
      assigned_proctor TEXT NOT NULL,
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

    CREATE TABLE IF NOT EXISTS proctor_ia_marks (
      usn TEXT NOT NULL,
      semester TEXT NOT NULL,
      code TEXT NOT NULL,
      ia TEXT NOT NULL,
      course_name TEXT NOT NULL,
      max_marks REAL NOT NULL,
      obtained REAL NOT NULL,
      entered_by TEXT NOT NULL,
      PRIMARY KEY (usn, semester, code, ia)
    );

    CREATE TABLE IF NOT EXISTS proctor_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_proctor_students_proctor ON proctor_students(proctor_name);
    CREATE INDEX IF NOT EXISTS idx_proctor_docs_proctor ON proctor_documents(assigned_proctor);
    CREATE INDEX IF NOT EXISTS idx_proctor_docs_hash ON proctor_documents(file_hash);
    CREATE INDEX IF NOT EXISTS idx_proctor_docs_utr ON proctor_documents(normalized_utr);
  `);

  const defaultPassHash = hashPassword('demo1234');
  const nowIso = new Date().toISOString();

  proctorDb
    .prepare(
      `INSERT OR IGNORE INTO proctor_teachers (
        staff_id, name, email, password_hash, department, avatar_initials,
        phone, designation, cabin, qualification, profile_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      SONALI_PROCTOR_TEACHER.staffId,
      SONALI_PROCTOR_TEACHER.name,
      SONALI_PROCTOR_TEACHER.email,
      defaultPassHash,
      SONALI_PROCTOR_TEACHER.department,
      SONALI_PROCTOR_TEACHER.avatarInitials,
      '+91 98450 20100',
      SONALI_PROCTOR_TEACHER.designation,
      SONALI_PROCTOR_TEACHER.cabin,
      SONALI_PROCTOR_TEACHER.qualification,
      JSON.stringify({ proctorScoped: true }),
      nowIso
    );

  const insertStudent = proctorDb.prepare(`
    INSERT OR IGNORE INTO proctor_students (
      usn, name, email, password_hash, department, semester, cgpa,
      total_fee_required, avatar_initials, phone, section, batch_year,
      proctor_name, guardian_phone, address, profile_json,
      marks_json, attendance_json, created_at, last_login_at, login_count, account_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const lines = SONALI_STUDENTS_CSV.trim().split('\n').slice(1);
  lines.forEach((line, idx) => {
    const [usn, name, email, semNo, section, phone, cgpa] = line
      .split(',')
      .map((v) => v.trim());
    const semester = `Sem ${semNo}`;
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const metrics = createAcademicMetrics('Computer Science & Engg.', idx);
    insertStudent.run(
      usn,
      name,
      email,
      defaultPassHash,
      'Computer Science & Engg.',
      semester,
      cgpa,
      SEMESTER_FEE_SCHEDULE[semester] || 118500,
      initials,
      phone,
      section,
      '2024–2028',
      SONALI_PROCTOR_TEACHER.name,
      '',
      '',
      JSON.stringify({}),
      JSON.stringify(metrics.marks),
      JSON.stringify(metrics.attendance),
      nowIso,
      null,
      0,
      'Proctor Excel Import'
    );
  });

  proctorDb
    .prepare(
      "INSERT OR IGNORE INTO proctor_meta (key, value) VALUES ('verified_today_count', '0')"
    )
    .run();
}

export function mapProctorStudentRow(row) {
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
    proctorName: row.proctor_name || SONALI_PROCTOR_TEACHER.name,
    guardianPhone: row.guardian_phone || '',
    address: row.address || '',
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
    loginCount: Number(row.login_count) || 0,
    accountSource: row.account_source || 'Proctor Excel Import',
    proctorDb: true,
    marks: JSON.parse(row.marks_json),
    attendance: JSON.parse(row.attendance_json),
  };
}

export function mapProctorTeacherRow(row) {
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
    proctorScoped: true,
    assignedProctorName: row.name,
    proctorDb: true,
    createdAt: row.created_at,
  };
}

export function mapProctorDocumentRow(row) {
  if (!row) return null;
  const details = row.details_json ? JSON.parse(row.details_json) : {};
  return {
    id: row.id,
    studentUsn: row.student_usn,
    studentName: row.student_name,
    assignedProctor: row.assigned_proctor,
    proctorName: row.assigned_proctor,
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
    proctorDb: true,
    ...details,
  };
}

export function findProctorTeacher(identifierOrName = '') {
  const clean = normalizeNameKey(identifierOrName);
  if (!clean) return null;
  const rows = proctorDb.prepare('SELECT * FROM proctor_teachers').all();
  return (
    rows.find(
      (r) =>
        r.staff_id.toUpperCase() === identifierOrName.trim().toUpperCase() ||
        normalizeNameKey(r.name) === clean
    ) || null
  );
}

export function findProctorStudent(usn = '') {
  const clean = String(usn || '').trim().toUpperCase();
  if (!clean) return null;
  return (
    proctorDb.prepare('SELECT * FROM proctor_students WHERE usn = ?').get(clean) ||
    null
  );
}

export function getProctorStudents(proctorName) {
  const target = normalizeNameKey(proctorName);
  return proctorDb
    .prepare('SELECT * FROM proctor_students ORDER BY usn ASC')
    .all()
    .filter((row) => normalizeNameKey(row.proctor_name) === target)
    .map(mapProctorStudentRow);
}

export function getProctorDocuments(proctorName) {
  const target = normalizeNameKey(proctorName);
  return proctorDb
    .prepare('SELECT * FROM proctor_documents ORDER BY sort_order DESC')
    .all()
    .filter((row) => normalizeNameKey(row.assigned_proctor) === target)
    .map(mapProctorDocumentRow);
}

export function getProctorDocumentsByStudent(usn) {
  const clean = String(usn || '').trim().toUpperCase();
  return proctorDb
    .prepare(
      'SELECT * FROM proctor_documents WHERE UPPER(student_usn) = ? ORDER BY sort_order DESC'
    )
    .all(clean)
    .map(mapProctorDocumentRow);
}

export function findProctorDuplicateReceiptOrUtr({
  fileHash = null,
  normalizedUtr = '',
  studentUsn = '',
  excludeDocId = null,
} = {}) {
  const targetUsn = String(studentUsn || '').trim().toUpperCase();
  const rows = proctorDb
    .prepare(
      'SELECT id, student_usn, student_name, title, category, status, utr_number, file_hash, normalized_utr FROM proctor_documents'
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

export function getProctorVerifiedTodayCount() {
  const row = proctorDb
    .prepare("SELECT value FROM proctor_meta WHERE key = 'verified_today_count'")
    .get();
  return row ? Number(row.value) || 0 : 0;
}

export { computeReceiptHash, hashPassword, normalizeTransactionRef };
export default proctorDb;
