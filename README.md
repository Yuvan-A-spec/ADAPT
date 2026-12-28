ADAPT (Academic Document & Accounts Portal for Teachers) is a full-stack web application for university departments to collect, OCR-verify, audit, digitally stamp, and manage student fee challans, certificates, marksheets, attendance, and internal assessment (IA) records.

Key Features
Dual-Portal Workflow:
Student Portal (StudentDashboard.jsx): Semester fee clearance tracker (Fee Bills), document vault (Certificates, Marksheets, My Documents, Other), subject-wise attendance view, IA1–IA3 marks panel, and drag-and-drop PDF/image upload (up to 8 MB) with Vision OCR auto-fill, duplicate SHA-256/UTR pre-check, deadline reminders, and direct Assigned Proctor routing.
Teacher Portal (TeacherDashboard.jsx): Student Search & Login Registry across all 10 engineering departments, 4-tab student slide-over dossier (Documents, Marks, Fees, Attendance), Verification Queue with cryptographic stamp seals (DocumentModal.jsx), Submission Deadlines & Defaulters filter, CIE/SEE marks upload (UploadMarks.jsx), IA marks (IAMarks.jsx), subject-wise attendance editor (Attendance.jsx), and CSV/XLSX bulk student import (AddStudents.jsx).
Separate Proctor Database:
server/adapt.db (server/db.js) stores the general department ledger, deadlines, and standard accounts.
server/proctor.db (server/proctorDb.js) stores assigned proctor Sonali Mishra (FAC-CS-201) and her 60 assigned students (1ZZ24CS001–1ZZ24CS060). Logging in by teacher name (Sonali Mishra) or Staff ID (FAC-CS-201) shows only her assigned students and routed documents.
Real-Time Sync & AI Copilot:
Built-in Server-Sent Events (/api/events) + optional Firebase Cloud Firestore (src/utils/firebaseSync.js, configured via VITE_FIREBASE_* in .env.example) sync uploads between student and teacher devices in real time.
ADAPT AI (AdaptAIWidget.jsx, adaptAI.js): Local Ollama proxy (/api/ai/ollama), document Vision OCR (/api/ai/ocr), persistent per-user chat history, and Dark/Light theme switching (ThemeToggle.jsx).
Security: Sign-up password strength validation (8+ characters, 1 uppercase, 1 number, 1 symbol; optional CGPA), crypto.scryptSync password hashing, and cross-USN duplicate receipt/UTR blocking (HTTP 409).
Tech Stack
Frontend: React 19, Vite 7, Tailwind CSS v4, Lucide Icons, read-excel-file, Firebase JS SDK (firebase/firestore)
Backend: Node.js (>= 22.13.0), node:sqlite (DatabaseSync in WAL mode), optional macOS Swift Vision OCR (server/vision_ocr.swift)
