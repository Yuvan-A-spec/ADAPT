import React, { useEffect, useState } from 'react';

const input = 'mt-1 block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-[#0F1115] font-normal';
const blank = { semester: 'Sem 5', ia: 'IA1', code: '', courseName: '', maxMarks: '50', obtained: '' };

async function request(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function IAPanel({ student, role }) {
  const url = `/api/students/${encodeURIComponent(student.usn)}/ia`;
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState({ ...blank, semester: student.semester || blank.semester });
  const [message, setMessage] = useState('');

  useEffect(() => {
    request(url).then((d) => setEntries(d.entries)).catch((e) => setMessage(e.message));
  }, [url]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const data = await request(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, role }),
      });
      setEntries(data.entries);
      setForm({ ...form, code: '', courseName: '', obtained: '' });
      setMessage('IA marks saved.');
    } catch (err) {
      setMessage(err.message);
    }
  };

  const select = (key, label, options) => (
    <label className="text-xs font-bold text-gray-500">
      {label}
      <select value={form[key]} onChange={set(key)} className={input}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
  const field = (key, label, extra) => (
    <label className="text-xs font-bold text-gray-500">
      {label}
      <input required value={form[key]} onChange={set(key)} className={input} {...extra} />
    </label>
  );

  return (
    <>
      <form onSubmit={submit} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {select('semester', 'Semester', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Sem ${n}`))}
        {select('ia', 'Internal test', ['IA1', 'IA2', 'IA3'])}
        {field('code', 'Subject code')}
        {field('courseName', 'Course name')}
        {field('maxMarks', 'Max marks', { type: 'number', min: 1, max: 100, step: 'any' })}
        {field('obtained', 'Obtained marks', { type: 'number', min: 0, max: form.maxMarks, step: 'any' })}
        <div className="col-span-full flex items-center gap-3">
          <button type="submit" className="rounded-full bg-[#0F1115] text-white px-5 py-2.5 text-xs font-bold cursor-pointer">Save IA marks</button>
          <span role="status" className="text-xs text-gray-600">{message}</span>
        </div>
      </form>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-gray-500">
            <tr>{['Sem', 'IA', 'Code', 'Course', 'Marks', 'Entered by', ''].map((h, i) => <th key={i} className="py-2 pr-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {entries.map((r) => (
              <tr key={`${r.semester}-${r.code}-${r.ia}`} className="border-t border-gray-100">
                <td className="py-2 pr-3">{r.semester}</td>
                <td className="pr-3">{r.ia}</td>
                <td className="pr-3 font-mono">{r.code}</td>
                <td className="pr-3">{r.courseName}</td>
                <td className="pr-3 font-bold">{r.obtained} / {r.maxMarks}</td>
                <td className="pr-3">{r.enteredBy === 'teacher' ? 'Faculty' : 'Student'}</td>
                <td>
                  {(role === 'teacher' || r.enteredBy === 'student') && (
                    <button type="button" className="font-bold underline cursor-pointer" onClick={() => setForm({ ...r, maxMarks: String(r.maxMarks), obtained: String(r.obtained) })}>Edit</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!entries.length && <p className="py-3 text-xs text-gray-500">No IA marks yet.</p>}
      </div>
    </>
  );
}

// Students get their own record; faculty pick a student first
export default function IAMarks({ students, role }) {
  const [usn, setUsn] = useState('');
  const student = role === 'student' ? students[0] : students.find((s) => s.usn === usn);
  return (
    <section className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-4">
      <h2 className="font-display text-lg font-extrabold text-[#0F1115]">IA marks</h2>
      {role === 'teacher' && (
        <select aria-label="Student for IA marks" value={usn} onChange={(e) => setUsn(e.target.value)} className="w-full sm:w-96 rounded-xl border border-gray-300 px-3 py-2.5 text-sm">
          <option value="">Choose a student</option>
          {students.map((s) => <option key={s.usn} value={s.usn}>{s.usn} — {s.name} ({s.semester})</option>)}
        </select>
      )}
      {student && <IAPanel key={student.usn} student={student} role={role} />}
    </section>
  );
}
