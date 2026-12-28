import React, { useState } from 'react';

const input = 'mt-1 block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-[#0F1115] font-normal';
const button = 'rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-40';
const percent = (a, t) => (Number(t) > 0 && Number(a) <= Number(t) ? Math.round((Number(a) / Number(t)) * 100) : null);
const tone = (p) => (p === null ? 'text-gray-500' : p < 75 ? 'text-rose-600' : 'text-[#059669]');

// One row per subject already recorded, plus any marks subject without attendance
function initialRows(student) {
  const attendance = student.attendance || [];
  const known = new Set(attendance.map((a) => a.code));
  return [
    ...attendance.map((a) => ({ code: a.code, subject: a.subject, attended: String(a.attended), totalClasses: String(a.totalClasses) })),
    ...(student.marks || []).filter((m) => !known.has(m.code)).map((m) => ({ code: m.code, subject: m.subject, attended: '', totalClasses: '' })),
  ];
}

function AttendanceForm({ student, onSave }) {
  const [rows, setRows] = useState(() => initialRows(student));
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const edit = (i, key, value) => {
    setRows(rows.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
    setMessage('Not saved yet.');
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // Subjects with both numbers blank have no classes recorded yet
      await onSave(student.usn, rows.filter((r) => r.attended !== '' || r.totalClasses !== ''));
      setMessage('Attendance saved.');
    } catch (err) {
      setMessage(`Could not save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const field = (r, i, key, label, width, extra) => (
    <label className={`text-xs font-bold text-gray-500 ${width}`}>
      {label}
      <input value={r[key]} onChange={(e) => edit(i, key, e.target.value)} className={input} {...extra} />
    </label>
  );
  const number = { type: 'number', min: 0, max: 500 };

  return (
    <form onSubmit={submit} className="space-y-3">
      {rows.map((r, i) => {
        const p = percent(r.attended, r.totalClasses);
        return (
          <div key={i} className="flex flex-wrap items-end gap-3 border-b border-gray-100 pb-3">
            {field(r, i, 'code', 'Subject code', 'w-32', { required: true })}
            {field(r, i, 'subject', 'Course name', 'flex-1 min-w-[180px]', { required: true })}
            {field(r, i, 'totalClasses', 'Classes held', 'w-28', number)}
            {field(r, i, 'attended', 'Attended', 'w-28', { ...number, max: r.totalClasses || 500 })}
            <p className={`w-14 py-2 text-sm font-bold ${tone(p)}`}>{p === null ? '—' : `${p}%`}</p>
            <button type="button" aria-label={`Remove ${r.code || 'subject'}`} className="py-2 text-xs font-bold underline cursor-pointer" onClick={() => { setRows(rows.filter((_, n) => n !== i)); setMessage('Not saved yet.'); }}>Remove</button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${button} border border-gray-300`} onClick={() => setRows([...rows, { code: '', subject: '', attended: '', totalClasses: '' }])}>Add subject</button>
        <button type="submit" disabled={saving} className={`${button} bg-[#0F1115] text-white`}>{saving ? 'Saving…' : 'Save attendance'}</button>
        <span role="status" className="text-xs text-gray-600">{message}</span>
      </div>
    </form>
  );
}

function AttendanceView({ student }) {
  const list = student.attendance || [];
  if (!list.length) return <p className="text-xs text-gray-500">No attendance recorded yet.</p>;
  return (
    <ul>
      {list.map((a) => (
        <li key={a.code} className="flex items-center justify-between gap-3 border-t border-gray-100 py-2 text-xs">
          <span><span className="font-mono text-gray-500">{a.code}</span> {a.subject}</span>
          <span className={`shrink-0 font-bold ${tone(a.percentage)}`}>{a.attended} / {a.totalClasses} · {a.percentage}%</span>
        </li>
      ))}
    </ul>
  );
}

export default function Attendance({ students, role, onSave }) {
  const [usn, setUsn] = useState('');
  const student = role === 'student' ? students[0] : students.find((s) => s.usn === usn);
  return (
    <section className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
      <h2 className="font-display text-lg font-extrabold text-[#0F1115]">Subject-wise attendance</h2>
      {role === 'teacher' && (
        <select aria-label="Student for attendance" value={usn} onChange={(e) => setUsn(e.target.value)} className="w-full sm:w-96 rounded-xl border border-gray-300 px-3 py-2.5 text-sm">
          <option value="">Choose a student</option>
          {students.map((s) => <option key={s.usn} value={s.usn}>{s.usn} — {s.name} ({s.semester})</option>)}
        </select>
      )}
      {student && role === 'teacher' && <AttendanceForm key={student.usn} student={student} onSave={onSave} />}
      {student && role === 'student' && <AttendanceView student={student} />}
    </section>
  );
}
