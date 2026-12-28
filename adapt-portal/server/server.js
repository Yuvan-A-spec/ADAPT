import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import db, {
  DB_PATH,
  computeReceiptHash,
  findDuplicateReceiptOrUtr,
  hashPassword,
  initDatabase,
  mapDeadlineRow,
  mapDocumentRow,
  mapStudentRow,
  mapTeacherRow,
  normalizeTransactionRef,
  verifyPassword,
} from './db.js';
import {
  DEPARTMENTS,
  SEMESTER_FEE_SCHEDULE,
  createAcademicMetrics,
  generateStampHash,
} from '../src/data/mockRecords.js';
import { handleAcademics } from './academics.js';
import proctorDb, {
  PROCTOR_DB_PATH,
  findProctorDuplicateReceiptOrUtr,
  findProctorStudent,
  findProctorTeacher,
  getProctorDocuments,
  getProctorDocumentsByStudent,
  getProctorStudents,
  getProctorVerifiedTodayCount,
  initProctorDatabase,
  mapProctorDocumentRow,
  mapProctorStudentRow,
  mapProctorTeacherRow,
} from './proctorDb.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const VISION_OCR_BIN = path.join(__dirname, 'vision_ocr');
const VISION_OCR_SWIFT = path.join(__dirname, 'vision_ocr.swift');
const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';
const IS_DEV = process.argv.includes('--dev');

initDatabase();
initProctorDatabase();

const sseClients = new Set();

function broadcastRealtime(type, payload = {}) {
  if (sseClients.size === 0) return;
  const frame = `event: adapt-update\ndata: ${JSON.stringify({
    type,
    ts: Date.now(),
    ...payload,
  })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

let viteServer = null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    const MAX_BYTES = 12 * 1024 * 1024; // 12MB for uploaded image previews

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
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

function getVerifiedTodayCount() {
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'verified_today_count'")
    .get();
  return row ? Number(row.value) || 0 : 0;
}

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';

async function probeLocalOllama() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const resp = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return { running: false, models: [] };
    const data = await resp.json();
    const rawModels = (data.models || []).map((m) => ({
      name: m.name,
      size: Number(m.size) || 0,
    }));
    // Put lighter/faster models first (e.g. llama3.2:1b before 3b) unless user selects another
    rawModels.sort((a, b) => a.size - b.size);
    const models = rawModels.map((m) => m.name);
    return { running: true, models };
  } catch {
    return { running: false, models: [] };
  }
}

function formatInrText(amount) {
  return `₹${(Number(amount) || 0).toLocaleString('en-IN')}`;
}

function formatCompactDoc(d) {
  const parts = [d.id, d.category];
  if (d.studentName) parts.push(`${d.studentName} (${d.studentUsn})`);
  if (d.semester) parts.push(d.semester);
  parts.push(d.title);
  if (Number(d.amount) > 0) parts.push(formatInrText(d.amount));
  parts.push(`status=${d.status}`);
  if (d.utrNumber) parts.push(`UTR=${d.utrNumber}`);
  if (d.rejectionNote) parts.push(`reason="${d.rejectionNote}"`);
  return parts.join(' | ');
}

function summarizeDocs(docs = [], currentSem = '') {
  let allYearsVerifiedFeePaid = 0;
  let currentSemVerifiedFeePaid = 0;
  let currentSemPendingFee = 0;
  let verified = 0;
  let pending = 0;
  let rejected = 0;

  for (const d of docs) {
    if (d.status === 'verified') verified += 1;
    else if (d.status === 'rejected') rejected += 1;
    else pending += 1;

    if (d.category === 'Fee Bills') {
      const amt = Number(d.amount) || 0;
      if (d.status === 'verified') {
        allYearsVerifiedFeePaid += amt;
        if (!currentSem || d.semester === currentSem) {
          currentSemVerifiedFeePaid += amt;
        }
      } else if (d.status === 'pending' && (!currentSem || d.semester === currentSem)) {
        currentSemPendingFee += amt;
      }
    }
  }

  return {
    total: docs.length,
    verified,
    pending,
    rejected,
    allYearsVerifiedFeePaid,
    currentSemVerifiedFeePaid,
    currentSemPendingFee,
  };
}

function pickQueryDocs(docs = [], query = '', limit = 5) {
  const terms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const matched =
    terms.length > 0
      ? docs.filter((d) => {
          const hay = `${d.studentName || ''} ${d.studentUsn || ''} ${d.category} ${d.title} ${d.semester || ''} ${d.status}`.toLowerCase();
          return terms.some((t) => hay.includes(t));
        })
      : [];
  const picked = [];
  const seen = new Set();
  for (const d of [...matched, ...docs.filter((x) => x.status !== 'verified'), ...docs]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    picked.push(formatCompactDoc(d));
    if (picked.length >= limit) break;
  }
  return picked;
}

function buildScopedAiContext(user, query = '') {
  const role = user?.role === 'teacher' ? 'teacher' : 'student';
  if (role === 'student') {
    const usn = (user?.identifier || '').toUpperCase();
    const stRow = db.prepare('SELECT * FROM students WHERE usn = ?').get(usn);
    const student = stRow ? mapStudentRow(stRow) : null;
    const docs = db
      .prepare('SELECT * FROM documents WHERE student_usn = ? ORDER BY sort_order DESC')
      .all(usn)
      .map(mapDocumentRow);

    const curSem = student?.semester || 'Sem 5';
    const docStats = summarizeDocs(docs, curSem);
    const currentSemRequiredFee = Number(student?.totalFeeRequired) || 118500;
    const currentSemRemainingFee = Math.max(
      0,
      currentSemRequiredFee - docStats.currentSemVerifiedFeePaid
    );

    const att = student?.attendance || [];
    const totA = att.reduce((sum, a) => sum + (Number(a.attended) || 0), 0);
    const totC = att.reduce((sum, a) => sum + (Number(a.totalClasses) || 0), 0);
    const overallPct = totC > 0 ? Math.round((totA / totC) * 100) : 0;

    return [
      `Student: ${student?.name || user?.name} (${usn}), Dept: ${student?.department || user?.department}, Current Sem: ${curSem}, CGPA: ${student?.cgpa || 'N/A'}, Attendance: ${overallPct}%`,
      `Fees: Current ${curSem} Required=${formatInrText(currentSemRequiredFee)}, Current ${curSem} Verified Paid=${formatInrText(docStats.currentSemVerifiedFeePaid)}, Current ${curSem} Pending Review=${formatInrText(docStats.currentSemPendingFee)}, Current ${curSem} Remaining=${formatInrText(currentSemRemainingFee)}, All-Years Total Paid=${formatInrText(docStats.allYearsVerifiedFeePaid)}`,
      `Docs Count: Total=${docStats.total}, Verified=${docStats.verified}, Pending=${docStats.pending}, Rejected=${docStats.rejected}`,
      `Subjects Attendance: ${att.map((a) => `${a.code}:${a.percentage}%`).join(', ')}`,
      `Marks: ${(student?.marks || []).map((m) => `${m.code}:${m.total}/100(${m.grade})`).join(', ')}`,
      `Relevant Docs:\n${pickQueryDocs(docs, query, 6).join('\n')}`,
    ].join('\n');
  }

  const dept = user?.department || DEPARTMENTS[0];
  const students = db
    .prepare('SELECT * FROM students WHERE department = ? ORDER BY name ASC')
    .all(dept)
    .map(mapStudentRow);
  const usns = new Set(students.map((s) => s.usn));
  const docs = db
    .prepare('SELECT * FROM documents ORDER BY sort_order DESC')
    .all()
    .map(mapDocumentRow)
    .filter((d) => usns.has(d.studentUsn));

  const docsByUsn = new Map();
  for (const d of docs) {
    if (!docsByUsn.has(d.studentUsn)) docsByUsn.set(d.studentUsn, []);
    docsByUsn.get(d.studentUsn).push(d);
  }

  let deptCurrentSemRequired = 0;
  let deptCurrentSemCollected = 0;
  let deptAllYearsCollected = 0;
  const studentsBelow85 = [];

  const studentLines = students.map((s) => {
    const sDocs = docsByUsn.get(s.usn) || [];
    const sStats = summarizeDocs(sDocs, s.semester);
    const reqFee = Number(s.totalFeeRequired) || 118500;
    const remFee = Math.max(0, reqFee - sStats.currentSemVerifiedFeePaid);
    deptCurrentSemRequired += reqFee;
    deptCurrentSemCollected += sStats.currentSemVerifiedFeePaid;
    deptAllYearsCollected += sStats.allYearsVerifiedFeePaid;

    const att = s.attendance || [];
    const totA = att.reduce((sum, a) => sum + (Number(a.attended) || 0), 0);
    const totC = att.reduce((sum, a) => sum + (Number(a.totalClasses) || 0), 0);
    const pct = totC > 0 ? Math.round((totA / totC) * 100) : 0;
    if (pct < 85) studentsBelow85.push(`${s.name} (${pct}%)`);

    return `- ${s.name} (${s.usn}): ${s.semester}, CGPA ${s.cgpa}, Att ${pct}%, SemFeePaid=${formatInrText(sStats.currentSemVerifiedFeePaid)}/${formatInrText(reqFee)} (Rem=${formatInrText(remFee)}, Pending=${formatInrText(sStats.currentSemPendingFee)}), AllYearsPaid=${formatInrText(sStats.allYearsVerifiedFeePaid)}`;
  });

  const deptDocStats = summarizeDocs(docs);
  const deptRemaining = Math.max(0, deptCurrentSemRequired - deptCurrentSemCollected);
  const qDocs = pickQueryDocs(docs, query, 5);

  return [
    `Department: ${dept} (${students.length} students, Verified Today: ${getVerifiedTodayCount()})`,
    `Dept Current Semester Fees: Required=${formatInrText(deptCurrentSemRequired)}, Collected=${formatInrText(deptCurrentSemCollected)}, Remaining=${formatInrText(deptRemaining)}, All-Years Collected=${formatInrText(deptAllYearsCollected)}`,
    `Dept Docs: Total=${deptDocStats.total}, Pending=${deptDocStats.pending}, Verified=${deptDocStats.verified}, Rejected=${deptDocStats.rejected}`,
    `Students Below 85% Attendance: ${studentsBelow85.length ? studentsBelow85.join(', ') : 'None'}`,
    `Students:\n${studentLines.join('\n')}`,
    `Relevant Docs:\n${qDocs.join('\n')}`,
  ].join('\n');
}

function buildWholeProjectKnowledge(user) {
  const lanUrls = getLanUrls(PORT);
  const localUrl = `http://localhost:${PORT}`;
  const networkUrl = lanUrls[0] || localUrl;
  const studentCount = db.prepare('SELECT COUNT(*) AS c FROM students').get().c;
  const docCount = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
  const pendingCount = db
    .prepare("SELECT COUNT(*) AS c FROM documents WHERE status = 'pending'")
    .get().c;
  const deadlineCount = db.prepare('SELECT COUNT(*) AS c FROM deadlines').get().c;
  const selfRegCount = db
    .prepare("SELECT COUNT(*) AS c FROM students WHERE account_source = 'Self-Registered'")
    .get().c;

  return [
    `Project: ADAPT (Academic Document & Accounts Portal for Teachers) • Role=${user?.role || 'guest'} • Local=${localUrl} • LAN=${networkUrl}`,
    `DB Totals: ${studentCount} students (${selfRegCount} self-registered), ${docCount} documents (${pendingCount} pending, ${getVerifiedTodayCount()} verified today), ${deadlineCount} deadlines across ${DEPARTMENTS.length} departments.`,
    `Departments: ${DEPARTMENTS.join(', ')}.`,
    `Fee Schedule: ${Object.entries(SEMESTER_FEE_SCHEDULE).map(([k, v]) => `${k}=${formatInrText(v)}`).join(', ')}.`,
    `Core Features: (1) AI OCR & Auto-Verification extracts USN, Receipt/Txn ID, Amount Paid, Date, Issuer & cross-checks profile/fee cap; (2) Duplicate SHA-256 Receipt Hash & Normalized UTR blocks cross-USN reuse (HTTP 409); (3) Deadlines & Escalation Rules track On Time / Due Soon / Overdue with Defaulters Filter; (4) Sign Up requires 8+ chars + 1 uppercase + 1 number + 1 symbol (CGPA optional); (5) Live Student Login tracking; (6) Dark/Light switch & persistent chat.`,
  ].join('\n');
}

