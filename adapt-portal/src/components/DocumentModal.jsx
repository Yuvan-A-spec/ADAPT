import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Hash,
  ReceiptIndianRupee,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Stamp,
  X,
  XCircle,
} from 'lucide-react';
import { formatINR } from '../data/mockRecords';
import { verifyDocumentWithOcr } from '../utils/adaptAI';

const QUICK_REJECTION_REASONS = [
  'UTR number does not match bank ledger',
  'Receipt screenshot is cropped or blurry',
  'Missing official college / issuer seal',
  'Incorrect semester selected for challan',
];

function StatusPill({ status }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00D084]/15 border border-[#00D084]/35 px-3 py-1 text-xs font-bold text-[#059669]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Verified &amp; Stamped
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-600">
        <XCircle className="w-3.5 h-3.5" />
        Action Required
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-700">
      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
      Pending Review
    </span>
  );
}

// Open the stored file in a new tab. Only PDFs and images are allowed.
async function openUploadedFile(dataUrl) {
  if (!/^data:(application\/pdf|image\/(png|jpeg|gif|webp));base64,/.test(dataUrl)) {
    window.alert('Only PDF, PNG, JPG, GIF or WEBP files can be opened.');
    return;
  }
  const tab = window.open('', '_blank');
  const blob = await (await fetch(dataUrl)).blob();
  const url = URL.createObjectURL(blob);
  if (tab) tab.location.href = url;
  else window.alert('Allow pop-ups for this site, then try again.');
}

