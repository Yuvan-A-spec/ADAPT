import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  DEMO_ACCOUNTS,
  DEPARTMENTS,
  INITIAL_DOCUMENTS,
  INITIAL_STUDENTS,
  SEMESTER_FEE_SCHEDULE,
  createAcademicMetrics,
  generateStampHash,
} from '../src/data/mockRecords.js';
import { parseOcrDocumentFields } from '../src/utils/adaptAI.js';
import {
  SONALI_PROCTOR_TEACHER,
  normalizeNameKey,
  parseSonaliStudentsCsv,
} from '../server/proctorSeedData.js';

const STATE_FILE = '/tmp/adapt_vercel_state.json';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function normalizeTransactionRef(value = '') {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function computeReceiptHash(previewDataUrl = '') {
  if (typeof previewDataUrl !== 'string' || !previewDataUrl.startsWith('data:')) {
    return null;
  }
  const idx = previewDataUrl.indexOf(',');
  const b64 = idx > 0 ? previewDataUrl.slice(idx + 1) : '';
  if (!b64) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length > 0 ? crypto.createHash('sha256').update(buf).digest('hex') : null;
}

function addDaysIso(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatNow() {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date());
}

function createInitialState() {
  const defaultPassHash = hashPassword('demo1234');
  const nowIso = new Date().toISOString();

  const students = INITIAL_STUDENTS.map((st) => {
    const fallback = createAcademicMetrics(st.department, 0);
    return {
      usn: st.usn,
      name: st.name,
      email: st.email,
      passwordHash: defaultPassHash,
      department: st.department,
      semester: st.semester,
      cgpa: st.cgpa,
      totalFeeRequired: st.totalFeeRequired,
      avatarInitials: st.avatarInitials,
      phone: st.phone || '+91 98000 00000',
      section: st.section || 'A',
      batchYear: st.batchYear || '2022–2026',
      proctorName: st.proctorName || 'Dr. Kavita Menon',
      guardianPhone: st.guardianPhone || '',
      address: st.address || '',
      createdAt: nowIso,
      lastLoginAt: null,
      loginCount: 0,
      accountSource: 'Campus Ledger',
      marks: st.marks || fallback.marks,
      attendance: st.attendance || fallback.attendance,
    };
  });

  const teachers = [
    {
      role: 'teacher',
      identifier: DEMO_ACCOUNTS.teacher.identifier,
      name: DEMO_ACCOUNTS.teacher.name,
      email: DEMO_ACCOUNTS.teacher.email,
      passwordHash: defaultPassHash,
      department: DEMO_ACCOUNTS.teacher.department,
      avatarInitials: DEMO_ACCOUNTS.teacher.avatarInitials,
      phone: '+91 98450 11223',
      designation: 'Professor & Clearance Officer',
      cabin: 'CS-Block 204',
      qualification: 'Ph.D. Computer Science',
      createdAt: nowIso,
    },
  ];

  const documents = INITIAL_DOCUMENTS.map((doc) => ({
    ...doc,
    normalizedUtr: normalizeTransactionRef(doc.utrNumber),
    fileHash: computeReceiptHash(doc.previewDataUrl),
  }));

  const deadlines = [];
  DEPARTMENTS.forEach((dept, idx) => {
    deadlines.push(
      {
        id: `DL-${idx + 1}-EXAM`,
        department: dept,
        docType: 'Exam Fee Receipt',
        category: 'Fee Bills',
        dueDate: addDaysIso(2),
        dueSoonDays: 3,
        escalationRule: 'Block Exam Hall Ticket & Notify Student',
        createdBy: 'FAC-CS-104',
        updatedAt: nowIso,
      },
      {
        id: `DL-${idx + 1}-INTERN`,
        department: dept,
        docType: 'Internship Certificate',
        category: 'Certificates',
        dueDate: addDaysIso(-3),
        dueSoonDays: 3,
        escalationRule: 'Auto-Escalate to Proctor & HOD Defaulter List',
        createdBy: 'FAC-CS-104',
        updatedAt: nowIso,
      },
      {
        id: `DL-${idx + 1}-TUITION`,
        department: dept,
        docType: 'Semester Tuition Fee Receipt',
        category: 'Fee Bills',
        dueDate: addDaysIso(12),
        dueSoonDays: 4,
        escalationRule: 'Notify Student & Flag Proctor',
        createdBy: 'FAC-CS-104',
        updatedAt: nowIso,
      }
    );
  });

  const proctorTeachers = [
    {
      role: 'teacher',
      identifier: SONALI_PROCTOR_TEACHER.staffId,
      name: SONALI_PROCTOR_TEACHER.name,
      email: SONALI_PROCTOR_TEACHER.email,
      passwordHash: defaultPassHash,
      department: SONALI_PROCTOR_TEACHER.department,
      avatarInitials: SONALI_PROCTOR_TEACHER.avatarInitials,
      phone: '+91 98450 20100',
      designation: SONALI_PROCTOR_TEACHER.designation,
      cabin: SONALI_PROCTOR_TEACHER.cabin,
      qualification: SONALI_PROCTOR_TEACHER.qualification,
      proctorScoped: true,
      assignedProctorName: SONALI_PROCTOR_TEACHER.name,
      proctorDb: true,
      createdAt: nowIso,
    },
  ];

  const proctorStudents = parseSonaliStudentsCsv().map(
    ({ usn, name, email, semNo, section, phone, cgpa }, idx) => {
      const semester = `Sem ${semNo}`;
      const initials = name
        .split(/\s+/)
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      const metrics = createAcademicMetrics('Computer Science & Engg.', idx);
      return {
        usn,
        name,
        email,
        passwordHash: defaultPassHash,
        department: 'Computer Science & Engg.',
        semester,
        cgpa,
        totalFeeRequired: SEMESTER_FEE_SCHEDULE[semester] || 118500,
        avatarInitials: initials,
        phone,
        section,
        batchYear: '2024–2028',
        proctorName: SONALI_PROCTOR_TEACHER.name,
        guardianPhone: '',
        address: '',
        createdAt: nowIso,
        lastLoginAt: null,
        loginCount: 0,
        accountSource: 'Proctor Excel Import',
        proctorDb: true,
        marks: metrics.marks,
        attendance: metrics.attendance,
      };
    }
  );

  return {
    students,
    teachers,
    documents,
    deadlines,
    iaMarks: [],
    verifiedTodayCount: 14,
    proctorTeachers,
    proctorStudents,
    proctorDocuments: [],
    proctorIaMarks: [],
    proctorVerifiedTodayCount: 0,
  };
}

let cachedState = null;

function getState() {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STATE_FILE)) {
      cachedState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return cachedState;
    }
  } catch {
    // rebuild initial seed state if cache unreadable
  }
  cachedState = createInitialState();
  saveState();
  return cachedState;
}

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(cachedState));
  } catch {
    // /tmp write best-effort on serverless
  }
}