function buildContextLinks(query = '', user = {}) {
  const q = String(query || '').toLowerCase();
  const role = user?.role === 'teacher' ? 'teacher' : 'student';
  const lanUrls = getLanUrls(PORT);
  const localUrl = `http://localhost:${PORT}`;
  const networkUrl = lanUrls[0] || localUrl;

  const actions = [];
  const links = [];
  const addAction = (act) => {
    if (!actions.some((a) => a.label === act.label)) actions.push(act);
  };
  const addLink = (lnk) => {
    if (!links.some((l) => l.url === lnk.url)) links.push(lnk);
  };

  if (/(link|url|share|ip|network|phone|mobile|device|access|overview|feature|help|project|what can|everything)/i.test(q)) {
    addLink({ label: 'Open Local Portal', url: localUrl });
    if (networkUrl !== localUrl) {
      addLink({ label: 'LAN Device Link', url: networkUrl });
    }
    addAction({ label: 'Copy Share Link', type: 'copyShare' });
  }

  if (/(dark|light|theme|mode|appearance)/i.test(q)) {
    addAction({ label: 'Switch Dark / Light Mode', type: 'toggleTheme' });
  }

  if (role === 'student') {
    if (/(fee|challan|payment|tuition|balance|paid|sem|year)/i.test(q)) {
      addAction({ label: 'Open Fee Bills', type: 'navigate', payload: 'Fee Bills' });
    }
    if (/(cert|nptel|intern|hackathon|aws)/i.test(q)) {
      addAction({ label: 'Open Certificates', type: 'navigate', payload: 'Certificates' });
    }
    if (/(mark|grade|sgpa|cgpa|result)/i.test(q)) {
      addAction({ label: 'Open Marksheets', type: 'navigate', payload: 'Marksheets' });
    }
    if (/(my doc|aadhar|bonafide|id card|passport)/i.test(q)) {
      addAction({ label: 'Open My Documents', type: 'navigate', payload: 'My Documents' });
    }
    if (/(upload|submit|ocr|scan|receipt|duplicate|utr|deadline|overdue|due)/i.test(q)) {
      addAction({ label: '+ Upload Document', type: 'openUpload', payload: null });
    }
    if (/(link|overview|project|all|help|portal)/i.test(q)) {
      addAction({ label: 'All Vault Docs', type: 'navigate', payload: 'All' });
      addAction({ label: 'Fee Bills', type: 'navigate', payload: 'Fee Bills' });
      addAction({ label: 'Certificates', type: 'navigate', payload: 'Certificates' });
      addAction({ label: '+ Upload Document', type: 'openUpload', payload: null });
    }
  } else {
    if (/(queue|pending|verify|approve|stamp|flag|reject|ocr|duplicate|utr)/i.test(q)) {
      addAction({ label: 'Open Priority Queue', type: 'teacherTab', payload: 'queue' });
    }
    if (/(deadline|due|overdue|defaulter|escalat|reminder)/i.test(q)) {
      addAction({ label: 'Open Deadlines & Defaulters', type: 'teacherTab', payload: 'deadlines' });
    }
    if (/(search|student|login|registered|account|department|dept)/i.test(q)) {
      addAction({ label: 'Open Student Search', type: 'teacherTab', payload: 'search' });
    }
    if (/(login|self-registered|logged in)/i.test(q)) {
      addAction({ label: 'View Student Logins', type: 'teacherLogins' });
    }
    if (/(link|overview|project|all|help|portal)/i.test(q)) {
      addAction({ label: 'Student Search', type: 'teacherTab', payload: 'search' });
      addAction({ label: 'Priority Queue', type: 'teacherTab', payload: 'queue' });
      addAction({ label: 'Deadlines & Defaulters', type: 'teacherTab', payload: 'deadlines' });
    }

    const students = db.prepare('SELECT usn, name FROM students').all();
    for (const st of students) {
      const first = st.name.toLowerCase().split(' ')[0];
      if (q.includes(st.usn.toLowerCase()) || (first.length >= 3 && q.includes(first))) {
        addAction({
          label: `Open ${st.name}`,
          type: 'openStudent',
          payload: {
            usn: st.usn,
            tab: /(fee)/i.test(q)
              ? 'fees'
              : /(mark|cgpa)/i.test(q)
              ? 'marks'
              : /(att)/i.test(q)
              ? 'attendance'
              : 'documents',
          },
        });
      }
    }
  }

  return { actions: actions.slice(0, 5), links: links.slice(0, 3) };
}

