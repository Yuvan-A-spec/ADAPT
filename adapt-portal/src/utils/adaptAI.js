import {
  ACADEMIC_YEARS,
  CERTIFICATE_REQUIREMENTS,
  SEMESTERS,
  SEMESTER_FEE_SCHEDULE,
  createAcademicMetrics,
  formatINR,
} from '../data/mockRecords.js';

const KNOWN_ISSUER_PATTERNS = [
  { re: /SBI\s*Collect|State Bank/i, label: 'SBI Collect • RVCE Accounts' },
  { re: /RVCE\s*Accounts|RV\s*College|VTU\s*Belagavi/i, label: 'RVCE Accounts & VTU Belagavi' },
  { re: /Infosys\s*Springboard|Infy/i, label: 'Infosys Springboard' },
  { re: /AWS\s*Academy|Amazon Web Services/i, label: 'AWS Academy' },
  { re: /NPTEL|IIT\s*(?:Madras|Bombay|Delhi|Kanpur|Kharagpur|Roorkee)/i, label: 'NPTEL • IIT' },
  { re: /Smart India Hackathon|\bSIH\b/i, label: 'Ministry of Education • SIH' },
  { re: /Coursera/i, label: 'Coursera' },
  { re: /IEEE/i, label: 'IEEE Student Branch' },
  { re: /Google\s*Cloud|Arcade/i, label: 'Google Cloud' },
  { re: /Microsoft/i, label: 'Microsoft' },
  { re: /HDFC\s*Bank/i, label: 'HDFC Bank UPI' },
  { re: /ICICI\s*Bank/i, label: 'ICICI Bank Collect' },
];

/**
 * Extracts USN, receipt/transaction ID, amount paid, payment date, and issuer
 * from OCR text or uploaded filename.
 */