function SimulatedDocumentPreview({ doc, student }) {
  const isVerified = doc.status === 'verified';
  const isRejected = doc.status === 'rejected';

  // If user uploaded an image during this session, display the real preview
  if (doc.previewDataUrl?.startsWith('data:image/')) {
    return (
      <div className="relative rounded-2xl bg-white border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-[#0F1115] text-white px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="font-mono truncate">{doc.fileName}</span>
          <span className="text-gray-400 shrink-0">{doc.fileSize || 'IMG'}</span>
        </div>
        <div className="p-4 bg-[#F5F6F8] flex items-center justify-center min-h-[340px]">
          <img
            src={doc.previewDataUrl}
            alt={doc.title}
            className="max-h-[420px] w-auto rounded-xl object-contain shadow-sm border border-gray-200"
          />
        </div>
        {isVerified && <DigitalStampOverlay doc={doc} />}
        {isRejected && <RejectedStampOverlay />}
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl bg-white border border-gray-200/90 shadow-sm overflow-hidden">
      {/* Paper Top Strip */}
      <div className="bg-[#0F1115] text-white px-5 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            {doc.category === 'Fee Bills' && (
              <ReceiptIndianRupee className="w-4 h-4 text-[#00D084]" />
            )}
            {doc.category === 'Certificates' && (
              <Award className="w-4 h-4 text-[#818CF8]" />
            )}
            {doc.category === 'Marksheets' && (
              <FileSpreadsheet className="w-4 h-4 text-sky-400" />
            )}
            {doc.category === 'My Documents' && (
              <FileText className="w-4 h-4 text-[#00D084]" />
            )}
            {doc.category === 'Other' && (
              <FolderKanban className="w-4 h-4 text-teal-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400 truncate">
              {doc.issuer || 'RV College of Engineering • VTU'}
            </p>
            <p className="text-xs font-semibold text-white truncate">
              {doc.subType || doc.category}
            </p>
          </div>
        </div>
        <span className="font-mono text-[11px] rounded-full bg-white/10 px-2.5 py-1 text-gray-200 shrink-0">
          {doc.id}
        </span>
      </div>

      {/* Body based on category */}
      <div className="p-5 sm:p-6 bg-white relative">
        {/* Fee Bill Challan View */}
        {doc.category === 'Fee Bills' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-dashed border-gray-200">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Official Fee E-Receipt
                </p>
                <h4 className="font-display text-lg font-extrabold text-[#0F1115] mt-0.5">
                  {doc.title}
                </h4>
                <p className="text-xs text-gray-500 mt-1">
                  Payee: <span className="font-semibold text-[#0F1115]">{doc.studentName}</span> ({doc.studentUsn})
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Total Remitted
                </p>
                <p className="font-display text-2xl font-extrabold text-[#0F1115]">
                  {formatINR(doc.amount)}
                </p>
                <span className="inline-block mt-1 rounded-full bg-[#00D084]/12 px-2.5 py-0.5 text-[10px] font-bold text-[#059669]">
                  {doc.paymentMode || 'UPI / NEFT'}
                </span>
              </div>
            </div>

            {/* Fee Breakdown Table */}
            <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/70 overflow-hidden">
              <div className="px-4 py-2 bg-gray-100/80 border-b border-gray-200/70 flex justify-between text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <span>Fee Particulars</span>
                <span>Amount</span>
              </div>
              <div className="divide-y divide-gray-200/60">
                {(doc.feeBreakdown && doc.feeBreakdown.length > 0
                  ? doc.feeBreakdown
                  : [{ label: `${doc.semester} Academic Fee Remittance`, value: formatINR(doc.amount) }]
                ).map((item, idx) => (
                  <div
                    key={idx}
                    className="px-4 py-2.5 flex items-center justify-between text-xs"
                  >
                    <span className="text-gray-700 font-medium">{item.label}</span>
                    <span className="font-mono font-semibold text-[#0F1115]">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* UTR & Bank Verification Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-gray-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  UTR / Bank Reference
                </p>
                <p className="font-mono text-xs font-bold text-[#0F1115] mt-1 break-all">
                  {doc.utrNumber || 'UTR431000000000'}
                </p>
              </div>
              <div className="rounded-xl border border-gray-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Academic Term
                </p>
                <p className="text-xs font-bold text-[#0F1115] mt-1">
                  {doc.semester} • {student?.department || 'Engineering'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Certificate View */}
        {doc.category === 'Certificates' && (
          <div className="rounded-2xl border-2 border-[#6366F1]/25 bg-gradient-to-br from-white via-[#F5F6F8]/60 to-indigo-50/40 p-5 sm:p-6 text-center space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6366F1]/12 text-[#6366F1] mx-auto">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6366F1]">
                Certificate of Merit &amp; Completion
              </p>
              <h4 className="font-display text-xl font-extrabold text-[#0F1115] mt-1.5">
                {doc.title}
              </h4>
              <p className="text-xs text-gray-500 mt-1">
                Issued by <span className="font-semibold text-gray-800">{doc.issuer}</span>
              </p>
            </div>

            <div className="py-3 px-4 rounded-2xl bg-white border border-gray-200/80">
              <p className="text-[11px] text-gray-400 uppercase tracking-wider">
                Awarded To
              </p>
              <p className="font-display text-lg font-bold text-[#0F1115] mt-0.5">
                {doc.studentName}
              </p>
              <p className="font-mono text-xs text-gray-500">
                USN: {doc.studentUsn} • {doc.semester}
              </p>
            </div>

            {doc.certificateDetails && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                <div className="rounded-xl bg-white/90 border border-gray-200/70 p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-400">
                    Track / Program
                  </p>
                  <p className="text-xs font-semibold text-[#0F1115] mt-0.5">
                    {doc.certificateDetails.event}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-gray-200/70 p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-400">
                    Outcome &amp; Credits
                  </p>
                  <p className="text-xs font-semibold text-[#059669] mt-0.5">
                    {doc.certificateDetails.gradeOrRank}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {doc.certificateDetails.activityPoints}
                  </p>
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-between text-[11px] text-gray-500 border-t border-gray-200/70">
              <span>Credential ID:</span>
              <span className="font-mono font-semibold text-[#0F1115]">
                {doc.utrNumber || doc.id}
              </span>
            </div>
          </div>
        )}

        {/* Marksheet View */}
        {doc.category === 'Marksheets' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600">
                  VTU Provisional Statement of Marks
                </p>
                <h4 className="font-display text-base font-extrabold text-[#0F1115] mt-0.5">
                  {doc.title}
                </h4>
              </div>
              {doc.sgpa && (
                <div className="rounded-2xl bg-[#0F1115] text-white px-3.5 py-2 text-center shrink-0">
                  <p className="text-[10px] uppercase tracking-wider text-gray-400">
                    SGPA
                  </p>
                  <p className="font-display text-base font-extrabold text-[#00D084]">
                    {doc.sgpa}
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-gray-200 overflow-hidden">
              <div className="grid grid-cols-12 bg-[#F5F6F8] px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                <span className="col-span-3">Code</span>
                <span className="col-span-6">Course Title</span>
                <span className="col-span-3 text-right">Grade</span>
              </div>
              <div className="divide-y divide-gray-100">
                {(doc.marksheetRows && doc.marksheetRows.length > 0
                  ? doc.marksheetRows
                  : [
                      {
                        code: '21CSXX',
                        subject: `${doc.semester} Core Engineering Curriculum`,
                        grade: 'PASS',
                      },
                    ]
                ).map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 px-3.5 py-2.5 text-xs items-center"
                  >
                    <span className="col-span-3 font-mono font-semibold text-gray-600">
                      {row.code}
                    </span>
                    <span className="col-span-6 text-[#0F1115] font-medium pr-2">
                      {row.subject}
                    </span>
                    <span className="col-span-3 text-right font-mono font-bold text-[#059669]">
                      {row.grade}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-gray-500 pt-1">
              <span>Ref: {doc.utrNumber || doc.id}</span>
              {doc.cgpa && (
                <span className="font-semibold text-[#0F1115]">
                  Cumulative CGPA: {doc.cgpa}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Other / My Documents / Academic Memo View */}
        {(doc.category === 'Other' || doc.category === 'My Documents') && (
          <div className="space-y-4">
            <div className="border-b border-gray-200 pb-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-600">
                {doc.category === 'My Documents'
                  ? 'Student Uploaded Document'
                  : 'Official Academic Filing'}
              </p>
              <h4 className="font-display text-lg font-extrabold text-[#0F1115] mt-0.5">
                {doc.title}
              </h4>
            </div>
            <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-4 text-xs leading-relaxed text-gray-700">
              {doc.memoBody ||
                `Academic document filed by ${doc.studentName} (${doc.studentUsn}) for ${doc.semester} departmental record verification and student proctor clearance.`}
            </div>
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>Filing Ref:</span>
              <span className="font-mono font-semibold text-[#0F1115]">
                {doc.utrNumber || doc.id}
              </span>
            </div>
          </div>
        )}

        {/* Cryptographic Verification Stamp Overlay */}
        {isVerified && <DigitalStampOverlay doc={doc} />}
        {isRejected && <RejectedStampOverlay />}
      </div>
    </div>
  );
}

function DigitalStampOverlay({ doc }) {
  return (
    <div className="mt-5 rounded-2xl border-2 border-[#6366F1]/40 bg-gradient-to-r from-[#6366F1]/8 via-[#00D084]/10 to-[#6366F1]/8 p-3.5 flex items-center justify-between gap-3 animate-stamp">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-10 w-10 rounded-full bg-[#0F1115] text-[#00D084] flex items-center justify-center shrink-0 ring-4 ring-[#6366F1]/20">
          <Stamp className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6366F1]">
              ADAPT Digital Faculty Seal
            </span>
            <BadgeCheck className="w-3.5 h-3.5 text-[#00D084]" />
          </div>
          <p className="text-xs font-semibold text-[#0F1115] truncate">
            Stamped by {doc.verifiedBy || 'Faculty Clearance Officer'}
          </p>
          <p className="text-[11px] text-gray-500">
            {doc.verifiedAt || 'Verified in current session'}
          </p>
        </div>
      </div>
      <div className="text-right shrink-0 hidden sm:block">
        <span className="inline-block rounded-lg bg-[#0F1115] text-white font-mono text-[10px] font-bold px-2.5 py-1">
          {doc.stampHash || 'ADAPT-V2-VERIFIED'}
        </span>
      </div>
    </div>
  );
}

function RejectedStampOverlay() {
  return (
    <div className="mt-5 rounded-2xl border border-rose-300 bg-rose-50/90 p-3.5 flex items-center gap-3">
      <div className="h-9 w-9 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0">
        <AlertTriangle className="w-4 h-4" />
      </div>
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
          Flagged • Re-submission Required
        </p>
        <p className="text-[11px] text-rose-600">
          See faculty review notes in the inspector panel.
        </p>
      </div>
    </div>
  );
}

export default function DocumentModal({
  document: doc,
  student,
  allDocuments = [],
  userRole,
  onClose,
  onApprove,
  onReject,
  onReupload,
}) {
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [ocrScanning, setOcrScanning] = useState(false);
  const [liveOcrState, setLiveOcrState] = useState(null);

  const activeOcrScan =
    liveOcrState && liveOcrState.docId === doc?.id ? liveOcrState.scan : null;

  const aiAudit = useMemo(
    () =>
      doc
        ? verifyDocumentWithOcr({
            doc,
            student,
            allDocs: allDocuments,
            ocrScan: activeOcrScan,
          })
        : null,
    [doc, student, allDocuments, activeOcrScan]
  );

  if (!doc) return null;

  const isTeacher = userRole === 'teacher';

  const handleRunOcrScan = async () => {
    if (ocrScanning) return;
    setOcrScanning(true);
    try {
      const resp = await fetch('/api/ai/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl: doc.previewDataUrl || '',
          fileName: doc.fileName || '',
        }),
      });
      if (resp.ok) {
        const scan = await resp.json();
        setLiveOcrState({ docId: doc.id, scan });
      }
    } catch {
      // ignore OCR scan network error
    } finally {
      setOcrScanning(false);
    }
  };

  const handleConfirmReject = () => {
    if (!rejectReason.trim()) {
      setRejectError('Please provide feedback so the student knows what to fix.');
      return;
    }
    setRejectError('');
    onReject(doc.id, rejectReason.trim());
    setShowRejectBox(false);
    setRejectReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0F1115]/60 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-[2rem] border border-gray-200/80 shadow-2xl overflow-hidden animate-modal my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-gray-200/80 flex items-center justify-between gap-4 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] border border-gray-200 px-3 py-1 text-xs font-bold text-[#0F1115]">
              <FileText className="w-3.5 h-3.5 text-[#6366F1]" />
              {doc.category}
            </span>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0F1115] truncate">
              {doc.title}
            </h3>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <StatusPill status={doc.status} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="h-9 w-9 rounded-full bg-[#F5F6F8] hover:bg-[#0F1115] hover:text-white text-gray-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split-View Inspector Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[84dvh] overflow-y-auto">
          {/* Left Pane: High-Fidelity Simulated Receipt / Certificate */}
          <div className="lg:col-span-7 p-5 sm:p-7 bg-[#F5F6F8] border-b lg:border-b-0 lg:border-r border-gray-200/80">
            <SimulatedDocumentPreview doc={doc} student={student} />
            <div className="mt-3 flex items-center justify-between text-[11px] text-gray-500 px-1">
              <span className="font-mono truncate">File: {doc.fileName}</span>
              <span className="shrink-0">{doc.fileSize || 'PDF Document'}</span>
            </div>
            {doc.previewDataUrl ? (
              <button
                type="button"
                onClick={() => openUploadedFile(doc.previewDataUrl)}
                className="mt-3 w-full rounded-full bg-[#0F1115] text-white px-5 py-2.5 text-xs font-bold cursor-pointer"
              >
                Open uploaded file
              </button>
            ) : (
              <p className="mt-3 text-xs text-amber-700">
                No file is stored for this document. Upload it again to open it.
              </p>
            )}
          </div>

          {/* Right Pane: Credentials, Metadata & Action Controls */}
          <div className="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-6 bg-white">
            <div className="space-y-5">
              {/* Student Credentials Card */}
              <div className="rounded-2xl bg-[#F5F6F8] border border-gray-200/80 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Student Credentials
                </p>
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-2xl bg-[#0F1115] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                    {student?.avatarInitials ||
                      doc.studentName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm text-[#0F1115] truncate">
                      {doc.studentName}
                    </p>
                    <p className="font-mono text-xs text-gray-600">
                      {doc.studentUsn}
                    </p>
                    {student && (
                      <p className="text-[11px] text-gray-500 truncate mt-0.5">
                        {student.department} • {student.semester}
                      </p>
                    )}
                    {(doc.assignedProctor || student?.proctorName) && (
                      <p className="text-[11px] font-semibold text-[#6366F1] truncate mt-0.5">
                        Assigned Proctor: {doc.assignedProctor || student?.proctorName}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Document Metadata Grid */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Verification Metadata
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-gray-200/80 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-gray-400 font-medium">
                      <Calendar className="w-3.5 h-3.5" />
                      Semester
                    </div>
                    <p className="text-xs font-bold text-[#0F1115] mt-1">
                      {doc.semester}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200/80 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-gray-400 font-medium">
                      <Hash className="w-3.5 h-3.5" />
                      {doc.category === 'Fee Bills' ? 'UTR Ref' : 'Credential ID'}
                    </div>
                    <p className="font-mono text-xs font-bold text-[#0F1115] mt-1 truncate">
                      {doc.utrNumber || doc.id}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200/80 p-3 col-span-2">
                    <div className="flex items-center justify-between text-[11px] text-gray-400 font-medium">
                      <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        Issuing Authority
                      </span>
                      <span>{doc.submittedAt}</span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F1115] mt-1">
                      {doc.issuer || 'Campus Academic Office'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Rejection Feedback Banner */}
              {doc.status === 'rejected' && doc.rejectionNote && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
                  <div className="flex items-center gap-2 text-rose-700 font-bold text-xs mb-1">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Faculty Rejection Note
                  </div>
                  <p className="text-xs text-rose-700 leading-relaxed">
                    {doc.rejectionNote}
                  </p>
                </div>
              )}

              {/* Verified Audit Trail */}
              {doc.status === 'verified' && (
                <div className="rounded-2xl bg-[#00D084]/10 border border-[#00D084]/30 p-4">
                  <div className="flex items-center gap-2 text-[#059669] font-bold text-xs mb-1">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Cleared &amp; Digitally Stamped
                  </div>
                  <p className="text-xs text-gray-700">
                    Signed by <span className="font-semibold">{doc.verifiedBy}</span> on{' '}
                    {doc.verifiedAt}.
                  </p>
                  <p className="font-mono text-[11px] text-[#6366F1] font-bold mt-1.5">
                    Hash: {doc.stampHash}
                  </p>
                </div>
              )}

              {/* AI-Assisted OCR & Auto-Verification Card */}
              {aiAudit && (
                <div className="rounded-2xl bg-[#0F1115] text-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#00D084]">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI OCR &amp; Auto-Verification
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isTeacher && (
                        <button
                          type="button"
                          onClick={handleRunOcrScan}
                          disabled={ocrScanning}
                          title="Re-run OCR Scan on uploaded file"
                          className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] font-bold text-gray-200 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <ScanSearch className="w-3 h-3 text-[#00D084]" />
                          {ocrScanning ? 'Scanning...' : 'Scan OCR'}
                        </button>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          aiAudit.autoVerified
                            ? 'bg-[#00D084]/20 text-[#00D084]'
                            : aiAudit.recommendation === 'review'
                            ? 'bg-amber-400/20 text-amber-300'
                            : 'bg-rose-500/25 text-rose-300'
                        }`}
                      >
                        {aiAudit.autoVerified
                          ? `Auto-Verified ${aiAudit.confidence}%`
                          : `${aiAudit.confidence}% Match`}
                      </span>
                    </div>
                  </div>

                  {/* Extracted OCR Fields */}
                  {aiAudit.extractedFields && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.06] border border-white/10 p-2.5 text-[10px]">
                      <div>
                        <span className="text-gray-400 uppercase font-bold block">
                          Extracted USN
                        </span>
                        <span className="font-mono font-bold text-white">
                          {aiAudit.extractedFields.usn || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 uppercase font-bold block">
                          Receipt / Txn ID
                        </span>
                        <span className="font-mono font-bold text-white truncate block">
                          {aiAudit.extractedFields.receiptId || '—'}
                        </span>
                      </div>
                      {doc.category === 'Fee Bills' && (
                        <div>
                          <span className="text-gray-400 uppercase font-bold block">
                            Amount Paid
                          </span>
                          <span className="font-mono font-bold text-[#00D084]">
                            {aiAudit.extractedFields.amountPaid
                              ? formatINR(aiAudit.extractedFields.amountPaid)
                              : '—'}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-gray-400 uppercase font-bold block">
                          {doc.category === 'Fee Bills' ? 'Payment Date' : 'Issue Date'}
                        </span>
                        <span className="font-semibold text-gray-200">
                          {aiAudit.extractedFields.paymentDate || '—'}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-gray-400 uppercase font-bold block">
                          Issuer / Authority ({aiAudit.extractedFields.source})
                        </span>
                        <span className="font-semibold text-gray-200 truncate block">
                          {aiAudit.extractedFields.issuer || '—'}
                        </span>
                      </div>
                      {(doc.fileHash || doc.normalizedUtr) && (
                        <div className="col-span-2 pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          {doc.fileHash && (
                            <span className="font-mono text-gray-300">
                              SHA-256: {doc.fileHash.slice(0, 12)}…{doc.fileHash.slice(-6)}
                            </span>
                          )}
                          {doc.duplicateAlert ? (
                            <span className="text-rose-300 font-bold">
                              Duplicate Alert: {doc.duplicateAlert.matchedDoc?.id}
                            </span>
                          ) : (
                            <span className="text-[#00D084] font-semibold">
                              Unique Ledger Hash
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-gray-300 leading-relaxed">
                    {aiAudit.summary}
                  </p>

                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    {(aiAudit.crossChecks || []).map((chk, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 text-[11px] text-gray-300"
                      >
                        {chk.status === 'pass' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00D084] shrink-0 mt-0.5" />
                        ) : chk.status === 'warn' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <span>
                          <strong className="text-white">{chk.field}:</strong>{' '}
                          {chk.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Action Footer */}
            <div className="pt-4 border-t border-gray-200/80 space-y-3">
              {isTeacher ? (
                <>
                  {showRejectBox ? (
                    <div className="space-y-3 rounded-2xl bg-rose-50/70 border border-rose-200 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-700">
                          Rejection Feedback for Student
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowRejectBox(false);
                            setRejectError('');
                          }}
                          className="text-xs font-semibold text-gray-500 hover:text-[#0F1115] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {aiAudit && (
                          <button
                            type="button"
                            onClick={() =>
                              setRejectReason(aiAudit.suggestedRejectionNote)
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-[#0F1115] text-[#00D084] px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            AI Suggest Note
                          </button>
                        )}
                        {QUICK_REJECTION_REASONS.map((reason) => (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => setRejectReason(reason)}
                            className="rounded-full bg-white border border-rose-200 hover:border-rose-400 px-2.5 py-1 text-[11px] font-medium text-rose-700 transition-colors cursor-pointer"
                          >
                            + {reason}
                          </button>
                        ))}
                      </div>

                      <textarea
                        rows={3}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Explain why this receipt or certificate requires re-submission..."
                        className="w-full rounded-xl border border-rose-200 bg-white p-3 text-base sm:text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-rose-500 focus:outline-none"
                      />
                      {rejectError && (
                        <p className="text-[11px] font-medium text-rose-600">
                          {rejectError}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={handleConfirmReject}
                        className="w-full rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs py-3 px-5 transition-all cursor-pointer"
                      >
                        Confirm Rejection &amp; Notify Student
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onApprove(doc.id)}
                        disabled={doc.status === 'verified'}
                        className={`inline-flex items-center justify-center gap-2 rounded-full font-bold text-xs py-3.5 px-5 transition-all cursor-pointer ${
                          doc.status === 'verified'
                            ? 'bg-emerald-100 text-emerald-700 cursor-not-allowed'
                            : 'bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] shadow-sm hover:-translate-y-0.5'
                        }`}
                      >
                        <Stamp className="w-4 h-4" />
                        {doc.status === 'verified'
                          ? 'Already Stamped'
                          : aiAudit?.autoVerified
                          ? 'Auto-Verify & Stamp'
                          : 'Approve & Stamp'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRejectBox(true)}
                        className="inline-flex items-center justify-center gap-2 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 font-bold text-xs py-3.5 px-5 transition-all cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject with Feedback
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {doc.status === 'rejected' && onReupload ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onReupload(doc);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1115] hover:bg-[#1E222B] text-white font-bold text-xs py-3.5 px-5 transition-all cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-[#00D084]" />
                      Re-upload Corrected Document
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#F5F6F8] hover:bg-[#0F1115] hover:text-white text-[#0F1115] font-bold text-xs py-3 px-5 transition-all cursor-pointer"
                    >
                      Done Inspecting
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
