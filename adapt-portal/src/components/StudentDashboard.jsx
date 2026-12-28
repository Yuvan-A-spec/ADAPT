import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Plus,
  ReceiptIndianRupee,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import {
  ACADEMIC_YEARS,
  CATEGORY_GRADIENTS,
  CERTIFICATE_REQUIREMENTS,
  SEMESTERS,
  SEMESTER_FEE_SCHEDULE,
  UPLOAD_CATEGORY_MAP,
  formatINR,
} from '../data/mockRecords';
import {
  evaluateDeadlineStatus,
  parseUploadFileWithAI,
  runPreUploadCheck,
  verifyDocumentWithOcr,
} from '../utils/adaptAI';
import Attendance from './Attendance';
import IAMarks from './IAMarks';

const CATEGORY_ICON_MAP = {
  'Fee Bills': ReceiptIndianRupee,
  Certificates: Award,
  Marksheets: FileSpreadsheet,
  'My Documents': FileText,
  Other: FolderKanban,
};

function StatusBadge({ status, labelOverride }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-3 py-1 text-[11px] font-bold text-[#059669]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {labelOverride || 'Verified'}
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-[11px] font-bold text-rose-600">
        <XCircle className="w-3.5 h-3.5" />
        {labelOverride || 'Action Required'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-700">
      <Clock className="w-3.5 h-3.5" />
      {labelOverride || 'Pending Review'}
    </span>
  );
}

function DocumentOfferCard({ doc, onSelect, statusLabelOverride }) {
  const Icon = CATEGORY_ICON_MAP[doc.category] || FileText;

  return (
    <article
      onClick={() => onSelect(doc)}
      className="group rounded-3xl bg-white border border-gray-200/80 overflow-hidden shadow-[0_4px_20px_-8px_rgba(15,17,21,0.06)] hover:shadow-[0_18px_36px_-12px_rgba(15,17,21,0.14)] hover:-translate-y-1 transition-all duration-200 cursor-pointer flex flex-col justify-between"
    >
      <div>
        {/* Colored Gradient Header Banner (UNiDAYS Offer-Card Style) */}
        <div
          className={`relative h-32 p-5 bg-gradient-to-br ${
            doc.bannerGradient ||
            CATEGORY_GRADIENTS[doc.category] ||
            CATEGORY_GRADIENTS.Other
          } text-white flex flex-col justify-between overflow-hidden`}
        >
          <div className="pointer-events-none absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/10 blur-xl group-hover:scale-125 transition-transform duration-500" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-md border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white">
              <Icon className="w-3 h-3" />
              {doc.category}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/25 backdrop-blur-md px-2.5 py-1 text-[11px] font-mono text-gray-100">
              {doc.semester}
            </span>
          </div>

          <div className="relative z-10 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-white/75 font-medium truncate">
                {doc.subType}
              </p>
              {doc.amount ? (
                <p className="font-display text-xl font-extrabold text-white tracking-tight">
                  {formatINR(doc.amount)}
                </p>
              ) : (
                <p className="font-mono text-xs font-semibold text-white/90 truncate">
                  {doc.utrNumber || doc.id}
                </p>
              )}
            </div>
            <div className="h-8 w-8 rounded-full bg-white/15 backdrop-blur-md flex items-center justify-center group-hover:bg-[#00D084] group-hover:text-[#0F1115] transition-colors shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge
              status={doc.status}
              labelOverride={statusLabelOverride}
            />
            {doc.status === 'verified' && doc.stampHash && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6366F1]">
                <BadgeCheck className="w-3.5 h-3.5" />
                Stamped
              </span>
            )}
          </div>

          <h3 className="font-display text-base font-extrabold text-[#0F1115] leading-snug line-clamp-2 group-hover:text-[#10B981] transition-colors">
            {doc.title}
          </h3>

          <div className="space-y-1 text-xs text-gray-500">
            <div className="flex items-center justify-between gap-2">
              <span>{doc.category === 'Fee Bills' ? 'UTR Ref:' : 'Ref ID:'}</span>
              <span className="font-mono font-semibold text-gray-700 truncate max-w-[175px]">
                {doc.utrNumber || doc.id}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Submitted:</span>
              <span className="font-medium text-gray-700">
                {doc.submittedAt}
              </span>
            </div>
          </div>

          {/* Rejection Note Alert Strip */}
          {doc.status === 'rejected' && doc.rejectionNote && (
            <div className="mt-2 rounded-2xl bg-rose-50 border border-rose-200/80 p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="text-[11px] font-medium text-rose-700 leading-relaxed line-clamp-3">
                {doc.rejectionNote}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-5 py-3 bg-[#F5F6F8]/70 border-t border-gray-100 flex items-center justify-between text-[11px] font-semibold text-gray-500">
        <span className="truncate max-w-[180px]">{doc.issuer}</span>
        <span className="text-[#0F1115] group-hover:text-[#059669] transition-colors">
          Inspect →
        </span>
      </div>
    </article>
  );
}

export default function StudentDashboard({
  user,
  studentProfile,
  documents,
  deadlines = [],
  activeCategory,
  selectedFeeYear,
  onSelectFeeYear,
  selectedFeeSemester,
  onSelectFeeSemester,
  onSelectDocument,
  onUploadDocument,
  uploadModalOpen,
  onOpenUploadModal,
  onCloseUploadModal,
  reuploadDoc,
}) {
  const [certFilter, setCertFilter] = useState('all'); // 'all' | 'completed' | 'incomplete'

  const studentDocs = useMemo(
    () => documents.filter((doc) => doc.studentUsn === user.identifier),
    [documents, user.identifier]
  );

  const filteredDocs = useMemo(() => {
    if (activeCategory === 'All') return studentDocs;
    return studentDocs.filter((doc) => doc.category === activeCategory);
  }, [studentDocs, activeCategory]);

  const currentSemester = studentProfile?.semester || 'Sem 5';

  // Hero Clearance Card metrics (scoped to student's active semester)
  const metrics = useMemo(() => {
    const totalFeeRequired =
      studentProfile?.totalFeeRequired ||
      SEMESTER_FEE_SCHEDULE[currentSemester] ||
      118500;
    const currentSemFeeBills = studentDocs.filter(
      (d) => d.category === 'Fee Bills' && d.semester === currentSemester
    );

    const paidVerified = currentSemFeeBills
      .filter((d) => d.status === 'verified')
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);

    const pendingFeeAmount = currentSemFeeBills
      .filter((d) => d.status === 'pending')
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);

    const pendingBalance = Math.max(0, totalFeeRequired - paidVerified);
    const clearancePct = Math.min(
      100,
      Math.round((paidVerified / totalFeeRequired) * 100)
    );

    const verifiedCount = studentDocs.filter((d) => d.status === 'verified').length;
    const pendingCount = studentDocs.filter((d) => d.status === 'pending').length;
    const rejectedCount = studentDocs.filter((d) => d.status === 'rejected').length;

    return {
      totalFeeRequired,
      paidVerified,
      pendingFeeAmount,
      pendingBalance,
      clearancePct,
      verifiedCount,
      pendingCount,
      rejectedCount,
    };
  }, [studentDocs, studentProfile, currentSemester]);

  // Sem 1 to Sem 8 Fee Bills summary
  const semesterLedgers = useMemo(() => {
    const feeDocs = studentDocs.filter((d) => d.category === 'Fee Bills');
    const currentSemNum = Number(currentSemester.replace('Sem ', '')) || 5;

    return SEMESTERS.map((sem) => {
      const semNum = Number(sem.replace('Sem ', ''));
      const semBills = feeDocs.filter((d) => d.semester === sem);
      const targetFee = SEMESTER_FEE_SCHEDULE[sem] || 118500;
      const paid = semBills
        .filter((d) => d.status === 'verified')
        .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
      const pendingAmt = semBills
        .filter((d) => d.status === 'pending')
        .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
      const hasRejected = semBills.some((d) => d.status === 'rejected');
      const remaining = Math.max(0, targetFee - paid);
      const pct = Math.min(100, Math.round((paid / targetFee) * 100));

      let statusLabel = 'Upcoming';
      let statusTone = 'neutral';
      if (remaining === 0) {
        statusLabel = 'Paid & Cleared';
        statusTone = 'cleared';
      } else if (hasRejected) {
        statusLabel = 'Action Required';
        statusTone = 'rejected';
      } else if (paid > 0 || pendingAmt > 0 || semNum <= currentSemNum) {
        statusLabel = 'Balance Due';
        statusTone = 'pending';
      }

      return {
        semester: sem,
        semNum,
        targetFee,
        paid,
        pendingAmt,
        remaining,
        pct,
        bills: semBills,
        statusLabel,
        statusTone,
      };
    });
  }, [studentDocs, currentSemester]);

  const activeSemesterLedger = useMemo(
    () =>
      semesterLedgers.find((s) => s.semester === selectedFeeSemester) || null,
    [semesterLedgers, selectedFeeSemester]
  );

  // Academic Year 1 to Year 4 ledgers grouping Semesters 1–8
  const yearLedgers = useMemo(() => {
    return ACADEMIC_YEARS.map((yr) => {
      const sems = yr.semesters
        .map((semName) => semesterLedgers.find((s) => s.semester === semName))
        .filter(Boolean);
      const targetFee = sems.reduce((sum, s) => sum + s.targetFee, 0);
      const paid = sems.reduce((sum, s) => sum + s.paid, 0);
      const pendingAmt = sems.reduce((sum, s) => sum + s.pendingAmt, 0);
      const remaining = Math.max(0, targetFee - paid);
      const pct = targetFee > 0 ? Math.min(100, Math.round((paid / targetFee) * 100)) : 0;
      const billsCount = sems.reduce((sum, s) => sum + s.bills.length, 0);
      const hasRejected = sems.some((s) => s.statusTone === 'rejected');
      const hasPending = sems.some((s) => s.statusTone === 'pending');

      let statusTone = 'neutral';
      if (remaining === 0) {
        statusTone = 'cleared';
      } else if (hasRejected) {
        statusTone = 'rejected';
      } else if (hasPending || paid > 0 || pendingAmt > 0) {
        statusTone = 'pending';
      }

      return {
        ...yr,
        sems,
        targetFee,
        paid,
        pendingAmt,
        remaining,
        pct,
        billsCount,
        statusTone,
      };
    });
  }, [semesterLedgers]);

  const activeYearLedger = useMemo(
    () => yearLedgers.find((y) => y.id === selectedFeeYear) || null,
    [yearLedgers, selectedFeeYear]
  );

  // Certificates Completed vs Not Completed
  const certificateGroups = useMemo(() => {
    const certDocs = studentDocs.filter((d) => d.category === 'Certificates');
    const completed = certDocs.filter((d) => d.status === 'verified');
    const incompleteUploaded = certDocs.filter((d) => d.status !== 'verified');

    const unsubmittedRequirements = CERTIFICATE_REQUIREMENTS.filter(
      (req) =>
        !certDocs.some(
          (doc) =>
            doc.title.toLowerCase().includes(req.title.toLowerCase()) ||
            doc.subType?.toLowerCase() === req.title.toLowerCase()
        )
    );

    const notCompletedTotal =
      incompleteUploaded.length + unsubmittedRequirements.length;

    return {
      completed,
      incompleteUploaded,
      unsubmittedRequirements,
      notCompletedTotal,
      totalCount: completed.length + notCompletedTotal,
    };
  }, [studentDocs]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Hero Clearance Card (Dark Obsidian Bento Card) */}
      <section className="relative rounded-3xl bg-[#0F1115] text-white p-6 sm:p-8 lg:p-10 overflow-hidden shadow-[0_20px_50px_-15px_rgba(15,17,21,0.28)]">
        {/* Ambient Glows */}
        <div className="pointer-events-none absolute -top-24 right-10 w-80 h-80 rounded-full bg-[#00D084]/18 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#6366F1]/20 blur-3xl" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Status & Progress */}
          <div className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-3 py-1 text-xs font-bold text-[#00D084]">
                <ShieldCheck className="w-3.5 h-3.5" />
                {metrics.clearancePct === 100
                  ? `${currentSemester} Clearance Unlocked`
                  : `${currentSemester} Clearance In Progress`}
              </span>
              <span className="rounded-full bg-white/10 border border-white/10 px-3 py-1 text-xs font-mono text-gray-300">
                {user.identifier} • {currentSemester}
                {studentProfile?.section ? ` • Sec ${studentProfile.section}` : ''}
                {studentProfile?.batchYear ? ` • ${studentProfile.batchYear}` : ''}
              </span>
              {(studentProfile?.proctorName || user?.proctorName) && (
                <span className="rounded-full bg-[#6366F1]/25 border border-[#6366F1]/45 px-3 py-1 text-xs font-semibold text-indigo-100">
                  Proctor: {studentProfile?.proctorName || user?.proctorName}
                </span>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                {studentProfile?.department || 'Academic Clearance Ledger'}
              </h1>
              <p className="mt-1.5 text-sm text-gray-400">
                All uploaded fee challans &amp; certificates sync directly to your
                faculty proctor&apos;s verification queue.
              </p>
            </div>

            {/* Fee Progress Bar */}
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    {currentSemester} Verified Paid Fees
                  </p>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      {formatINR(metrics.paidVerified)}
                    </span>
                    <span className="text-xs text-gray-400">
                      of {formatINR(metrics.totalFeeRequired)} required
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Remaining Balance
                  </p>
                  <p className="font-display text-lg sm:text-xl font-bold text-amber-300 mt-0.5">
                    {formatINR(metrics.pendingBalance)}
                    {metrics.pendingFeeAmount > 0 && (
                      <span className="ml-2 text-xs font-medium text-gray-400">
                        ({formatINR(metrics.pendingFeeAmount)} under review)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Glowing Mint Progress Bar */}
              <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#00D084] to-[#34D399] shadow-[0_0_16px_rgba(0,208,132,0.7)] transition-all duration-500"
                  style={{ width: `${metrics.clearancePct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-gray-400">
                <span className="font-semibold text-[#00D084]">
                  {metrics.clearancePct}% Cleared ({currentSemester})
                </span>
                <span>
                  {metrics.verifiedCount} Verified • {metrics.pendingCount} Pending •{' '}
                  {metrics.rejectedCount} Action Required
                </span>
              </div>
            </div>
          </div>

          {/* Right: Primary Mint CTA & Quick Bento Stat */}
          <div className="lg:col-span-4 flex flex-col gap-3.5">
            <button
              type="button"
              onClick={() => onOpenUploadModal(null)}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] font-display font-extrabold text-sm sm:text-base py-4 px-6 shadow-[0_12px_30px_-8px_rgba(0,208,132,0.55)] hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.5]" />
              Upload Document
            </button>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 text-center">
                <p className="font-display text-xl font-extrabold text-[#00D084]">
                  {metrics.verifiedCount}
                </p>
                <p className="text-[11px] text-gray-400 font-medium mt-0.5">
                  Verified
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 text-center">
                <p className="font-display text-xl font-extrabold text-amber-300">
                  {metrics.pendingCount}
                </p>
                <p className="text-[11px] text-gray-400 font-medium mt-0.5">
                  In Queue
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 text-center">
                <p className="font-display text-xl font-extrabold text-rose-400">
                  {metrics.rejectedCount}
                </p>
                <p className="text-[11px] text-gray-400 font-medium mt-0.5">
                  Flagged
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Submission Deadlines & Reminders Bar */}
      {deadlines.length > 0 && activeCategory === 'All' && (
        <section className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-[#6366F1]/12 text-[#6366F1] flex items-center justify-center">
                <CalendarClock className="w-4 h-4" />
              </span>
              <div>
                <h2 className="font-display text-sm sm:text-base font-extrabold text-[#0F1115]">
                  Submission Deadlines &amp; Reminders
                </h2>
                <p className="text-[11px] text-gray-500">
                  Live department schedule with automatic escalation tracking
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {deadlines.map((dl) => {
              const evalResult = evaluateDeadlineStatus(dl, studentDocs);
              const badgeCls =
                evalResult.status === 'Overdue'
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : evalResult.status === 'Due Soon'
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-[#00D084]/15 border-[#00D084]/35 text-[#059669]';
              return (
                <div
                  key={dl.id}
                  className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                        {dl.category}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                      >
                        {evalResult.status}
                      </span>
                    </div>
                    <p className="font-display text-xs sm:text-sm font-extrabold text-[#0F1115]">
                      {dl.docType}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Due <span className="font-mono font-semibold">{dl.dueDate}</span> •{' '}
                      {evalResult.label}
                    </p>
                  </div>

                  {evalResult.status !== 'On Time' || !evalResult.matchedDoc ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenUploadModal({
                          isPrefill: true,
                          category: dl.category,
                          title: dl.docType,
                          semester: currentSemester,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] text-[11px] font-bold py-1.5 px-3 transition-colors cursor-pointer"
                    >
                      <UploadCloud className="w-3 h-3" />
                      Upload Now
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-[#059669]">
                      ✓ Cleared on schedule
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* VIEW A: Fee Bills — Year List -> Semesters Inside Year -> Individual Semester Receipts */}
      {activeCategory === 'Fee Bills' && (
        <section className="space-y-5">
          {!activeYearLedger && !activeSemesterLedger ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                    Fee Bills by Academic Year
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500">
                    Select an academic year to view its semesters, paid fees,
                    and remaining balance.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-gray-200/80 px-3.5 py-1.5 text-xs font-semibold text-gray-600">
                  <ReceiptIndianRupee className="w-3.5 h-3.5 text-[#00D084]" />
                  4 Academic Years • 8 Semesters
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {yearLedgers.map((yr) => (
                  <article
                    key={yr.id}
                    onClick={() => onSelectFeeYear(yr.id)}
                    className="group rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 hover:-translate-y-1 hover:shadow-[0_16px_34px_-12px_rgba(15,17,21,0.12)] transition-all cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center rounded-full bg-[#0F1115] text-white px-3.5 py-1 font-display text-xs font-extrabold">
                            {yr.label}
                          </span>
                          <span className="font-mono text-xs font-semibold text-gray-500">
                            {yr.subtitle}
                          </span>
                        </div>

                        {yr.statusTone === 'cleared' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#059669]">
                            <CheckCircle2 className="w-3 h-3" />
                            Paid
                          </span>
                        )}
                        {yr.statusTone === 'pending' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                            <Clock className="w-3 h-3" />
                            Due
                          </span>
                        )}
                        {yr.statusTone === 'rejected' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-600">
                            <AlertTriangle className="w-3 h-3" />
                            Flagged
                          </span>
                        )}
                        {yr.statusTone === 'neutral' && (
                          <span className="inline-flex items-center rounded-full bg-[#F5F6F8] border border-gray-200 px-2.5 py-0.5 text-[11px] font-semibold text-gray-500">
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div className="rounded-2xl bg-[#F5F6F8] p-4 space-y-2.5">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <span className="text-[11px] text-gray-500 font-medium block">
                              Paid
                            </span>
                            <span className="font-display text-base sm:text-lg font-extrabold text-[#059669]">
                              {formatINR(yr.paid)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[11px] text-gray-500 font-medium block">
                              Remaining
                            </span>
                            <span
                              className={`font-display text-base sm:text-lg font-extrabold ${
                                yr.remaining === 0
                                  ? 'text-gray-400'
                                  : 'text-[#0F1115]'
                              }`}
                            >
                              {formatINR(yr.remaining)}
                            </span>
                          </div>
                        </div>

                        <div className="w-full h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#00D084] transition-all duration-300"
                            style={{ width: `${yr.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs font-semibold">
                      <span className="text-gray-500">
                        {yr.billsCount}{' '}
                        {yr.billsCount === 1 ? 'Receipt' : 'Receipts'} •{' '}
                        {yr.pct}% Cleared
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#0F1115] group-hover:text-[#059669] transition-colors">
                        View Semesters
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : activeYearLedger && !activeSemesterLedger ? (
            /* Level 2: Semesters Inside the Selected Year */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectFeeYear(null)}
                  className="inline-flex items-center gap-2 rounded-full bg-white border border-gray-200 hover:border-[#0F1115] px-4 py-2 text-xs font-bold text-[#0F1115] transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All Academic Years
                </button>

                <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-gray-200/80 px-3.5 py-1.5 text-xs font-semibold text-gray-600">
                  {activeYearLedger.label} ({activeYearLedger.subtitle})
                </span>
              </div>

              <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Academic Year Fee Overview
                  </span>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                    {activeYearLedger.label} — Select Semester
                  </h2>
                </div>
                <div className="flex items-center gap-5 text-sm">
                  <div>
                    <span className="text-[11px] text-gray-400 block uppercase font-bold">
                      Year Paid
                    </span>
                    <span className="font-display text-lg font-extrabold text-[#059669]">
                      {formatINR(activeYearLedger.paid)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-gray-400 block uppercase font-bold">
                      Year Remaining
                    </span>
                    <span className="font-display text-lg font-extrabold text-[#0F1115]">
                      {formatINR(activeYearLedger.remaining)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {activeYearLedger.sems.map((sem) => (
                  <article
                    key={sem.semester}
                    onClick={() => onSelectFeeSemester(sem.semester)}
                    className="group rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 hover:-translate-y-1 hover:shadow-[0_16px_34px_-12px_rgba(15,17,21,0.12)] transition-all cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] text-white px-3.5 py-1 font-display text-xs font-extrabold">
                          {sem.semester}
                        </span>

                        {sem.statusTone === 'cleared' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#059669]">
                            <CheckCircle2 className="w-3 h-3" />
                            Paid
                          </span>
                        )}
                        {sem.statusTone === 'pending' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                            <Clock className="w-3 h-3" />
                            Due
                          </span>
                        )}
                        {sem.statusTone === 'rejected' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-600">
                            <AlertTriangle className="w-3 h-3" />
                            Flagged
                          </span>
                        )}
                        {sem.statusTone === 'neutral' && (
                          <span className="inline-flex items-center rounded-full bg-[#F5F6F8] border border-gray-200 px-2.5 py-0.5 text-[11px] font-semibold text-gray-500">
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div className="rounded-2xl bg-[#F5F6F8] p-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-500 font-medium">Paid</span>
                          <span className="font-display text-base font-extrabold text-[#059669]">
                            {formatINR(sem.paid)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-500 font-medium">
                            Remaining
                          </span>
                          <span
                            className={`font-display text-base font-extrabold ${
                              sem.remaining === 0
                                ? 'text-gray-400'
                                : 'text-[#0F1115]'
                            }`}
                          >
                            {formatINR(sem.remaining)}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#00D084] transition-all duration-300"
                            style={{ width: `${sem.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs font-semibold">
                      <span className="text-gray-500">
                        {sem.bills.length}{' '}
                        {sem.bills.length === 1 ? 'Receipt' : 'Receipts'}
                        {sem.pendingAmt > 0 && (
                          <span className="text-amber-600 ml-1">
                            • Pending
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#0F1115] group-hover:text-[#059669] transition-colors">
                        Open {sem.semester}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            /* Level 3: Individual Semester Fee Bills View */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectFeeSemester(null)}
                  className="inline-flex items-center gap-2 rounded-full bg-white border border-gray-200 hover:border-[#0F1115] px-4 py-2 text-xs font-bold text-[#0F1115] transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {activeYearLedger
                    ? `Back to ${activeYearLedger.label} (${activeYearLedger.subtitle})`
                    : 'Back to Semesters'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenUploadModal({
                      isPrefill: true,
                      category: 'Fee Bills',
                      semester: activeSemesterLedger.semester,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] px-5 py-2.5 text-xs font-extrabold transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Upload {activeSemesterLedger.semester} Fee Bill
                </button>
              </div>

              {/* Semester Fee Breakdown Banner */}
              <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Individual Semester Ledger
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                      {activeSemesterLedger.semester} Fee Summary
                    </h2>
                  </div>
                  <span
                    className={`rounded-full px-3.5 py-1 text-xs font-bold ${
                      activeSemesterLedger.remaining === 0
                        ? 'bg-[#00D084]/15 text-[#059669]'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {activeSemesterLedger.pct}% Cleared
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="rounded-2xl bg-[#F5F6F8] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Semester Fee Total
                    </p>
                    <p className="font-display text-xl font-extrabold text-[#0F1115] mt-1">
                      {formatINR(activeSemesterLedger.targetFee)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#00D084]/10 border border-[#00D084]/25 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#059669]">
                      Paid (Verified)
                    </p>
                    <p className="font-display text-xl font-extrabold text-[#059669] mt-1">
                      {formatINR(activeSemesterLedger.paid)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F6F8] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Remaining Balance
                    </p>
                    <p className="font-display text-xl font-extrabold text-[#0F1115] mt-1">
                      {formatINR(activeSemesterLedger.remaining)}
                    </p>
                    {activeSemesterLedger.pendingAmt > 0 && (
                      <p className="text-[11px] font-medium text-amber-600 mt-0.5">
                        {formatINR(activeSemesterLedger.pendingAmt)} under faculty review
                      </p>
                    )}
                  </div>
                </div>

                <div className="w-full h-2.5 rounded-full bg-gray-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#00D084] transition-all duration-300"
                    style={{ width: `${activeSemesterLedger.pct}%` }}
                  />
                </div>
              </div>

              {activeSemesterLedger.bills.length === 0 ? (
                <div className="rounded-3xl bg-white border border-gray-200/80 p-10 text-center">
                  <div className="h-12 w-12 rounded-2xl bg-[#F5F6F8] text-gray-400 flex items-center justify-center mx-auto mb-3">
                    <ReceiptIndianRupee className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0F1115]">
                    No fee receipts uploaded for {activeSemesterLedger.semester}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                    Remaining balance is{' '}
                    <span className="font-bold text-[#0F1115]">
                      {formatINR(activeSemesterLedger.remaining)}
                    </span>
                    . Upload your SBI Collect challan or UPI receipt to start verification.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUploadModal({
                        isPrefill: true,
                        category: 'Fee Bills',
                        semester: activeSemesterLedger.semester,
                      })
                    }
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0F1115] text-white font-semibold text-xs px-5 py-3 hover:bg-[#1F242E] transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#00D084]" />
                    Upload {activeSemesterLedger.semester} Receipt
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {activeSemesterLedger.bills.map((doc) => (
                    <DocumentOfferCard
                      key={doc.id}
                      doc={doc}
                      onSelect={onSelectDocument}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* VIEW B: Certificates — Completed vs Not Completed */}
      {activeCategory === 'Certificates' && (
        <section className="space-y-6">
          {/* Completion Header & Filter Pills */}
          <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                Certificates &amp; Credentials
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                Track completed faculty-verified certificates alongside pending
                or remaining requirements.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                {
                  key: 'all',
                  label: `All (${certificateGroups.totalCount})`,
                },
                {
                  key: 'completed',
                  label: `Completed (${certificateGroups.completed.length})`,
                },
                {
                  key: 'incomplete',
                  label: `Not Completed (${certificateGroups.notCompletedTotal})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setCertFilter(tab.key)}
                  className={`rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                    certFilter === tab.key
                      ? 'bg-[#0F1115] text-white shadow-xs'
                      : 'bg-[#F5F6F8] text-gray-600 hover:text-[#0F1115]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Completed Certificates Section */}
          {(certFilter === 'all' || certFilter === 'completed') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-7 w-7 rounded-full bg-[#00D084]/15 text-[#059669] flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                  <h3 className="font-display text-lg font-extrabold text-[#0F1115]">
                    Completed Certificates ({certificateGroups.completed.length})
                  </h3>
                </div>
                <span className="text-xs font-semibold text-[#059669]">
                  Verified &amp; Stamped
                </span>
              </div>

              {certificateGroups.completed.length === 0 ? (
                <div className="rounded-3xl bg-white border border-gray-200/80 p-8 text-center text-xs text-gray-500">
                  No completed certificates verified yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {certificateGroups.completed.map((doc) => (
                    <DocumentOfferCard
                      key={doc.id}
                      doc={doc}
                      onSelect={onSelectDocument}
                      statusLabelOverride="Completed"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Not Completed Certificates Section */}
          {(certFilter === 'all' || certFilter === 'incomplete') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-7 w-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Clock className="w-4 h-4" />
                  </span>
                  <h3 className="font-display text-lg font-extrabold text-[#0F1115]">
                    Not Completed ({certificateGroups.notCompletedTotal})
                  </h3>
                </div>
                <span className="text-xs font-medium text-gray-500">
                  Pending approval or not yet uploaded
                </span>
              </div>

              {certificateGroups.notCompletedTotal === 0 ? (
                <div className="rounded-3xl bg-white border border-gray-200/80 p-8 text-center">
                  <p className="font-display text-base font-bold text-[#059669]">
                    All certificate requirements completed!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {certificateGroups.incompleteUploaded.map((doc) => (
                    <DocumentOfferCard
                      key={doc.id}
                      doc={doc}
                      onSelect={onSelectDocument}
                      statusLabelOverride={
                        doc.status === 'rejected'
                          ? 'Not Completed • Action Required'
                          : 'Not Completed • Pending'
                      }
                    />
                  ))}

                  {certificateGroups.unsubmittedRequirements.map((req) => (
                    <article
                      key={req.id}
                      className="rounded-3xl bg-white border-2 border-dashed border-gray-300 p-6 flex flex-col justify-between gap-4 hover:border-[#6366F1] transition-all"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 border border-gray-200 px-3 py-1 text-[11px] font-bold text-gray-600">
                            <Clock className="w-3.5 h-3.5" />
                            Not Completed
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-gray-500">
                            {req.semester}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-display text-base font-extrabold text-[#0F1115]">
                            {req.title}
                          </h4>
                          <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                            {req.description}
                          </p>
                        </div>

                        <p className="text-[11px] font-medium text-gray-400">
                          Issuer: {req.issuer}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onOpenUploadModal({
                            isPrefill: true,
                            category: 'Certificates',
                            title: req.title,
                            semester: req.semester,
                            issuer: req.issuer,
                          })
                        }
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] font-bold text-xs py-3 px-4 transition-all cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Upload Certificate
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* VIEW C: My Documents — "Documents" section */}
      {activeCategory === 'My Documents' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                Documents
              </h2>
              <p className="text-xs sm:text-sm text-gray-500">
                Personal academic &amp; identity documents uploaded by you.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenUploadModal({
                  isPrefill: true,
                  category: 'My Documents',
                })
              }
              className="inline-flex items-center gap-2 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] font-bold text-xs px-5 py-2.5 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Upload Document
            </button>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="rounded-3xl bg-white border border-gray-200/80 p-12 text-center">
              <div className="h-14 w-14 rounded-2xl bg-[#F5F6F8] text-gray-400 flex items-center justify-center mx-auto mb-4">
                <FileText className="w-7 h-7" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#0F1115]">
                No documents
              </h3>
              <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
                No documents uploaded in My Documents yet. Upload a document to
                keep it in your vault and submit for verification.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenUploadModal({
                    isPrefill: true,
                    category: 'My Documents',
                  })
                }
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0F1115] text-white font-semibold text-xs px-5 py-3 hover:bg-[#1F242E] transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#00D084]" />
                Upload Document
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDocs.map((doc) => (
                <DocumentOfferCard
                  key={doc.id}
                  doc={doc}
                  onSelect={onSelectDocument}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* VIEW D: All / Marksheets / Other — UNiDAYS Offer-Card Document Grid */}
      {activeCategory !== 'Fee Bills' &&
        activeCategory !== 'Certificates' &&
        activeCategory !== 'My Documents' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F1115]">
                {activeCategory === 'All'
                  ? 'Your Academic & Fee Vault'
                  : `${activeCategory} Vault`}
              </h2>
              <p className="text-xs sm:text-sm text-gray-500">
                Click any card to inspect the receipt, credential details, or
                faculty digital stamp.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-gray-200/80 px-3.5 py-1.5 text-xs font-semibold text-gray-600">
              <FileCheck className="w-3.5 h-3.5 text-[#00D084]" />
              Showing {filteredDocs.length}{' '}
              {filteredDocs.length === 1 ? 'Document' : 'Documents'}
            </span>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="rounded-3xl bg-white border border-gray-200/80 p-12 text-center">
              <div className="h-14 w-14 rounded-2xl bg-[#F5F6F8] text-gray-400 flex items-center justify-center mx-auto mb-4">
                <FileText className="w-7 h-7" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#0F1115]">
                No documents in {activeCategory} yet
              </h3>
              <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
                Upload a fee challan, internship certificate, or VTU marksheet to
                start faculty verification.
              </p>
              <button
                type="button"
                onClick={() => onOpenUploadModal(null)}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0F1115] text-white font-semibold text-xs px-5 py-3 hover:bg-[#1F242E] transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#00D084]" />
                Upload First Document
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDocs.map((doc) => (
                <DocumentOfferCard
                  key={doc.id}
                  doc={doc}
                  onSelect={onSelectDocument}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Interactive Upload Modal */}
      {uploadModalOpen && (
        <UploadDocumentModal
          key={`${reuploadDoc?.id || 'prefill'}-${reuploadDoc?.semester || 'new'}-${reuploadDoc?.title || ''}`}
          user={user}
          studentProfile={studentProfile}
          reuploadDoc={reuploadDoc}
          allDocs={documents}
          onClose={onCloseUploadModal}
          onSubmit={onUploadDocument}
        />
      )}

      {(activeCategory === 'All' || activeCategory === 'Marksheets') &&
        studentProfile && (
          <>
            <Attendance students={[studentProfile]} role="student" />
            <IAMarks students={[studentProfile]} role="student" />
          </>
        )}
    </main>
  );
}

function UploadDocumentModal({
  user,
  studentProfile,
  reuploadDoc,
  allDocs,
  onClose,
  onSubmit,
}) {
  const isReplacement = Boolean(reuploadDoc && !reuploadDoc.isPrefill && reuploadDoc.id);

  const [uploadCategory, setUploadCategory] = useState(
    reuploadDoc?.category || 'Fee Bills'
  );
  const [title, setTitle] = useState(reuploadDoc?.title || '');
  const [semester, setSemester] = useState(
    reuploadDoc?.semester || studentProfile?.semester || 'Sem 5'
  );
  const [amount, setAmount] = useState(
    reuploadDoc?.amount ? String(reuploadDoc.amount) : ''
  );
  const [utrOrRef, setUtrOrRef] = useState(reuploadDoc?.utrNumber || '');
  const [issuer, setIssuer] = useState(reuploadDoc?.issuer || '');
  const [paymentDate, setPaymentDate] = useState(reuploadDoc?.paymentDate || '');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewDataUrl, setPreviewDataUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [aiPrefilled, setAiPrefilled] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrScanResult, setOcrScanResult] = useState(null);
  const [duplicateAlert, setDuplicateAlert] = useState(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const cleanRef = utrOrRef.trim();
    if (!previewDataUrl && cleanRef.length < 6) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch('/api/documents/check-duplicate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            previewDataUrl,
            utrNumber: cleanRef,
            studentUsn: user.identifier,
            excludeDocId: isReplacement ? reuploadDoc.id : null,
          }),
        });
        if (!resp.ok || cancelled) return;
        const data = await resp.json();
        if (!cancelled) {
          setDuplicateAlert(data.hasDuplicate ? data : null);
        }
      } catch {
        // ignore pre-check network error
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [previewDataUrl, utrOrRef, user.identifier, isReplacement, reuploadDoc?.id]);

  const aiPreCheck = useMemo(
    () =>
      runPreUploadCheck({
        category: uploadCategory,
        title,
        amount,
        utrOrRef,
        allDocs,
        replaceDocId: isReplacement ? reuploadDoc.id : null,
      }),
    [uploadCategory, title, amount, utrOrRef, allDocs, isReplacement, reuploadDoc?.id]
  );

  const liveVerification = useMemo(() => {
    const draftDoc = {
      id: isReplacement ? reuploadDoc.id : 'DRAFT-UPLOAD',
      studentUsn: user.identifier,
      studentName: user.name,
      category: uploadCategory,
      title: title.trim() || selectedFile?.name || 'Document',
      semester,
      amount: uploadCategory === 'Fee Bills' ? Number(amount) || 0 : null,
      utrNumber: utrOrRef.trim().toUpperCase(),
      paymentDate: paymentDate.trim(),
      issuer: issuer.trim(),
      fileName: selectedFile?.name || '',
    };
    return verifyDocumentWithOcr({
      doc: draftDoc,
      student: studentProfile || {
        usn: user.identifier,
        name: user.name,
        department: user.department,
        semester,
      },
      allDocs,
      ocrScan: ocrScanResult,
    });
  }, [
    isReplacement,
    reuploadDoc,
    user,
    uploadCategory,
    title,
    selectedFile,
    semester,
    amount,
    utrOrRef,
    paymentDate,
    issuer,
    studentProfile,
    allDocs,
    ocrScanResult,
  ]);

  const runServerOcr = async (dataUrl, fileName, catHint) => {
    setOcrScanning(true);
    try {
      const resp = await fetch('/api/ai/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, fileName }),
      });
      if (!resp.ok) return;
      const scan = await resp.json();
      setOcrScanResult(scan);
      const ex = scan.extracted || {};
      let applied = false;
      if (ex.receiptId) {
        setUtrOrRef((prev) => (prev.trim() ? prev : ex.receiptId));
        applied = true;
      }
      if ((catHint || uploadCategory) === 'Fee Bills' && ex.amountPaid) {
        setAmount((prev) => (prev.trim() ? prev : String(ex.amountPaid)));
        applied = true;
      }
      if (ex.paymentDate) {
        setPaymentDate((prev) => (prev.trim() ? prev : ex.paymentDate));
        applied = true;
      }
      if (ex.issuer) {
        setIssuer((prev) => (prev.trim() ? prev : ex.issuer));
        applied = true;
      }
      if (applied) setAiPrefilled(true);
    } catch {
      // Fallback safely to client filename parser
    } finally {
      setOcrScanning(false);
    }
  };

  const processFile = (file) => {
    if (!file) return;
    setFormError('');
    setSelectedFile({
      name: file.name,
      size:
        file.size > 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(12, Math.round(file.size / 1024))} KB`,
      type: file.type.startsWith('image/') ? 'image' : 'pdf',
    });

    // ADAPT AI Smart Auto-Fill from filename
    const parsed = parseUploadFileWithAI(file.name);
    let applied = false;
    const nextCategory = parsed.category && !reuploadDoc?.category ? parsed.category : uploadCategory;
    if (parsed.category && !reuploadDoc?.category) {
      setUploadCategory(parsed.category);
      applied = true;
    }
    if (parsed.semester && !reuploadDoc?.semester) {
      setSemester(parsed.semester);
      applied = true;
    }
    if (parsed.suggestedTitle && !title.trim()) {
      setTitle(parsed.suggestedTitle);
      applied = true;
    }
    if (parsed.utrOrRef && !utrOrRef.trim()) {
      setUtrOrRef(parsed.utrOrRef);
      applied = true;
    }
    if (parsed.amount && !amount.trim()) {
      setAmount(parsed.amount);
      applied = true;
    }
    if (parsed.paymentDate && !paymentDate.trim()) {
      setPaymentDate(parsed.paymentDate);
      applied = true;
    }
    if (parsed.issuer && !issuer.trim()) {
      setIssuer(parsed.issuer);
      applied = true;
    }
    setAiPrefilled(applied);

    setPreviewDataUrl(null);
    if (file.size > 8 * 1024 * 1024) {
      setFormError('File is too large. Choose a file under 8 MB.');
      return;
    }

    if (file.type.startsWith('image/') || file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const resultUrl = ev.target?.result || null;
        setPreviewDataUrl(resultUrl);
        if (resultUrl) {
          runServerOcr(resultUrl, file.name, nextCategory);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setPreviewDataUrl(null);
      runServerOcr('', file.name, nextCategory);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (!title.trim()) {
      setFormError('Please enter a descriptive document title.');
      return;
    }

    if (uploadCategory === 'Fee Bills' && (!amount || Number(amount) <= 0)) {
      setFormError('Please enter a valid fee amount in INR.');
      return;
    }

    if (!utrOrRef.trim()) {
      setFormError(
        uploadCategory === 'Fee Bills'
          ? 'Please enter the UPI / UTR transaction reference number.'
          : 'Please enter a Certificate / Reference ID.'
      );
      return;
    }

    if (selectedFile && !previewDataUrl) {
      setFormError(
        'The file is not ready. Wait a moment, or choose a file under 8 MB.'
      );
      return;
    }

    if (!selectedFile && !isReplacement) {
      setFormError('Please choose a PDF or image file to upload.');
      return;
    }

    const newDocPayload = {
      replaceDocId: isReplacement ? reuploadDoc.id : null,
      studentUsn: user.identifier,
      studentName: user.name,
      category: uploadCategory,
      subType:
        UPLOAD_CATEGORY_MAP.find((c) => c.value === uploadCategory)?.label ||
        uploadCategory,
      title: title.trim(),
      semester,
      proctorName: studentProfile?.proctorName || user?.proctorName || '',
      amount: uploadCategory === 'Fee Bills' ? Number(amount) : null,
      utrNumber: utrOrRef.trim().toUpperCase(),
      paymentMode: uploadCategory === 'Fee Bills' ? 'UPI / SBI Collect' : null,
      paymentDate: paymentDate.trim() || null,
      issuer:
        issuer.trim() ||
        (uploadCategory === 'Fee Bills'
          ? 'RVCE Accounts & VTU Belagavi'
          : 'Verified Academic Institution'),
      // Without a new file, a re-upload keeps the one already stored
      ...(selectedFile && {
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        fileType: selectedFile.type,
        previewDataUrl,
      }),
      bannerGradient:
        CATEGORY_GRADIENTS[uploadCategory] || CATEGORY_GRADIENTS.Other,
      ocrVerification: liveVerification,
    };

    setSubmitting(true);
    try {
      await onSubmit(newDocPayload);
      onClose();
    } catch (err) {
      setFormError(
        err?.message || 'Submission blocked by verification ledger.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0F1115]/60 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-white rounded-[2rem] border border-gray-200/80 shadow-2xl animate-modal my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-gray-200/80 flex items-center justify-between bg-[#0F1115] text-white">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#00D084]">
              <Sparkles className="w-3.5 h-3.5" />
              {isReplacement ? 'Re-submit Corrected File' : 'New Submission'}
            </div>
            <h3 className="font-display text-lg sm:text-xl font-extrabold mt-0.5">
              {isReplacement ? 'Re-upload Document' : 'Upload to ADAPT Vault'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
          {(studentProfile?.proctorName || user?.proctorName) && (
            <div className="rounded-2xl bg-[#6366F1]/10 border border-[#6366F1]/30 px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-700">
                Routed directly to Assigned Proctor:
              </span>
              <span className="font-display font-extrabold text-[#6366F1]">
                {studentProfile?.proctorName || user?.proctorName}
              </span>
            </div>
          )}

          {formError && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-medium text-rose-700">
              {formError}
            </div>
          )}

          {duplicateAlert?.hasDuplicate && duplicateAlert.match && (previewDataUrl || utrOrRef.trim().length >= 6) && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs text-rose-700 flex items-start gap-2.5">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {duplicateAlert.isCrossUsn
                    ? 'Cross-USN Duplicate Receipt / UTR Blocked'
                    : 'Duplicate Transaction / Receipt Warning'}
                </p>
                <p className="text-[11px] mt-0.5">
                  {duplicateAlert.match.reason} ({duplicateAlert.match.matchedDoc.id} under{' '}
                  <span className="font-mono font-bold">
                    {duplicateAlert.match.matchedDoc.studentUsn}
                  </span>
                  ).
                </p>
              </div>
            </div>
          )}

          {/* Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-3xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
              isDragging
                ? 'border-[#00D084] bg-[#00D084]/10'
                : selectedFile
                ? 'border-[#00D084]/60 bg-[#00D084]/5'
                : 'border-gray-300 bg-[#F5F6F8]/70 hover:border-[#0F1115] hover:bg-[#F5F6F8]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processFile(file);
              }}
            />
            {selectedFile ? (
              <div className="flex flex-col items-center gap-2">
                <div className="h-11 w-11 rounded-2xl bg-[#00D084] text-[#0F1115] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0F1115]">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-gray-500">
                  {selectedFile.size} • Click or drop another file to replace
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="h-11 w-11 rounded-2xl bg-[#0F1115] text-[#00D084] flex items-center justify-center">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#0F1115]">
                  Drag &amp; drop PDF or receipt image here
                </p>
                <p className="text-xs text-gray-500">
                  or click to browse • Supports PDF, PNG, JPG
                </p>
              </div>
            )}
          </div>

          {/* Category Pill Selector */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">
              Document Category
            </label>
            <div className="grid grid-cols-2 gap-2">
              {UPLOAD_CATEGORY_MAP.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setUploadCategory(cat.value)}
                  className={`rounded-2xl px-3.5 py-2.5 text-xs font-bold border transition-all text-left cursor-pointer ${
                    uploadCategory === cat.value
                      ? 'bg-[#0F1115] text-white border-[#0F1115]'
                      : 'bg-[#F5F6F8] text-gray-700 border-gray-200 hover:border-gray-400'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Document Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                uploadCategory === 'Fee Bills'
                  ? 'e.g. Sem 5 Hostel & Mess Fee Receipt'
                  : uploadCategory === 'Certificates'
                  ? 'e.g. Google Cloud Arcade Certification'
                  : uploadCategory === 'Marksheets'
                  ? 'e.g. VTU Semester 5 Grade Card'
                  : uploadCategory === 'My Documents'
                  ? 'e.g. Passport / Aadhar / Study Certificate'
                  : 'e.g. Industrial Visit Bonafide Letter'
              }
              className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-2.5 text-base sm:text-sm text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
            />
          </div>

          {/* Semester & Amount / Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Semester
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-3.5 py-2.5 text-base sm:text-sm text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
              >
                {SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    {sem}
                  </option>
                ))}
              </select>
            </div>

            {uploadCategory === 'Fee Bills' ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Amount Paid (₹ INR)
                </label>
                <input
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="12000"
                  className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-2.5 text-base sm:text-sm font-mono text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Issuing Organization
                </label>
                <input
                  type="text"
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                  placeholder="e.g. VTU / Infosys / IEEE"
                  className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-2.5 text-base sm:text-sm text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* UTR / Reference Number & Payment / Issue Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                {uploadCategory === 'Fee Bills'
                  ? 'UPI / UTR Reference Number'
                  : 'Credential / Reference ID'}
              </label>
              <input
                type="text"
                value={utrOrRef}
                onChange={(e) => setUtrOrRef(e.target.value.toUpperCase())}
                placeholder={
                  uploadCategory === 'Fee Bills'
                    ? 'UTR432198765432'
                    : 'CERT-2026-99104'
                }
                className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-2.5 text-base sm:text-sm font-mono uppercase text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                {uploadCategory === 'Fee Bills' ? 'Payment Date' : 'Issue Date'}
              </label>
              <input
                type="text"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                placeholder="e.g. 14 Jul 2026"
                className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-2.5 text-base sm:text-sm text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none"
              />
            </div>
          </div>

          {/* ADAPT AI OCR & Cross-Check Pre-Verification */}
          <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0F1115]">
                <Sparkles className="w-3.5 h-3.5 text-[#6366F1]" />
                {ocrScanning ? 'Running AI OCR Scan...' : 'AI OCR & Cross-Check'}
                {aiPrefilled && !ocrScanning && (
                  <span className="ml-1 rounded-full bg-[#6366F1]/12 text-[#6366F1] px-2 py-0.5 text-[10px] font-bold">
                    Auto-filled
                  </span>
                )}
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  aiPreCheck.level === 'ready' && liveVerification?.recommendation === 'approve'
                    ? 'bg-[#00D084]/15 text-[#059669]'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {liveVerification?.confidence || aiPreCheck.score}% Verified
              </span>
            </div>

            {ocrScanResult?.extracted && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] bg-white rounded-xl border border-gray-200/70 p-2.5">
                <div>
                  <span className="text-gray-400 uppercase font-bold block">OCR USN</span>
                  <span className="font-mono font-bold text-[#0F1115]">
                    {ocrScanResult.extracted.usn || user.identifier}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 uppercase font-bold block">Receipt / Txn</span>
                  <span className="font-mono font-bold text-[#0F1115] truncate block">
                    {ocrScanResult.extracted.receiptId || utrOrRef || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 uppercase font-bold block">Date</span>
                  <span className="font-semibold text-[#0F1115]">
                    {ocrScanResult.extracted.paymentDate || paymentDate || '—'}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-1">
              {(liveVerification?.crossChecks || []).slice(0, 4).map((chk) => (
                <div
                  key={chk.field}
                  className="flex items-start gap-2 text-[11px] text-gray-600"
                >
                  {chk.status === 'pass' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <span>
                    <strong className="text-[#0F1115]">{chk.field}:</strong>{' '}
                    {chk.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-5 py-3 text-xs font-bold text-gray-600 hover:bg-[#F5F6F8] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || Boolean(duplicateAlert?.isCrossUsn)}
              className="inline-flex items-center gap-2 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] font-display font-extrabold text-xs px-6 py-3 shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <UploadCloud className="w-4 h-4" />
              {submitting
                ? 'Saving...'
                : isReplacement
                ? 'Resubmit for Verification'
                : 'Submit to Verification Queue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