function tryFastProjectAnswer(query = '', user = {}) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;

  const { actions, links } = buildContextLinks(q, user);
  const lanUrls = getLanUrls(PORT);
  const localUrl = `http://localhost:${PORT}`;
  const networkUrl = lanUrls[0] || localUrl;

  if (
    /(give.*link|portal link|share link|lan link|ip address|network url|all links|how.*open|what is adapt|about.*project|project.*overview|whole project|what features|how does adapt work)/i.test(
      q
    )
  ) {
    const studentCount = db.prepare('SELECT COUNT(*) AS c FROM students').get().c;
    const docCount = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
    const pendingCount = db
      .prepare("SELECT COUNT(*) AS c FROM documents WHERE status = 'pending'")
      .get().c;
    return {
      text: `ADAPT is live at ${localUrl} (LAN link: ${networkUrl}) tracking ${studentCount} students across ${DEPARTMENTS.length} departments and ${docCount} documents (${pendingCount} awaiting verification).`,
      bullets: [
        `Local URL: ${localUrl} • LAN URL: ${networkUrl}`,
        'AI OCR & Auto-Verification scans receipts/certificates for USN, Txn ID, Amount, Date & Issuer',
        'Duplicate SHA-256 Receipt Hash & Normalized UTR blocks cross-USN reuse (HTTP 409)',
        'Deadlines & Defaulters tracks On Time, Due Soon & Overdue status per document type',
      ],
      reasoning: ['Read live server network interfaces and whole-database summary.'],
      actions,
      links,
    };
  }

  if (/(department|departments|branches|all dept|fee structure|fee schedule|semester fee)/i.test(q)) {
    const rows = db
      .prepare('SELECT department, COUNT(*) AS c FROM students GROUP BY department ORDER BY department')
      .all();
    const countMap = new Map(rows.map((r) => [r.department, r.c]));
    const deptBullets = DEPARTMENTS.slice(0, 4).map(
      (d) => `${d}: ${countMap.get(d) || 0} student(s)`
    );
    const feeSemSummary = Object.entries(SEMESTER_FEE_SCHEDULE)
      .slice(0, 4)
      .map(([sem, amt]) => `${sem}: ${formatInrText(amt)}`)
      .join(' • ');
    return {
      text: `ADAPT covers ${DEPARTMENTS.length} engineering departments (CSE, ISE, ECE, AIML, Mechanical, Civil, EEE, Biotechnology, Aerospace, Chemical) with semester fees between ₹1,10,000 and ₹1,22,000.`,
      bullets: [
        ...deptBullets,
        `More departments: ${DEPARTMENTS.slice(4).join(', ')}`,
        `Fee Schedule (${feeSemSummary})`,
      ],
      reasoning: [`Queried student counts across all ${DEPARTMENTS.length} departments in SQLite.`],
      actions,
      links,
    };
  }

  if (/(how.*ocr|ocr.*work|auto.?verify|duplicate.*utr|sha-?256|file hash|password rule|sign ?up rule|dark mode|light mode|theme)/i.test(q)) {
    return {
      text: 'ADAPT extracts USN, Receipt/Txn ID, Amount Paid, Payment Date & Issuer via Vision OCR on upload, computes SHA-256 file hashes + normalized UTRs to block cross-USN duplicates (HTTP 409), and cross-checks profile & expected semester fees.',
      bullets: [
        'OCR Scan (/api/ai/ocr): Auto-fills upload fields & scores Auto-Verified % in DocumentModal',
        'Sign-Up Security: Enforces 8+ chars, 1 uppercase, 1 number & 1 symbol (CGPA is optional)',
        'Deadlines: Configurable due dates with On Time, Due Soon & Overdue escalation tracking',
        'UI: Persistent Dark/Light switch and persistent per-user AI chat across tab closes',
      ],
      reasoning: ['Matched prompt to ADAPT security, OCR, and workflow documentation.'],
      actions,
      links,
    };
  }

  if (user?.role === 'teacher' && /(student login|logged in|self-registered|who registered|recent login|login info|account info)/i.test(q)) {
    const loggedStudents = db
      .prepare(
        "SELECT usn, name, email, department, last_login_at, login_count, account_source FROM students WHERE COALESCE(login_count, 0) > 0 OR account_source = 'Self-Registered' ORDER BY COALESCE(last_login_at, created_at) DESC"
      )
      .all();
    return {
      text:
        loggedStudents.length > 0
          ? `${loggedStudents.length} student account(s) have self-registered or recorded portal logins in SQLite.`
          : 'No real student logins or self-registrations have been recorded yet — new signups appear here automatically.',
      bullets: loggedStudents.slice(0, 4).map(
        (s) =>
          `${s.name} (${s.usn} • ${s.department}): ${s.email} — ${s.login_count || 0} login(s)`
      ),
      reasoning: ['Queried live login_count, last_login_at, and account_source from students table.'],
      actions,
      links,
    };
  }

  if (/^(open|go to|show me|navigate|take me)\s+(fee|cert|mark|upload|queue|deadline|defaulter|search|doc)/i.test(q)) {
    const pendingCount = db
      .prepare("SELECT COUNT(*) AS c FROM documents WHERE status = 'pending'")
      .get().c;
    const deadlineCount = db.prepare('SELECT COUNT(*) AS c FROM deadlines').get().c;
    return {
      text: `Direct navigation links ready (${pendingCount} documents awaiting review, ${deadlineCount} active deadline rules). Click any link pill below to jump straight there.`,
      bullets: [
        `Verification Queue: ${pendingCount} pending filing(s)`,
        `Active Deadlines: ${deadlineCount} department rule(s)`,
      ],
      reasoning: ['Resolved direct navigation target and live SQLite counts.'],
      actions,
      links,
    };
  }

  return null;
}

function parseOllamaOutput(rawContent = '') {
  let content = String(rawContent || '').trim();
  let thinkSteps = [];

  const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/i);
  if (thinkMatch) {
    thinkSteps = thinkMatch[1]
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    content = content.replace(/<think>[\s\S]*?<\/think>/i, '').trim();
  }

  // Handle structured JSON if a model emits it
  const fenceMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fenceMatch ? fenceMatch[1].trim() : content;
  if (jsonCandidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed.text === 'string') {
        const cleanBullets = Array.isArray(parsed.bullets)
          ? parsed.bullets.map((b) =>
              typeof b === 'string'
                ? b
                : Object.entries(b || {})
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' • ')
            )
          : [];
        return {
          text: parsed.text,
          reasoning: Array.isArray(parsed.reasoning)
            ? parsed.reasoning.map(String)
            : thinkSteps,
          bullets: cleanBullets,
        };
      }
    } catch {
      // Fall through cleanly to bullet/prose extraction
    }
  }

  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const bullets = [];
  const prose = [];

  for (const line of lines) {
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/) || line.match(/^\d+\.\s+(.+)$/);
    if (bulletMatch) {
      bullets.push(bulletMatch[1].replace(/\*\*/g, '').trim());
    } else {
      const cleaned = line.replace(/\*\*/g, '').trim();
      // Drop empty heading stubs ending with ":" if they only introduce bullets
      if (cleaned.endsWith(':') && bullets.length === 0 && lines.length > 2) {
        continue;
      }
      prose.push(cleaned);
    }
  }

  return {
    text: prose.join(' ').replace(/\s+/g, ' ').trim() || bullets[0] || 'Processed your request.',
    reasoning: thinkSteps,
    bullets: bullets.slice(0, 5),
  };
}

