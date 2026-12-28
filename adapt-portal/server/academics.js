// Student import (CSV / Excel / manual), IA marks and attendance (adapt.db + proctor.db)
import db, { hashPassword, mapStudentRow } from './db.js';
import proctorDb, {
  findProctorStudent,
  mapProctorStudentRow,
} from './proctorDb.js';
import {
  DEPARTMENTS,
  SEMESTER_FEE_SCHEDULE,
  createAcademicMetrics,
} from '../src/data/mockRecords.js';

db.exec(`CREATE TABLE IF NOT EXISTS ia_marks (
  usn TEXT NOT NULL, semester TEXT NOT NULL, code TEXT NOT NULL, ia TEXT NOT NULL,
  course_name TEXT NOT NULL, max_marks REAL NOT NULL, obtained REAL NOT NULL,
  entered_by TEXT NOT NULL,
  PRIMARY KEY (usn, semester, code, ia)
)`);

const text = (v) => String(v ?? '').trim();

function addStudents(body, broadcastRealtime) {
  const { students, department, password, proctorName, proctorDb: useProctorDbFlag } = body;
  if (!Array.isArray(students) || !students.length) {
    return [400, { error: 'No students to add.' }];
  }
  if (students.length > 500) {
    return [400, { error: 'Import at most 500 students at a time.' }];
  }
  if (text(password).length < 4) {
    return [400, { error: 'Temporary password needs at least 4 characters.' }];
  }

  const dept = DEPARTMENTS.includes(department) ? department : DEPARTMENTS[0];
  const defaultProctor = text(proctorName);
  const useProctorDb = Boolean(useProctorDbFlag || defaultProctor);

  const targetDb = useProctorDb ? proctorDb : db;
  const studentTable = useProctorDb ? 'proctor_students' : 'students';
  const rowMapper = useProctorDb ? mapProctorStudentRow : mapStudentRow;

  const added = [];
  const skipped = [];
  const existsMain = db.prepare('SELECT 1 FROM students WHERE usn = ?');
  const existsProctor = proctorDb.prepare('SELECT 1 FROM proctor_students WHERE usn = ?');

  const insertMain = db.prepare(`INSERT INTO students (
    usn, name, email, password_hash, department, semester, cgpa, total_fee_required,
    avatar_initials, phone, section, batch_year, proctor_name, guardian_phone, address,
    profile_json, marks_json, attendance_json, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '{}', ?, '[]', ?)`);

  const insertProctor = proctorDb.prepare(`INSERT INTO proctor_students (
    usn, name, email, password_hash, department, semester, cgpa, total_fee_required,
    avatar_initials, phone, section, batch_year, proctor_name, guardian_phone, address,
    profile_json, marks_json, attendance_json, created_at, account_source
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '{}', ?, '[]', ?, ?)`);

  students.forEach((s, i) => {
    const usn = text(s?.usn).toUpperCase();
    const name = text(s?.name);
    const semNo = text(s?.semester).match(/^(?:sem(?:ester)?\s*)?([1-8])$/i)?.[1];
    const cgpa = text(s?.cgpa) || '0.00';
    const assignedProctor = text(s?.proctorName) || defaultProctor;
    const problem = !/^[A-Z0-9-]{3,20}$/.test(usn)
      ? 'invalid USN'
      : !name
      ? 'name is missing'
      : !semNo
      ? 'semester must be 1 to 8'
      : !(Number(cgpa) >= 0 && Number(cgpa) <= 10)
      ? 'CGPA must be 0 to 10'
      : existsMain.get(usn) || existsProctor.get(usn)
      ? 'already registered'
      : '';
    if (problem) {
      skipped.push({ row: i + 1, usn, reason: problem });
      return;
    }

    const semester = `Sem ${semNo}`;
    const marks = createAcademicMetrics(dept, 0).marks.map((m) => ({
      ...m,
      internal: 0,
      external: 0,
      total: 0,
      grade: '—',
    }));
    const initials = name
      .split(/\s+/)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const nowIso = new Date().toISOString();

    if (useProctorDb) {
      insertProctor.run(
        usn,
        name,
        text(s.email),
        hashPassword(text(password)),
        dept,
        semester,
        cgpa,
        SEMESTER_FEE_SCHEDULE[semester] || 118500,
        initials,
        text(s.phone),
        text(s.section),
        '2024–2028',
        assignedProctor || 'Assigned Proctor',
        JSON.stringify(marks),
        nowIso,
        'Proctor Excel Import'
      );
    } else {
      insertMain.run(
        usn,
        name,
        text(s.email),
        hashPassword(text(password)),
        dept,
        semester,
        cgpa,
        SEMESTER_FEE_SCHEDULE[semester] || 118500,
        initials,
        text(s.phone),
        text(s.section),
        '2024–2028',
        assignedProctor,
        JSON.stringify(marks),
        nowIso
      );
    }

    const created = rowMapper(
      targetDb.prepare(`SELECT * FROM ${studentTable} WHERE usn = ?`).get(usn)
    );
    added.push(created);
  });

  if (added.length > 0 && broadcastRealtime) {
    broadcastRealtime('students_added', {
      students: added,
      proctorName: defaultProctor,
      proctorDb: useProctorDb,
    });
  }

  return [200, { added, skipped }];
}

