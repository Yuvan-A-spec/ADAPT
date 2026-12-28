import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GraduationCap,
  Inbox,
  Mail,
  Phone,
  Plus,
  ReceiptIndianRupee,
  Search,
  ShieldCheck,
  Stamp,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEPARTMENTS,
  UPLOAD_CATEGORY_MAP,
  createAcademicMetrics,
  formatINR,
} from '../data/mockRecords';
import {
  evaluateDeadlineStatus,
  evaluateStudentDeadlines,
} from '../utils/adaptAI';
import AddStudents from './AddStudents';
import Attendance from './Attendance';
import IAMarks, { IAPanel } from './IAMarks';
import UploadMarks from './UploadMarks';

const CATEGORY_ICONS = {
  'Fee Bills': ReceiptIndianRupee,
  Certificates: Award,
  Marksheets: FileSpreadsheet,
  Other: FolderKanban,
};

function formatAccountDate(iso) {
  if (!iso) return 'Not logged in yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

function QueueStatusBadge({ status }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#059669]">
        <CheckCircle2 className="w-3 h-3" />
        Verified
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-600">
        <XCircle className="w-3 h-3" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
      <Clock className="w-3 h-3" />
      Pending
    </span>
  );
}

export default function TeacherDashboard({
  user,
  students: allStudents = [],
  documents: allDocuments = [],
  deadlines: allDeadlines = [],
  onSaveDeadline,
  onDeleteDeadline,
  verifiedTodayCount,
  onInspectDocument,
  activeTab: controlledActiveTab,
  onTabChange,
  selectedStudentUsn: controlledStudentUsn,
  onSelectStudentUsn,
  dossierTab: controlledDossierTab,
  onDossierTabChange,
  onSaveMarks,
  onAddStudents,
  onSaveAttendance,
}) {
  const [selectedDepartment, setSelectedDepartment] = useState(
    user.department || DEPARTMENTS[0]
  );

  const students = useMemo(() => {
    if (selectedDepartment === 'ALL') return allStudents;
    return allStudents.filter((s) => s.department === selectedDepartment);
  }, [allStudents, selectedDepartment]);

  const documents = useMemo(() => {
    if (selectedDepartment === 'ALL') return allDocuments;
    const deptUsns = new Set(students.map((s) => s.usn));
    return allDocuments.filter((d) => deptUsns.has(d.studentUsn));
  }, [allDocuments, students, selectedDepartment]);

  const deadlines = useMemo(() => {
    if (selectedDepartment === 'ALL') return allDeadlines;
    return allDeadlines.filter((dl) => dl.department === selectedDepartment);
  }, [allDeadlines, selectedDepartment]);

  const [localActiveTab, setLocalActiveTab] = useState('search');
  const [queueFilter, setQueueFilter] = useState('pending'); // 'pending' | 'all' | 'verified' | 'rejected'
  const [queueCategory, setQueueCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState(null); // null until Search is clicked
  const [localStudentUsn, setLocalStudentUsn] = useState(null);
  const [localDossierTab, setLocalDossierTab] = useState('documents');
  const [searchDefaultersOnly, setSearchDefaultersOnly] = useState(false);
  const [searchLoggedInOnly, setSearchLoggedInOnly] = useState(false);
  const [defaulterStatusFilter, setDefaulterStatusFilter] = useState('defaulters'); // 'defaulters' | 'overdue' | 'due_soon' | 'on_time'
  const [selectedDeadlineId, setSelectedDeadlineId] = useState('all');

  const [newDocType, setNewDocType] = useState('Exam Fee Receipt');
  const [newCategory, setNewCategory] = useState('Fee Bills');
  const [newDueDate, setNewDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [newDueSoonDays, setNewDueSoonDays] = useState('3');
  const [newEscalationRule, setNewEscalationRule] = useState(
    'Notify Student & Flag Proctor'
  );
  const [savingDeadline, setSavingDeadline] = useState(false);

  const activeTab = controlledActiveTab ?? localActiveTab;
  const setActiveTab = onTabChange ?? setLocalActiveTab;

  const selectedStudentUsn =
    controlledStudentUsn !== undefined ? controlledStudentUsn : localStudentUsn;
  const setSelectedStudentUsn = onSelectStudentUsn ?? setLocalStudentUsn;

  const dossierTab = controlledDossierTab ?? localDossierTab;
  const setDossierTab = onDossierTabChange ?? setLocalDossierTab;

  const handleStudentSearch = (e) => {
    e.preventDefault();
    setSubmittedSearch(searchQuery.trim());
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSubmittedSearch(null);
  };

  const openStudentDossier = (usn, initialTab = 'documents') => {
    setSelectedStudentUsn(usn);
    setDossierTab(initialTab);
  };

  const pendingDocs = useMemo(
    () => documents.filter((d) => d.status === 'pending'),
    [documents]
  );

  const filteredQueueDocs = useMemo(() => {
    return documents.filter((doc) => {
      const matchesStatus =
        queueFilter === 'all' ? true : doc.status === queueFilter;
      const matchesCat =
        queueCategory === 'All' ? true : doc.category === queueCategory;
      return matchesStatus && matchesCat;
    });
  }, [documents, queueFilter, queueCategory]);

  // Compute department-scoped student ledger, marks & attendance summaries
  const enrichedStudents = useMemo(() => {
    return students.map((st) => {
      const docs = documents.filter((d) => d.studentUsn === st.usn);
      const feeDocs = docs.filter((d) => d.category === 'Fee Bills');
      const academicDocs = docs.filter((d) => d.category !== 'Fee Bills');
      const currentSemFeeBills = feeDocs.filter(
        (d) => d.semester === st.semester
      );
      const paidVerified = currentSemFeeBills
        .filter((d) => d.status === 'verified')
        .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
      const pendingFees = currentSemFeeBills
        .filter((d) => d.status === 'pending')
        .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
      const clearancePct = Math.min(
        100,
        Math.round((paidVerified / (st.totalFeeRequired || 118500)) * 100)
      );
      const verifiedDocsCount = docs.filter((d) => d.status === 'verified').length;
      const pendingDocsCount = docs.filter((d) => d.status === 'pending').length;

      const fallbackMetrics =
        !st.marks || !st.attendance
          ? createAcademicMetrics(st.department, 0)
          : null;
      const marks = st.marks || fallbackMetrics.marks;
      const attendance = st.attendance || fallbackMetrics.attendance;

      const totalAttended = attendance.reduce((s, a) => s + a.attended, 0);
      const totalHeld = attendance.reduce((s, a) => s + a.totalClasses, 0);
      const overallAttendance =
        totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 0;

      return {
        ...st,
        docs,
        feeDocs,
        academicDocs,
        marks,
        attendance,
        overallAttendance,
        paidVerified,
        pendingFees,
        remainingBalance: Math.max(
          0,
          (st.totalFeeRequired || 118500) - paidVerified
        ),
        clearancePct,
        verifiedDocsCount,
        pendingDocsCount,
        deadlineEval: evaluateStudentDeadlines(st, documents, deadlines),
      };
    });
  }, [students, documents, deadlines]);

  const totalDefaultersCount = useMemo(
    () => enrichedStudents.filter((s) => s.deadlineEval?.isDefaulter).length,
    [enrichedStudents]
  );

  const totalLoggedInCount = useMemo(
    () =>
      enrichedStudents.filter(
        (s) => Number(s.loginCount) > 0 || s.accountSource === 'Self-Registered'
      ).length,
    [enrichedStudents]
  );

  const filteredStudents = useMemo(() => {
    if (
      submittedSearch === null &&
      !searchDefaultersOnly &&
      !searchLoggedInOnly
    ) {
      return [];
    }
    const q = (submittedSearch || '').toLowerCase();
    return enrichedStudents.filter((st) => {
      const matchesQ =
        !q ||
        st.usn.toLowerCase().includes(q) ||
        st.name.toLowerCase().includes(q) ||
        (st.email || '').toLowerCase().includes(q);
      const matchesDef =
        !searchDefaultersOnly || Boolean(st.deadlineEval?.isDefaulter);
      const matchesLogin =
        !searchLoggedInOnly ||
        Number(st.loginCount) > 0 ||
        st.accountSource === 'Self-Registered';
      return matchesQ && matchesDef && matchesLogin;
    });
  }, [
    enrichedStudents,
    submittedSearch,
    searchDefaultersOnly,
    searchLoggedInOnly,
  ]);

  const filteredDefaulters = useMemo(() => {
    const targetDl =
      selectedDeadlineId === 'all'
        ? null
        : deadlines.find((d) => d.id === selectedDeadlineId) || null;

    return enrichedStudents
      .map((st) => {
        if (targetDl) {
          const single = evaluateDeadlineStatus(targetDl, st.docs);
          return {
            student: st,
            status: single.status,
            isDefaulter: single.isDefaulter,
            items: [{ deadline: targetDl, ...single }],
          };
        }
        return {
          student: st,
          status: st.deadlineEval.overallStatus,
          isDefaulter: st.deadlineEval.isDefaulter,
          items: st.deadlineEval.items.filter((it) => it.status !== 'On Time' || it.isDefaulter),
        };
      })
      .filter((entry) => {
        if (defaulterStatusFilter === 'overdue') return entry.status === 'Overdue';
        if (defaulterStatusFilter === 'due_soon') return entry.status === 'Due Soon';
        if (defaulterStatusFilter === 'on_time') return entry.status === 'On Time';
        return entry.isDefaulter;
      });
  }, [enrichedStudents, deadlines, selectedDeadlineId, defaulterStatusFilter]);

  const handleCreateDeadline = async (e) => {
    e.preventDefault();
    if (!newDocType.trim() || !newDueDate || !onSaveDeadline || savingDeadline) {
      return;
    }
    setSavingDeadline(true);
    try {
      await onSaveDeadline({
        department:
          selectedDepartment === 'ALL'
            ? user.department || DEPARTMENTS[0]
            : selectedDepartment,
        docType: newDocType.trim(),
        category: newCategory,
        dueDate: newDueDate,
        dueSoonDays: Number(newDueSoonDays) || 3,
        escalationRule: newEscalationRule,
      });
    } finally {
      setSavingDeadline(false);
    }
  };

  const selectedStudent = useMemo(() => {
    if (!selectedStudentUsn) return null;
    const localHit = enrichedStudents.find((s) => s.usn === selectedStudentUsn);
    if (localHit) return localHit;
    const st = allStudents.find((s) => s.usn === selectedStudentUsn);
    if (!st) return null;
    const docs = allDocuments.filter((d) => d.studentUsn === st.usn);
    const feeDocs = docs.filter((d) => d.category === 'Fee Bills');
    const academicDocs = docs.filter((d) => d.category !== 'Fee Bills');
    const currentSemFeeBills = feeDocs.filter((d) => d.semester === st.semester);
    const paidVerified = currentSemFeeBills
      .filter((d) => d.status === 'verified')
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const pendingFees = currentSemFeeBills
      .filter((d) => d.status === 'pending')
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const fallback = createAcademicMetrics(st.department, 0);
    const marks = st.marks || fallback.marks;
    const attendance = st.attendance || fallback.attendance;
    const totalAttended = attendance.reduce((s, a) => s + a.attended, 0);
    const totalClasses = attendance.reduce((s, a) => s + a.totalClasses, 0);
    return {
      ...st,
      docs,
      feeDocs,
      academicDocs,
      marks,
      attendance,
      overallAttendance: totalClasses > 0 ? Math.round((totalAttended / totalClasses) * 100) : 0,
      paidVerified,
      pendingFees,
      remainingBalance: Math.max(0, (st.totalFeeRequired || 118500) - paidVerified),
      clearancePct: Math.min(
        100,
        Math.round((paidVerified / (st.totalFeeRequired || 118500)) * 100)
      ),
      verifiedDocsCount: docs.filter((d) => d.status === 'verified').length,
      pendingDocsCount: docs.filter((d) => d.status === 'pending').length,
      deadlineEval: evaluateStudentDeadlines(st, allDocuments, allDeadlines),
    };
  }, [selectedStudentUsn, enrichedStudents, allStudents, allDocuments, allDeadlines]);

  const pendingFeeCount = pendingDocs.filter(
    (d) => d.category === 'Fee Bills'
  ).length;
  const pendingOtherCount = pendingDocs.length - pendingFeeCount;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Faculty Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#6366F1]/10 border border-[#6366F1]/25 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#6366F1]">
              <ShieldCheck className="w-3.5 h-3.5" />
              {user.proctorScoped
                ? `Proctor Roster • ${user.assignedProctorName || user.name}`
                : selectedDepartment === 'ALL'
                ? 'All Campus Departments'
                : selectedDepartment}
            </div>
            {user.proctorScoped ? (
              <span className="rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-3 py-1 text-[11px] font-bold text-[#059669]">
                Separate Proctor DB • {students.length} Assigned Students
              </span>
            ) : (
              <select
                aria-label="Filter Department"
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="rounded-full bg-white border border-gray-200/80 px-3 py-1 text-[11px] font-bold text-[#0F1115] cursor-pointer"
              >
                <option value="ALL">All Departments ({DEPARTMENTS.length})</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F1115]">
            Academic Clearance Command
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {user.proctorScoped ? (
              <>
                Showing only students assigned to proctor{' '}
                <span className="font-semibold text-[#0F1115]">
                  {user.assignedProctorName || user.name}
                </span>
                .
              </>
            ) : (
              <>
                Viewing students, login info &amp; records for{' '}
                <span className="font-semibold text-[#0F1115]">
                  {selectedDepartment === 'ALL'
                    ? 'All Departments'
                    : selectedDepartment}
                </span>
                .
              </>
            )}
          </p>
        </div>

        {/* Workspace Tab Switcher */}
        <div className="w-full lg:w-auto flex flex-wrap gap-1 p-1.5 rounded-2xl sm:rounded-full bg-white border border-gray-200/80 shadow-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'search'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Search</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'queue'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <Inbox className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Queue</span>
            {pendingDocs.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  activeTab === 'queue'
                    ? 'bg-[#00D084] text-[#0F1115]'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {pendingDocs.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deadlines')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'deadlines'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Deadlines</span>
            {totalDefaultersCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  activeTab === 'deadlines'
                    ? 'bg-[#00D084] text-[#0F1115]'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {totalDefaultersCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Upload Marks</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ia')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'ia'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <span className="truncate">IA Marks</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'attendance'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <span className="truncate">Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('students')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'students'
                ? 'bg-[#0F1115] text-white shadow-sm'
                : 'text-gray-600 hover:text-[#0F1115]'
            }`}
          >
            <span className="truncate">Add Students</span>
          </button>
        </div>
      </div>

      {/* Live Metric Bento Row (3 High-Contrast Summary Cards) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {/* Card 1: Pending Queue (Obsidian Hero Bento) */}
        <div className="rounded-3xl bg-[#0F1115] text-white p-6 relative overflow-hidden shadow-[0_14px_34px_-12px_rgba(15,17,21,0.25)]">
          <div className="pointer-events-none absolute -right-8 -top-8 w-36 h-36 rounded-full bg-amber-400/15 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Pending Queue
            </span>
            <span className="h-9 w-9 rounded-2xl bg-amber-400/15 text-amber-300 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-2.5">
            <span className="font-display text-4xl font-extrabold text-white">
              {pendingDocs.length}
            </span>
            <span className="text-xs font-semibold text-amber-300">
              Awaiting stamp
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-400">
            {pendingFeeCount} Fee {pendingFeeCount === 1 ? 'Challan' : 'Challans'} •{' '}
            {pendingOtherCount} Academic Docs
          </p>
        </div>

        {/* Card 2: Verified Today */}
        <div className="rounded-3xl bg-white border border-gray-200/80 p-6 hover:-translate-y-0.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Verified Today
            </span>
            <span className="h-9 w-9 rounded-2xl bg-[#00D084]/15 text-[#059669] flex items-center justify-center">
              <Stamp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-2.5">
            <span className="font-display text-4xl font-extrabold text-[#0F1115]">
              {verifiedTodayCount}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#00D084]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#059669]">
              <BadgeCheck className="w-3 h-3" />
              Live Counter
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-500">
            Cryptographic seals issued under {user.identifier}
          </p>
        </div>

        {/* Card 3: Department Students */}
        <div className="rounded-3xl bg-white border border-gray-200/80 p-6 hover:-translate-y-0.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Department Students
            </span>
            <span className="h-9 w-9 rounded-2xl bg-[#6366F1]/12 text-[#6366F1] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-2.5">
            <span className="font-display text-4xl font-extrabold text-[#0F1115]">
              {students.length}
            </span>
            <span className="text-xs font-semibold text-[#6366F1] truncate max-w-[160px]">
              {selectedDepartment === 'ALL' ? 'All Departments' : selectedDepartment}
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-500">
            {documents.length} total department filings indexed
          </p>
        </div>
      </section>

      {/* TAB 1: Student Search (Name or USN) */}
      {activeTab === 'search' && (
        <section className="space-y-5">
          {/* Student Search Input Card */}
          <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F1115]">
                  Student Search
                </h2>
                <p className="text-xs text-gray-500">
                  Enter a student&apos;s{' '}
                  <span className="font-semibold text-[#0F1115]">
                    Name or USN
                  </span>{' '}
                  and click Search to view matching students.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchLoggedInOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    searchLoggedInOnly
                      ? 'bg-[#00D084] text-[#0F1115] border-[#00D084]'
                      : 'bg-[#00D084]/12 border-[#00D084]/35 text-[#059669] hover:bg-[#00D084] hover:text-[#0F1115]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Student Logins ({totalLoggedInCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSearchDefaultersOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    searchDefaultersOnly
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Defaulters Filter ({totalDefaultersCount})
                </button>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] border border-gray-200 px-3.5 py-1.5 text-xs font-semibold text-gray-600">
                  <GraduationCap className="w-3.5 h-3.5 text-[#6366F1]" />
                  {students.length} in{' '}
                  {selectedDepartment === 'ALL' ? 'All Depts' : selectedDepartment}
                </span>
              </div>
            </div>

            <form
              onSubmit={handleStudentSearch}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name or USN (e.g. Aarav Kulkarni or 1RV22CS042)..."
                  aria-label="Student Search by Name or USN"
                  className="w-full rounded-full bg-[#F5F6F8] border border-gray-200/80 pl-11 pr-20 py-3.5 text-base sm:text-sm text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:border-[#0F1115] focus:outline-none transition-all"
                />
                {(searchQuery || submittedSearch !== null) && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white border border-gray-200 px-3 py-1 text-[11px] font-bold text-gray-600 hover:text-[#0F1115] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] font-display font-bold text-xs px-7 py-3.5 transition-all cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
                Search
              </button>
            </form>
          </div>

          {/* Empty until Search, Logins Filter, or Defaulters Filter is active */}
          {(submittedSearch !== null || searchDefaultersOnly || searchLoggedInOnly) && (
            <>
              {filteredStudents.length === 0 ? (
                <div className="rounded-3xl bg-white border border-gray-200/80 p-8 text-center">
                  <p className="font-display text-base font-bold text-[#0F1115]">
                    No students in{' '}
                    {selectedDepartment === 'ALL' ? 'selected departments' : selectedDepartment}{' '}
                    match {submittedSearch ? `“${submittedSearch}”` : 'this filter'}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Try searching by another Name, USN, or Email, or click Search with
                    an empty input to list all students.
                  </p>
                </div>
              ) : (
                <div className="rounded-3xl bg-white border border-gray-200/80 overflow-hidden divide-y divide-gray-100">
                  {filteredStudents.map((st) => {
                    const dlStatus = st.deadlineEval?.overallStatus || 'On Time';
                    const badgeCls =
                      dlStatus === 'Overdue'
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : dlStatus === 'Due Soon'
                        ? 'bg-amber-50 border-amber-200 text-amber-700'
                        : 'bg-[#00D084]/15 border-[#00D084]/35 text-[#059669]';
                    const hasLoggedIn = Number(st.loginCount) > 0;
                    return (
                      <button
                        key={st.usn}
                        type="button"
                        onClick={() => openStudentDossier(st.usn, 'documents')}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-[#F5F6F8] transition-colors text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-10 w-10 rounded-full bg-[#0F1115] text-white font-display font-bold text-xs flex items-center justify-center shrink-0 group-hover:bg-[#00D084] group-hover:text-[#0F1115] transition-colors">
                            {st.avatarInitials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-display text-sm sm:text-base font-bold text-[#0F1115] truncate">
                                {st.name}
                              </p>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                              >
                                {dlStatus}
                              </span>
                              {st.accountSource === 'Self-Registered' && (
                                <span className="rounded-full bg-[#6366F1]/12 border border-[#6366F1]/25 px-2 py-0.5 text-[10px] font-bold text-[#6366F1]">
                                  Self-Registered
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-xs text-[#6366F1]">
                              {st.usn} • {st.email}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {hasLoggedIn
                                ? `Last login: ${formatAccountDate(st.lastLoginAt)} (${st.loginCount} ${
                                    st.loginCount === 1 ? 'login' : 'logins'
                                  })`
                                : 'No student portal login recorded yet'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#0F1115] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 2: Priority Verification Queue */}
      {activeTab === 'queue' && (
        <section className="space-y-4">
          {/* Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-3xl border border-gray-200/80 p-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'pending', label: `Pending (${pendingDocs.length})` },
                { key: 'all', label: `All (${documents.length})` },
                { key: 'verified', label: 'Verified' },
                { key: 'rejected', label: 'Flagged' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setQueueFilter(tab.key)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    queueFilter === tab.key
                      ? 'bg-[#0F1115] text-white'
                      : 'bg-[#F5F6F8] text-gray-600 hover:text-[#0F1115]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {['All', 'Fee Bills', 'Certificates', 'Marksheets'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setQueueCategory(cat)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-all cursor-pointer ${
                    queueCategory === cat
                      ? 'border-[#6366F1] bg-[#6366F1]/10 text-[#6366F1]'
                      : 'border-gray-200 bg-white text-gray-500 hover:text-[#0F1115]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Queue Feed */}
          {filteredQueueDocs.length === 0 ? (
            <div className="rounded-3xl bg-white border border-gray-200/80 p-12 text-center">
              <div className="h-14 w-14 rounded-2xl bg-[#00D084]/12 text-[#059669] flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="font-display text-lg font-extrabold text-[#0F1115]">
                Queue is completely clear
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                No documents in {user.department} match this filter right now.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQueueDocs.map((doc) => {
                const Icon = CATEGORY_ICONS[doc.category] || FileText;
                return (
                  <div
                    key={doc.id}
                    className="group rounded-3xl bg-white border border-gray-200/80 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-gray-300 hover:shadow-[0_12px_30px_-12px_rgba(15,17,21,0.1)] transition-all"
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0">
                      <div
                        className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${
                          doc.category === 'Fee Bills'
                            ? 'bg-[#00D084]/12 text-[#059669]'
                            : doc.category === 'Certificates'
                            ? 'bg-[#6366F1]/12 text-[#6366F1]'
                            : 'bg-[#0F1115]/8 text-[#0F1115]'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openStudentDossier(doc.studentUsn, 'documents')}
                            className="font-mono text-xs font-bold text-[#0F1115] bg-[#F5F6F8] hover:bg-[#0F1115] hover:text-white border border-gray-200 px-2.5 py-0.5 rounded-full transition-colors cursor-pointer"
                          >
                            {doc.studentUsn}
                          </button>
                          <button
                            type="button"
                            onClick={() => openStudentDossier(doc.studentUsn, 'documents')}
                            className="text-xs font-bold text-gray-700 hover:text-[#6366F1] transition-colors cursor-pointer"
                          >
                            {doc.studentName}
                          </button>
                          <span className="text-gray-300">•</span>
                          <span className="text-xs font-medium text-gray-500">
                            {doc.category}
                          </span>
                          <QueueStatusBadge status={doc.status} />
                        </div>

                        <h3 className="font-display text-base font-extrabold text-[#0F1115] truncate">
                          {doc.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                          <span>{doc.semester}</span>
                          <span className="font-mono text-gray-700 font-medium">
                            {doc.category === 'Fee Bills' ? 'UTR:' : 'ID:'}{' '}
                            {doc.utrNumber || doc.id}
                          </span>
                          <span>Uploaded {doc.submittedAt}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-gray-100 shrink-0">
                      {doc.amount ? (
                        <div className="text-left lg:text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Challan Value
                          </p>
                          <p className="font-display text-lg font-extrabold text-[#0F1115]">
                            {formatINR(doc.amount)}
                          </p>
                        </div>
                      ) : (
                        <div className="text-left lg:text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Issuer
                          </p>
                          <p className="text-xs font-semibold text-gray-700 max-w-[160px] truncate">
                            {doc.issuer}
                          </p>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onInspectDocument(doc)}
                        className={`inline-flex items-center gap-2 rounded-full font-bold text-xs px-5 py-3 transition-all cursor-pointer ${
                          doc.status === 'pending'
                            ? 'bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] shadow-sm'
                            : 'bg-[#F5F6F8] hover:bg-[#0F1115] text-[#0F1115] hover:text-white'
                        }`}
                      >
                        <Stamp className="w-3.5 h-3.5" />
                        {doc.status === 'pending'
                          ? 'Inspect & Verify'
                          : 'View Record'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Deadline Reminders, Escalation Rules & Defaulters Filter */}
      {activeTab === 'deadlines' && (
        <section className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Set Submission Deadline Rule */}
            <form
              onSubmit={handleCreateDeadline}
              className="lg:col-span-5 rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <span className="h-9 w-9 rounded-2xl bg-[#6366F1]/12 text-[#6366F1] flex items-center justify-center">
                  <CalendarClock className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F1115]">
                    Set Submission Deadline
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Configure due date &amp; automated escalation rules
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Document Type
                </label>
                <input
                  type="text"
                  list="adapt-deadline-presets"
                  value={newDocType}
                  onChange={(e) => setNewDocType(e.target.value)}
                  placeholder="e.g. Exam Fee Receipt, Internship Certificate"
                  className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8] px-3.5 py-2.5 text-base sm:text-xs font-semibold text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
                />
                <datalist id="adapt-deadline-presets">
                  <option value="Exam Fee Receipt" />
                  <option value="Semester Tuition Fee Receipt" />
                  <option value="Internship Certificate" />
                  <option value="NPTEL Course Certificate" />
                  <option value="Hackathon Certificate" />
                  <option value="VTU Grade Card" />
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8] px-3 py-2.5 text-base sm:text-xs font-semibold text-[#0F1115]"
                  >
                    {UPLOAD_CATEGORY_MAP.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8] px-3 py-2.5 text-base sm:text-xs font-mono text-[#0F1115]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Due Soon Window
                  </label>
                  <select
                    value={newDueSoonDays}
                    onChange={(e) => setNewDueSoonDays(e.target.value)}
                    className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8] px-3 py-2.5 text-base sm:text-xs font-semibold text-[#0F1115]"
                  >
                    <option value="1">1 day before</option>
                    <option value="3">3 days before</option>
                    <option value="5">5 days before</option>
                    <option value="7">7 days before</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Escalation Rule
                  </label>
                  <select
                    value={newEscalationRule}
                    onChange={(e) => setNewEscalationRule(e.target.value)}
                    className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8] px-3 py-2.5 text-base sm:text-xs font-semibold text-[#0F1115]"
                  >
                    <option value="Notify Student & Flag Proctor">
                      Flag Proctor
                    </option>
                    <option value="Block Exam Hall Ticket & Notify Student">
                      Hold Hall Ticket
                    </option>
                    <option value="Auto-Escalate to Proctor & HOD Defaulter List">
                      Escalate to HOD
                    </option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingDeadline || !newDocType.trim() || !newDueDate}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] font-display font-extrabold text-xs py-3 px-5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {savingDeadline ? 'Saving Rule...' : 'Save Deadline Rule'}
              </button>
            </form>

            {/* Right: Active Department Deadlines */}
            <div className="lg:col-span-7 rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F1115]">
                    Active Deadlines ({deadlines.length})
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Automatic On Time / Due Soon / Overdue badges &amp; escalation actions
                  </p>
                </div>
              </div>

              {deadlines.length === 0 ? (
                <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-6 text-center text-xs text-gray-500">
                  No submission deadlines configured for {user.department} yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {deadlines.map((dl) => {
                    const dlState = evaluateDeadlineStatus(dl, []);
                    const clearedCount = enrichedStudents.filter(
                      (st) => !evaluateDeadlineStatus(dl, st.docs).isDefaulter
                    ).length;
                    const badgeCls =
                      dlState.status === 'Overdue'
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : dlState.status === 'Due Soon'
                        ? 'bg-amber-50 border-amber-200 text-amber-700'
                        : 'bg-[#00D084]/15 border-[#00D084]/35 text-[#059669]';
                    return (
                      <div
                        key={dl.id}
                        className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-extrabold text-[#0F1115]">
                              {dl.docType}
                            </span>
                            <span className="rounded-full bg-white border border-gray-200 px-2.5 py-0.5 text-[10px] font-bold text-gray-600">
                              {dl.category}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badgeCls}`}
                            >
                              {dlState.status}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500">
                            Due <span className="font-mono font-semibold text-[#0F1115]">{dl.dueDate}</span>{' '}
                            ({dlState.label}) •{' '}
                            <span className="font-semibold text-[#059669]">
                              {clearedCount}/{enrichedStudents.length} Cleared
                            </span>
                          </p>
                          <p className="text-[11px] font-medium text-[#6366F1]">
                            Escalation: {dl.escalationRule}
                          </p>
                        </div>

                        {onDeleteDeadline && (
                          <button
                            type="button"
                            onClick={() => onDeleteDeadline(dl.id)}
                            title="Remove deadline"
                            aria-label={`Remove ${dl.docType}`}
                            className="h-8 w-8 rounded-full bg-white border border-gray-200 hover:bg-rose-50 hover:border-rose-200 text-gray-500 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Defaulters Filter & Student Escalation Tracker */}
          <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F1115]">
                  Defaulters Filter &amp; Escalation Tracker ({filteredDefaulters.length})
                </h2>
                <p className="text-xs text-gray-500">
                  Filter students by deadline compliance status or specific document type
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 bg-[#F5F6F8] border border-gray-200/80 p-1 rounded-full">
                  {[
                    { key: 'defaulters', label: `All Defaulters (${totalDefaultersCount})` },
                    { key: 'overdue', label: 'Overdue' },
                    { key: 'due_soon', label: 'Due Soon' },
                    { key: 'on_time', label: 'On Time' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDefaulterStatusFilter(tab.key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                        defaulterStatusFilter === tab.key
                          ? 'bg-[#0F1115] text-white'
                          : 'text-gray-600 hover:text-[#0F1115]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <select
                  value={selectedDeadlineId}
                  onChange={(e) => setSelectedDeadlineId(e.target.value)}
                  className="rounded-full bg-[#F5F6F8] border border-gray-200/80 px-3.5 py-1.5 text-xs font-semibold text-[#0F1115]"
                >
                  <option value="all">All Document Deadlines</option>
                  {deadlines.map((dl) => (
                    <option key={dl.id} value={dl.id}>
                      {dl.docType}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredDefaulters.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-8 text-center text-xs text-gray-500">
                No students match the selected deadline compliance filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredDefaulters.map(({ student: st, status, items }) => {
                  const badgeCls =
                    status === 'Overdue'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : status === 'Due Soon'
                      ? 'bg-amber-50 border-amber-200 text-amber-700'
                      : 'bg-[#00D084]/15 border-[#00D084]/35 text-[#059669]';
                  return (
                    <div
                      key={st.usn}
                      className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-extrabold text-[#0F1115]">
                            {st.name}
                          </span>
                          <span className="font-mono text-xs text-[#6366F1]">
                            {st.usn}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badgeCls}`}
                          >
                            {status}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {items.map((it) => (
                            <span
                              key={it.deadline.id}
                              className="inline-flex items-center gap-1 rounded-full bg-white border border-gray-200 px-2.5 py-0.5 text-[10px] font-semibold text-gray-700"
                            >
                              {it.deadline.docType}:{' '}
                              <span
                                className={
                                  it.status === 'Overdue'
                                    ? 'text-rose-600 font-bold'
                                    : it.status === 'Due Soon'
                                    ? 'text-amber-600 font-bold'
                                    : 'text-[#059669] font-bold'
                                }
                              >
                                {it.label}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openStudentDossier(st.usn, 'documents')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] font-bold text-xs px-4 py-2 transition-colors cursor-pointer shrink-0"
                      >
                        Open Dossier
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {activeTab === 'ia' && (
        <IAMarks students={enrichedStudents} role="teacher" />
      )}
      {activeTab === 'attendance' && (
        <Attendance
          students={enrichedStudents}
          role="teacher"
          onSave={onSaveAttendance}
        />
      )}
      {activeTab === 'students' && (
        <AddStudents
          defaultProctor={
            user.proctorScoped ? user.assignedProctorName || user.name : ''
          }
          onAdd={(list, password, proctorName) =>
            onAddStudents(
              list,
              password,
              selectedDepartment === 'ALL' ? undefined : selectedDepartment,
              proctorName
            )
          }
        />
      )}
      {activeTab === 'upload' && (
        <UploadMarks students={enrichedStudents} onSave={onSaveMarks} />
      )}

      {/* Interactive Student Dossier Slide-Over: Documents, Marks, Fees, Attendance */}
      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F1115]/60 backdrop-blur-sm"
          onClick={() => setSelectedStudentUsn(null)}
        >
          <div
            className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-gray-200 flex flex-col animate-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Dossier Header */}
            <div className="bg-[#0F1115] text-white p-6 sm:p-7 sticky top-0 z-10 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-[#00D084] text-[#0F1115] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                    {selectedStudent.avatarInitials}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-xl font-extrabold text-white">
                        {selectedStudent.name}
                      </h3>
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-xs text-[#00D084]">
                        {selectedStudent.usn}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      {selectedStudent.department} • {selectedStudent.semester}
                      {selectedStudent.cgpa ? ` • CGPA ${selectedStudent.cgpa}` : ''}
                      {selectedStudent.section ? ` • Sec ${selectedStudent.section}` : ''}
                      {selectedStudent.batchYear ? ` • ${selectedStudent.batchYear}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-gray-300">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3 text-gray-400" />
                        {selectedStudent.email}
                      </span>
                      {selectedStudent.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-400" />
                          {selectedStudent.phone}
                        </span>
                      )}
                      {selectedStudent.proctorName && (
                        <span>Proctor: {selectedStudent.proctorName}</span>
                      )}
                      {selectedStudent.guardianPhone && (
                        <span>Guardian: {selectedStudent.guardianPhone}</span>
                      )}
                      {selectedStudent.address && (
                        <span>Address: {selectedStudent.address}</span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedStudentUsn(null)}
                  aria-label="Close student dossier"
                  className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 4-Section Dossier Tabs: Documents, Marks, Fees, Attendance */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 sm:p-1 rounded-2xl sm:rounded-full bg-white/10 border border-white/10">
                {[
                  { key: 'documents', label: 'Documents', icon: FileText },
                  { key: 'marks', label: 'Marks', icon: BookOpen },
                  { key: 'fees', label: 'Fees', icon: ReceiptIndianRupee },
                  { key: 'attendance', label: 'Attendance', icon: CalendarCheck },
                ].map((tab) => {
                  const TabIcon = tab.icon;
                  const active = dossierTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDossierTab(tab.key)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full py-2 px-2 text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#00D084] text-[#0F1115]'
                          : 'text-gray-300 hover:text-white'
                      }`}
                    >
                      <TabIcon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dossier Body */}
            <div className="p-6 sm:p-7 flex-1 bg-[#F5F6F8] space-y-5">
              {/* Student Login & Account Credentials Card */}
              <div className="rounded-3xl bg-white border border-gray-200/80 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6366F1]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Student Login &amp; Account Info
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      Number(selectedStudent.loginCount) > 0
                        ? 'bg-[#00D084]/15 text-[#059669]'
                        : 'bg-[#F5F6F8] text-gray-600'
                    }`}
                  >
                    {selectedStudent.accountSource || 'Campus Ledger'} •{' '}
                    {selectedStudent.loginCount || 0}{' '}
                    {Number(selectedStudent.loginCount) === 1 ? 'Login' : 'Logins'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-gray-400">
                      Login Username (USN)
                    </p>
                    <p className="font-mono font-bold text-[#0F1115] mt-0.5">
                      {selectedStudent.usn}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-gray-400">
                      Campus Login Email
                    </p>
                    <p className="font-semibold text-[#0F1115] mt-0.5 truncate">
                      {selectedStudent.email}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-gray-400">
                      Last Portal Login
                    </p>
                    <p className="font-semibold text-[#0F1115] mt-0.5">
                      {formatAccountDate(selectedStudent.lastLoginAt)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-gray-400">
                      Registered On
                    </p>
                    <p className="font-semibold text-[#0F1115] mt-0.5">
                      {formatAccountDate(selectedStudent.createdAt)}
                    </p>
                  </div>
                </div>
              </div>

              {/* SECTION 1: DOCUMENTS */}
              {dossierTab === 'documents' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-base font-extrabold text-[#0F1115]">
                      Uploaded Documents &amp; Certificates (
                      {selectedStudent.docs.length})
                    </h4>
                    <span className="text-xs text-gray-500">
                      Click any document to inspect
                    </span>
                  </div>

                  {selectedStudent.docs.length === 0 ? (
                    <div className="rounded-3xl bg-white border border-gray-200/80 p-8 text-center text-xs text-gray-500">
                      No documents uploaded by this student yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedStudent.docs.map((doc) => {
                        const Icon = CATEGORY_ICONS[doc.category] || FileText;
                        return (
                          <div
                            key={doc.id}
                            onClick={() => onInspectDocument(doc)}
                            className="rounded-2xl bg-white border border-gray-200/80 p-4 flex items-center justify-between gap-3 hover:border-[#0F1115] transition-all cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-10 w-10 rounded-xl bg-[#F5F6F8] text-[#0F1115] flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-display text-sm font-bold text-[#0F1115] truncate">
                                  {doc.title}
                                </p>
                                <p className="text-[11px] text-gray-500 font-mono truncate">
                                  {doc.category} • {doc.semester} •{' '}
                                  {doc.utrNumber || doc.id}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              {doc.amount && (
                                <span className="font-display text-sm font-extrabold text-[#0F1115]">
                                  {formatINR(doc.amount)}
                                </span>
                              )}
                              <QueueStatusBadge status={doc.status} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 2: MARKS */}
              {dossierTab === 'marks' && (
                <div className="space-y-4">
                  <div className="rounded-3xl bg-white border border-gray-200/80 p-5 space-y-4">
                    <h4 className="font-display text-base font-extrabold text-[#0F1115]">
                      IA marks
                    </h4>
                    <IAPanel
                      key={selectedStudent.usn}
                      student={selectedStudent}
                      role="teacher"
                    />
                  </div>
                  <div className="rounded-3xl bg-white border border-gray-200/80 p-5 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        Academic Performance ({selectedStudent.semester})
                      </p>
                      <h4 className="font-display text-lg font-extrabold text-[#0F1115] mt-0.5">
                        Subject-wise CIE &amp; SEE Marks
                      </h4>
                    </div>
                    <div className="rounded-2xl bg-[#0F1115] text-white px-4 py-2.5 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-gray-400">
                        CGPA
                      </p>
                      <p className="font-display text-lg font-extrabold text-[#00D084]">
                        {selectedStudent.cgpa || 'N/A'}
                      </p>
                    </div>
                  </div>

                  {/* Phone Card Layout */}
                  <div className="sm:hidden space-y-2.5">
                    {selectedStudent.marks.map((row) => (
                      <div
                        key={row.code}
                        className="rounded-2xl bg-white border border-gray-200/80 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#6366F1]">
                            {row.code}
                          </span>
                          <span className="rounded-full bg-[#00D084]/15 text-[#059669] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                            Grade {row.grade}
                          </span>
                        </div>
                        <p className="font-display text-sm font-bold text-[#0F1115]">
                          {row.subject}
                        </p>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="rounded-xl bg-[#F5F6F8] py-1.5">
                            <span className="block text-[10px] text-gray-400 font-bold">CIE</span>
                            <span className="font-mono text-xs font-bold text-[#0F1115]">{row.internal}</span>
                          </div>
                          <div className="rounded-xl bg-[#F5F6F8] py-1.5">
                            <span className="block text-[10px] text-gray-400 font-bold">SEE</span>
                            <span className="font-mono text-xs font-bold text-[#0F1115]">{row.external}</span>
                          </div>
                          <div className="rounded-xl bg-[#0F1115] py-1.5 text-white">
                            <span className="block text-[10px] text-gray-400 font-bold">TOTAL</span>
                            <span className="font-mono text-xs font-bold text-[#00D084]">{row.total}/100</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table Layout */}
                  <div className="hidden sm:block rounded-3xl bg-white border border-gray-200/80 overflow-hidden">
                    <div className="grid grid-cols-12 bg-[#F5F6F8] px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                      <span className="col-span-2">Code</span>
                      <span className="col-span-5">Subject</span>
                      <span className="col-span-1 text-right">CIE</span>
                      <span className="col-span-1 text-right">SEE</span>
                      <span className="col-span-2 text-right">Total</span>
                      <span className="col-span-1 text-right">Grd</span>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {selectedStudent.marks.map((row) => (
                        <div
                          key={row.code}
                          className="grid grid-cols-12 px-4 py-3 text-xs items-center"
                        >
                          <span className="col-span-2 font-mono font-semibold text-gray-500">
                            {row.code}
                          </span>
                          <span className="col-span-5 font-semibold text-[#0F1115] pr-2">
                            {row.subject}
                          </span>
                          <span className="col-span-1 text-right font-mono text-gray-600">
                            {row.internal}
                          </span>
                          <span className="col-span-1 text-right font-mono text-gray-600">
                            {row.external}
                          </span>
                          <span className="col-span-2 text-right font-mono font-bold text-[#0F1115]">
                            {row.total}/100
                          </span>
                          <span className="col-span-1 text-right font-mono font-extrabold text-[#059669]">
                            {row.grade}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 3: FEES */}
              {dossierTab === 'fees' && (
                <div className="space-y-4">
                  <div className="rounded-3xl bg-white border border-gray-200/80 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-display text-base font-extrabold text-[#0F1115]">
                        {selectedStudent.semester} Fee Ledger
                      </h4>
                      <span className="rounded-full bg-[#00D084]/15 text-[#059669] px-3 py-1 text-xs font-bold">
                        {selectedStudent.clearancePct}% Cleared
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-2xl bg-[#F5F6F8] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          Verified Paid
                        </p>
                        <p className="font-display text-base sm:text-lg font-extrabold text-[#059669] mt-1">
                          {formatINR(selectedStudent.paidVerified)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F5F6F8] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          Under Review
                        </p>
                        <p className="font-display text-base sm:text-lg font-extrabold text-amber-600 mt-1">
                          {formatINR(selectedStudent.pendingFees)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F5F6F8] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          Remaining Due
                        </p>
                        <p className="font-display text-base sm:text-lg font-extrabold text-[#0F1115] mt-1">
                          {formatINR(selectedStudent.remainingBalance)}
                        </p>
                      </div>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#00D084] transition-all duration-300"
                        style={{ width: `${selectedStudent.clearancePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h4 className="font-display text-sm font-extrabold text-[#0F1115]">
                      Submitted Fee Challans ({selectedStudent.feeDocs.length})
                    </h4>
                    {selectedStudent.feeDocs.length === 0 ? (
                      <div className="rounded-3xl bg-white border border-gray-200/80 p-8 text-center text-xs text-gray-500">
                        No fee bills uploaded yet.
                      </div>
                    ) : (
                      selectedStudent.feeDocs.map((doc) => (
                        <div
                          key={doc.id}
                          onClick={() => onInspectDocument(doc)}
                          className="rounded-2xl bg-white border border-gray-200/80 p-4 flex items-center justify-between gap-3 hover:border-[#0F1115] transition-all cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-[#0F1115] truncate">
                              {doc.title}
                            </p>
                            <p className="text-[11px] text-gray-500 font-mono truncate">
                              {doc.semester} • {doc.utrNumber}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-display text-sm font-extrabold text-[#0F1115]">
                              {formatINR(doc.amount)}
                            </span>
                            <QueueStatusBadge status={doc.status} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* SECTION 4: ATTENDANCE */}
              {dossierTab === 'attendance' && (
                <div className="space-y-4">
                  <div className="rounded-3xl bg-white border border-gray-200/80 p-5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        Semester Attendance Standing
                      </p>
                      <h4 className="font-display text-lg font-extrabold text-[#0F1115] mt-0.5">
                        Overall: {selectedStudent.overallAttendance}%
                      </h4>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Minimum 75% required for VTU Semester End Examination.
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 ${
                        selectedStudent.overallAttendance >= 85
                          ? 'bg-[#00D084]/15 text-[#059669]'
                          : selectedStudent.overallAttendance >= 75
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-rose-50 text-rose-600 border border-rose-200'
                      }`}
                    >
                      {selectedStudent.overallAttendance >= 85
                        ? 'Eligible'
                        : selectedStudent.overallAttendance >= 75
                        ? 'Condonation Watch'
                        : 'Shortage'}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {selectedStudent.attendance.map((item) => (
                      <div
                        key={item.code}
                        className="rounded-2xl bg-white border border-gray-200/80 p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="font-mono text-[11px] font-bold text-[#6366F1]">
                              {item.code}
                            </span>
                            <p className="font-display text-sm font-bold text-[#0F1115] truncate">
                              {item.subject}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`font-display text-base font-extrabold ${
                                item.percentage >= 85
                                  ? 'text-[#059669]'
                                  : item.percentage >= 75
                                  ? 'text-amber-600'
                                  : 'text-rose-600'
                              }`}
                            >
                              {item.percentage}%
                            </p>
                            <p className="text-[11px] font-mono text-gray-500">
                              {item.attended} / {item.totalClasses} classes
                            </p>
                          </div>
                        </div>

                        <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.percentage >= 85
                                ? 'bg-[#00D084]'
                                : item.percentage >= 75
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