function extractFieldsFromOcrText(rawText = '', fileName = '') {
  const combined = `${rawText || ''}\n${String(fileName || '').replace(/[_-]+/g, ' ')}`;
  const usnMatch = combined.match(/\b([1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{2,3})\b/i);

  const labeledRefMatch =
    combined.match(/(?:UTR(?:\s*(?:No|Ref|ID|#))?|Transaction\s*(?:ID|Ref|No)|Receipt\s*(?:ID|No|#)|Ref(?:erence)?\s*(?:ID|No)|Credential\s*(?:ID|No)|Certificate\s*(?:ID|No))\s*[:#=-]?\s*([A-Z0-9][A-Z0-9/-]{5,25})/i) ||
    combined.match(/\b((?:UTR|DU|SBI|HDFC|ICICI|SIH|NPTEL|AWS|INFY|IEEE|CERT)[-A-Z0-9]{4,22})\b/i);

  const amountMatch =
    combined.match(/(?:₹|INR|Rs\.?|Amount(?:\s+Paid)?|Total(?:\s+Paid)?|Fee\s+Paid)\s*[:=-]?\s*([1-9][0-9,]{2,8}(?:\.\d{1,2})?)/i) ||
    String(fileName || '').match(/(?:^|[^0-9])([1-9][0-9]{3,5})(?:[^0-9]|$)/);

  const dateMatch = combined.match(
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+\d{4})\b/i
  );

  const knownIssuers = [
    { re: /SBI\s*Collect|State Bank/i, label: 'SBI Collect • RVCE Accounts' },
    { re: /RVCE\s*Accounts|RV\s*College|VTU\s*Belagavi/i, label: 'RVCE Accounts & VTU Belagavi' },
    { re: /Infosys\s*Springboard/i, label: 'Infosys Springboard' },
    { re: /AWS\s*Academy|Amazon Web Services/i, label: 'AWS Academy' },
    { re: /NPTEL|IIT\s*(?:Madras|Bombay|Delhi|Kanpur|Kharagpur|Roorkee)/i, label: 'NPTEL • IIT' },
    { re: /Smart India Hackathon|\bSIH\b/i, label: 'Ministry of Education • SIH' },
    { re: /Coursera/i, label: 'Coursera' },
    { re: /IEEE/i, label: 'IEEE Student Branch' },
    { re: /Google\s*Cloud/i, label: 'Google Cloud' },
    { re: /Microsoft/i, label: 'Microsoft' },
    { re: /HDFC\s*Bank/i, label: 'HDFC Bank UPI' },
    { re: /ICICI\s*Bank/i, label: 'ICICI Bank Collect' },
  ];

  let issuer = '';
  for (const item of knownIssuers) {
    if (item.re.test(combined)) {
      issuer = item.label;
      break;
    }
  }
  if (!issuer) {
    const issuedLine = combined.match(/(?:Issued\s+by|Issuer|Authority|Bank)\s*[:=-]\s*([^\n\r,;]{3,55})/i);
    if (issuedLine) issuer = issuedLine[1].trim();
  }

  let amountPaid = null;
  if (amountMatch) {
    const num = Number(String(amountMatch[1]).replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 500 && num <= 500000) {
      amountPaid = Math.round(num);
    }
  }

  return {
    usn: usnMatch ? usnMatch[1].toUpperCase() : '',
    receiptId: labeledRefMatch ? labeledRefMatch[1].toUpperCase() : '',
    amountPaid,
    paymentDate: dateMatch ? dateMatch[1].trim() : '',
    issuer,
  };
}

async function runOcrExtraction(dataUrl = '', fileName = '') {
  let rawText = '';
  let ocrMethod = 'Filename & Metadata Scan';

  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
    const commaIdx = dataUrl.indexOf(',');
    const meta = commaIdx > 0 ? dataUrl.slice(5, commaIdx) : '';
    const base64Body = commaIdx > 0 ? dataUrl.slice(commaIdx + 1) : '';
    const mime = meta.split(';')[0].toLowerCase();

    if (base64Body) {
      const buf = Buffer.from(base64Body, 'base64');
      if (mime === 'text/plain' || mime === 'image/svg+xml') {
        rawText = buf.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        ocrMethod = 'Text Stream Parser';
      } else {
        const ext =
          mime.includes('pdf')
            ? '.pdf'
            : mime.includes('png')
            ? '.png'
            : mime.includes('webp')
            ? '.webp'
            : '.jpg';
        const tmpFile = path.join(
          os.tmpdir(),
          `adapt_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`
        );
        try {
          fs.writeFileSync(tmpFile, buf);
          if (fs.existsSync(VISION_OCR_BIN)) {
            const { stdout } = await execFileAsync(VISION_OCR_BIN, [tmpFile], {
              timeout: 8000,
            });
            rawText = String(stdout || '').trim();
            if (rawText) ocrMethod = 'Vision OCR Engine';
          } else if (fs.existsSync(VISION_OCR_SWIFT)) {
            const { stdout } = await execFileAsync(
              'swift',
              [VISION_OCR_SWIFT, tmpFile],
              { timeout: 10000 }
            );
            rawText = String(stdout || '').trim();
            if (rawText) ocrMethod = 'Vision OCR Engine';
          }
        } catch {
          // Graceful fallback to PDF text/filename scan below
        } finally {
          try {
            if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
          } catch {
            // ignore cleanup error
          }
        }

        if (!rawText && mime.includes('pdf')) {
          const latin = buf.toString('latin1');
          const textRuns = latin.match(/\(([A-Za-z0-9₹.,:/@\- ]{4,})\)/g) || [];
          rawText = textRuns
            .map((s) => s.slice(1, -1))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 2000);
          if (rawText) ocrMethod = 'PDF Text Parser';
        }
      }
    }
  }

  const extracted = extractFieldsFromOcrText(rawText, fileName);
  return {
    ocrMethod,
    rawText: rawText.slice(0, 800),
    extracted,
  };
}

function serveStatic(req, res, urlPath) {
  if (!fs.existsSync(DIST_DIR)) {
    sendJson(res, 404, { error: 'Frontend build not found. Run npm run build or use Vite dev server.' });
    return;
  }

  const safePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.join(DIST_DIR, safePath);
  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;

  try {
    // Health Check
    if (req.method === 'GET' && pathname === '/api/health') {
      const studentCount = db.prepare('SELECT COUNT(*) AS c FROM students').get().c;
      const docCount = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
      const proctorStudentCount = proctorDb
        .prepare('SELECT COUNT(*) AS c FROM proctor_students')
        .get().c;
      const proctorDocCount = proctorDb
        .prepare('SELECT COUNT(*) AS c FROM proctor_documents')
        .get().c;
      sendJson(res, 200, {
        ok: true,
        engine: 'SQLite',
        dbPath: DB_PATH,
        proctorDbPath: PROCTOR_DB_PATH,
        students: studentCount,
        documents: docCount,
        proctorStudents: proctorStudentCount,
        proctorDocuments: proctorDocCount,
      });
      return;
    }

    // Real-time Server-Sent Events stream for cross-device instant updates
    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
      sseClients.add(res);
      const keepalive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch {
          clearInterval(keepalive);
          sseClients.delete(res);
        }
      }, 25000);
      req.on('close', () => {
        clearInterval(keepalive);
        sseClients.delete(res);
      });
      return;
    }

    // Network Info (Device IP auto-detection for 1-click LAN sharing)
    if (req.method === 'GET' && pathname === '/api/network-info') {
      const lanUrls = getLanUrls(PORT);
      sendJson(res, 200, {
        localUrl: `http://localhost:${PORT}`,
        networkUrls: lanUrls,
        primaryNetworkUrl: lanUrls[0] || `http://localhost:${PORT}`,
      });
      return;
    }

    // Ollama AI Status Check
    if (req.method === 'GET' && pathname === '/api/ai/status') {
      const ollama = await probeLocalOllama();
      sendJson(res, 200, {
        ollamaRunning: ollama.running,
        models: ollama.models,
        defaultModel: process.env.OLLAMA_MODEL || ollama.models[0] || '',
      });
      return;
    }

    // Ollama-only AI Chat Completion
    if (req.method === 'POST' && pathname === '/api/ai/ollama') {
      const body = await readJsonBody(req);
      const query = (body.query || '').trim();
      if (!query) {
        sendJson(res, 400, { error: 'Query is required.' });
        return;
      }

      const fastHit = tryFastProjectAnswer(query, body.user);
      if (fastHit) {
        sendJson(res, 200, {
          available: true,
          fast: true,
          engine: 'ADAPT AI',
          ...fastHit,
        });
        return;
      }

      const ollama = await probeLocalOllama();
      if (!ollama.running) {
        sendJson(res, 200, {
          available: false,
          reason: 'Ollama is not running. Start it with: ollama serve',
        });
        return;
      }

      if (ollama.models.length === 0) {
        sendJson(res, 200, {
          available: false,
          reason: 'No Ollama models pulled yet. Run: ollama pull llama3.2:3b',
        });
        return;
      }

      const requestedModel =
        typeof body.model === 'string' ? body.model.trim() : '';
      const matchedModel = requestedModel
        ? ollama.models.find(
            (m) => m === requestedModel || m === `${requestedModel}:latest`
          )
        : null;
      const envModel =
        process.env.OLLAMA_MODEL &&
        ollama.models.includes(process.env.OLLAMA_MODEL)
          ? process.env.OLLAMA_MODEL
          : null;
      const chosenModel = matchedModel || envModel || ollama.models[0];

      const projectKnowledge = buildWholeProjectKnowledge(body.user);
      const scopedContext = buildScopedAiContext(body.user, query);
      const contextLinks = buildContextLinks(query, body.user);
      const systemPrompt = [
        'You are ADAPT AI with complete knowledge of the ADAPT academic portal.',
        'Copy exact INR/percentage figures and feature facts from Project Knowledge & Portal Data below. Never invent numbers.',
        'Start immediately with a direct 1-2 sentence answer. Then give up to 3 short "- " bullets with exact figures or steps.',
        projectKnowledge,
        scopedContext,
      ].join('\n\n');

      const messages = [
        { role: 'system', content: systemPrompt },
        ...((Array.isArray(body.history) ? body.history : []).slice(-2).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: m.text || '',
        }))),
        { role: 'user', content: query },
      ];

      const ollamaResp = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chosenModel,
          messages,
          stream: false,
          keep_alive: '30m',
          options: {
            temperature: 0.2,
            top_p: 0.9,
            repeat_penalty: 1.2,
            num_ctx: 2048,
            num_predict: 95,
          },
        }),
      });

      if (!ollamaResp.ok) {
        const errText = await ollamaResp.text();
        sendJson(res, 200, {
          available: false,
          reason: `Ollama error (${ollamaResp.status}): ${errText}`,
        });
        return;
      }

      const ollamaJson = await ollamaResp.json();
      const parsed = parseOllamaOutput(ollamaJson?.message?.content || '');
      sendJson(res, 200, {
        available: true,
        engine: 'ADAPT AI',
        ...parsed,
        actions: contextLinks.actions,
        links: contextLinks.links,
      });
      return;
    }

    // AI-Assisted OCR & Document Field Extraction
    if (req.method === 'POST' && pathname === '/api/ai/ocr') {
      const body = await readJsonBody(req);
      const result = await runOcrExtraction(
        body.dataUrl || '',
        body.fileName || ''
      );
      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    // Bootstrap persisted data (scoped separately for proctor.db vs adapt.db)
    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      const scopeRole = url.searchParams.get('role') || '';
      const scopeProctor = (url.searchParams.get('proctor') || '').trim();
      const scopeUsn = (url.searchParams.get('usn') || '').trim().toUpperCase();
      const lanUrls = getLanUrls(PORT);
      const deadlines = db
        .prepare('SELECT * FROM deadlines ORDER BY due_date ASC, doc_type ASC')
        .all()
        .map(mapDeadlineRow);

      if (scopeRole === 'teacher' && scopeProctor) {
        const pt = findProctorTeacher(scopeProctor);
        if (pt) {
          sendJson(res, 200, {
            students: getProctorStudents(pt.name),
            documents: getProctorDocuments(pt.name),
            deadlines: deadlines.filter((dl) => dl.department === pt.department),
            verifiedTodayCount: getProctorVerifiedTodayCount(),
            networkUrl: lanUrls[0] || `http://localhost:${PORT}`,
            proctorDb: true,
            proctorName: pt.name,
          });
          return;
        }
      }

      if (scopeRole === 'student' && scopeUsn) {
        const ps = findProctorStudent(scopeUsn);
        if (ps) {
          const mappedStudent = mapProctorStudentRow(ps);
          sendJson(res, 200, {
            students: [mappedStudent],
            documents: getProctorDocumentsByStudent(scopeUsn),
            deadlines: deadlines.filter(
              (dl) => dl.department === mappedStudent.department
            ),
            verifiedTodayCount: getProctorVerifiedTodayCount(),
            networkUrl: lanUrls[0] || `http://localhost:${PORT}`,
            proctorDb: true,
            proctorName: mappedStudent.proctorName,
          });
          return;
        }
      }

      const students = db
        .prepare('SELECT * FROM students ORDER BY created_at DESC, name ASC')
        .all()
        .map(mapStudentRow);
      const documents = db
        .prepare('SELECT * FROM documents ORDER BY sort_order DESC')
        .all()
        .map(mapDocumentRow);

      sendJson(res, 200, {
        students,
        documents,
        deadlines,
        verifiedTodayCount: getVerifiedTodayCount(),
        networkUrl: lanUrls[0] || `http://localhost:${PORT}`,
        proctorDb: false,
      });
      return;
    }

    // Sign Up (Student or Teacher)
    if (req.method === 'POST' && pathname === '/api/auth/signup') {
      const body = await readJsonBody(req);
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

      const strongSignupPassword =
        password.length >= 8 &&
        /[A-Z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[^A-Za-z0-9]/.test(password);
      if (!strongSignupPassword) {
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
      const passHash = hashPassword(password);

      // Collect any additional custom fields submitted at sign-up (never store plaintext password)
      const reservedKeys = new Set([
        'role',
        'identifier',
        'name',
        'email',
        'password',
        'department',
        'isNewSignup',
        'semester',
        'cgpa',
        'phone',
        'section',
        'batchYear',
        'proctorName',
        'guardianPhone',
        'address',
        'totalFeeRequired',
        'designation',
        'cabin',
        'qualification',
      ]);
      const extraProfile = {};
      for (const [k, v] of Object.entries(body)) {
        if (!reservedKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== '') {
          extraProfile[k] = typeof v === 'string' ? v.trim() : v;
        }
      }

      if (role === 'student') {
        const existingMain = db
          .prepare('SELECT usn FROM students WHERE usn = ?')
          .get(identifier);
        const existingProctor = findProctorStudent(identifier);
        if (existingMain || existingProctor) {
          sendJson(res, 409, {
            error: `Student ${identifier} is already registered. Please Log In instead.`,
          });
          return;
        }

        const semester = (body.semester || 'Sem 5').trim();
        const cgpa =
          body.cgpa !== undefined && body.cgpa !== null
            ? String(body.cgpa).trim()
            : '';
        const phone = (body.phone || '').trim() || '+91 98000 00000';
        const section = (body.section || '').trim();
        const batchYear = (body.batchYear || '').trim();
        const proctorName = (body.proctorName || '').trim();
        const guardianPhone = (body.guardianPhone || '').trim();
        const address = (body.address || '').trim();
        const totalFeeRequired =
          Number(body.totalFeeRequired) > 0
            ? Number(body.totalFeeRequired)
            : SEMESTER_FEE_SCHEDULE[semester] || 118500;

        const metrics = createAcademicMetrics(department, 0);
        const matchedProctorTeacher = proctorName
          ? findProctorTeacher(proctorName)
          : null;

        if (matchedProctorTeacher) {
          proctorDb
            .prepare(`
              INSERT INTO proctor_students (
                usn, name, email, password_hash, department, semester, cgpa,
                total_fee_required, avatar_initials, phone, section, batch_year,
                proctor_name, guardian_phone, address, profile_json,
                marks_json, attendance_json, created_at, last_login_at, login_count, account_source
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              identifier,
              name,
              email,
              passHash,
              department,
              semester,
              cgpa,
              totalFeeRequired,
              initials,
              phone,
              section,
              batchYear,
              matchedProctorTeacher.name,
              guardianPhone,
              address,
              JSON.stringify(extraProfile),
              JSON.stringify(metrics.marks),
              JSON.stringify(metrics.attendance),
              nowIso,
              nowIso,
              1,
              'Self-Registered'
            );

          const createdProctorStudent = mapProctorStudentRow(
            findProctorStudent(identifier)
          );
          broadcastRealtime('student_updated', {
            student: createdProctorStudent,
            proctorName: createdProctorStudent.proctorName,
            proctorDb: true,
          });
          sendJson(res, 201, {
            user: {
              ...createdProctorStudent,
              role: 'student',
              identifier: createdProctorStudent.usn,
            },
            student: createdProctorStudent,
          });
          return;
        }

        db.prepare(`
          INSERT INTO students (
            usn, name, email, password_hash, department, semester, cgpa,
            total_fee_required, avatar_initials, phone, section, batch_year,
            proctor_name, guardian_phone, address, profile_json,
            marks_json, attendance_json, created_at, last_login_at, login_count, account_source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          identifier,
          name,
          email,
          passHash,
          department,
          semester,
          cgpa,
          totalFeeRequired,
          initials,
          phone,
          section,
          batchYear,
          proctorName,
          guardianPhone,
          address,
          JSON.stringify(extraProfile),
          JSON.stringify(metrics.marks),
          JSON.stringify(metrics.attendance),
          nowIso,
          nowIso,
          1,
          'Self-Registered'
        );

        const createdStudent = mapStudentRow(
          db.prepare('SELECT * FROM students WHERE usn = ?').get(identifier)
        );

        sendJson(res, 201, {
          user: {
            ...createdStudent,
            role: 'student',
            identifier: createdStudent.usn,
          },
          student: createdStudent,
        });
        return;
      }

      const existingTeacher = db
        .prepare('SELECT staff_id FROM teachers WHERE staff_id = ?')
        .get(identifier);
      const existingProctorTeacher = findProctorTeacher(identifier) || findProctorTeacher(name);
      if (existingTeacher || existingProctorTeacher) {
        sendJson(res, 409, {
          error: `Staff ID / Name ${identifier} is already registered. Please Log In instead.`,
        });
        return;
      }

      const phone = (body.phone || '').trim();
      const designation = (body.designation || '').trim() || 'Faculty Clearance Officer';
      const cabin = (body.cabin || '').trim();
      const qualification = (body.qualification || '').trim();

      db.prepare(`
        INSERT INTO teachers (
          staff_id, name, email, password_hash, department, avatar_initials,
          phone, designation, cabin, qualification, profile_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        identifier,
        name,
        email,
        passHash,
        department,
        initials,
        phone,
        designation,
        cabin,
        qualification,
        JSON.stringify(extraProfile),
        nowIso
      );

      const createdTeacher = mapTeacherRow(
        db.prepare('SELECT * FROM teachers WHERE staff_id = ?').get(identifier)
      );

      sendJson(res, 201, {
        user: createdTeacher,
      });
      return;
    }

    // Log In (Student or Teacher + Instant Demo)
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const role = body.role === 'teacher' ? 'teacher' : 'student';
      const rawIdentifier = (body.identifier || '').trim();
      const identifier = rawIdentifier.toUpperCase();
      const department = body.department || DEPARTMENTS[0];

      if (body.isDemo) {
        if (role === 'student') {
          const row =
            db
              .prepare('SELECT * FROM students WHERE department = ? LIMIT 1')
              .get(department) ||
            db.prepare('SELECT * FROM students LIMIT 1').get();
          const st = mapStudentRow(row);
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

        const teacherRow = db.prepare('SELECT * FROM teachers LIMIT 1').get();
        sendJson(res, 200, {
          user: {
            role: 'teacher',
            name: teacherRow ? teacherRow.name : 'Dr. Kavita Menon',
            identifier: teacherRow ? teacherRow.staff_id : 'FAC-CS-104',
            email: teacherRow ? teacherRow.email : 'kavita.menon@rvce.edu.in',
            department,
            avatarInitials: teacherRow ? teacherRow.avatar_initials : 'KM',
            isDemo: true,
          },
        });
        return;
      }

      const password = body.password || '';
      if (!identifier || !password) {
        sendJson(res, 400, { error: 'Identifier and password are required.' });
        return;
      }

      if (role === 'student') {
        const proctorStudentRow = findProctorStudent(identifier);
        if (proctorStudentRow) {
          if (!verifyPassword(password, proctorStudentRow.password_hash)) {
            sendJson(res, 401, {
              error: 'Incorrect password. (Seeded accounts use "demo1234")',
            });
            return;
          }
          const nowIso = new Date().toISOString();
          proctorDb
            .prepare(
              'UPDATE proctor_students SET last_login_at = ?, login_count = COALESCE(login_count, 0) + 1 WHERE usn = ?'
            )
            .run(nowIso, identifier);
          const pst = mapProctorStudentRow(findProctorStudent(identifier));
          sendJson(res, 200, {
            user: {
              ...pst,
              role: 'student',
              identifier: pst.usn,
            },
            student: pst,
          });
          return;
        }

        const row = db
          .prepare('SELECT * FROM students WHERE usn = ?')
          .get(identifier);
        if (!row) {
          sendJson(res, 404, {
            error: `No student account found for USN ${identifier}. Please Sign Up first.`,
          });
          return;
        }
        if (!verifyPassword(password, row.password_hash)) {
          sendJson(res, 401, {
            error: 'Incorrect password. (Seeded accounts use "demo1234")',
          });
          return;
        }
        const nowIso = new Date().toISOString();
        db.prepare(
          'UPDATE students SET last_login_at = ?, login_count = COALESCE(login_count, 0) + 1 WHERE usn = ?'
        ).run(nowIso, identifier);
        const st = mapStudentRow(
          db.prepare('SELECT * FROM students WHERE usn = ?').get(identifier)
        );
        sendJson(res, 200, {
          user: {
            ...st,
            role: 'student',
            identifier: st.usn,
          },
          student: st,
        });
        return;
      }

      // Check dedicated Proctor Database first (allows login by Staff ID OR Teacher Name e.g. "Sonali Mishra")
      const proctorTeacherRow = findProctorTeacher(rawIdentifier);
      if (proctorTeacherRow) {
        if (!verifyPassword(password, proctorTeacherRow.password_hash)) {
          sendJson(res, 401, {
            error: 'Incorrect password. (Seeded accounts use "demo1234")',
          });
          return;
        }
        sendJson(res, 200, {
          user: mapProctorTeacherRow(proctorTeacherRow),
        });
        return;
      }

      const teacherRow =
        db.prepare('SELECT * FROM teachers WHERE staff_id = ?').get(identifier) ||
        db
          .prepare(
            'SELECT * FROM teachers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))'
          )
          .get(rawIdentifier);
      if (!teacherRow) {
        sendJson(res, 404, {
          error: `No faculty account found for ${rawIdentifier}. Please Sign Up first.`,
        });
        return;
      }
      if (!verifyPassword(password, teacherRow.password_hash)) {
        sendJson(res, 401, {
          error: 'Incorrect password. (Demo faculty uses "demo1234")',
        });
        return;
      }
      const mappedTeacher = mapTeacherRow(teacherRow);
      sendJson(res, 200, {
        user: {
          ...mappedTeacher,
          department: department || mappedTeacher.department,
        },
      });
      return;
    }

    // Pre-submit Duplicate Receipt Hash & Normalized UTR Check
    if (req.method === 'POST' && pathname === '/api/documents/check-duplicate') {
      const body = await readJsonBody(req);
      const fileHash = computeReceiptHash({ previewDataUrl: body.previewDataUrl });
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const isProctorStudent = Boolean(findProctorStudent(body.studentUsn));
      const dup = isProctorStudent
        ? findProctorDuplicateReceiptOrUtr({
            fileHash,
            normalizedUtr,
            studentUsn: body.studentUsn,
            excludeDocId: body.excludeDocId || null,
          })
        : findDuplicateReceiptOrUtr({
            fileHash,
            normalizedUtr,
            studentUsn: body.studentUsn,
            excludeDocId: body.excludeDocId || null,
          });
      sendJson(res, 200, {
        fileHash,
        normalizedUtr,
        ...dup,
      });
      return;
    }

    // Create new document upload (routed to proctor.db when student belongs to an assigned proctor)
    if (req.method === 'POST' && pathname === '/api/documents') {
      const body = await readJsonBody(req);
      const fileHash = computeReceiptHash({ previewDataUrl: body.previewDataUrl });
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const proctorStudentRow = findProctorStudent(body.studentUsn);
      const assignedProctor =
        proctorStudentRow?.proctor_name ||
        (body.proctorName && findProctorTeacher(body.proctorName)?.name) ||
        '';
      const useProctorDb = Boolean(proctorStudentRow || assignedProctor);

      const dup = useProctorDb
        ? findProctorDuplicateReceiptOrUtr({
            fileHash,
            normalizedUtr,
            studentUsn: body.studentUsn,
          })
        : findDuplicateReceiptOrUtr({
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

      const targetDb = useProctorDb ? proctorDb : db;
      const docTable = useProctorDb ? 'proctor_documents' : 'documents';
      const maxRow = targetDb
        .prepare(`SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM ${docTable}`)
        .get();
      const nextOrder = (maxRow?.maxOrder || 0) + 1;
      const docId = `DOC-2026-${Math.floor(300 + Math.random() * 699)}-${nextOrder}`;
      const submittedAt = formatNow();

      const extraDetails = {};
      if (body.paymentDate) extraDetails.paymentDate = body.paymentDate;
      if (body.ocrVerification) extraDetails.ocrVerification = body.ocrVerification;
      if (dup.hasDuplicate && dup.match) {
        extraDetails.duplicateAlert = dup.match;
      }

      if (useProctorDb) {
        proctorDb
          .prepare(`
            INSERT INTO proctor_documents (
              id, student_usn, student_name, assigned_proctor, category, sub_type, title, semester,
              amount, utr_number, payment_mode, issuer, submitted_at, status,
              rejection_note, verified_by, verified_at, stamp_hash, file_name,
              file_size, file_type, file_hash, normalized_utr, preview_data_url,
              banner_gradient, details_json, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            docId,
            body.studentUsn,
            body.studentName,
            assignedProctor,
            body.category,
            body.subType || body.category,
            body.title,
            body.semester,
            body.amount ?? null,
            body.utrNumber || null,
            body.paymentMode || null,
            body.issuer || null,
            submittedAt,
            body.fileName || null,
            body.fileSize || null,
            body.fileType || 'pdf',
            fileHash,
            normalizedUtr || null,
            body.previewDataUrl || null,
            body.bannerGradient || null,
            JSON.stringify(extraDetails),
            nextOrder
          );
        const created = mapProctorDocumentRow(
          proctorDb.prepare('SELECT * FROM proctor_documents WHERE id = ?').get(docId)
        );
        broadcastRealtime('document_created', {
          document: created,
          assignedProctor: created.assignedProctor,
          proctorDb: true,
        });
        sendJson(res, 201, { document: created, duplicate: dup });
        return;
      }

      db.prepare(`
        INSERT INTO documents (
          id, student_usn, student_name, category, sub_type, title, semester,
          amount, utr_number, payment_mode, issuer, submitted_at, status,
          rejection_note, verified_by, verified_at, stamp_hash, file_name,
          file_size, file_type, file_hash, normalized_utr, preview_data_url,
          banner_gradient, details_json, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        docId,
        body.studentUsn,
        body.studentName,
        body.category,
        body.subType || body.category,
        body.title,
        body.semester,
        body.amount ?? null,
        body.utrNumber || null,
        body.paymentMode || null,
        body.issuer || null,
        submittedAt,
        body.fileName || null,
        body.fileSize || null,
        body.fileType || 'pdf',
        fileHash,
        normalizedUtr || null,
        body.previewDataUrl || null,
        body.bannerGradient || null,
        JSON.stringify(extraDetails),
        nextOrder
      );

      const created = mapDocumentRow(
        db.prepare('SELECT * FROM documents WHERE id = ?').get(docId)
      );
      broadcastRealtime('document_created', {
        document: created,
        proctorDb: false,
      });
      sendJson(res, 201, { document: created, duplicate: dup });
      return;
    }

    // Resubmit flagged document
    const resubmitMatch = pathname.match(/^\/api\/documents\/([^/]+)\/resubmit$/);
    if (req.method === 'PUT' && resubmitMatch) {
      const docId = decodeURIComponent(resubmitMatch[1]);
      const body = await readJsonBody(req);
      const existingProctor = proctorDb
        .prepare('SELECT * FROM proctor_documents WHERE id = ?')
        .get(docId);
      const existingMain = existingProctor
        ? null
        : db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
      const existing = existingProctor || existingMain;
      if (!existing) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }

      const useProctorDb = Boolean(existingProctor);
      const nextPreview =
        body.previewDataUrl !== undefined ? body.previewDataUrl : existing.preview_data_url;
      const fileHash = computeReceiptHash({ previewDataUrl: nextPreview });
      const normalizedUtr = normalizeTransactionRef(body.utrNumber);
      const dup = useProctorDb
        ? findProctorDuplicateReceiptOrUtr({
            fileHash,
            normalizedUtr,
            studentUsn: existing.student_usn,
            excludeDocId: docId,
          })
        : findDuplicateReceiptOrUtr({
            fileHash,
            normalizedUtr,
            studentUsn: existing.student_usn,
            excludeDocId: docId,
          });

      if (dup.isCrossUsn && dup.match) {
        sendJson(res, 409, {
          error: `Duplicate blocked: ${dup.match.reason} already exists under USN ${dup.match.matchedDoc.studentUsn} (${dup.match.matchedDoc.id}).`,
          duplicate: dup,
        });
        return;
      }

      const existingDetails = existing.details_json
        ? JSON.parse(existing.details_json)
        : {};
      const nextDetails = {
        ...existingDetails,
        ...(body.paymentDate ? { paymentDate: body.paymentDate } : {}),
        ...(body.ocrVerification ? { ocrVerification: body.ocrVerification } : {}),
      };
      if (dup.hasDuplicate && dup.match) {
        nextDetails.duplicateAlert = dup.match;
      } else {
        delete nextDetails.duplicateAlert;
      }

      const submittedAt = formatNow();
      const targetDb = useProctorDb ? proctorDb : db;
      const docTable = useProctorDb ? 'proctor_documents' : 'documents';
      targetDb
        .prepare(`
          UPDATE ${docTable} SET
            category = ?, sub_type = ?, title = ?, semester = ?, amount = ?,
            utr_number = ?, payment_mode = ?, issuer = ?, submitted_at = ?,
            status = 'pending', rejection_note = '', verified_by = NULL,
            verified_at = NULL, stamp_hash = NULL, file_name = ?, file_size = ?,
            file_type = ?, file_hash = ?, normalized_utr = ?, preview_data_url = ?,
            banner_gradient = ?, details_json = ?
          WHERE id = ?
        `)
        .run(
          body.category,
          body.subType || body.category,
          body.title,
          body.semester,
          body.amount ?? null,
          body.utrNumber || null,
          body.paymentMode || null,
          body.issuer || null,
          submittedAt,
          body.fileName || existing.file_name,
          body.fileSize || existing.file_size,
          body.fileType || existing.file_type,
          fileHash,
          normalizedUtr || null,
          nextPreview,
          body.bannerGradient || existing.banner_gradient,
          JSON.stringify(nextDetails),
          docId
        );

      const updated = useProctorDb
        ? mapProctorDocumentRow(
            proctorDb.prepare('SELECT * FROM proctor_documents WHERE id = ?').get(docId)
          )
        : mapDocumentRow(
            db.prepare('SELECT * FROM documents WHERE id = ?').get(docId)
          );
      broadcastRealtime('document_updated', {
        document: updated,
        assignedProctor: updated.assignedProctor || '',
        proctorDb: useProctorDb,
      });
      sendJson(res, 200, { document: updated });
      return;
    }

    // Teacher Approve & Stamp
    const approveMatch = pathname.match(/^\/api\/documents\/([^/]+)\/approve$/);
    if (req.method === 'POST' && approveMatch) {
      const docId = decodeURIComponent(approveMatch[1]);
      const body = await readJsonBody(req);
      const existingProctor = proctorDb
        .prepare('SELECT * FROM proctor_documents WHERE id = ?')
        .get(docId);
      const existingMain = existingProctor
        ? null
        : db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
      const existing = existingProctor || existingMain;
      if (!existing) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }

      const useProctorDb = Boolean(existingProctor);
      const targetDb = useProctorDb ? proctorDb : db;
      const docTable = useProctorDb ? 'proctor_documents' : 'documents';
      const metaTable = useProctorDb ? 'proctor_meta' : 'app_meta';

      const stampHash = generateStampHash();
      const verifiedAt = formatNow();
      const verifiedBy = body.verifiedBy || 'Faculty Clearance Officer';

      targetDb
        .prepare(`
          UPDATE ${docTable} SET
            status = 'verified', rejection_note = '', verified_by = ?,
            verified_at = ?, stamp_hash = ?
          WHERE id = ?
        `)
        .run(verifiedBy, verifiedAt, stampHash, docId);

      let count = useProctorDb
        ? getProctorVerifiedTodayCount()
        : getVerifiedTodayCount();
      if (existing.status !== 'verified') {
        count += 1;
        targetDb
          .prepare(
            `INSERT OR REPLACE INTO ${metaTable} (key, value) VALUES ('verified_today_count', ?)`
          )
          .run(String(count));
      }

      const updated = useProctorDb
        ? mapProctorDocumentRow(
            proctorDb.prepare('SELECT * FROM proctor_documents WHERE id = ?').get(docId)
          )
        : mapDocumentRow(
            db.prepare('SELECT * FROM documents WHERE id = ?').get(docId)
          );
      broadcastRealtime('document_updated', {
        document: updated,
        verifiedTodayCount: count,
        assignedProctor: updated.assignedProctor || '',
        proctorDb: useProctorDb,
      });
      sendJson(res, 200, { document: updated, verifiedTodayCount: count });
      return;
    }

    // Teacher Reject with Feedback
    const rejectMatch = pathname.match(/^\/api\/documents\/([^/]+)\/reject$/);
    if (req.method === 'POST' && rejectMatch) {
      const docId = decodeURIComponent(rejectMatch[1]);
      const body = await readJsonBody(req);
      const existingProctor = proctorDb
        .prepare('SELECT * FROM proctor_documents WHERE id = ?')
        .get(docId);
      const existingMain = existingProctor
        ? null
        : db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
      const existing = existingProctor || existingMain;
      if (!existing) {
        sendJson(res, 404, { error: 'Document not found' });
        return;
      }

      const useProctorDb = Boolean(existingProctor);
      const targetDb = useProctorDb ? proctorDb : db;
      const docTable = useProctorDb ? 'proctor_documents' : 'documents';
      const verifiedAt = formatNow();
      const verifiedBy = body.verifiedBy || 'Faculty Clearance Officer';
      const feedback = (body.feedback || '').trim();

      targetDb
        .prepare(`
          UPDATE ${docTable} SET
            status = 'rejected', rejection_note = ?, verified_by = ?,
            verified_at = ?, stamp_hash = NULL
          WHERE id = ?
        `)
        .run(feedback, verifiedBy, verifiedAt, docId);

      const updated = useProctorDb
        ? mapProctorDocumentRow(
            proctorDb.prepare('SELECT * FROM proctor_documents WHERE id = ?').get(docId)
          )
        : mapDocumentRow(
            db.prepare('SELECT * FROM documents WHERE id = ?').get(docId)
          );
      broadcastRealtime('document_updated', {
        document: updated,
        assignedProctor: updated.assignedProctor || '',
        proctorDb: useProctorDb,
      });
      sendJson(res, 200, { document: updated });
      return;
    }

    // Bulk student import, IA marks, and subject-wise attendance
    const academic = await handleAcademics(
      req,
      pathname,
      readJsonBody,
      broadcastRealtime
    );
    if (academic) {
      sendJson(res, ...academic);
      return;
    }

    // Teacher Upload / Edit CIE & SEE Marks
    const marksMatch = pathname.match(/^\/api\/students\/([^/]+)\/marks$/);
    if (req.method === 'PUT' && marksMatch) {
      const usn = decodeURIComponent(marksMatch[1]);
      const body = await readJsonBody(req);
      const proctorRow = findProctorStudent(usn);
      const mainRow = proctorRow
        ? null
        : db.prepare('SELECT * FROM students WHERE usn = ?').get(usn);
      const row = proctorRow || mainRow;
      if (!row) {
        sendJson(res, 404, { error: 'Student not found' });
        return;
      }
      const useProctorDb = Boolean(proctorRow);
      const targetDb = useProctorDb ? proctorDb : db;
      const studentTable = useProctorDb ? 'proctor_students' : 'students';
      const valid = (v) => Number.isInteger(v) && v >= 0 && v <= 50;
      const incoming = Array.isArray(body.marks) ? body.marks : [];
      if (
        !incoming.length ||
        !incoming.every((m) => m && valid(m.internal) && valid(m.external))
      ) {
        sendJson(res, 400, {
          error: 'CIE and SEE must be whole numbers from 0 to 50',
        });
        return;
      }
      const marks = JSON.parse(row.marks_json).map((old) => {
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
        return {
          ...old,
          internal: next.internal,
          external: next.external,
          total,
          grade,
        };
      });
      targetDb
        .prepare(`UPDATE ${studentTable} SET marks_json = ? WHERE usn = ?`)
        .run(JSON.stringify(marks), usn);
      const updatedStudent = useProctorDb
        ? mapProctorStudentRow(findProctorStudent(usn))
        : mapStudentRow(db.prepare('SELECT * FROM students WHERE usn = ?').get(usn));
      broadcastRealtime('student_updated', {
        student: updatedStudent,
        proctorName: updatedStudent.proctorName || '',
        proctorDb: useProctorDb,
      });
      sendJson(res, 200, { student: updatedStudent });
      return;
    }

    // Deadlines & Escalation Rules CRUD
    if (req.method === 'GET' && pathname === '/api/deadlines') {
      const deadlines = db
        .prepare('SELECT * FROM deadlines ORDER BY due_date ASC, doc_type ASC')
        .all()
        .map(mapDeadlineRow);
      sendJson(res, 200, { deadlines });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/deadlines') {
      const body = await readJsonBody(req);
      const department = (body.department || DEPARTMENTS[0]).trim();
      const docType = (body.docType || '').trim();
      const category = (body.category || 'Fee Bills').trim();
      const dueDate = (body.dueDate || '').trim();
      const dueSoonDays = Math.max(1, Math.min(30, Number(body.dueSoonDays) || 3));
      const escalationRule =
        (body.escalationRule || 'Notify Student & Flag Proctor').trim();
      const createdBy = (body.createdBy || '').trim();

      if (!docType || !dueDate) {
        sendJson(res, 400, { error: 'Document type and due date are required.' });
        return;
      }

      const existing = db
        .prepare(
          'SELECT id FROM deadlines WHERE LOWER(department) = LOWER(?) AND LOWER(doc_type) = LOWER(?)'
        )
        .get(department, docType);

      const id =
        body.id ||
        existing?.id ||
        `DL-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
      const nowIso = new Date().toISOString();

      db.prepare(`
        INSERT OR REPLACE INTO deadlines (
          id, department, doc_type, category, due_date, due_soon_days,
          escalation_rule, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        department,
        docType,
        category,
        dueDate,
        dueSoonDays,
        escalationRule,
        createdBy,
        nowIso
      );

      const saved = mapDeadlineRow(
        db.prepare('SELECT * FROM deadlines WHERE id = ?').get(id)
      );
      sendJson(res, 200, { deadline: saved });
      return;
    }

    const deleteDeadlineMatch = pathname.match(/^\/api\/deadlines\/([^/]+)$/);
    if (req.method === 'DELETE' && deleteDeadlineMatch) {
      const deadlineId = decodeURIComponent(deleteDeadlineMatch[1]);
      db.prepare('DELETE FROM deadlines WHERE id = ?').run(deadlineId);
      sendJson(res, 200, { deletedId: deadlineId });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API endpoint not found' });
      return;
    }

    if (viteServer) {
      viteServer.middlewares(req, res, () => {
        sendJson(res, 404, { error: 'Not found' });
      });
      return;
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[ADAPT API Error]', err);
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

if (IS_DEV) {
  const { createServer: createViteServer } = await import('vite');
  viteServer = await createViteServer({
    root: ROOT_DIR,
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  });
}

function getLanUrls(port) {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

async function warmOllamaModel() {
  try {
    const ollama = await probeLocalOllama();
    if (!ollama.running || ollama.models.length === 0) return;
    const warmModel =
      (process.env.OLLAMA_MODEL && ollama.models.includes(process.env.OLLAMA_MODEL)
        ? process.env.OLLAMA_MODEL
        : null) || ollama.models[0];
    await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: warmModel,
        messages: [],
        keep_alive: '30m',
      }),
    });
    console.log(`  ➜  Ollama pre-warmed: ${warmModel}`);
  } catch {
    // Non-blocking warmup
  }
}

server.listen(PORT, HOST, () => {
  console.log(
    `ADAPT Unified Server (${IS_DEV ? 'Dev HMR' : 'Production'} + Backend + SQLite) running:`
  );
  console.log(`  ➜  Local:   http://localhost:${PORT}`);
  for (const lanUrl of getLanUrls(PORT)) {
    console.log(`  ➜  Network: ${lanUrl}`);
  }
  console.log(`SQLite database file: ${DB_PATH}`);
  warmOllamaModel();
});