function resolveStudentStore(usn) {
  const proctorStudent = findProctorStudent(usn);
  if (proctorStudent) {
    return {
      storeDb: proctorDb,
      studentTable: 'proctor_students',
      iaTable: 'proctor_ia_marks',
      mapper: mapProctorStudentRow,
      proctorDb: true,
      row: proctorStudent,
    };
  }
  const mainStudent = db.prepare('SELECT * FROM students WHERE usn = ?').get(usn);
  if (mainStudent) {
    return {
      storeDb: db,
      studentTable: 'students',
      iaTable: 'ia_marks',
      mapper: mapStudentRow,
      proctorDb: false,
      row: mainStudent,
    };
  }
  return null;
}

const listIa = (usn) => {
  const store = resolveStudentStore(usn);
  const targetDb = store ? store.storeDb : db;
  const iaTable = store ? store.iaTable : 'ia_marks';
  return targetDb
    .prepare(
      `SELECT semester, code, ia, course_name AS courseName, max_marks AS maxMarks,
       obtained, entered_by AS enteredBy FROM ${iaTable} WHERE usn = ? ORDER BY semester, code, ia`
    )
    .all(usn);
};

function saveIa(usn, body) {
  const store = resolveStudentStore(usn);
  if (!store) return [404, { error: 'Student not found' }];

  const code = text(body.code).toUpperCase();
  const courseName = text(body.courseName);
  const { semester, ia } = body;
  const maxMarks = Number(body.maxMarks);
  const obtained = Number(body.obtained);
  const role = body.role === 'teacher' ? 'teacher' : 'student';
  if (
    !code ||
    !courseName ||
    !/^Sem [1-8]$/.test(semester) ||
    !['IA1', 'IA2', 'IA3'].includes(ia)
  ) {
    return [400, { error: 'Fill in semester, IA, subject code and course name.' }];
  }
  if (
    text(body.obtained) === '' ||
    !(maxMarks > 0 && maxMarks <= 100 && obtained >= 0 && obtained <= maxMarks)
  ) {
    return [400, { error: 'Max marks must be 1 to 100, and obtained marks 0 to max.' }];
  }
  const old = store.storeDb
    .prepare(
      `SELECT entered_by FROM ${store.iaTable} WHERE usn = ? AND semester = ? AND code = ? AND ia = ?`
    )
    .get(usn, semester, code, ia);
  if (old?.entered_by === 'teacher' && role !== 'teacher') {
    return [403, { error: 'Faculty has already entered this mark.' }];
  }
  store.storeDb
    .prepare(`INSERT OR REPLACE INTO ${store.iaTable} VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(usn, semester, code, ia, courseName, maxMarks, obtained, role);
  return [200, { entries: listIa(usn) }];
}

function saveAttendance(usn, body, broadcastRealtime) {
  const store = resolveStudentStore(usn);
  if (!store) return [404, { error: 'Student not found' }];
  if (!Array.isArray(body.attendance) || body.attendance.length > 20) {
    return [400, { error: 'Send up to 20 subjects.' }];
  }
  const seen = new Set();
  const list = [];
  for (const row of body.attendance) {
    const code = text(row?.code).toUpperCase();
    const subject = text(row?.subject);
    const attended = Number(row?.attended);
    const totalClasses = Number(row?.totalClasses);
    if (!code || !subject || seen.has(code)) {
      return [400, { error: 'Each subject needs a unique code and a course name.' }];
    }
    if (
      text(row.attended) === '' ||
      !Number.isInteger(attended) ||
      !Number.isInteger(totalClasses) ||
      totalClasses < 1 ||
      totalClasses > 500 ||
      attended < 0 ||
      attended > totalClasses
    ) {
      return [
        400,
        { error: `${code}: classes held must be 1 to 500, and attended 0 to classes held.` },
      ];
    }
    seen.add(code);
    list.push({
      code,
      subject,
      attended,
      totalClasses,
      percentage: Math.round((attended / totalClasses) * 100),
    });
  }
  store.storeDb
    .prepare(`UPDATE ${store.studentTable} SET attendance_json = ? WHERE usn = ?`)
    .run(JSON.stringify(list), usn);
  const updatedStudent = store.mapper(
    store.storeDb
      .prepare(`SELECT * FROM ${store.studentTable} WHERE usn = ?`)
      .get(usn)
  );
  if (broadcastRealtime) {
    broadcastRealtime('student_updated', {
      student: updatedStudent,
      proctorName: updatedStudent.proctorName || '',
      proctorDb: store.proctorDb,
    });
  }
  return [200, { student: updatedStudent }];
}

// Returns [status, payload], or null if the request is not for this module
export async function handleAcademics(
  req,
  pathname,
  readBody,
  broadcastRealtime = null
) {
  if (req.method === 'POST' && pathname === '/api/students/bulk') {
    return addStudents(await readBody(req), broadcastRealtime);
  }
  const attendance = pathname.match(/^\/api\/students\/([^/]+)\/attendance$/);
  if (req.method === 'PUT' && attendance) {
    return saveAttendance(
      decodeURIComponent(attendance[1]),
      await readBody(req),
      broadcastRealtime
    );
  }
  const match = pathname.match(/^\/api\/students\/([^/]+)\/ia$/);
  if (!match) return null;
  const usn = decodeURIComponent(match[1]);
  if (req.method === 'GET') return [200, { entries: listIa(usn) }];
  if (req.method === 'PUT') return saveIa(usn, await readBody(req));
  return null;
}
