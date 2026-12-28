import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import AdaptAIWidget from './components/AdaptAIWidget';
import AuthGateway from './components/AuthGateway';
import DocumentModal from './components/DocumentModal';
import Navbar from './components/Navbar';
import StudentDashboard from './components/StudentDashboard';
import TeacherDashboard from './components/TeacherDashboard';
import {
  normalizeProctorKey,
  pushDocumentToFirebase,
  pushStudentToFirebase,
  subscribeToFirebaseDocuments,
  subscribeToFirebaseStudents,
} from './utils/firebaseSync';

const SESSION_KEY = 'adapt_session_user';
const THEME_KEY = 'adapt_theme';

function getBootstrapUrl(user) {
  if (!user) return '/api/bootstrap';
  const params = new URLSearchParams();
  params.set('role', user.role || '');
  if (user.role === 'teacher' && user.proctorScoped) {
    params.set('proctor', user.assignedProctorName || user.name || '');
  } else if (user.role === 'student' && user.identifier) {
    params.set('usn', user.identifier);
  }
  return `/api/bootstrap?${params.toString()}`;
}

function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = window.localStorage.getItem(SESSION_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [students, setStudents] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [deadlines, setDeadlines] = useState([]);
  const [verifiedTodayCount, setVerifiedTodayCount] = useState(0);
  const [networkUrl, setNetworkUrl] = useState('');
  const [dbLoading, setDbLoading] = useState(true);
  const [dbError, setDbError] = useState('');

  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedFeeYear, setSelectedFeeYear] = useState(null);
  const [selectedFeeSemester, setSelectedFeeSemester] = useState(null);
  const [teacherTab, setTeacherTab] = useState('search');
  const [teacherStudentUsn, setTeacherStudentUsn] = useState(null);
  const [teacherDossierTab, setTeacherDossierTab] = useState('documents');
  const [inspectedDocId, setInspectedDocId] = useState(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [reuploadDoc, setReuploadDoc] = useState(null);
  const [toast, setToast] = useState(null);
  const knownDocIdsRef = useRef(new Set());

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B0D11' : '#0F1115');
    }
  }, [theme]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const loadDatabase = useCallback(async (targetUser = currentUser) => {
    const data = await apiRequest(getBootstrapUrl(targetUser));
    const docs = data.documents || [];
    docs.forEach((d) => knownDocIdsRef.current.add(d.id));
    setStudents(data.students || []);
    setDocuments(docs);
    setDeadlines(data.deadlines || []);
    setVerifiedTodayCount(data.verifiedTodayCount || 0);
    setDbError('');
  }, [currentUser]);

  useEffect(() => {
    let active = true;
    apiRequest(getBootstrapUrl(currentUser))
      .then((data) => {
        if (!active) return;
        const docs = data.documents || [];
        docs.forEach((d) => knownDocIdsRef.current.add(d.id));
        setStudents(data.students || []);
        setDocuments(docs);
        setDeadlines(data.deadlines || []);
        setVerifiedTodayCount(data.verifiedTodayCount || 0);
        setNetworkUrl(data.networkUrl || '');
        setDbError('');
      })
      .catch((err) => {
        if (!active) return;
        setDbError(
          err.message || 'Cannot reach ADAPT SQLite backend at port 4000.'
        );
      })
      .finally(() => {
        if (active) setDbLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser]);

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
    window.clearTimeout(window.__adaptToastTimer);
    window.__adaptToastTimer = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  // Keep teacher & student portals synced in real time via SSE + fallback polling
  useEffect(() => {
    if (!currentUser) return undefined;

    const syncNow = () => {
      apiRequest(getBootstrapUrl(currentUser))
        .then((data) => {
          const docs = data.documents || [];
          const nextStudents = data.students || [];
          docs.forEach((d) => knownDocIdsRef.current.add(d.id));
          setStudents((prev) => {
            const byUsn = new Map(nextStudents.map((s) => [s.usn, s]));
            for (const existing of prev) {
              if (!byUsn.has(existing.usn) && existing._fromFirebase) {
                byUsn.set(existing.usn, existing);
              }
            }
            return Array.from(byUsn.values());
          });
          setDocuments((prev) => {
            const byId = new Map(docs.map((d) => [d.id, d]));
            // Preserve any Firebase-synced docs not yet in local SQLite (cross-network upload)
            for (const existing of prev) {
              if (!byId.has(existing.id) && existing._fromFirebase) {
                byId.set(existing.id, existing);
              }
            }
            return Array.from(byId.values());
          });
          setDeadlines(data.deadlines || []);
          setVerifiedTodayCount(data.verifiedTodayCount || 0);
        })
        .catch(() => {
          // ignore transient background sync errors
        });
    };

    const matchesScope = (evtPayload) => {
      const docItem = evtPayload?.document;
      if (!docItem) return true;
      if (currentUser.role === 'student') {
        return docItem.studentUsn === currentUser.identifier;
      }
      if (currentUser.role === 'teacher' && currentUser.proctorScoped) {
        return (
          normalizeProctorKey(docItem.assignedProctor || evtPayload.assignedProctor) ===
          normalizeProctorKey(currentUser.assignedProctorName || currentUser.name)
        );
      }
      return !evtPayload.proctorDb;
    };

    let evtSource = null;
    if (typeof window.EventSource !== 'undefined') {
      evtSource = new window.EventSource('/api/events');
      evtSource.addEventListener('adapt-update', (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (
            (payload.type === 'document_created' || payload.type === 'document_updated') &&
            payload.document &&
            matchesScope(payload)
          ) {
            const incoming = payload.document;
            const isBrandNew = !knownDocIdsRef.current.has(incoming.id);
            knownDocIdsRef.current.add(incoming.id);
            setDocuments((prev) => {
              const filtered = prev.filter((d) => d.id !== incoming.id);
              return [incoming, ...filtered];
            });
            if (typeof payload.verifiedTodayCount === 'number') {
              setVerifiedTodayCount(payload.verifiedTodayCount);
            }
            if (isBrandNew && currentUser.role === 'teacher') {
              showToast(`Real-time upload: ${incoming.title} (${incoming.studentUsn})`);
            }
          } else if (payload.type === 'student_updated' && payload.student) {
            setStudents((prev) => {
              const exists = prev.some((s) => s.usn === payload.student.usn);
              return exists
                ? prev.map((s) => (s.usn === payload.student.usn ? payload.student : s))
                : prev;
            });
          } else if (payload.type === 'students_added' && Array.isArray(payload.students)) {
            syncNow();
          }
        } catch {
          // ignore malformed SSE event
        }
      });
    }

    const interval = window.setInterval(syncNow, 12000);
    window.addEventListener('focus', syncNow);
    return () => {
      if (evtSource) evtSource.close();
      window.clearInterval(interval);
      window.removeEventListener('focus', syncNow);
    };
  }, [currentUser, showToast]);

  // Firebase Cloud Firestore real-time subscription (cross-device / cross-network)
  useEffect(() => {
    if (!currentUser) return undefined;
    const unsubDocs = subscribeToFirebaseDocuments({
      user: currentUser,
      onDocumentsSync: (syncedDocs, addedDocs) => {
        if (!syncedDocs.length) return;
        let newlyNotified = null;
        for (const added of addedDocs) {
          if (!knownDocIdsRef.current.has(added.id)) {
            knownDocIdsRef.current.add(added.id);
            if (!newlyNotified && currentUser.role === 'teacher') {
              newlyNotified = added;
            }
          }
        }
        setDocuments((prev) => {
          const map = new Map(prev.map((d) => [d.id, d]));
          for (const remote of syncedDocs) {
            const existing = map.get(remote.id);
            map.set(remote.id, {
              ...existing,
              ...remote,
              previewDataUrl: remote.previewDataUrl || existing?.previewDataUrl || null,
              _fromFirebase: true,
            });
          }
          return Array.from(map.values());
        });
        if (newlyNotified) {
          showToast(
            `Real-time update: ${newlyNotified.title} (${newlyNotified.studentUsn})`
          );
        }
      },
    });

    const unsubStudents = subscribeToFirebaseStudents({
      user: currentUser,
      onStudentsSync: (syncedStudents) => {
        if (!syncedStudents.length) return;
        setStudents((prev) => {
          const map = new Map(prev.map((s) => [s.usn, s]));
          for (const remote of syncedStudents) {
            const existing = map.get(remote.usn);
            map.set(remote.usn, {
              ...existing,
              ...remote,
              _fromFirebase: true,
            });
          }
          return Array.from(map.values());
        });
      },
    });

    return () => {
      unsubDocs?.();
      unsubStudents?.();
    };
  }, [currentUser, showToast]);

  const handleCategoryChange = (category) => {
    setActiveCategory(category);
    setSelectedFeeYear(null);
    setSelectedFeeSemester(null);
  };

  const handleLogin = async (authPayload) => {
    const endpoint = authPayload.isNewSignup
      ? '/api/auth/signup'
      : '/api/auth/login';
    const data = await apiRequest(endpoint, {
      method: 'POST',
      body: JSON.stringify(authPayload),
    });

    if (data.student) {
      pushStudentToFirebase(data.student).catch(() => {});
    }
    await loadDatabase(data.user);

    setCurrentUser(data.user);
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(data.user));
    } catch {
      // ignore storage errors
    }

    setActiveCategory('All');
    setSelectedFeeYear(null);
    setSelectedFeeSemester(null);
    setInspectedDocId(null);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setInspectedDocId(null);
    setUploadModalOpen(false);
    setReuploadDoc(null);
    setTeacherTab('search');
    setTeacherStudentUsn(null);
    setTeacherDossierTab('documents');
  };

  const handleUploadDocument = async (payload) => {
    try {
      if (payload.replaceDocId) {
        const existingDoc = documents.find((d) => d.id === payload.replaceDocId) || null;
        const data = await apiRequest(
          `/api/documents/${encodeURIComponent(payload.replaceDocId)}/resubmit`,
          {
            method: 'PUT',
            body: JSON.stringify({ ...payload, document: existingDoc }),
          }
        );
        knownDocIdsRef.current.add(data.document.id);
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === payload.replaceDocId ? data.document : doc
          )
        );
        pushDocumentToFirebase(data.document).catch(() => {});
        showToast('Document resubmitted & synced in real time.');
        return;
      }

      const data = await apiRequest('/api/documents', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      knownDocIdsRef.current.add(data.document.id);
      setDocuments((prev) => [data.document, ...prev]);
      pushDocumentToFirebase(data.document).catch(() => {});
      showToast(
        data.document.assignedProctor
          ? `Sent in real time to Proctor ${data.document.assignedProctor}!`
          : 'Saved to SQLite & synced to Faculty Queue!'
      );
    } catch (err) {
      showToast(err.message || 'Failed to save document.', 'warning');
      throw err;
    }
  };

  const handleSaveDeadline = async (payload) => {
    try {
      const data = await apiRequest('/api/deadlines', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          department: payload.department || currentUser?.department,
          createdBy: currentUser?.identifier || '',
        }),
      });
      setDeadlines((prev) => {
        const next = prev.filter((d) => d.id !== data.deadline.id);
        return [...next, data.deadline].sort((a, b) =>
          a.dueDate.localeCompare(b.dueDate)
        );
      });
      showToast(`Deadline saved: ${data.deadline.docType}`);
    } catch (err) {
      showToast(err.message || 'Failed to save deadline.', 'warning');
      throw err;
    }
  };

  const handleDeleteDeadline = async (deadlineId) => {
    try {
      await apiRequest(`/api/deadlines/${encodeURIComponent(deadlineId)}`, {
        method: 'DELETE',
      });
      setDeadlines((prev) => prev.filter((d) => d.id !== deadlineId));
      showToast('Deadline removed.');
    } catch (err) {
      showToast(err.message || 'Failed to delete deadline.', 'warning');
    }
  };

  const handleApproveDocument = async (docId) => {
    if (!currentUser) return;
    try {
      const targetDoc = documents.find((d) => d.id === docId) || null;
      const data = await apiRequest(
        `/api/documents/${encodeURIComponent(docId)}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            verifiedBy: `${currentUser.name} (${currentUser.identifier})`,
            document: targetDoc,
          }),
        }
      );
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === docId ? data.document : doc))
      );
      pushDocumentToFirebase(data.document).catch(() => {});
      if (typeof data.verifiedTodayCount === 'number') {
        setVerifiedTodayCount(data.verifiedTodayCount);
      }
      showToast(`Stamped & saved (${data.document.stampHash})`);
    } catch (err) {
      showToast(err.message || 'Approval failed.', 'warning');
    }
  };

  const handleRejectDocument = async (docId, feedback) => {
    if (!currentUser) return;
    try {
      const targetDoc = documents.find((d) => d.id === docId) || null;
      const data = await apiRequest(
        `/api/documents/${encodeURIComponent(docId)}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({
            verifiedBy: `${currentUser.name} (${currentUser.identifier})`,
            feedback,
            document: targetDoc,
          }),
        }
      );
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === docId ? data.document : doc))
      );
      pushDocumentToFirebase(data.document).catch(() => {});
      showToast('Document flagged & saved.');
    } catch (err) {
      showToast(err.message || 'Rejection failed.', 'warning');
    }
  };

  const inspectedDocument = useMemo(
    () => documents.find((d) => d.id === inspectedDocId) || null,
    [documents, inspectedDocId]
  );

  const inspectedStudent = useMemo(() => {
    if (!inspectedDocument) return null;
    return (
      students.find((s) => s.usn === inspectedDocument.studentUsn) || null
    );
  }, [inspectedDocument, students]);

  const currentStudentProfile = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return null;
    return students.find((s) => s.usn === currentUser.identifier) || null;
  }, [currentUser, students]);

  const departmentStudents = useMemo(() => {
    if (!currentUser || currentUser.role !== 'teacher') return students;
    return students.filter((s) => s.department === currentUser.department);
  }, [currentUser, students]);

  const departmentDocuments = useMemo(() => {
    if (!currentUser || currentUser.role !== 'teacher') return documents;
    const deptUsns = new Set(departmentStudents.map((s) => s.usn));
    return documents.filter((d) => deptUsns.has(d.studentUsn));
  }, [currentUser, documents, departmentStudents]);

  const departmentDeadlines = useMemo(() => {
    if (!currentUser?.department) return deadlines;
    return deadlines.filter((dl) => dl.department === currentUser.department);
  }, [deadlines, currentUser]);

  const pendingQueueCount = useMemo(
    () => departmentDocuments.filter((d) => d.status === 'pending').length,
    [departmentDocuments]
  );

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return networkUrl || '';
    const isLocalHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    return isLocalHost && networkUrl ? networkUrl : window.location.origin;
  }, [networkUrl]);

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await window.navigator.clipboard.writeText(shareUrl);
      showToast(`Share link copied: ${shareUrl}`);
    } catch {
      showToast(`Share link: ${shareUrl}`);
    }
  };

  if (dbLoading) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D11] flex items-center justify-center p-6">
        <div className="rounded-3xl bg-white dark:bg-[#141821] border border-gray-200/80 px-8 py-6 shadow-sm flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-[#00D084] animate-ping" />
          <span className="font-display font-bold text-sm text-[#0F1115]">
            Connecting to ADAPT SQLite Database...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D11] text-[#0F1115] transition-colors duration-200">
      {dbError && (
        <div className="bg-rose-600 text-white text-xs font-semibold px-4 py-2 text-center">
          {dbError} — Check that the ADAPT API server is reachable.
        </div>
      )}

      {!currentUser ? (
        <AuthGateway
          onLogin={handleLogin}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      ) : (
        <>
          <Navbar
            user={currentUser}
            activeCategory={activeCategory}
            onCategoryChange={handleCategoryChange}
            onLogout={handleLogout}
            pendingCount={pendingQueueCount}
            shareUrl={shareUrl}
            onCopyShareLink={handleCopyShareLink}
            theme={theme}
            onToggleTheme={toggleTheme}
          />

          {currentUser.role === 'student' ? (
            <StudentDashboard
              user={currentUser}
              studentProfile={currentStudentProfile}
              documents={documents}
              deadlines={departmentDeadlines}
              activeCategory={activeCategory}
              selectedFeeYear={selectedFeeYear}
              onSelectFeeYear={setSelectedFeeYear}
              selectedFeeSemester={selectedFeeSemester}
              onSelectFeeSemester={setSelectedFeeSemester}
              onSelectDocument={(doc) => setInspectedDocId(doc.id)}
              onUploadDocument={handleUploadDocument}
              uploadModalOpen={uploadModalOpen}
              onOpenUploadModal={(docToReplace) => {
                setReuploadDoc(docToReplace || null);
                setUploadModalOpen(true);
              }}
              onCloseUploadModal={() => {
                setUploadModalOpen(false);
                setReuploadDoc(null);
              }}
              reuploadDoc={reuploadDoc}
            />
          ) : (
            <TeacherDashboard
              user={currentUser}
              students={students}
              documents={documents}
              deadlines={deadlines}
              onSaveDeadline={handleSaveDeadline}
              onDeleteDeadline={handleDeleteDeadline}
              verifiedTodayCount={verifiedTodayCount}
              onInspectDocument={(doc) => setInspectedDocId(doc.id)}
              activeTab={teacherTab}
              onTabChange={setTeacherTab}
              selectedStudentUsn={teacherStudentUsn}
              onSelectStudentUsn={setTeacherStudentUsn}
              dossierTab={teacherDossierTab}
              onDossierTabChange={setTeacherDossierTab}
              onAddStudents={async (
                list,
                password,
                departmentOverride,
                proctorNameOverride
              ) => {
                const effectiveProctor =
                  proctorNameOverride ||
                  (currentUser.proctorScoped
                    ? currentUser.assignedProctorName || currentUser.name
                    : '');
                const data = await apiRequest('/api/students/bulk', {
                  method: 'POST',
                  body: JSON.stringify({
                    students: list,
                    password,
                    department: departmentOverride || currentUser.department,
                    proctorName: effectiveProctor,
                    proctorDb: Boolean(
                      currentUser.proctorDb || effectiveProctor
                    ),
                  }),
                });
                setStudents((prev) => [...data.added, ...prev]);
                (data.added || []).forEach((s) => pushStudentToFirebase(s).catch(() => {}));
                return data;
              }}
              onSaveAttendance={async (usn, attendance) => {
                const data = await apiRequest(
                  `/api/students/${encodeURIComponent(usn)}/attendance`,
                  {
                    method: 'PUT',
                    body: JSON.stringify({ attendance }),
                  }
                );
                setStudents((prev) =>
                  prev.map((s) => (s.usn === usn ? data.student : s))
                );
                if (data.student) pushStudentToFirebase(data.student).catch(() => {});
              }}
              onSaveMarks={async (usn, marks) => {
                const data = await apiRequest(
                  `/api/students/${encodeURIComponent(usn)}/marks`,
                  {
                    method: 'PUT',
                    body: JSON.stringify({ marks }),
                  }
                );
                setStudents((prev) =>
                  prev.map((s) => (s.usn === usn ? data.student : s))
                );
                if (data.student) pushStudentToFirebase(data.student).catch(() => {});
              }}
            />
          )}

          {/* Split-View Document & Digital Stamp Modal */}
          <DocumentModal
            document={inspectedDocument}
            student={inspectedStudent}
            allDocuments={documents}
            userRole={currentUser.role}
            onClose={() => setInspectedDocId(null)}
            onApprove={handleApproveDocument}
            onReject={handleRejectDocument}
            onReupload={(doc) => {
              setReuploadDoc(doc);
              setUploadModalOpen(true);
            }}
          />

          {/* ADAPT AI Floating Copilot */}
          <AdaptAIWidget
            key={`${currentUser.role}-${currentUser.identifier}-${currentUser.department}`}
            user={currentUser}
            students={students}
            documents={documents}
            currentStudentProfile={currentStudentProfile}
            onAction={(action) => {
              if (action.type === 'navigate') {
                handleCategoryChange(action.payload);
              } else if (action.type === 'openUpload') {
                setReuploadDoc(action.payload || null);
                setUploadModalOpen(true);
              } else if (action.type === 'inspectDoc') {
                setInspectedDocId(action.payload);
              } else if (action.type === 'teacherTab') {
                setTeacherTab(action.payload);
              } else if (action.type === 'teacherLogins') {
                setTeacherTab('search');
                setTeacherStudentUsn(null);
              } else if (action.type === 'openStudent') {
                setTeacherStudentUsn(action.payload.usn);
                setTeacherDossierTab(action.payload.tab || 'documents');
              } else if (action.type === 'copyShare') {
                handleCopyShareLink();
              } else if (action.type === 'toggleTheme') {
                toggleTheme();
              }
            }}
          />
        </>
      )}

      {/* Subtle Floating Notification Toast */}
      {toast && (
        <div className="fixed top-20 right-5 z-[60] animate-modal">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-[#0F1115] text-white border border-white/15 px-4 py-3 shadow-xl text-xs font-semibold">
            {toast.tone === 'warning' ? (
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#00D084] shrink-0" />
            )}
            <span>{toast.message}</span>
            <Sparkles className="w-3.5 h-3.5 text-[#6366F1]" />
          </div>
        </div>
      )}
    </div>
  );
}