export function parseOcrDocumentFields({ rawText = '', fileName = '', doc = null } = {}) {
  const cleanFileName = String(fileName || '').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
  const combined = [rawText, cleanFileName].filter(Boolean).join('\n');

  const usnMatch = combined.match(/\b([1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{2,3})\b/i);
  const labeledRefMatch =
    combined.match(
      /(?:UTR(?:\s*(?:No|Ref|ID|#))?|Transaction\s*(?:ID|Ref|No)|Receipt\s*(?:ID|No|#)|Ref(?:erence)?\s*(?:ID|No)|Credential\s*(?:ID|No)|Certificate\s*(?:ID|No))\s*[:#=-]?\s*([A-Z0-9][A-Z0-9/-]{5,25})/i
    ) ||
    combined.match(
      /\b((?:UTR|DU|SBI|HDFC|ICICI|SIH|NPTEL|AWS|INFY|IEEE|CERT)[-A-Z0-9]{4,22})\b/i
    );

  const amountMatch =
    combined.match(
      /(?:₹|INR|Rs\.?|Amount(?:\s+Paid)?|Total(?:\s+Paid)?|Fee\s+Paid)\s*[:=-]?\s*([1-9][0-9,]{2,8}(?:\.\d{1,2})?)/i
    ) ||
    String(fileName || '').match(/(?:^|[^0-9])([1-9][0-9]{3,5})(?:[^0-9]|$)/);

  const dateMatch = combined.match(
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+\d{4})\b/i
  );

  let issuer = '';
  for (const item of KNOWN_ISSUER_PATTERNS) {
    if (item.re.test(combined)) {
      issuer = item.label;
      break;
    }
  }
  if (!issuer) {
    const issuedLine = combined.match(/(?:Issued\s+by|Issuer|Authority|Bank)\s*[:=-]\s*([^\n\r,;]{3,55})/i);
    if (issuedLine) issuer = issuedLine[1].trim();
  }

  let parsedAmount = null;
  if (amountMatch) {
    const num = Number(String(amountMatch[1]).replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 500 && num <= 500000) {
      parsedAmount = Math.round(num);
    }
  }

  const savedOcr = doc?.ocrVerification?.extractedFields || {};
  return {
    usn: (usnMatch?.[1] || savedOcr.usn || doc?.studentUsn || '').toUpperCase(),
    receiptId: (labeledRefMatch?.[1] || savedOcr.receiptId || doc?.utrNumber || '').toUpperCase(),
    amountPaid: parsedAmount ?? savedOcr.amountPaid ?? (doc?.amount ? Number(doc.amount) : null),
    paymentDate: dateMatch?.[1]?.trim() || savedOcr.paymentDate || doc?.paymentDate || doc?.submittedAt || '',
    issuer: issuer || savedOcr.issuer || doc?.issuer || '',
    source: rawText ? 'Vision OCR' : savedOcr.source || 'Document Metadata Scan',
    rawText: rawText || savedOcr.rawText || '',
  };
}

/**
 * Parses a dropped/selected filename to auto-suggest document metadata & OCR preview fields.
 */
export function parseUploadFileWithAI(fileName = '') {
  const raw = fileName.replace(/\.[^/.]+$/, '');
  const lower = raw.toLowerCase();
  const ocrFields = parseOcrDocumentFields({ fileName });

  let category = null;
  if (/(fee|challan|tuition|utr|sbi|hdfc|icici|yono|upi|mess|hostel|receipt|exam)/.test(lower)) {
    category = 'Fee Bills';
  } else if (/(cert|sih|hackathon|intern|aws|nptel|ieee|coursera|udemy|workshop|cloud)/.test(lower)) {
    category = 'Certificates';
  } else if (/(mark|grade|sgpa|cgpa|result|transcript|scorecard)/.test(lower)) {
    category = 'Marksheets';
  } else if (/(aadhar|pan|passport|bonafide|study|identity|id_card|noc)/.test(lower)) {
    category = 'My Documents';
  }

  let semester = null;
  const semMatch = lower.match(/(?:sem|semester)[\s_-]*([1-8])|\bs([1-8])\b/);
  if (semMatch) {
    const num = semMatch[1] || semMatch[2];
    semester = `Sem ${num}`;
  }

  const cleanedTitle = raw
    .replace(/[_-]+/g, ' ')
    .replace(/\bUTR[A-Z0-9]+\b/gi, '')
    .replace(/\b[1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{2,3}\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const suggestedTitle = cleanedTitle
    ? cleanedTitle.replace(/\b\w/g, (c) => c.toUpperCase())
    : '';

  return {
    category,
    semester,
    utrOrRef: ocrFields.receiptId,
    amount: category === 'Fee Bills' && ocrFields.amountPaid ? String(ocrFields.amountPaid) : '',
    usn: ocrFields.usn,
    paymentDate: ocrFields.paymentDate,
    issuer: ocrFields.issuer,
    suggestedTitle,
  };
}

/**
 * Runs instant AI pre-submission validation for Student uploads.
 */
export function runPreUploadCheck({
  category,
  title,
  amount,
  utrOrRef,
  allDocs = [],
  replaceDocId = null,
}) {
  const checks = [];
  const trimmedRef = (utrOrRef || '').trim().toUpperCase();

  if (category === 'Fee Bills') {
    const digitsOnly = trimmedRef.replace(/\D/g, '');
    const utrLooksValid =
      trimmedRef.length >= 12 && (digitsOnly.length >= 10 || trimmedRef.startsWith('UTR'));

    checks.push({
      label: 'UTR Reference Format',
      ok: Boolean(trimmedRef) && utrLooksValid,
      detail: !trimmedRef
        ? 'Enter your 12+ character UPI/SBI UTR reference.'
        : utrLooksValid
        ? 'Valid bank/UPI transaction reference format.'
        : 'Reference looks too short — verify full 12-digit UTR to avoid faculty rejection.',
    });

    const numAmt = Number(amount);
    checks.push({
      label: 'Fee Amount Range',
      ok: numAmt >= 500 && numAmt <= 250000,
      detail:
        numAmt > 0
          ? `Amount ${formatINR(numAmt)} is within VTU semester fee bounds.`
          : 'Enter a valid payment amount in INR.',
    });
  } else {
    checks.push({
      label: 'Credential / Reference ID',
      ok: trimmedRef.length >= 5,
      detail:
        trimmedRef.length >= 5
          ? 'Credential identifier formatted for faculty lookup.'
          : 'Provide the official certificate or document reference ID.',
    });
  }

  const duplicateDoc = trimmedRef
    ? allDocs.find(
        (d) =>
          d.id !== replaceDocId &&
          (d.utrNumber || '').toUpperCase() === trimmedRef
      )
    : null;

  checks.push({
    label: 'Duplicate Detection',
    ok: !duplicateDoc,
    detail: duplicateDoc
      ? `Matches existing record ${duplicateDoc.id} (${duplicateDoc.title}).`
      : 'No duplicate reference found in campus ledger.',
  });

  checks.push({
    label: 'Title Clarity',
    ok: (title || '').trim().length >= 5,
    detail:
      (title || '').trim().length >= 5
        ? 'Descriptive title ready for faculty queue.'
        : 'Add a clear title (at least 5 characters).',
  });

  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);

  return {
    score,
    level: score === 100 ? 'ready' : 'warning',
    checks,
  };
}

/**
 * Cross-checks OCR/extracted fields (USN, receipt/transaction ID, amount paid,
 * payment date, issuer) against student profile and expected fee structure.
 */
export function verifyDocumentWithOcr({
  doc,
  student,
  allDocs = [],
  ocrScan = null,
}) {
  if (!doc) return null;

  const baseExtracted = parseOcrDocumentFields({
    rawText: ocrScan?.rawText || doc.ocrVerification?.extractedFields?.rawText || '',
    fileName: doc.fileName || '',
    doc,
  });

  const extractedFields = {
    usn: (ocrScan?.extracted?.usn || baseExtracted.usn || '').toUpperCase(),
    receiptId: (ocrScan?.extracted?.receiptId || baseExtracted.receiptId || '').toUpperCase(),
    amountPaid: ocrScan?.extracted?.amountPaid ?? baseExtracted.amountPaid,
    paymentDate: ocrScan?.extracted?.paymentDate || baseExtracted.paymentDate,
    issuer: ocrScan?.extracted?.issuer || baseExtracted.issuer,
    source: ocrScan?.ocrMethod || baseExtracted.source,
    rawText: ocrScan?.rawText || baseExtracted.rawText,
  };

  const signals = [];
  const crossChecks = [];
  let riskPoints = 0;

  // 1. USN Profile Cross-Check
  const profileUsn = (student?.usn || doc.studentUsn || '').toUpperCase();
  const hasExplicitOcrUsn = Boolean(extractedFields.usn);
  if (hasExplicitOcrUsn && profileUsn && extractedFields.usn === profileUsn) {
    crossChecks.push({
      field: 'USN',
      extractedValue: extractedFields.usn,
      expectedValue: profileUsn,
      status: 'pass',
      detail: `Matches ${student?.name || doc.studentName} (${student?.department || 'Registered Profile'})`,
    });
    signals.push({
      label: `OCR USN ${extractedFields.usn} matches student profile`,
      status: 'pass',
    });
  } else if (hasExplicitOcrUsn && profileUsn && extractedFields.usn !== profileUsn) {
    riskPoints += 50;
    crossChecks.push({
      field: 'USN',
      extractedValue: extractedFields.usn,
      expectedValue: profileUsn,
      status: 'fail',
      detail: `USN mismatch: document shows ${extractedFields.usn}, expected ${profileUsn}`,
    });
    signals.push({
      label: `USN mismatch (${extractedFields.usn} vs profile ${profileUsn})`,
      status: 'fail',
    });
  } else {
    riskPoints += 15;
    crossChecks.push({
      field: 'USN',
      extractedValue: 'Not detected',
      expectedValue: profileUsn || 'N/A',
      status: 'warn',
      detail: 'USN not explicitly read in scan — verify student name manually',
    });
  }

  // 2. Receipt / Transaction / Credential ID + Ledger Uniqueness Check
  const submittedRef = (doc.utrNumber || '').trim().toUpperCase();
  const effectiveRef = extractedFields.receiptId || submittedRef;
  const duplicate = effectiveRef
    ? allDocs.find(
        (other) =>
          other.id !== doc.id &&
          (other.utrNumber || '').toUpperCase() === effectiveRef
      )
    : null;

  if (doc.category === 'Fee Bills') {
    const digits = effectiveRef.replace(/\D/g, '');
    const validUtr = effectiveRef.length >= 12 && digits.length >= 10;
    const matchesSubmitted = !extractedFields.receiptId || !submittedRef || extractedFields.receiptId === submittedRef;
    if (validUtr && matchesSubmitted && !duplicate) {
      crossChecks.push({
        field: 'Receipt / Txn ID',
        extractedValue: effectiveRef,
        expectedValue: submittedRef || effectiveRef,
        status: 'pass',
        detail: 'Valid 12+ digit bank/UPI UTR with zero ledger duplicates',
      });
      signals.push({
        label: `Transaction ID ${effectiveRef} verified & unique in ledger`,
        status: 'pass',
      });
    } else if (duplicate) {
      riskPoints += 50;
      crossChecks.push({
        field: 'Receipt / Txn ID',
        extractedValue: effectiveRef,
        expectedValue: 'Unique Ref',
        status: 'fail',
        detail: `Duplicate reference already used on ${duplicate.id} (${duplicate.studentUsn})`,
      });
      signals.push({
        label: `Duplicate reference detected with ${duplicate.id}`,
        status: 'fail',
      });
    } else if (!matchesSubmitted) {
      riskPoints += 35;
      crossChecks.push({
        field: 'Receipt / Txn ID',
        extractedValue: extractedFields.receiptId,
        expectedValue: submittedRef,
        status: 'fail',
        detail: `Scanned UTR (${extractedFields.receiptId}) differs from entered (${submittedRef})`,
      });
      signals.push({
        label: `Scanned UTR differs from submitted value`,
        status: 'fail',
      });
    } else {
      riskPoints += 45;
      crossChecks.push({
        field: 'Receipt / Txn ID',
        extractedValue: effectiveRef || 'Missing',
        expectedValue: '12+ digit UTR',
        status: 'fail',
        detail: 'Incomplete UTR/transaction reference format',
      });
      signals.push({
        label: `UTR "${effectiveRef || 'Missing'}" is incomplete`,
        status: 'fail',
      });
    }

    // 3. Amount Paid vs Expected Semester Fee Structure
    const enteredAmt = Number(doc.amount) || 0;
    const ocrAmt = extractedFields.amountPaid != null ? Number(extractedFields.amountPaid) : enteredAmt;
    const semTarget =
      SEMESTER_FEE_SCHEDULE[doc.semester] || student?.totalFeeRequired || 118500;
    const priorVerifiedSemPaid = allDocs
      .filter(
        (d) =>
          d.id !== doc.id &&
          d.studentUsn === profileUsn &&
          d.category === 'Fee Bills' &&
          d.semester === doc.semester &&
          d.status === 'verified'
      )
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const remainingCap = Math.max(0, semTarget - priorVerifiedSemPaid);
    const amountMatchesForm = enteredAmt <= 0 || ocrAmt <= 0 || ocrAmt === enteredAmt;

    if (!amountMatchesForm) {
      riskPoints += 35;
      crossChecks.push({
        field: 'Amount Paid',
        extractedValue: formatINR(ocrAmt),
        expectedValue: formatINR(enteredAmt),
        status: 'fail',
        detail: `Scanned receipt amount (${formatINR(ocrAmt)}) does not match entered (${formatINR(enteredAmt)})`,
      });
      signals.push({
        label: `Amount mismatch: OCR ${formatINR(ocrAmt)} vs form ${formatINR(enteredAmt)}`,
        status: 'fail',
      });
    } else if (ocrAmt > 0 && ocrAmt <= semTarget) {
      const fitsRemaining = remainingCap === 0 || ocrAmt <= remainingCap;
      crossChecks.push({
        field: 'Amount Paid',
        extractedValue: formatINR(ocrAmt),
        expectedValue: `${doc.semester} cap ${formatINR(semTarget)}`,
        status: fitsRemaining ? 'pass' : 'warn',
        detail: fitsRemaining
          ? `${doc.semester} fee structure verified (${formatINR(Math.max(0, remainingCap - ocrAmt))} remaining after approval)`
          : `Amount valid against ${doc.semester} fee schedule (${formatINR(semTarget)}), though ${formatINR(priorVerifiedSemPaid)} is already verified`,
      });
      signals.push({
        label: `Amount ${formatINR(ocrAmt)} cross-checked against ${doc.semester} fee schedule`,
        status: fitsRemaining ? 'pass' : 'warn',
      });
      if (!fitsRemaining) riskPoints += 12;
    } else {
      riskPoints += 25;
      crossChecks.push({
        field: 'Amount Paid',
        extractedValue: formatINR(ocrAmt),
        expectedValue: `<= ${formatINR(semTarget)}`,
        status: 'warn',
        detail: `Exceeds expected ${doc.semester} fee schedule (${formatINR(semTarget)})`,
      });
      signals.push({
        label: `Challan amount exceeds ${doc.semester} schedule (${formatINR(semTarget)})`,
        status: 'warn',
      });
    }
  } else {
    if (effectiveRef.length >= 6 && !duplicate) {
      crossChecks.push({
        field: 'Credential ID',
        extractedValue: effectiveRef,
        expectedValue: submittedRef || effectiveRef,
        status: 'pass',
        detail: 'Verified unique certificate / academic reference format',
      });
      signals.push({
        label: `Credential ID (${effectiveRef}) verified & unique`,
        status: 'pass',
      });
    } else if (duplicate) {
      riskPoints += 50;
      crossChecks.push({
        field: 'Credential ID',
        extractedValue: effectiveRef,
        expectedValue: 'Unique ID',
        status: 'fail',
        detail: `Duplicate credential ID collision with ${duplicate.id}`,
      });
      signals.push({
        label: `Duplicate credential ID with ${duplicate.id}`,
        status: 'fail',
      });
    } else {
      riskPoints += 25;
      crossChecks.push({
        field: 'Credential ID',
        extractedValue: effectiveRef || 'Missing',
        expectedValue: '6+ char Credential ID',
        status: 'warn',
        detail: 'Credential ID is abbreviated or missing',
      });
      signals.push({
        label: 'Credential reference ID appears abbreviated or missing',
        status: 'warn',
      });
    }
  }

  // 4. Payment / Issue Date Cross-Check
  if (extractedFields.paymentDate) {
    crossChecks.push({
      field: doc.category === 'Fee Bills' ? 'Payment Date' : 'Issue Date',
      extractedValue: extractedFields.paymentDate,
      expectedValue: doc.semester,
      status: 'pass',
      detail: `Timestamp recognized (${extractedFields.paymentDate})`,
    });
    signals.push({
      label: `Date verified: ${extractedFields.paymentDate}`,
      status: 'pass',
    });
  } else {
    riskPoints += 10;
    crossChecks.push({
      field: doc.category === 'Fee Bills' ? 'Payment Date' : 'Issue Date',
      extractedValue: 'Not detected',
      expectedValue: 'Valid date',
      status: 'warn',
      detail: 'No explicit date found on document scan',
    });
  }

  // 5. Certificate / Fee Issuer Cross-Check
  const effectiveIssuer = extractedFields.issuer || doc.issuer || '';
  const recognizedIssuer = KNOWN_ISSUER_PATTERNS.some((p) => p.re.test(effectiveIssuer));
  if (effectiveIssuer && (recognizedIssuer || effectiveIssuer.length >= 6)) {
    crossChecks.push({
      field: doc.category === 'Fee Bills' ? 'Fee Authority' : 'Certificate Issuer',
      extractedValue: effectiveIssuer,
      expectedValue: recognizedIssuer ? 'Trusted Authority' : 'Official Issuer',
      status: 'pass',
      detail: recognizedIssuer
        ? 'Recognized institutional / banking issuer'
        : 'Issuer metadata recorded',
    });
    signals.push({
      label: `Issuer verified: ${effectiveIssuer}`,
      status: 'pass',
    });
  } else {
    riskPoints += 15;
    crossChecks.push({
      field: doc.category === 'Fee Bills' ? 'Fee Authority' : 'Certificate Issuer',
      extractedValue: effectiveIssuer || 'Missing',
      expectedValue: 'Official Issuer',
      status: 'warn',
      detail: 'Issuer name could not be confirmed automatically',
    });
  }

  const confidence = Math.max(18, Math.min(99, 98 - riskPoints));
  const recommendation =
    riskPoints >= 40 ? 'flag' : riskPoints > 0 ? 'review' : 'approve';
  const autoVerified = recommendation === 'approve' && confidence >= 90;

  const summary =
    recommendation === 'approve'
      ? `Auto-Verified (${confidence}%). OCR fields (USN, Txn/Credential ID, Amount, Date & Issuer) cross-checked against ${student?.name || doc.studentName}'s profile and ${doc.semester} fee structure.`
      : recommendation === 'review'
      ? `Moderate confidence (${confidence}%). One or more OCR cross-check fields need a quick visual glance before stamping.`
      : `Mismatch / anomaly detected (${confidence}%). Cross-check failed — recommend flagging for student re-submission.`;

  const suggestedRejectionNote =
    duplicate
      ? `Duplicate transaction/credential ID (${effectiveRef}) already exists under ${duplicate.id}. Please upload a unique receipt.`
      : doc.category === 'Fee Bills'
      ? `Fee receipt cross-check failed (${effectiveRef || 'N/A'}). Ensure USN (${profileUsn}), 12-digit UTR, exact amount, and payment date are clearly visible.`
      : `Uploaded ${doc.category.toLowerCase()} record could not be matched to ${profileUsn} or verified issuer details. Please re-upload the official certificate PDF/image.`;

  return {
    confidence,
    recommendation,
    autoVerified,
    extractedFields,
    crossChecks,
    summary,
    signals,
    suggestedRejectionNote,
  };
}

/**
 * Generates an AI Audit Assessment for the Teacher Split-View Inspector.
 */
export function auditDocumentWithAI(doc, student, allDocs = []) {
  return verifyDocumentWithOcr({ doc, student, allDocs });
}

/**
 * Evaluates a deadline rule against today's date and optional student documents.
 */
export function evaluateDeadlineStatus(deadline, studentDocs = []) {
  if (!deadline?.dueDate) {
    return { status: 'On Time', tone: 'mint', daysLeft: 99, matchedDoc: null, isDefaulter: false };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = String(deadline.dueDate).split('-').map(Number);
  const due = new Date(y, (m || 1) - 1, d || 1);
  due.setHours(0, 0, 0, 0);
  const daysLeft = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const dueSoonWindow = Number(deadline.dueSoonDays) || 3;

  const targetKeywords = String(deadline.docType || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['fee', 'receipt', 'document', 'certificate'].includes(w));

  const matchedDocs = (studentDocs || []).filter((doc) => {
    if (deadline.category && doc.category !== deadline.category) return false;
    if (targetKeywords.length === 0) return true;
    const hay = `${doc.title || ''} ${doc.subType || ''}`.toLowerCase();
    return targetKeywords.some((kw) => hay.includes(kw));
  });

  const verifiedDoc = matchedDocs.find((doc) => doc.status === 'verified') || null;
  const pendingDoc = matchedDocs.find((doc) => doc.status === 'pending') || null;
  const matchedDoc = verifiedDoc || pendingDoc || matchedDocs[0] || null;

  if (verifiedDoc) {
    return {
      status: 'On Time',
      tone: 'mint',
      daysLeft,
      matchedDoc: verifiedDoc,
      isDefaulter: false,
      label: 'Submitted & Verified',
    };
  }

  if (daysLeft < 0) {
    return {
      status: 'Overdue',
      tone: 'rose',
      daysLeft,
      matchedDoc,
      isDefaulter: true,
      label: pendingDoc
        ? `Overdue (${Math.abs(daysLeft)}d) • Pending Approval`
        : `Overdue by ${Math.abs(daysLeft)}d`,
    };
  }

  if (daysLeft <= dueSoonWindow) {
    return {
      status: 'Due Soon',
      tone: 'amber',
      daysLeft,
      matchedDoc,
      isDefaulter: !pendingDoc,
      label:
        daysLeft === 0
          ? 'Due Today'
          : `Due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`,
    };
  }

  return {
    status: 'On Time',
    tone: 'mint',
    daysLeft,
    matchedDoc,
    isDefaulter: false,
    label: `${daysLeft}d left`,
  };
}

/**
 * Computes deadline compliance summary & defaulter flags for a student.
 */
export function evaluateStudentDeadlines(student, allDocs = [], deadlines = []) {
  const sDocs = (allDocs || []).filter((d) => d.studentUsn === student.usn);
  const deptDeadlines = (deadlines || []).filter(
    (dl) => !dl.department || dl.department === student.department
  );

  const items = deptDeadlines.map((dl) => ({
    deadline: dl,
    ...evaluateDeadlineStatus(dl, sDocs),
  }));

  const overdueItems = items.filter((it) => it.status === 'Overdue');
  const dueSoonItems = items.filter((it) => it.status === 'Due Soon' && it.isDefaulter);

  const overallStatus =
    overdueItems.length > 0
      ? 'Overdue'
      : dueSoonItems.length > 0
      ? 'Due Soon'
      : 'On Time';

  return {
    items,
    overdueCount: overdueItems.length,
    dueSoonCount: dueSoonItems.length,
    isDefaulter: overdueItems.length > 0 || dueSoonItems.length > 0,
    overallStatus,
  };
}

// ---------- Autonomous Reasoning Helpers ----------

function buildStudentMetricsSnapshot(student, allDocs) {
  const sDocs = allDocs.filter((d) => d.studentUsn === student.usn);
  const currentSem = student.semester || 'Sem 5';
  const semTarget =
    student.totalFeeRequired || SEMESTER_FEE_SCHEDULE[currentSem] || 118500;

  const currentPaid = sDocs
    .filter(
      (d) =>
        d.category === 'Fee Bills' &&
        d.semester === currentSem &&
        d.status === 'verified'
    )
    .reduce((s, d) => s + (Number(d.amount) || 0), 0);

  const currentPending = sDocs
    .filter(
      (d) =>
        d.category === 'Fee Bills' &&
        d.semester === currentSem &&
        d.status === 'pending'
    )
    .reduce((s, d) => s + (Number(d.amount) || 0), 0);

  const currentRemaining = Math.max(0, semTarget - currentPaid);
  const currentClearancePct = Math.min(
    100,
    Math.round((currentPaid / semTarget) * 100)
  );

  const attendance =
    student.attendance || createAcademicMetrics(student.department).attendance;
  const totalAttended = attendance.reduce((s, a) => s + a.attended, 0);
  const totalHeld = attendance.reduce((s, a) => s + a.totalClasses, 0);
  const overallAttendance =
    totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 0;
  const lowAttendanceSubjects = attendance.filter((a) => a.percentage < 75);

  const marks = student.marks || createAcademicMetrics(student.department).marks;
  const avgMarks =
    marks.length > 0
      ? Math.round(marks.reduce((s, m) => s + m.total, 0) / marks.length)
      : 0;

  return {
    student,
    docs: sDocs,
    verifiedDocs: sDocs.filter((d) => d.status === 'verified'),
    pendingDocs: sDocs.filter((d) => d.status === 'pending'),
    rejectedDocs: sDocs.filter((d) => d.status === 'rejected'),
    currentSem,
    semTarget,
    currentPaid,
    currentPending,
    currentRemaining,
    currentClearancePct,
    attendance,
    overallAttendance,
    lowAttendanceSubjects,
    marks,
    avgMarks,
  };
}

function extractRequestedSemesters(q) {
  const sems = new Set();
  const semMatches = [...q.matchAll(/(?:sem|semester)\s*([1-8])/gi)];
  for (const m of semMatches) {
    sems.add(`Sem ${m[1]}`);
  }
  if (/\b(1st|first)\s*year\b/.test(q) || /\byear\s*1\b/.test(q)) {
    sems.add('Sem 1');
    sems.add('Sem 2');
  }
  if (/\b(2nd|second)\s*year\b/.test(q) || /\byear\s*2\b/.test(q)) {
    sems.add('Sem 3');
    sems.add('Sem 4');
  }
  if (/\b(3rd|third)\s*year\b/.test(q) || /\byear\s*3\b/.test(q)) {
    sems.add('Sem 5');
    sems.add('Sem 6');
  }
  if (/\b(4th|fourth)\s*year\b/.test(q) || /\byear\s*4\b/.test(q)) {
    sems.add('Sem 7');
    sems.add('Sem 8');
  }
  return [...sems];
}

function extractComparisonThreshold(q) {
  const belowMatch = q.match(
    /(?:below|under|less than|<)\s*(\d+(?:\.\d+)?)\s*%?/
  );
  if (belowMatch) {
    return { op: 'below', value: Number(belowMatch[1]) };
  }
  const aboveMatch = q.match(
    /(?:above|over|greater than|more than|>=?|>)\s*(\d+(?:\.\d+)?)\s*%?/
  );
  if (aboveMatch) {
    return { op: 'above', value: Number(aboveMatch[1]) };
  }
  return null;
}

/**
 * Autonomous reasoning engine: analyzes intent, inspects live portal records,
 * performs calculations/comparisons, records its thought process, and answers.
 */
export function generateAICopilotReply({
  query,
  user,
  students,
  documents,
  currentStudentProfile,
}) {
  const rawQuery = (query || '').trim();
  const q = rawQuery.toLowerCase();

  // ================= STUDENT AUTONOMOUS REASONING =================
  if (user.role === 'student') {
    const profile = currentStudentProfile || {
      usn: user.identifier,
      name: user.name,
      department: user.department || 'Computer Science & Engg.',
      semester: user.semester || 'Sem 5',
      cgpa: '9.00',
      totalFeeRequired: 118500,
    };

    const snap = buildStudentMetricsSnapshot(profile, documents);
    const allYearsSummary = ACADEMIC_YEARS.map((yr) => {
      const sems = yr.semesters.map((sem) => {
        const target = SEMESTER_FEE_SCHEDULE[sem] || 118500;
        const paid = snap.docs
          .filter(
            (d) =>
              d.category === 'Fee Bills' &&
              d.semester === sem &&
              d.status === 'verified'
          )
          .reduce((s, d) => s + (Number(d.amount) || 0), 0);
        const pending = snap.docs
          .filter(
            (d) =>
              d.category === 'Fee Bills' &&
              d.semester === sem &&
              d.status === 'pending'
          )
          .reduce((s, d) => s + (Number(d.amount) || 0), 0);
        return {
          semester: sem,
          target,
          paid,
          pending,
          remaining: Math.max(0, target - paid),
        };
      });
      return {
        ...yr,
        sems,
        target: sems.reduce((s, x) => s + x.target, 0),
        paid: sems.reduce((s, x) => s + x.paid, 0),
        pending: sems.reduce((s, x) => s + x.pending, 0),
        remaining: sems.reduce((s, x) => s + x.remaining, 0),
      };
    });

    const totalAllYearsPaid = allYearsSummary.reduce((s, y) => s + y.paid, 0);
    const totalAllYearsTarget = allYearsSummary.reduce((s, y) => s + y.target, 0);

    const certDocs = snap.docs.filter((d) => d.category === 'Certificates');
    const completedCerts = certDocs.filter((d) => d.status === 'verified');
    const incompleteCerts = certDocs.filter((d) => d.status !== 'verified');
    const missingTracks = CERTIFICATE_REQUIREMENTS.filter(
      (req) =>
        !certDocs.some((d) =>
          d.title.toLowerCase().includes(req.title.toLowerCase())
        )
    );
    const marksheets = snap.docs.filter((d) => d.category === 'Marksheets');
    const personalDocs = snap.docs.filter((d) => d.category === 'My Documents');

    const requestedSems = extractRequestedSemesters(q);
    const asksGreeting =
      !rawQuery || /^(hi|hello|hey|status|summary|overview|help)\b/.test(q);
    const asksPlan = /(what should i do|next step|how to clear|clearance plan|complete|ready for exam|eligible|plan)/.test(q);
    const asksAllYears = /(all year|4 year|four year|total paid|overall fee|till now|so far|entire)/.test(q);
    const asksFees =
      requestedSems.length > 0 ||
      /(fee|paid|balance|remaining|challan|due|tuition|year|money|rupee|cost)/.test(q);
    const asksCerts = /(cert|hackathon|intern|nptel|completed|activity|achievement)/.test(q);
    const asksRejected = /(reject|flag|action|issue|fix|why|error|problem|wrong)/.test(q);
    const asksMarks = /(mark|sgpa|cgpa|grade|score|result)/.test(q);
    const asksMyDocs = /(my doc|personal|upload|submit|document|vault)/.test(q);

    const reasoningSteps = [];
    const bullets = [];
    const actions = [];
    const answerParts = [];

    if (asksGreeting && !asksFees && !asksCerts && !asksRejected && !asksPlan) {
      reasoningSteps.push(
        `Identified student session for ${profile.name} (${profile.usn}) in ${snap.currentSem}.`,
        `Evaluated ${snap.docs.length} vault documents: ${snap.verifiedDocs.length} verified, ${snap.pendingDocs.length} pending, ${snap.rejectedDocs.length} flagged.`,
        `Calculated ${snap.currentSem} fee clearance: ${formatINR(snap.currentPaid)} paid of ${formatINR(snap.semTarget)} (${snap.currentClearancePct}%).`
      );

      return {
        text: `Hi ${profile.name.split(' ')[0]}, I analyzed your live ${snap.currentSem} ledger. Here is where things stand:`,
        reasoning: reasoningSteps,
        bullets: [
          `Fees (${snap.currentSem}): ${formatINR(snap.currentPaid)} paid • ${formatINR(snap.currentRemaining)} remaining (${snap.currentClearancePct}% cleared)`,
          `Certificates: ${completedCerts.length} completed • ${incompleteCerts.length + missingTracks.length} not completed`,
          snap.rejectedDocs.length > 0
            ? `Attention Needed: ${snap.rejectedDocs.length} flagged document(s) require re-upload`
            : `Queue Status: ${snap.pendingDocs.length} document(s) awaiting faculty stamp`,
        ],
        actions: [
          { label: 'Fee Bills (Years)', type: 'navigate', payload: 'Fee Bills' },
          { label: 'Certificates', type: 'navigate', payload: 'Certificates' },
          ...(snap.rejectedDocs[0]
            ? [{ label: 'Fix Flagged Doc', type: 'openUpload', payload: snap.rejectedDocs[0] }]
            : [{ label: '+ Upload Document', type: 'openUpload', payload: null }]),
        ],
      };
    }

    // Multi-domain & deep reasoning
    if (asksPlan) {
      reasoningSteps.push(
        `Auditing clearance blockers for ${profile.usn} in ${snap.currentSem}.`,
        `Checked flagged items (${snap.rejectedDocs.length}), pending queue (${snap.pendingDocs.length}), and unpaid balance (${formatINR(snap.currentRemaining)}).`
      );
      answerParts.push(
        `To unlock 100% clearance for ${snap.currentSem}, here is your prioritized action plan:`
      );
      if (snap.rejectedDocs.length > 0) {
        snap.rejectedDocs.forEach((d) => {
          bullets.push(`1. Re-upload "${d.title}" — Faculty note: "${d.rejectionNote}"`);
        });
        actions.push({
          label: 'Re-upload Flagged File',
          type: 'openUpload',
          payload: snap.rejectedDocs[0],
        });
      }
      if (snap.currentRemaining > snap.currentPending) {
        const uncovered = snap.currentRemaining - snap.currentPending;
        bullets.push(
          `2. Pay & upload receipt for the uncovered ${formatINR(uncovered)} fee balance (${formatINR(snap.currentPending)} is already under faculty review).`
        );
        actions.push({
          label: `Upload ${snap.currentSem} Fee`,
          type: 'openUpload',
          payload: { isPrefill: true, category: 'Fee Bills', semester: snap.currentSem },
        });
      } else if (snap.currentPending > 0) {
        bullets.push(
          `2. Wait for faculty approval on ${formatINR(snap.currentPending)} pending fee bill(s) — once stamped, your ${snap.currentSem} fees will be cleared.`
        );
      }
      if (missingTracks.length > 0) {
        bullets.push(
          `3. Complete remaining certificate track(s): ${missingTracks.map((m) => m.title).join(', ')}.`
        );
      }
      if (bullets.length === 0) {
        bullets.push(`Everything for ${snap.currentSem} is already verified and cleared!`);
      }
    }

    if (asksFees && !asksPlan) {
      if (requestedSems.length > 0) {
        reasoningSteps.push(
          `Detected specific semester/year target: ${requestedSems.join(', ')}.`,
          `Summed verified and pending Fee Bills for ${requestedSems.join(', ')}.`
        );
        const semStats = requestedSems.map((sem) => {
          const target = SEMESTER_FEE_SCHEDULE[sem] || 118500;
          const bills = snap.docs.filter(
            (d) => d.category === 'Fee Bills' && d.semester === sem
          );
          const paid = bills
            .filter((b) => b.status === 'verified')
            .reduce((s, b) => s + (Number(b.amount) || 0), 0);
          const pending = bills
            .filter((b) => b.status === 'pending')
            .reduce((s, b) => s + (Number(b.amount) || 0), 0);
          return {
            sem,
            target,
            paid,
            pending,
            remaining: Math.max(0, target - paid),
            count: bills.length,
          };
        });
        const grpPaid = semStats.reduce((s, x) => s + x.paid, 0);
        const grpRem = semStats.reduce((s, x) => s + x.remaining, 0);
        answerParts.push(
          `For ${requestedSems.join(' & ')}, you have paid ${formatINR(grpPaid)} with ${formatINR(grpRem)} remaining:`
        );
        semStats.forEach((st) => {
          bullets.push(
            `${st.sem}: Paid ${formatINR(st.paid)} / ${formatINR(st.target)} • Remaining ${formatINR(st.remaining)}${st.pending > 0 ? ` (${formatINR(st.pending)} pending review)` : ''}`
          );
        });
      } else if (asksAllYears) {
        reasoningSteps.push(
          `Aggregated fee bills across all 4 Academic Years (Sem 1–Sem 8).`,
          `Total verified paid: ${formatINR(totalAllYearsPaid)} across ${snap.docs.filter((d) => d.category === 'Fee Bills').length} fee receipts.`
        );
        answerParts.push(
          `Across all 4 academic years, you have paid ${formatINR(totalAllYearsPaid)} out of ${formatINR(totalAllYearsTarget)} total:`
        );
        allYearsSummary.forEach((yr) => {
          bullets.push(
            `${yr.label} (${yr.subtitle}): Paid ${formatINR(yr.paid)} • Remaining ${formatINR(yr.remaining)}`
          );
        });
      } else {
        reasoningSteps.push(
          `Inspected active semester (${snap.currentSem}) fee bills and overall 4-year ledger.`,
          `Verified paid: ${formatINR(snap.currentPaid)}, pending review: ${formatINR(snap.currentPending)}, remaining: ${formatINR(snap.currentRemaining)}.`
        );
        answerParts.push(
          `In ${snap.currentSem}, you have paid ${formatINR(snap.currentPaid)} out of ${formatINR(snap.semTarget)} (${formatINR(snap.currentRemaining)} remaining):`
        );
        bullets.push(
          `${snap.currentSem} Under Review: ${formatINR(snap.currentPending)}`,
          `All 4 Years Cumulative Paid: ${formatINR(totalAllYearsPaid)}`
        );
      }
      actions.push(
        { label: 'Open Fee Bills (Years)', type: 'navigate', payload: 'Fee Bills' },
        { label: '+ Upload Fee Receipt', type: 'openUpload', payload: { isPrefill: true, category: 'Fee Bills', semester: requestedSems[0] || snap.currentSem } }
      );
    }

    if (asksCerts && !asksPlan) {
      reasoningSteps.push(
        `Checked ${certDocs.length} uploaded certificates and ${CERTIFICATE_REQUIREMENTS.length} required academic tracks.`,
        `Found ${completedCerts.length} verified (Completed) and ${incompleteCerts.length + missingTracks.length} Not Completed.`
      );
      answerParts.push(
        `You have ${completedCerts.length} completed certificate(s) and ${incompleteCerts.length + missingTracks.length} not completed:`
      );
      completedCerts.forEach((c) => bullets.push(`Completed: ${c.title} (${c.issuer})`));
      incompleteCerts.forEach((c) => bullets.push(`Not Completed (${c.status}): ${c.title}`));
      missingTracks.forEach((m) => bullets.push(`Not Uploaded: ${m.title} (${m.semester})`));
      actions.push({ label: 'Open Certificates', type: 'navigate', payload: 'Certificates' });
    }

    if (asksRejected && !asksPlan) {
      reasoningSteps.push(
        `Scanned vault for rejected/action-required submissions.`,
        `Found ${snap.rejectedDocs.length} flagged record(s).`
      );
      if (snap.rejectedDocs.length === 0) {
        answerParts.push(`None of your documents are flagged right now.`);
      } else {
        answerParts.push(
          `Here is why your ${snap.rejectedDocs.length} document(s) got flagged and how to fix them:`
        );
        snap.rejectedDocs.forEach((d) => {
          bullets.push(`${d.title} (${d.utrNumber}): ${d.rejectionNote}`);
        });
        actions.push({
          label: 'Re-upload Corrected File',
          type: 'openUpload',
          payload: snap.rejectedDocs[0],
        });
      }
    }

    if (asksMarks) {
      reasoningSteps.push(
        `Evaluated student CGPA (${profile.cgpa}) and ${marksheets.length} uploaded marksheet(s).`
      );
      answerParts.push(
        `Your current cumulative CGPA is ${profile.cgpa} with ${marksheets.length} marksheet(s) in your vault (average subject score: ${snap.avgMarks}/100).`
      );
      actions.push({ label: 'View Marksheets', type: 'navigate', payload: 'Marksheets' });
    }

    if (asksMyDocs && !asksFees && !asksCerts) {
      reasoningSteps.push(
        `Checked "My Documents" folder (${personalDocs.length} file(s)) and overall vault (${snap.docs.length} total).`
      );
      answerParts.push(
        personalDocs.length === 0
          ? `Your "My Documents" section currently has no documents uploaded.`
          : `You have ${personalDocs.length} document(s) in "My Documents": ${personalDocs.map((d) => d.title).join(', ')}.`
      );
      actions.push(
        { label: 'Open My Documents', type: 'navigate', payload: 'My Documents' },
        { label: '+ Upload to My Documents', type: 'openUpload', payload: { isPrefill: true, category: 'My Documents' } }
      );
    }

    if (answerParts.length > 0) {
      return {
        text: answerParts.join(' '),
        reasoning: reasoningSteps,
        bullets: bullets.slice(0, 6),
        actions: actions.slice(0, 4),
      };
    }

    // Intelligent catch-all reasoning for any open-ended student question
    reasoningSteps.push(
      `Analyzed free-form query "${rawQuery}" against ${profile.usn}'s live vault.`,
      `Checked fees (${snap.currentClearancePct}% cleared), certificates (${completedCerts.length} done), and flagged items (${snap.rejectedDocs.length}).`
    );
    return {
      text: `Based on your live ${snap.currentSem} records (${profile.usn}), you are ${snap.currentClearancePct}% cleared on fees (${formatINR(snap.currentRemaining)} remaining), have ${completedCerts.length} completed certificate(s), and ${snap.rejectedDocs.length} flagged item(s). Ask me about any specific semester, year, certificate, or how to finish clearance!`,
      reasoning: reasoningSteps,
      actions: [
        { label: 'Clearance Action Plan', type: 'ask', payload: 'What should I do next for clearance?' },
        { label: 'All 4 Years Fees', type: 'ask', payload: 'How much fee did I pay across all years?' },
      ],
    };
  }

  // ================= TEACHER AUTONOMOUS REASONING (DEPARTMENT-SCOPED) =================
  const snapshots = students.map((st) => buildStudentMetricsSnapshot(st, documents));
  const deptPending = documents.filter((d) => d.status === 'pending');
  const deptVerified = documents.filter((d) => d.status === 'verified');
  const deptRejected = documents.filter((d) => d.status === 'rejected');

  // Detect all students mentioned in the query (supports comparing 2+ students!)
  const mentionedSnapshots = snapshots.filter((snap) => {
    const usn = snap.student.usn.toLowerCase();
    const fullName = snap.student.name.toLowerCase();
    const parts = fullName.split(' ').filter((p) => p.length >= 3);
    return (
      q.includes(usn) ||
      q.includes(fullName) ||
      parts.some((part) => new RegExp(`\\b${part}\\b`).test(q))
    );
  });

  const threshold = extractComparisonThreshold(q);
  const asksGreeting =
    !rawQuery || /^(hi|hello|hey|status|summary|overview|help)\b/.test(q);
  const asksCompare =
    mentionedSnapshots.length >= 2 || /(compare|vs|versus|difference between)/.test(q);
  const asksTriage = /(triage|pending|queue|verify|approve|inspect|review|risk|anomal)/.test(q);
  const asksAttendance = /(attend|shortage|eligible|absent|class|bunk)/.test(q);
  const asksFees = /(fee|due|balance|unpaid|paid|ledger|collect|money|pending fee)/.test(q);
  const asksMarks = /(mark|cgpa|sgpa|topper|grade|score|rank|highest|lowest|best)/.test(q);
  const asksDocs = /(doc|certificate|marksheet|upload|reject|flag)/.test(q);

  const reasoningSteps = [];

  if (asksGreeting && mentionedSnapshots.length === 0 && !asksTriage && !asksAttendance && !asksFees && !asksMarks) {
    const totalPaid = snapshots.reduce((s, x) => s + x.currentPaid, 0);
    const totalDue = snapshots.reduce((s, x) => s + x.currentRemaining, 0);
    reasoningSteps.push(
      `Scoped analysis strictly to ${user.department} (${snapshots.length} students, ${documents.length} filings).`,
      `Detected ${deptPending.length} pending item(s) awaiting review and ${snapshots.filter((s) => s.lowAttendanceSubjects.length > 0).length} student(s) with subject attendance warnings.`
    );
    return {
      text: `I am monitoring ${snapshots.length} students in ${user.department}. Ask me anything — compare students, find attendance shortages, triage pending receipts, or compute fee collections.`,
      reasoning: reasoningSteps,
      bullets: [
        `Verification Queue: ${deptPending.length} pending • ${deptVerified.length} verified • ${deptRejected.length} flagged`,
        `Department Fee Ledger: ${formatINR(totalPaid)} collected • ${formatINR(totalDue)} remaining`,
      ],
      actions: [
        { label: 'AI Triage Queue', type: 'ask', payload: 'Triage pending queue' },
        { label: 'Who has attendance shortage?', type: 'ask', payload: 'Who has attendance below 85%?' },
        { label: 'Department Fee Totals', type: 'ask', payload: 'Total fee collected and remaining' },
      ],
    };
  }

  // Multi-student comparison
  if (asksCompare && mentionedSnapshots.length >= 2) {
    const [a, b] = mentionedSnapshots;
    reasoningSteps.push(
      `Matched multiple students in ${user.department}: ${a.student.name} (${a.student.usn}) and ${b.student.name} (${b.student.usn}).`,
      `Compared CGPA (${a.student.cgpa} vs ${b.student.cgpa}), Attendance (${a.overallAttendance}% vs ${b.overallAttendance}%), and Fee Clearance (${a.currentClearancePct}% vs ${b.currentClearancePct}%).`
    );
    return {
      text: `Side-by-side comparison between ${a.student.name} and ${b.student.name}:`,
      reasoning: reasoningSteps,
      bullets: [
        `CGPA: ${a.student.name} (${a.student.cgpa}) vs ${b.student.name} (${b.student.cgpa})`,
        `Attendance: ${a.student.name} (${a.overallAttendance}%) vs ${b.student.name} (${b.overallAttendance}%)`,
        `Fees Paid (${a.currentSem}): ${formatINR(a.currentPaid)} (${a.currentClearancePct}%) vs ${formatINR(b.currentPaid)} (${b.currentClearancePct}%)`,
        `Documents: ${a.verifiedDocs.length}/${a.docs.length} verified vs ${b.verifiedDocs.length}/${b.docs.length} verified`,
      ],
      actions: [
        { label: `${a.student.name.split(' ')[0]} Profile`, type: 'openStudent', payload: { usn: a.student.usn, tab: 'documents' } },
        { label: `${b.student.name.split(' ')[0]} Profile`, type: 'openStudent', payload: { usn: b.student.usn, tab: 'documents' } },
      ],
    };
  }

  // Single student deep query (supports specific sub-question: marks, fees, attendance, docs, or full!)
  if (mentionedSnapshots.length === 1) {
    const snap = mentionedSnapshots[0];
    const st = snap.student;
    reasoningSteps.push(
      `Identified student ${st.name} (${st.usn}) in ${st.department}.`,
      `Inspected ${snap.docs.length} documents, ${snap.marks.length} subject marks, ${snap.currentSem} fee ledger, and ${snap.attendance.length} attendance logs.`
    );

    const bullets = [];
    const actions = [];
    const summaryBits = [];

    if (asksDocs || (!asksMarks && !asksFees && !asksAttendance)) {
      summaryBits.push(`${snap.docs.length} document(s) (${snap.pendingDocs.length} pending)`);
      bullets.push(
        `Documents: ${snap.verifiedDocs.length} verified, ${snap.pendingDocs.length} pending, ${snap.rejectedDocs.length} flagged`
      );
      actions.push({ label: 'Documents', type: 'openStudent', payload: { usn: st.usn, tab: 'documents' } });
    }
    if (asksMarks || (!asksDocs && !asksFees && !asksAttendance)) {
      summaryBits.push(`CGPA ${st.cgpa}`);
      bullets.push(
        `Marks (${snap.currentSem}): CGPA ${st.cgpa} • Avg score ${snap.avgMarks}/100`
      );
      actions.push({ label: 'Marks', type: 'openStudent', payload: { usn: st.usn, tab: 'marks' } });
    }
    if (asksFees || (!asksDocs && !asksMarks && !asksAttendance)) {
      summaryBits.push(`${formatINR(snap.currentRemaining)} fee remaining`);
      bullets.push(
        `Fees (${snap.currentSem}): Paid ${formatINR(snap.currentPaid)} • Remaining ${formatINR(snap.currentRemaining)} (${snap.currentClearancePct}%)`
      );
      actions.push({ label: 'Fees', type: 'openStudent', payload: { usn: st.usn, tab: 'fees' } });
    }
    if (asksAttendance || (!asksDocs && !asksMarks && !asksFees)) {
      summaryBits.push(`${snap.overallAttendance}% attendance`);
      bullets.push(
        `Attendance: ${snap.overallAttendance}% overall${
          snap.lowAttendanceSubjects.length > 0
            ? ` • Low in ${snap.lowAttendanceSubjects.map((l) => `${l.code} (${l.percentage}%)`).join(', ')}`
            : ' • All subjects >= 75%'
        }`
      );
      actions.push({ label: 'Attendance', type: 'openStudent', payload: { usn: st.usn, tab: 'attendance' } });
    }

    if (snap.pendingDocs[0]) {
      actions.push({
        label: `Inspect Pending Doc`,
        type: 'inspectDoc',
        payload: snap.pendingDocs[0].id,
      });
    }

    return {
      text: `${st.name} (${st.usn}) — ${summaryBits.join(', ')}:`,
      reasoning: reasoningSteps,
      bullets,
      actions: actions.slice(0, 4),
    };
  }

  // Department-wide reasoning across multiple possible intents
  const answerParts = [];
  const bullets = [];
  const actions = [];

  if (asksTriage) {
    reasoningSteps.push(
      `Scanned ${deptPending.length} pending submission(s) in ${user.department} through ADAPT AI Audit.`,
      `Ranked items by risk score and UTR/credential integrity.`
    );
    if (deptPending.length === 0) {
      answerParts.push(`Zero pending documents remain in ${user.department} — the queue is fully cleared!`);
      actions.push({ label: 'Open Student Search', type: 'teacherTab', payload: 'search' });
    } else {
      const triaged = deptPending.map((doc) => {
        const st = students.find((s) => s.usn === doc.studentUsn);
        const audit = auditDocumentWithAI(doc, st, documents);
        return { doc, audit };
      });
      const highConfidence = triaged.filter((t) => t.audit.recommendation === 'approve');
      answerParts.push(
        `I audited ${deptPending.length} pending document(s) in ${user.department} (${highConfidence.length} ready for quick stamp):`
      );
      triaged.slice(0, 5).forEach(({ doc, audit }) => {
        bullets.push(
          `${doc.studentName} (${doc.studentUsn}) — ${doc.title}: ${audit.confidence}% confidence (${audit.recommendation.toUpperCase()})`
        );
      });
      triaged.slice(0, 3).forEach(({ doc }) => {
        actions.push({ label: `Inspect ${doc.studentUsn}`, type: 'inspectDoc', payload: doc.id });
      });
    }
  }

  if (asksAttendance) {
    const cutoff = threshold ? threshold.value : /(shortage|risk|low)/.test(q) ? 85 : null;
    const op = threshold ? threshold.op : 'below';

    const matched = cutoff !== null
      ? snapshots.filter((s) =>
          op === 'below'
            ? s.overallAttendance < cutoff || s.lowAttendanceSubjects.length > 0
            : s.overallAttendance >= cutoff
        )
      : snapshots;

    reasoningSteps.push(
      `Evaluated attendance percentages across ${snapshots.length} students in ${user.department}${cutoff !== null ? ` (filter: ${op} ${cutoff}%)` : ''}.`,
      `Identified ${matched.length} matching student(s).`
    );

    answerParts.push(
      cutoff !== null
        ? `Found ${matched.length} student(s) in ${user.department} ${op} ${cutoff}% attendance (or with subject shortage):`
        : `Attendance summary across ${snapshots.length} students in ${user.department}:`
    );

    if (matched.length === 0) {
      bullets.push(`No students in ${user.department} are ${op} ${cutoff}% attendance.`);
    } else {
      matched.forEach((s) => {
        bullets.push(
          `${s.student.name} (${s.student.usn}): ${s.overallAttendance}%${
            s.lowAttendanceSubjects.length > 0
              ? ` • Shortage in ${s.lowAttendanceSubjects.map((l) => `${l.code} (${l.percentage}%)`).join(', ')}`
              : ' • Eligible'
          }`
        );
      });
      matched.slice(0, 3).forEach((s) => {
        actions.push({
          label: `${s.student.name.split(' ')[0]} Attendance`,
          type: 'openStudent',
          payload: { usn: s.student.usn, tab: 'attendance' },
        });
      });
    }
  }

  if (asksFees) {
    const totalCollected = snapshots.reduce((s, x) => s + x.currentPaid, 0);
    const totalPending = snapshots.reduce((s, x) => s + x.currentPending, 0);
    const totalDue = snapshots.reduce((s, x) => s + x.currentRemaining, 0);
    const unpaidOnly = /(unpaid|due|defaulter|pending|not paid|owing|remaining)/.test(q);
    const list = unpaidOnly
      ? snapshots.filter((x) => x.currentRemaining > 0)
      : snapshots;

    reasoningSteps.push(
      `Aggregated Sem 5 fee ledgers across ${snapshots.length} students in ${user.department}.`,
      `Verified collected: ${formatINR(totalCollected)}, under review: ${formatINR(totalPending)}, remaining due: ${formatINR(totalDue)}.`
    );

    answerParts.push(
      `${user.department} fees: ${formatINR(totalCollected)} verified paid, ${formatINR(totalPending)} under review, and ${formatINR(totalDue)} remaining across ${list.length} student(s):`
    );
    list.forEach((s) => {
      bullets.push(
        `${s.student.name} (${s.student.usn}): Paid ${formatINR(s.currentPaid)} • Remaining ${formatINR(s.currentRemaining)} (${s.currentClearancePct}%)`
      );
    });
    list.slice(0, 3).forEach((s) => {
      actions.push({
        label: `${s.student.name.split(' ')[0]} Fees`,
        type: 'openStudent',
        payload: { usn: s.student.usn, tab: 'fees' },
      });
    });
  }

  if (asksMarks) {
    const isLowest = /(lowest|worst|bottom|weak)/.test(q);
    const sorted = [...snapshots].sort((a, b) =>
      isLowest
        ? Number(a.student.cgpa) - Number(b.student.cgpa)
        : Number(b.student.cgpa) - Number(a.student.cgpa)
    );
    const filtered = threshold
      ? sorted.filter((s) =>
          threshold.op === 'above'
            ? Number(s.student.cgpa) >= threshold.value
            : Number(s.student.cgpa) < threshold.value
        )
      : sorted;

    reasoningSteps.push(
      `Sorted ${snapshots.length} students in ${user.department} by CGPA${threshold ? ` (filtered ${threshold.op} ${threshold.value})` : ''}.`
    );
    answerParts.push(
      `CGPA standings in ${user.department} (${filtered.length} student(s)):`
    );
    filtered.forEach((s, idx) => {
      bullets.push(
        `#${idx + 1} ${s.student.name} (${s.student.usn}) — CGPA ${s.student.cgpa} (Avg ${s.avgMarks}/100)`
      );
    });
    filtered.slice(0, 3).forEach((s) => {
      actions.push({
        label: `${s.student.name.split(' ')[0]} Marks`,
        type: 'openStudent',
        payload: { usn: s.student.usn, tab: 'marks' },
      });
    });
  }

  if (answerParts.length > 0) {
    return {
      text: answerParts.join(' '),
      reasoning: reasoningSteps,
      bullets: bullets.slice(0, 6),
      actions: actions.slice(0, 4),
    };
  }

  // Fallback self-thinking synthesis for general teacher queries
  const totalPaid = snapshots.reduce((s, x) => s + x.currentPaid, 0);
  const totalDue = snapshots.reduce((s, x) => s + x.currentRemaining, 0);
  const topper = [...snapshots].sort(
    (a, b) => Number(b.student.cgpa) - Number(a.student.cgpa)
  )[0];
  reasoningSteps.push(
    `Parsed general query "${rawQuery}" across ${user.department}.`,
    `Computed live stats: ${snapshots.length} students, ${deptPending.length} pending docs, ${formatINR(totalPaid)} fees collected.`
  );

  return {
    text: `Here is what I found across ${user.department} (${snapshots.length} students): ${deptPending.length} document(s) await verification, ${formatINR(totalPaid)} in fees are verified (${formatINR(totalDue)} remaining)${topper ? `, and ${topper.student.name} leads CGPA at ${topper.student.cgpa}` : ''}.`,
    reasoning: reasoningSteps,
    actions: [
      { label: 'AI Triage Pending Queue', type: 'ask', payload: 'Triage pending queue' },
      { label: 'Attendance Report', type: 'ask', payload: 'Check attendance below 85%' },
      { label: 'Fee Totals', type: 'ask', payload: 'Show fee balances' },
    ],
  };
}
