# ADAPT — Academic Document & Accounts Portal for Teachers

**ADAPT** (*Academic Document & Accounts Portal for Teachers*) is a full-stack web application for university departments to collect, OCR-verify, audit, digitally stamp, and manage student fee challans, certificates, marksheets, attendance, and internal assessment (IA) records.

---

## Key Features

### Dual-Portal Workflow & Role Isolation
- **Student Portal (`StudentDashboard.jsx`):**
  - Semester fee clearance progress tracker (`Fee Bills`), credential vault (`Certificates`, `Marksheets`, `My Documents`, `Other`), subject-wise attendance view, and IA marks entry/tracking.
  - Upload modal with drag-and-drop PDF/image support (up to 8 MB), Vision OCR auto-fill, duplicate receipt/UTR pre-check, deadline compliance reminders, and direct **Assigned Proctor** routing badge.
- **Teacher Portal (`TeacherDashboard.jsx`):**
  - **Student Search & Login Registry:** Search students across all 10 supported engineering departments or view student login counts, last login timestamps, and registration source inside the 4-tab slide-over dossier (**Documents**, **Marks**, **Fees**, **Attendance**).
  - **Verification Queue & Digital Stamp (`DocumentModal.jsx`):** Split-view inspector with uploaded image preview, blob-tab opener for uploaded PDFs/images, OCR match confidence, rejection notes, and cryptographic stamp hash (`ADAPT-V2-...`).
  - **Deadlines & Escalations:** Configure department submission deadlines (`Exam Fee Receipt`, `Internship Certificate`, etc.) with `On Time`, `Due Soon`, and `Overdue` badges plus a Defaulters filter.
  - **Academic Modules:** CIE/SEE marks editor (`UploadMarks.jsx`), IA1–IA3 marks (`IAMarks.jsx`), subject-wise attendance manager (`Attendance.jsx`), and CSV/XLSX bulk student importer (`AddStudents.jsx`).

### Separate Proctor Database & Assignment
- **`server/adapt.db` (`server/db.js`):** General department ledger, deadlines, and standard student/faculty accounts.
- **`server/proctor.db` (`server/proctorDb.js`):** Isolated SQLite database for assigned proctor **Sonali Mishra** (`FAC-CS-201`) and her 60 assigned CSE students (`1ZZ24CS001`–`1ZZ24CS060`, Sections A & B, Sem 5).
- Teachers can log in using either their **Teacher Name** (e.g., `Sonali Mishra`) or **Staff ID** (`FAC-CS-201`). Proctor-scoped logins return only their assigned students and routed documents.

### Real-Time Cross-Device Sync
- **LAN / Host Live Stream (`/api/events`):** Built-in Server-Sent Events (SSE) pushes student uploads, resubmissions, approvals, rejections, and roster updates to connected browsers in real time.
- **Firebase Cloud Firestore (`src/utils/firebaseSync.js`):** Optional cloud real-time subscription (`onSnapshot`) across separate networks when configured via `.env` (`VITE_FIREBASE_*` keys shown in `.env.example`).

### Security, Duplicate Detection, AI & Theme
- **Password Policy:** Sign-up enforces at least 8 characters with 1 uppercase letter, 1 number, and 1 symbol (CGPA is optional). Passwords are hashed using `crypto.scryptSync`.
- **Duplicate Receipt / UTR Detection:** Stores SHA-256 hashes of uploaded files alongside normalized transaction references to block cross-USN reuse (`HTTP 409`).
- **ADAPT AI Copilot (`AdaptAIWidget.jsx`, `adaptAI.js`):** Uses local Ollama (`/api/ai/ollama`) plus built-in project knowledge for quick links, pending audits, and student queries, with persistent per-user chat history and dark/light theme support (`ThemeToggle.jsx`).

---

## Tech Stack

- **Frontend:** React 19, Vite 7, Tailwind CSS v4, Lucide Icons, `read-excel-file`, Firebase JS SDK (`firebase/firestore`)
- **Backend:** Node.js (`>= 22.13.0`) native `http` + `node:sqlite` (`DatabaseSync` in WAL mode)
- **OCR (macOS optional):** Native Swift Vision binary (`server/vision_ocr` / `server/vision_ocr.swift`) with filename/metadata fallback

---

## Project Structure

```text
adapt-portal/
├── index.html                  # App entry & initial theme bootstrap
├── package.json                # Scripts & dependencies (Node >= 22.13.0)
├── render.yaml / Dockerfile    # Deployment config with persistent SQLite disk
├── .env.example                # Optional VITE_FIREBASE_* environment variables
├── public/                     # PWA manifest, service worker & icons
├── server/
│   ├── server.js               # Unified static + REST + SSE HTTP server (port 4000)
│   ├── db.js                   # Main SQLite database (adapt.db)
│   ├── proctorDb.js            # Separate Proctor SQLite DB (proctor.db)
│   ├── academics.js            # Bulk import, IA marks & attendance routes
│   └── vision_ocr(.swift)      # Optional macOS Vision OCR helper
└── src/
    ├── App.jsx                 # Auth state, scoped bootstrap, SSE & Firebase sync
    ├── data/mockRecords.js     # Departments, fee schedules & seeded ledger data
    ├── utils/
    │   ├── adaptAI.js          # OCR parsing, verification rules & AI helpers
    │   └── firebaseSync.js     # Firestore real-time document sync
    └── components/             # Dashboards, AuthGateway, Navbar, Modals & Academic UI
```

---

## Getting Started

### Prerequisites
- **Node.js `>= 22.13.0`** (uses built-in `node:sqlite`)
- *(Optional)* **Ollama** running locally on port `11434` (`ollama serve`) for local LLM answers

### Install & Run
```bash
npm install
npm start
```
For development with Vite HMR:
```bash
npm run dev
```
The server listens on `0.0.0.0:4000` and prints both URLs in your terminal:
- **Local:** `http://localhost:4000`
- **Network (LAN devices):** `http://<your-ip>:4000`

### Other Commands
```bash
npm run build   # Build production bundle into dist/
npm run lint    # Run ESLint across the codebase
```

---

## Seeded Login Accounts (Demo Password: `demo1234`)

| Role | Name | Identifier / Username | Scope |
| :--- | :--- | :--- | :--- |
| **Proctor Teacher** | Sonali Mishra | `Sonali Mishra` or `FAC-CS-201` | Separate `proctor.db` (`1ZZ24CS001`–`1ZZ24CS060` only) |
| **Assigned Students** | Rahul Reddy, etc. | `1ZZ24CS001` – `1ZZ24CS060` | Routed to Sonali Mishra (`proctor.db`) |
| **Department Faculty** | Dr. Kavita Menon | `FAC-CS-104` | Main `adapt.db` (`All Departments` / dept filter) |
| **Sample Student** | Aarav Kulkarni | `1RV22CS042` | Main `adapt.db` (`Computer Science & Engg.`) |

---

## Deployment Notes

- **Persistent Node Hosting (Recommended):** Use the included `render.yaml` or `Dockerfile` with a persistent disk mounted for `ADAPT_DB_PATH` (`/var/data/adapt.db`) and `ADAPT_PROCTOR_DB_PATH` (`/var/data/proctor.db`).
- **Vercel Frontend + Hosted Backend:** Because Vercel serverless functions have no persistent filesystem for SQLite files, deploy the Node backend on Render/Railway and configure `vercel.json` to rewrite `/api/(.*)` to your backend URL, setting `VITE_FIREBASE_*` in Vercel Project Environment Variables if using Cloud Firestore.
