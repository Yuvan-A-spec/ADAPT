import React, { useState } from 'react';

const gradeFor = (t) =>
  t >= 90 ? 'O' : t >= 80 ? 'A+' : t >= 70 ? 'A' : t >= 60 ? 'B+' : t >= 55 ? 'B' : t >= 50 ? 'C' : t >= 40 ? 'P' : 'F';
const valid = (v) => String(v).trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 50;

function MarksForm({ student, onSave }) {
  const [rows, setRows] = useState(() => student.marks.map((m) => ({ ...m })));
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const allValid = rows.every((r) => valid(r.internal) && valid(r.external));

  const edit = (i, key, value) => {
    setRows(rows.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
    setMessage('Not saved yet.');
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(student.usn, rows.map((r) => ({ code: r.code, internal: Number(r.internal), external: Number(r.external) })));
      setMessage('Marks saved.');
    } catch (err) {
      setMessage(`Could not save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {rows.map((r, i) => (
        <div key={r.code} className="flex flex-wrap items-end gap-3 border-b border-gray-100 pb-3 text-xs">
          <div className="flex-1 min-w-[180px]">
            <p className="font-bold text-[#0F1115]">{r.subject}</p>
            <p className="font-mono text-gray-500">{r.code}</p>
          </div>
          {[['internal', 'CIE (50)'], ['external', 'SEE (50)']].map(([key, label]) => (
            <label key={key} className="font-bold text-gray-500">
              {label}
              <input
                type="number" min="0" max="50" inputMode="numeric" value={r[key]}
                onChange={(e) => edit(i, key, e.target.value)}
                className={`mt-1 block w-20 rounded-xl border px-3 py-2 font-mono text-sm text-[#0F1115] ${valid(r[key]) ? 'border-gray-300' : 'border-rose-500 bg-rose-50'}`}
              />
            </label>
          ))}
          <p className="w-24 py-2 font-mono font-bold">
            {valid(r.internal) && valid(r.external)
              ? `${Number(r.internal) + Number(r.external)} · ${gradeFor(Number(r.internal) + Number(r.external))}`
              : '—'}
          </p>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!allValid || saving} className="rounded-full bg-[#0F1115] text-white px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-40">
          {saving ? 'Saving…' : 'Save marks'}
        </button>
        <span role="status" className="text-xs text-gray-600">
          {allValid ? message : 'Enter whole numbers from 0 to 50.'}
        </span>
      </div>
    </form>
  );
}

export default function UploadMarks({ students, onSave }) {
  const [usn, setUsn] = useState('');
  const student = students.find((s) => s.usn === usn);
  return (
    <section className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
      <h2 className="font-display text-lg font-extrabold text-[#0F1115]">Upload marks</h2>
      <select aria-label="Student" value={usn} onChange={(e) => setUsn(e.target.value)} className="w-full sm:w-96 rounded-xl border border-gray-300 px-3 py-2.5 text-sm">
        <option value="">Choose a student</option>
        {students.map((s) => (
          <option key={s.usn} value={s.usn}>{s.usn} — {s.name} ({s.semester})</option>
        ))}
      </select>
      {student && <MarksForm key={student.usn} student={student} onSave={onSave} />}
    </section>
  );
}