function stripSecret(record) {
  if (!record) return null;
  const copy = { ...record };
  delete copy.passwordHash;
  return copy;
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return req.body ? JSON.parse(req.body) : {};
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(payload));
}

function findDuplicateInList(list, { fileHash, normalizedUtr, studentUsn, excludeDocId }) {
  const targetUsn = String(studentUsn || '').trim().toUpperCase();
  let crossUsnMatch = null;
  let sameUsnMatch = null;
  for (const row of list) {
    if (excludeDocId && row.id === excludeDocId) continue;
    const rowHash = row.fileHash || '';
    const rowUtr = row.normalizedUtr || normalizeTransactionRef(row.utrNumber);
    const hashMatches = Boolean(fileHash && rowHash && fileHash === rowHash);
    const utrMatches = Boolean(
      normalizedUtr && normalizedUtr.length >= 6 && rowUtr && normalizedUtr === rowUtr
    );
    if (!hashMatches && !utrMatches) continue;
    const reason =
      hashMatches && utrMatches
        ? 'Both uploaded receipt image (SHA-256) and transaction UTR match'
        : hashMatches
        ? 'Identical receipt/document image (SHA-256 file hash match)'
        : `Duplicate normalized transaction/credential ID (${row.utrNumber || normalizedUtr})`;
    const matchObj = {
      reason,
      hashMatches,
      utrMatches,
      matchedDoc: {
        id: row.id,
        studentUsn: row.studentUsn,
        studentName: row.studentName,
        title: row.title,
        category: row.category,
        status: row.status,
        utrNumber: row.utrNumber,
      },
    };
    if (row.studentUsn && targetUsn && row.studentUsn.toUpperCase() !== targetUsn) {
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

function findProctorTeacherInState(state, identifierOrName) {
  const clean = normalizeNameKey(identifierOrName);
  if (!clean) return null;
  return (
    state.proctorTeachers.find(
      (t) =>
        t.identifier.toUpperCase() === identifierOrName.trim().toUpperCase() ||
        normalizeNameKey(t.name) === clean
    ) || null
  );
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.end();
    return;
  }

  const host = req.headers.host || 'adapt.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const url = new URL(req.url, `${proto}://${host}`);
  const pathParam = url.searchParams.get('__path');
  const pathname = pathParam
    ? `/api/${pathParam.replace(/^\/+/, '')}`
    : url.pathname;
  const origin = `${proto}://${host}`;
  const state = getState();

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        engine: 'Serverless + Cloud Firestore Ready',
        students: state.students.length,
        documents: state.documents.length,
        proctorStudents: state.proctorStudents.length,
        proctorDocuments: state.proctorDocuments.length,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/network-info') {
      sendJson(res, 200, {
        localUrl: origin,
        networkUrls: [origin],
        primaryNetworkUrl: origin,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.end(`event: connected\ndata: ${JSON.stringify({ ok: true, serverless: true })}\n\n`);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/ai/status') {
      sendJson(res, 200, { ollamaRunning: false, models: [], defaultModel: '' });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ai/ollama') {
      const body = await parseBody(req);
      const q = String(body.query || '').trim().toLowerCase();
      if (/(department|fee|ocr|password|deadline|link|portal|what is adapt)/i.test(q)) {
        sendJson(res, 200, {
          available: true,
          fast: true,
          engine: 'ADAPT AI',
          text: `ADAPT is live at ${origin} tracking ${state.students.length + state.proctorStudents.length} students across ${DEPARTMENTS.length} departments.`,
          bullets: [
            'OCR & Auto-Verification extracts USN, Receipt/Txn ID, Amount, Date & Issuer on upload',
            'Duplicate SHA-256 Receipt Hash & Normalized UTR blocks cross-USN reuse (HTTP 409)',
            'Assigned Proctor routing connects students directly to their faculty proctor in real time',
          ],
          reasoning: ['Resolved via built-in ADAPT project knowledge base.'],
          actions: [],
          links: [{ label: 'Live Portal', url: origin }],
        });
        return;
      }
      sendJson(res, 200, {
        available: false,
        reason: 'Local Ollama runs on localhost; using built-in ADAPT intelligence on cloud deployment.',
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ai/ocr') {
      const body = await parseBody(req);
      const extracted = parseOcrDocumentFields({ fileName: body.fileName || '' });
      sendJson(res, 200, {
        ok: true,
        engine: 'Serverless Metadata Scanner',
        rawText: extracted.rawText || '',
        extracted,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      const scopeRole = url.searchParams.get('role') || '';
      const scopeProctor = (url.searchParams.get('proctor') || '').trim();
      const scopeUsn = (url.searchParams.get('usn') || '').trim().toUpperCase();

      if (scopeRole === 'teacher' && scopeProctor) {
        const pt = findProctorTeacherInState(state, scopeProctor);
        if (pt) {
          const target = normalizeNameKey(pt.name);
          sendJson(res, 200, {
            students: state.proctorStudents
              .filter((s) => normalizeNameKey(s.proctorName) === target)
              .map(stripSecret),
            documents: state.proctorDocuments.filter(
              (d) => normalizeNameKey(d.assignedProctor) === target
            ),
            deadlines: state.deadlines.filter((dl) => dl.department === pt.department),
            verifiedTodayCount: state.proctorVerifiedTodayCount,
            networkUrl: origin,
            proctorDb: true,
            proctorName: pt.name,
          });
          return;
        }
      }

      if (scopeRole === 'student' && scopeUsn) {
        const ps = state.proctorStudents.find((s) => s.usn === scopeUsn);
        if (ps) {
          sendJson(res, 200, {
            students: [stripSecret(ps)],
            documents: state.proctorDocuments.filter(
              (d) => d.studentUsn.toUpperCase() === scopeUsn
            ),
            deadlines: state.deadlines.filter((dl) => dl.department === ps.department),
            verifiedTodayCount: state.proctorVerifiedTodayCount,
            networkUrl: origin,
            proctorDb: true,
            proctorName: ps.proctorName,
          });
          return;
        }
      }

      sendJson(res, 200, {
        students: state.students.map(stripSecret),
        documents: state.documents,
        deadlines: state.deadlines,
        verifiedTodayCount: state.verifiedTodayCount,
        networkUrl: origin,
        proctorDb: false,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/signup') {
      const body = await parseBody(req);
      const role = body.role === 'teacher' ? 'teacher' : 'student';
      const identifier = (body.identifier || '').trim().toUpperCase();
      const name = (body.name || '').trim();
      const email = (body.email || '').trim();
      const password = body.password || '';
      const department = body.department || DEPARTMENTS[0];

      if (!identifier || !name || !email || !password) {
        sendJson(res, 400, { error: 'Please complete all required sign-up fields.' });
        return;
      }

      const strong =
        password.length >= 8 &&
        /[A-Z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[^A-Za-z0-9]/.test(password);
      if (!strong) {
        sendJson(res, 400, {
          error:
            'Password must be at least 8 characters and include 1 uppercase letter, 1 number, and 1 symbol.',
        });
        return;
      }

      const initials =
        name
          .split(' ')
          .filter(Boolean)
          .map((n) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase() || (role === 'teacher' ? 'FC' : 'ST');
      const nowIso = new Date().toISOString();
      const passwordHash = hashPassword(password);

      if (role === 'student') {
        const dupStudent =
          state.students.some((s) => s.usn === identifier) ||
          state.proctorStudents.some((s) => s.usn === identifier);
        if (dupStudent) {
          sendJson(res, 409, {
            error: `Student ${identifier} is already registered. Please Log In instead.`,
          });
          return;
        }

        const semester = (body.semester || 'Sem 5').trim();
        const proctorName = (body.proctorName || '').trim();
        const matchedProctor = proctorName
          ? findProctorTeacherInState(state, proctorName)
          : null;
        const metrics = createAcademicMetrics(department, 0);

        const newStudent = {
          usn: identifier,
          name,
          email,
          passwordHash,
          department,
          semester,
          cgpa: body.cgpa !== undefined && body.cgpa !== null ? String(body.cgpa).trim() : '',
          totalFeeRequired:
            Number(body.totalFeeRequired) > 0
              ? Number(body.totalFeeRequired)
              : SEMESTER_FEE_SCHEDULE[semester] || 118500,
          avatarInitials: initials,
          phone: (body.phone || '').trim() || '+91 98000 00000',
          section: (body.section || '').trim(),
          batchYear: (body.batchYear || '').trim(),
          proctorName: matchedProctor ? matchedProctor.name : proctorName,
          guardianPhone: (body.guardianPhone || '').trim(),
          address: (body.address || '').trim(),
          createdAt: nowIso,
          lastLoginAt: nowIso,
          loginCount: 1,
          accountSource: 'Self-Registered',
          proctorDb: Boolean(matchedProctor),
          marks: metrics.marks,
          attendance: metrics.attendance,
        };

        if (matchedProctor) {
          state.proctorStudents.unshift(newStudent);
        } else {
          state.students.unshift(newStudent);
        }
        saveState();
        const safeStudent = stripSecret(newStudent);
        sendJson(res, 201, {
          user: { ...safeStudent, role: 'student', identifier: safeStudent.usn },
          student: safeStudent,
        });
        return;
      }

      const dupTeacher =
        state.teachers.some((t) => t.identifier === identifier) ||
        Boolean(findProctorTeacherInState(state, identifier)) ||
        Boolean(findProctorTeacherInState(state, name));
      if (dupTeacher) {
        sendJson(res, 409, {
          error: `Staff ID / Name ${identifier} is already registered. Please Log In instead.`,
        });
        return;
      }

      const newTeacher = {
        role: 'teacher',
        identifier,
        name,
        email,
        passwordHash,
        department,
        avatarInitials: initials,
        phone: (body.phone || '').trim(),
        designation: (body.designation || '').trim() || 'Faculty Clearance Officer',
        cabin: (body.cabin || '').trim(),
        qualification: (body.qualification || '').trim(),
        createdAt: nowIso,
      };
      state.teachers.push(newTeacher);
      saveState();
      sendJson(res, 201, { user: stripSecret(newTeacher) });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await parseBody(req);
      const role = body.role === 'teacher' ? 'teacher' : 'student';
      const rawIdentifier = (body.identifier || '').trim();
      const identifier = rawIdentifier.toUpperCase();
      const department = body.department || DEPARTMENTS[0];

      if (body.isDemo) {
        if (role === 'student') {
          const st =
            state.students.find((s) => s.department === department) || state.students[0];
          sendJson(res, 200, {
            user: {
              role: 'student',
              name: st.name,
              identifier: st.usn,
              email: st.email,
              department: st.department,
              semester: st.semester,
              avatarInitials: st.avatarInitials,
              isDemo: true,
            },
          });
          return;
        }
        const t = state.teachers[0];
        sendJson(res, 200, {
          user: {
            role: 'teacher',
            name: t.name,
            identifier: t.identifier,
            email: t.email,
            department,
            avatarInitials: t.avatarInitials,
            isDemo: true,
          },
        });
        return;
      }

      const password = body.password || '';
      if (!rawIdentifier || !password) {
        sendJson(res, 400, { error: 'Identifier and password are required.' });
        return;
      }

      if (role === 'student') {
        const pst = state.proctorStudents.find((s) => s.usn === identifier);
        if (pst) {
          if (!verifyPassword(password, pst.passwordHash)) {
            sendJson(res, 401, { error: 'Incorrect password. (Seeded accounts use "demo1234")' });
            return;
          }
          pst.lastLoginAt = new Date().toISOString();
          pst.loginCount = (Number(pst.loginCount) || 0) + 1;
          saveState();
          const safe = stripSecret(pst);
          sendJson(res, 200, {
            user: { ...safe, role: 'student', identifier: safe.usn },
            student: safe,
          });
          return;
        }

        const st = state.students.find((s) => s.usn === identifier);
        if (!st) {
          sendJson(res, 404, {
            error: `No student account found for USN ${identifier}. Please Sign Up first.`,
          });
          return;
        }
        if (!verifyPassword(password, st.passwordHash)) {
          sendJson(res, 401, { error: 'Incorrect password. (Seeded accounts use "demo1234")' });
          return;
        }
        st.lastLoginAt = new Date().toISOString();
        st.loginCount = (Number(st.loginCount) || 0) + 1;
        saveState();
        const safe = stripSecret(st);
        sendJson(res, 200, {
          user: { ...safe, role: 'student', identifier: safe.usn },
          student: safe,
        });
        return;
      }

      const proctorTeacher = findProctorTeacherInState(state, rawIdentifier);
      if (proctorTeacher) {
        if (!verifyPassword(password, proctorTeacher.passwordHash)) {
          sendJson(res, 401, { error: 'Incorrect password. (Seeded accounts use "demo1234")' });
          return;
        }
        sendJson(res, 200, { user: stripSecret(proctorTeacher) });
        return;
      }

      const teacher =
        state.teachers.find((t) => t.identifier === identifier) ||
        state.teachers.find((t) => normalizeNameKey(t.name) === normalizeNameKey(rawIdentifier));
      if (!teacher) {
        sendJson(res, 404, {
          error: `No faculty account found for ${rawIdentifier}. Please Sign Up first.`,
        });
        return;
      }
      if (!verifyPassword(password, teacher.passwordHash)) {
        sendJson(res, 401, { error: 'Incorrect password. (Demo faculty uses "demo1234")' });
        return;
      }
      const safeTeacher = stripSecret(teacher);
      sendJson(res, 200, {
        user: { ...safeTeacher, department: department || safeTeacher.department },
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/documents/check-duplicate') {
      const body = await parseBody(req);
      const fileHash = computeReceiptHash(body.previewDataUrl);
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const isProctor = state.proctorStudents.some(
        (s) => s.usn === String(body.studentUsn || '').toUpperCase()
      );
      const dup = findDuplicateInList(isProctor ? state.proctorDocuments : state.documents, {
        fileHash,
        normalizedUtr,
        studentUsn: body.studentUsn,
        excludeDocId: body.excludeDocId || null,
      });
      sendJson(res, 200, { fileHash, normalizedUtr, ...dup });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/documents') {
      const body = await parseBody(req);
      const fileHash = computeReceiptHash(body.previewDataUrl);
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const proctorStudent = state.proctorStudents.find(
        (s) => s.usn === String(body.studentUsn || '').toUpperCase()
      );
      const assignedProctor =
        proctorStudent?.proctorName ||
        (body.proctorName && findProctorTeacherInState(state, body.proctorName)?.name) ||
        '';
      const useProctorDb = Boolean(proctorStudent || assignedProctor);
      const targetDocs = useProctorDb ? state.proctorDocuments : state.documents;

      const dup = findDuplicateInList(targetDocs, {
        fileHash,
        normalizedUtr,
        studentUsn: body.studentUsn,
      });
      if (dup.isCrossUsn && dup.match) {
        sendJson(res, 409, {
          error: `Duplicate blocked: ${dup.match.reason} already exists under USN ${dup.match.matchedDoc.studentUsn} (${dup.match.matchedDoc.id}).`,
          duplicate: dup,
        });
        return;
      }

      const docId = `DOC-2026-${Math.floor(300 + Math.random() * 699)}-${Date.now().toString().slice(-4)}`;
      const created = {
        id: docId,
        studentUsn: body.studentUsn,
        studentName: body.studentName,
        ...(useProctorDb ? { assignedProctor, proctorName: assignedProctor, proctorDb: true } : {}),
        category: body.category,
        subType: body.subType || body.category,
        title: body.title,
        semester: body.semester,
        amount: body.amount ?? null,
        utrNumber: body.utrNumber || null,
        paymentMode: body.paymentMode || null,
        issuer: body.issuer || null,
        submittedAt: formatNow(),
        status: 'pending',
        rejectionNote: '',
        verifiedBy: null,
        verifiedAt: null,
        stampHash: null,
        fileName: body.fileName || null,
        fileSize: body.fileSize || null,
        fileType: body.fileType || 'pdf',
        fileHash,
        normalizedUtr: normalizedUtr || '',
        previewDataUrl: body.previewDataUrl || null,
        bannerGradient: body.bannerGradient || null,
        ...(body.paymentDate ? { paymentDate: body.paymentDate } : {}),
        ...(body.ocrVerification ? { ocrVerification: body.ocrVerification } : {}),
        ...(dup.hasDuplicate && dup.match ? { duplicateAlert: dup.match } : {}),
      };

      targetDocs.unshift(created);
      saveState();
      sendJson(res, 201, { document: created, duplicate: dup });
      return;
    }

    const resubmitMatch = pathname.match(/^\/api\/documents\/([^/]+)\/resubmit$/);
    if (req.method === 'PUT' && resubmitMatch) {
      const docId = decodeURIComponent(resubmitMatch[1]);
      const body = await parseBody(req);
      const useProctorDb =
        state.proctorDocuments.some((d) => d.id === docId) ||
        state.proctorStudents.some((s) => s.usn === body.studentUsn);
      const list = useProctorDb ? state.proctorDocuments : state.documents;
      let existing = list.find((d) => d.id === docId);
      if (!existing && body.document) {
        existing = { ...body.document };
        list.unshift(existing);
      }
      if (!existing) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }

      const nextPreview =
        body.previewDataUrl !== undefined ? body.previewDataUrl : existing.previewDataUrl;
      const fileHash = computeReceiptHash(nextPreview);
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const dup = findDuplicateInList(list, {
        fileHash,
        normalizedUtr,
        studentUsn: existing.studentUsn,
        excludeDocId: docId,
      });
      if (dup.isCrossUsn && dup.match) {
        sendJson(res, 409, {
          error: `Duplicate blocked: ${dup.match.reason} already exists under USN ${dup.match.matchedDoc.studentUsn} (${dup.match.matchedDoc.id}).`,
          duplicate: dup,
        });
        return;
      }

      Object.assign(existing, {
        category: body.category,
        subType: body.subType || body.category,
        title: body.title,
        semester: body.semester,
        amount: body.amount ?? null,
        utrNumber: body.utrNumber || null,
        paymentMode: body.paymentMode || null,
        issuer: body.issuer || null,
        submittedAt: formatNow(),
        status: 'pending',
        rejectionNote: '',
        verifiedBy: null,
        verifiedAt: null,
        stampHash: null,
        fileName: body.fileName || existing.fileName,
        fileSize: body.fileSize || existing.fileSize,
        fileType: body.fileType || existing.fileType,
        fileHash,
        normalizedUtr: normalizedUtr || '',
        previewDataUrl: nextPreview,
        bannerGradient: body.bannerGradient || existing.bannerGradient,
        ...(body.paymentDate ? { paymentDate: body.paymentDate } : {}),
        ...(body.ocrVerification ? { ocrVerification: body.ocrVerification } : {}),
      });
      if (dup.hasDuplicate && dup.match) existing.duplicateAlert = dup.match;
      else delete existing.duplicateAlert;

      saveState();
      sendJson(res, 200, { document: existing });
      return;
    }

    const approveMatch = pathname.match(/^\/api\/documents\/([^/]+)\/approve$/);
    if (req.method === 'POST' && approveMatch) {
      const docId = decodeURIComponent(approveMatch[1]);
      const body = await parseBody(req);
      let useProctorDb = state.proctorDocuments.some((d) => d.id === docId);
      let doc = useProctorDb
        ? state.proctorDocuments.find((d) => d.id === docId)
        : state.documents.find((d) => d.id === docId);
      if (!doc && body.document) {
        useProctorDb = Boolean(body.document.proctorDb || body.document.assignedProctor);
        doc = { ...body.document };
        (useProctorDb ? state.proctorDocuments : state.documents).unshift(doc);
      }
      if (!doc) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }
      const wasVerified = doc.status === 'verified';
      doc.status = 'verified';
      doc.rejectionNote = '';
      doc.verifiedBy = body.verifiedBy || 'Faculty Clearance Officer';
      doc.verifiedAt = formatNow();
      doc.stampHash = generateStampHash();
      if (!wasVerified) {
        if (useProctorDb) state.proctorVerifiedTodayCount += 1;
        else state.verifiedTodayCount += 1;
      }
      saveState();
      sendJson(res, 200, {
        document: doc,
        verifiedTodayCount: useProctorDb
          ? state.proctorVerifiedTodayCount
          : state.verifiedTodayCount,
      });
      return;
    }

    const rejectMatch = pathname.match(/^\/api\/documents\/([^/]+)\/reject$/);
    if (req.method === 'POST' && rejectMatch) {
      const docId = decodeURIComponent(rejectMatch[1]);
      const body = await parseBody(req);
      let useProctorDb = state.proctorDocuments.some((d) => d.id === docId);
      let doc = useProctorDb
        ? state.proctorDocuments.find((d) => d.id === docId)
        : state.documents.find((d) => d.id === docId);
      if (!doc && body.document) {
        useProctorDb = Boolean(body.document.proctorDb || body.document.assignedProctor);
        doc = { ...body.document };
        (useProctorDb ? state.proctorDocuments : state.documents).unshift(doc);
      }
      if (!doc) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }
      doc.status = 'rejected';
      doc.rejectionNote = (body.feedback || '').trim();
      doc.verifiedBy = body.verifiedBy || 'Faculty Clearance Officer';
      doc.verifiedAt = formatNow();
      doc.stampHash = null;
      saveState();
      sendJson(res, 200, { document: doc });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/students/bulk') {
      const body = await parseBody(req);
      const { students, department, password, proctorName, proctorDb: useProctorFlag } = body;
      if (!Array.isArray(students) || !students.length) {
        sendJson(res, 400, { error: 'No students to add.' });
        return;
      }
      if (students.length > 500) {
        sendJson(res, 400, { error: 'Import at most 500 students at a time.' });
        return;
      }
      if (String(password || '').trim().length < 4) {
        sendJson(res, 400, { error: 'Temporary password needs at least 4 characters.' });
        return;
      }

      const dept = DEPARTMENTS.includes(department) ? department : DEPARTMENTS[0];
      const defaultProctor = String(proctorName || '').trim();
      const useProctorDb = Boolean(useProctorFlag || defaultProctor);
      const added = [];
      const skipped = [];

      students.forEach((s, i) => {
        const usn = String(s?.usn || '').trim().toUpperCase();
        const name = String(s?.name || '').trim();
        const semNo = String(s?.semester || '')
          .trim()
          .match(/^(?:sem(?:ester)?\s*)?([1-8])$/i)?.[1];
        const cgpa = String(s?.cgpa || '').trim() || '0.00';
        const assignedProctor = String(s?.proctorName || '').trim() || defaultProctor;
        const problem = !/^[A-Z0-9-]{3,20}$/.test(usn)
          ? 'invalid USN'
          : !name
          ? 'name is missing'
          : !semNo
          ? 'semester must be 1 to 8'
          : !(Number(cgpa) >= 0 && Number(cgpa) <= 10)
          ? 'CGPA must be 0 to 10'
          : state.students.some((x) => x.usn === usn) ||
            state.proctorStudents.some((x) => x.usn === usn)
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
        const newStudent = {
          usn,
          name,
          email: String(s?.email || '').trim(),
          passwordHash: hashPassword(String(password).trim()),
          department: dept,
          semester,
          cgpa,
          totalFeeRequired: SEMESTER_FEE_SCHEDULE[semester] || 118500,
          avatarInitials: name
            .split(/\s+/)
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          phone: String(s?.phone || '').trim(),
          section: String(s?.section || '').trim(),
          batchYear: '2024–2028',
          proctorName: assignedProctor || (useProctorDb ? 'Assigned Proctor' : ''),
          guardianPhone: '',
          address: '',
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
          loginCount: 0,
          accountSource: useProctorDb ? 'Proctor Excel Import' : 'Bulk Import',
          proctorDb: useProctorDb,
          marks,
          attendance: [],
        };
        if (useProctorDb) state.proctorStudents.unshift(newStudent);
        else state.students.unshift(newStudent);
        added.push(stripSecret(newStudent));
      });
      saveState();
      sendJson(res, 200, { added, skipped });
      return;
    }

    const marksMatch = pathname.match(/^\/api\/students\/([^/]+)\/marks$/);
    if (req.method === 'PUT' && marksMatch) {
      const usn = decodeURIComponent(marksMatch[1]).toUpperCase();
      const body = await parseBody(req);
      const st =
        state.proctorStudents.find((s) => s.usn === usn) ||
        state.students.find((s) => s.usn === usn);
      if (!st) {
        sendJson(res, 404, { error: 'Student not found' });
        return;
      }
      const valid = (v) => Number.isInteger(v) && v >= 0 && v <= 50;
      const incoming = Array.isArray(body.marks) ? body.marks : [];
      if (!incoming.length || !incoming.every((m) => m && valid(m.internal) && valid(m.external))) {
        sendJson(res, 400, { error: 'CIE and SEE must be whole numbers from 0 to 50' });
        return;
      }
      st.marks = st.marks.map((old) => {
        const next = incoming.find((m) => m.code === old.code);
        if (!next) return old;
        const total = next.internal + next.external;
        const grade =
          total >= 90
            ? 'O'
            : total >= 80
            ? 'A+'
            : total >= 70
            ? 'A'
            : total >= 60
            ? 'B+'
            : total >= 55
            ? 'B'
            : total >= 50
            ? 'C'
            : total >= 40
            ? 'P'
            : 'F';
        return { ...old, internal: next.internal, external: next.external, total, grade };
      });
      saveState();
      sendJson(res, 200, { student: stripSecret(st) });
      return;
    }

    const attMatch = pathname.match(/^\/api\/students\/([^/]+)\/attendance$/);
    if (req.method === 'PUT' && attMatch) {
      const usn = decodeURIComponent(attMatch[1]).toUpperCase();
      const body = await parseBody(req);
      const st =
        state.proctorStudents.find((s) => s.usn === usn) ||
        state.students.find((s) => s.usn === usn);
      if (!st) {
        sendJson(res, 404, { error: 'Student not found' });
        return;
      }
      if (!Array.isArray(body.attendance) || body.attendance.length > 20) {
        sendJson(res, 400, { error: 'Send up to 20 subjects.' });
        return;
      }
      const seen = new Set();
      const list = [];
      for (const row of body.attendance) {
        const code = String(row?.code || '').trim().toUpperCase();
        const subject = String(row?.subject || '').trim();
        const attended = Number(row?.attended);
        const totalClasses = Number(row?.totalClasses);
        if (!code || !subject || seen.has(code)) {
          sendJson(res, 400, { error: 'Each subject needs a unique code and a course name.' });
          return;
        }
        if (
          String(row.attended ?? '').trim() === '' ||
          !Number.isInteger(attended) ||
          !Number.isInteger(totalClasses) ||
          totalClasses < 1 ||
          totalClasses > 500 ||
          attended < 0 ||
          attended > totalClasses
        ) {
          sendJson(res, 400, {
            error: `${code}: classes held must be 1 to 500, and attended 0 to classes held.`,
          });
          return;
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
      st.attendance = list;
      saveState();
      sendJson(res, 200, { student: stripSecret(st) });
      return;
    }

    const iaMatch = pathname.match(/^\/api\/students\/([^/]+)\/ia$/);
    if (iaMatch) {
      const usn = decodeURIComponent(iaMatch[1]).toUpperCase();
      const isProctor = state.proctorStudents.some((s) => s.usn === usn);
      const exists = isProctor || state.students.some((s) => s.usn === usn);
      const entriesList = isProctor ? state.proctorIaMarks : state.iaMarks;
      if (req.method === 'GET') {
        sendJson(res, 200, {
          entries: entriesList.filter((e) => e.usn === usn),
        });
        return;
      }
      if (req.method === 'PUT') {
        if (!exists) {
          sendJson(res, 404, { error: 'Student not found' });
          return;
        }
        const body = await parseBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        const courseName = String(body.courseName || '').trim();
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
          sendJson(res, 400, { error: 'Fill in semester, IA, subject code and course name.' });
          return;
        }
        if (
          String(body.obtained ?? '').trim() === '' ||
          !(maxMarks > 0 && maxMarks <= 100 && obtained >= 0 && obtained <= maxMarks)
        ) {
          sendJson(res, 400, {
            error: 'Max marks must be 1 to 100, and obtained marks 0 to max.',
          });
          return;
        }
        const existingIdx = entriesList.findIndex(
          (e) => e.usn === usn && e.semester === semester && e.code === code && e.ia === ia
        );
        if (existingIdx >= 0 && entriesList[existingIdx].enteredBy === 'teacher' && role !== 'teacher') {
          sendJson(res, 403, { error: 'Faculty has already entered this mark.' });
          return;
        }
        const entry = { usn, semester, code, ia, courseName, maxMarks, obtained, enteredBy: role };
        if (existingIdx >= 0) entriesList[existingIdx] = entry;
        else entriesList.push(entry);
        saveState();
        sendJson(res, 200, { entries: entriesList.filter((e) => e.usn === usn) });
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/deadlines') {
      sendJson(res, 200, { deadlines: state.deadlines });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/deadlines') {
      const body = await parseBody(req);
      const department = (body.department || DEPARTMENTS[0]).trim();
      const docType = (body.docType || '').trim();
      const category = (body.category || 'Fee Bills').trim();
      const dueDate = (body.dueDate || '').trim();
      const dueSoonDays = Math.max(1, Math.min(30, Number(body.dueSoonDays) || 3));
      const escalationRule = (body.escalationRule || 'Notify Student & Flag Proctor').trim();
      if (!docType || !dueDate) {
        sendJson(res, 400, { error: 'Document type and due date are required.' });
        return;
      }
      const existing = state.deadlines.find(
        (d) =>
          d.department.toLowerCase() === department.toLowerCase() &&
          d.docType.toLowerCase() === docType.toLowerCase()
      );
      const saved = {
        id: body.id || existing?.id || `DL-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        department,
        docType,
        category,
        dueDate,
        dueSoonDays,
        escalationRule,
        createdBy: (body.createdBy || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      state.deadlines = [saved, ...state.deadlines.filter((d) => d.id !== saved.id)];
      saveState();
      sendJson(res, 200, { deadline: saved });
      return;
    }

    const delDeadlineMatch = pathname.match(/^\/api\/deadlines\/([^/]+)$/);
    if (req.method === 'DELETE' && delDeadlineMatch) {
      const deadlineId = decodeURIComponent(delDeadlineMatch[1]);
      state.deadlines = state.deadlines.filter((d) => d.id !== deadlineId);
      saveState();
      sendJson(res, 200, { deletedId: deadlineId });
      return;
    }

    sendJson(res, 404, { error: 'API endpoint not found' });
  } catch (err) {
    console.error('[ADAPT Vercel API Error]', err);
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
}
