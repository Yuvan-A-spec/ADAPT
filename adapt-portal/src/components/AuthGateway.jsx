import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Eye,
  EyeOff,
  FileCheck2,
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  DEMO_ACCOUNTS,
  DEPARTMENTS,
  INITIAL_STUDENTS,
  SEMESTERS,
} from '../data/mockRecords';
import ThemeToggle from './ThemeToggle';

export default function AuthGateway({
  onLogin,
  theme = 'light',
  onToggleTheme,
}) {
  const [role, setRole] = useState('student'); // 'student' | 'teacher'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [semester, setSemester] = useState('Sem 5');
  const [cgpa, setCgpa] = useState('');
  const [section, setSection] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [proctorName, setProctorName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [address, setAddress] = useState('');
  const [designation, setDesignation] = useState('');
  const [cabin, setCabin] = useState('');
  const [qualification, setQualification] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pwSubmitAttempted, setPwSubmitAttempted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Start page banner -> click anywhere to swipe bottom-to-up & reveal login
  const [isSwipingUp, setIsSwipingUp] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const triggerSwipeUp = () => {
    if (isSwipingUp) return;
    setIsSwipingUp(true);
    window.setTimeout(() => {
      setBannerDismissed(true);
    }, 620);
  };

  const restoreBanner = () => {
    setBannerDismissed(false);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setIsSwipingUp(false);
      });
    });
  };

  const isTeacher = role === 'teacher';
  const isSignup = authMode === 'signup';

  const passwordRules = [
    { key: 'length', label: '8+ characters', met: password.length >= 8 },
    { key: 'upper', label: '1 uppercase letter', met: /[A-Z]/.test(password) },
    { key: 'number', label: '1 number', met: /[0-9]/.test(password) },
    { key: 'symbol', label: '1 symbol', met: /[^A-Za-z0-9]/.test(password) },
  ];
  const unmetPasswordRules = passwordRules.filter((rule) => !rule.met);
  const isPasswordStrong = unmetPasswordRules.length === 0;
  const showPasswordRedError =
    isSignup && !isPasswordStrong && (pwSubmitAttempted || password.length > 0);

  const handleRoleSwitch = (nextRole) => {
    setRole(nextRole);
    setErrorMsg('');
    setPwSubmitAttempted(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const rawId = isTeacher && !isSignup ? identifier.trim() : identifier.trim().toUpperCase();
    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (!rawId) {
      setErrorMsg(
        isTeacher
          ? 'Please enter your Staff / Faculty ID or Teacher Name.'
          : 'Please enter your University Seat Number (USN).'
      );
      return;
    }

    if (isSignup && !trimmedName) {
      setErrorMsg('Please enter your full name to register.');
      return;
    }

    if (isSignup && (!trimmedEmail || !trimmedEmail.includes('@'))) {
      setErrorMsg('Please enter a valid campus email address.');
      return;
    }

    if (isSignup) {
      if (!isPasswordStrong) {
        setPwSubmitAttempted(true);
        setErrorMsg(
          `Password invalid — needs ${unmetPasswordRules.map((r) => r.label).join(', ')}.`
        );
        return;
      }
    } else if (!password || password.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await onLogin({
        role,
        name:
          trimmedName ||
          (isTeacher ? 'Prof. Faculty Member' : 'Engineering Student'),
        identifier: rawId,
        email: trimmedEmail,
        password,
        department,
        isNewSignup: isSignup,
        ...(isSignup
          ? isTeacher
            ? {
                phone: phone.trim(),
                designation: designation.trim(),
                cabin: cabin.trim(),
                qualification: qualification.trim(),
              }
            : {
                phone: phone.trim(),
                semester,
                cgpa: cgpa.trim(),
                section: section.trim(),
                batchYear: batchYear.trim(),
                proctorName: proctorName.trim(),
                guardianPhone: guardianPhone.trim(),
                address: address.trim(),
              }
          : {}),
      });
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoRole) => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (demoRole === 'student') {
        const deptStudent =
          INITIAL_STUDENTS.find((s) => s.department === department) ||
          INITIAL_STUDENTS[0];
        await onLogin({
          role: 'student',
          name: deptStudent.name,
          identifier: deptStudent.usn,
          email: deptStudent.email,
          department: deptStudent.department,
          semester: deptStudent.semester,
          avatarInitials: deptStudent.avatarInitials,
          isDemo: true,
        });
        return;
      }

      await onLogin({
        ...DEMO_ACCOUNTS.teacher,
        department,
        isDemo: true,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Unable to connect to ADAPT database server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#F5F6F8] dark:bg-[#0B0D11] p-3 sm:p-6 lg:p-8 flex items-center justify-center overflow-x-hidden transition-colors duration-200">
      {/* Start Page Banner Curtain — Click anywhere to swipe from bottom to up */}
      {!bannerDismissed && (
        <div
          role="button"
          tabIndex={0}
          onClick={triggerSwipeUp}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerSwipeUp();
            }
          }}
          className={`fixed inset-0 z-30 min-h-[100dvh] bg-[#0F1115] dark:bg-[#0B0D11] text-white p-5 sm:p-12 lg:p-16 flex flex-col justify-between overflow-y-auto cursor-pointer select-none transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isSwipingUp
              ? '-translate-y-full opacity-0 pointer-events-none'
              : 'translate-y-0 opacity-100'
          }`}
        >
          {/* Ambient Mint & Violet radial glows */}
          <div className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-[#00D084]/22 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#6366F1]/25 blur-3xl" />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
          />

          <div className="relative z-10 w-full max-w-5xl mx-auto flex-1 flex flex-col justify-between py-2">
            {/* Top Brand Row */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                  ADAPT<span className="text-[#00D084]">.</span>
                </span>
                <p className="mt-1 text-[11px] sm:text-xs text-gray-400 font-medium tracking-wide">
                  Academic Document and Accounts Portal for Teachers.
                </p>
              </div>
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3.5 py-1.5 text-[11px] font-semibold text-gray-200 shrink-0">
                <BadgeCheck className="w-3.5 h-3.5 text-[#00D084]" />
                VTU &amp; Autonomous Standard
              </span>
            </div>

            {/* Center Hero + 3 Workflow Cards */}
            <div className="my-auto py-8">
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.05] tracking-tight text-white max-w-3xl">
                Zero paperwork.{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#00D084] via-[#34D399] to-[#818CF8]">
                  Instant academic clearance.
                </span>
              </h1>
              <p className="mt-4 text-sm sm:text-base text-gray-300 leading-relaxed max-w-xl">
                One unified vault for VTU fee challans, UPI/UTR receipts,
                internship credentials, and faculty-stamped semester clearance.
              </p>

              <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10 p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00D084]/15 text-[#00D084] border border-[#00D084]/25 mb-3">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-white">01. Student Upload</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Drop SBI Collect challans, marksheets &amp; certificates in seconds.
                  </p>
                </div>

                <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10 p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 border border-amber-400/25 mb-3">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-white">02. Faculty Verification</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Proctors audit UTR references &amp; credentials side-by-side.
                  </p>
                </div>

                <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10 p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6366F1]/25 text-indigo-300 border border-[#6366F1]/40 mb-3">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-white">03. Digital Stamp</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Cryptographic faculty seal unlocks hall-ticket &amp; fee clearance.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Login / Sign Up Card Revealed Underneath (No Banner) */}
      <div
        className={`w-full max-w-xl bg-white rounded-[2rem] border border-gray-200/80 shadow-[0_24px_60px_-15px_rgba(15,17,21,0.08)] overflow-hidden transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isSwipingUp || bannerDismissed
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-8 scale-95 pointer-events-none'
        }`}
      >
        <div className="p-7 sm:p-10 flex flex-col justify-center bg-white">
          <div className="w-full max-w-md mx-auto">
            <div className="flex items-center justify-between gap-3 mb-6">
              <span className="font-display text-2xl font-extrabold tracking-tight text-[#0F1115]">
                ADAPT<span className="text-[#00D084]">.</span>
              </span>
              <div className="flex items-center gap-2">
                <ThemeToggle theme={theme} onToggle={onToggleTheme} compact />
                <button
                  type="button"
                  onClick={restoreBanner}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] hover:bg-[#0F1115] hover:text-white border border-gray-200/80 px-3.5 py-1.5 text-[11px] font-bold text-gray-600 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Banner
                </button>
              </div>
            </div>

            {/* Role Switcher Pill */}
            <div className="flex items-center justify-between mb-6">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Select Portal
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6366F1]">
                <Sparkles className="w-3.5 h-3.5" />
                Unified SSO
              </span>
            </div>

            <div className="grid grid-cols-2 p-1.5 rounded-full bg-[#F5F6F8] border border-gray-200/80 mb-6">
              <button
                type="button"
                onClick={() => handleRoleSwitch('student')}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-sm font-semibold transition-all cursor-pointer ${
                  !isTeacher
                    ? 'bg-[#0F1115] text-white shadow-sm'
                    : 'text-gray-600 hover:text-[#0F1115]'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                Student
              </button>
              <button
                type="button"
                onClick={() => handleRoleSwitch('teacher')}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-sm font-semibold transition-all cursor-pointer ${
                  isTeacher
                    ? 'bg-[#0F1115] text-white shadow-sm'
                    : 'text-gray-600 hover:text-[#0F1115]'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                Teacher
              </button>
            </div>

            {/* Auth Mode Tabs (Log In / Sign Up) */}
            <div className="flex items-center gap-6 border-b border-gray-200 mb-6">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg('');
                }}
                className={`pb-3 text-sm font-bold transition-all relative cursor-pointer ${
                  !isSignup
                    ? 'text-[#0F1115]'
                    : 'text-gray-400 hover:text-gray-700'
                }`}
              >
                Log In
                {!isSignup && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#00D084]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setErrorMsg('');
                }}
                className={`pb-3 text-sm font-bold transition-all relative cursor-pointer ${
                  isSignup
                    ? 'text-[#0F1115]'
                    : 'text-gray-400 hover:text-gray-700'
                }`}
              >
                Sign Up
                {isSignup && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#00D084]" />
                )}
              </button>
            </div>

            {/* Heading */}
            <div className="mb-6">
              <h2 className="font-display text-2xl font-extrabold text-[#0F1115]">
                {isSignup
                  ? isTeacher
                    ? 'Register Faculty Account'
                    : 'Create Student Vault'
                  : isTeacher
                  ? 'Faculty Clearance Desk'
                  : 'Welcome back, Scholar'}
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {isTeacher
                  ? 'Audit fee challans, inspect certificates & issue digital stamps.'
                  : 'Track semester fee clearance and upload verified credentials.'}
              </p>
            </div>

            {/* Error Alert */}
            {errorMsg && (
              <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Auth Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Department Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    Department
                  </label>
                  <span className="text-[11px] font-medium text-[#059669]">
                    Dept-Scoped Portal
                  </span>
                </div>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 px-4 py-3 text-base sm:text-sm font-medium text-[#0F1115] focus:bg-white focus:border-[#0F1115] focus:outline-none transition-all cursor-pointer"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              {/* 1. Full Name (Sign Up only) */}
              {isSignup && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={
                        isTeacher ? 'e.g. Dr. Kavita Menon' : 'e.g. Aarav Kulkarni'
                      }
                      className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 pl-10 pr-4 py-3 text-base sm:text-sm text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:border-[#0F1115] focus:outline-none transition-all"
                    />
                  </div>
                </div>
              )}

              {/* 2. USN <-> Staff / Faculty ID or Teacher Name */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    {isTeacher
                      ? isSignup
                        ? 'Staff / Faculty ID'
                        : 'Teacher Name or Staff ID'
                      : 'University Seat Number (USN)'}
                  </label>
                  <span className="text-[11px] font-mono text-gray-400">
                    {isTeacher ? 'Sonali Mishra / FAC-CS-###' : '1RV22CS###'}
                  </span>
                </div>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) =>
                      setIdentifier(
                        isTeacher && !isSignup
                          ? e.target.value
                          : e.target.value.toUpperCase()
                      )
                    }
                    placeholder={
                      isTeacher
                        ? isSignup
                          ? 'FAC-CS-104'
                          : 'e.g. Sonali Mishra or FAC-CS-104'
                        : '1RV22CS042'
                    }
                    className={`w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 pl-10 pr-4 py-3 text-base sm:text-sm text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:border-[#0F1115] focus:outline-none transition-all ${
                      isTeacher && !isSignup ? '' : 'font-mono uppercase'
                    }`}
                  />
                </div>
              </div>

              {/* 3. Campus Email */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Campus Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      isTeacher
                        ? 'kavita.menon@rvce.edu.in'
                        : 'aarav.cs22@rvce.edu.in'
                    }
                    className="w-full rounded-2xl border border-gray-200 bg-[#F5F6F8]/60 pl-10 pr-4 py-3 text-base sm:text-sm text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:border-[#0F1115] focus:outline-none transition-all"
                  />
                </div>
              </div>

              {/* Extended Profile Fields stored on Sign Up */}
              {isSignup && (
                <div className="space-y-3 rounded-2xl bg-[#F5F6F8]/70 border border-gray-200/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {isTeacher ? 'Faculty Profile Details' : 'Student Academic & Contact Details'}
                  </p>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98450 23194"
                      className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                    />
                  </div>

                  {!isTeacher ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Semester
                          </label>
                          <select
                            value={semester}
                            onChange={(e) => setSemester(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
                          >
                            {SEMESTERS.map((sem) => (
                              <option key={sem} value={sem}>
                                {sem}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Current CGPA <span className="text-gray-400 font-normal">(Optional)</span>
                          </label>
                          <input
                            type="text"
                            value={cgpa}
                            onChange={(e) => setCgpa(e.target.value)}
                            placeholder="Optional (e.g. 9.18)"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs font-mono text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Section
                          </label>
                          <input
                            type="text"
                            value={section}
                            onChange={(e) => setSection(e.target.value.toUpperCase())}
                            placeholder="e.g. A"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Batch Year
                          </label>
                          <input
                            type="text"
                            value={batchYear}
                            onChange={(e) => setBatchYear(e.target.value)}
                            placeholder="e.g. 2022–2026"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Proctor / Mentor
                          </label>
                          <input
                            type="text"
                            value={proctorName}
                            onChange={(e) => setProctorName(e.target.value)}
                            placeholder="e.g. Dr. Kavita Menon"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Parent / Guardian Phone
                          </label>
                          <input
                            type="tel"
                            value={guardianPhone}
                            onChange={(e) => setGuardianPhone(e.target.value)}
                            placeholder="+91 98450 00000"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                          Address / Hostel Block
                        </label>
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="e.g. Block-B Room 214 / Bengaluru"
                          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Designation
                          </label>
                          <input
                            type="text"
                            value={designation}
                            onChange={(e) => setDesignation(e.target.value)}
                            placeholder="Associate Professor"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Office / Cabin
                          </label>
                          <input
                            type="text"
                            value={cabin}
                            onChange={(e) => setCabin(e.target.value)}
                            placeholder="CSE Block 304"
                            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                          Qualification / Specialization
                        </label>
                        <input
                          type="text"
                          value={qualification}
                          onChange={(e) => setQualification(e.target.value)}
                          placeholder="e.g. Ph.D. Computer Science"
                          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-[#0F1115] placeholder:text-gray-400 focus:border-[#0F1115] focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* 4. Password with show/hide */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    Password
                  </label>
                  {!isSignup && (
                    <span className="text-[11px] font-mono text-gray-400">
                      Demo pass: demo1234
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                      showPasswordRedError ? 'text-rose-500' : 'text-gray-400'
                    }`}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (pwSubmitAttempted) setPwSubmitAttempted(false);
                    }}
                    placeholder="••••••••"
                    className={`w-full rounded-2xl border pl-10 pr-11 py-3 text-sm text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:outline-none transition-all ${
                      showPasswordRedError
                        ? 'border-rose-500 bg-rose-50/70 focus:border-rose-500'
                        : 'border-gray-200 bg-[#F5F6F8]/60 focus:border-[#0F1115]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0F1115] transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {showPasswordRedError && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {unmetPasswordRules.map((rule) => (
                      <span
                        key={rule.key}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-600"
                      >
                        <XCircle className="w-3 h-3 text-rose-500 shrink-0" />
                        Missing {rule.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1115] hover:bg-[#1E222B] disabled:opacity-60 text-white font-semibold text-sm py-3.5 px-6 transition-all shadow-sm hover:shadow-md cursor-pointer"
              >
                <span>
                  {submitting
                    ? 'Connecting to ADAPT SQLite...'
                    : isSignup
                    ? `Create ${isTeacher ? 'Faculty' : 'Student'} Account`
                    : `Enter ${isTeacher ? 'Faculty' : 'Student'} Portal`}
                </span>
                <ArrowRight className="w-4 h-4 text-[#00D084]" />
              </button>
            </form>

            {/* One-Click Demo Access */}
            <div className="mt-7 pt-6 border-t border-gray-200/80">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  One-Click Demo Access
                </span>
                <span className="text-[11px] font-medium text-emerald-600">
                  Instant Live Session
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDemoLogin('student')}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#00D084]/12 hover:bg-[#00D084]/20 border border-[#00D084]/35 text-[#0F1115] font-semibold text-xs py-2.5 px-4 transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-[#10B981]" />
                  Instant Demo: Student
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoLogin('teacher')}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#6366F1]/10 hover:bg-[#6366F1]/18 border border-[#6366F1]/30 text-[#0F1115] font-semibold text-xs py-2.5 px-4 transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#6366F1]" />
                  Instant Demo: Teacher
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
