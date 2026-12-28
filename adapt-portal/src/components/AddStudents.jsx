import React, { useState } from 'react';

const COLUMNS = ['usn', 'name', 'email', 'semester', 'section', 'phone', 'cgpa', 'proctorName'];
// Headings seen in college lists, with spaces and punctuation removed
const PATTERNS = {
  usn: /^(student)?(usn(no|number)?|universityseat(no|number)|(reg|register|registration|roll|enrol?lment|admission)(no|number)?|studentid)$/,
  name: /^(student|candidate|full)?name(ofthe(student|candidate))?$|^students?$/,
  email: /^(student)?(e?mail(id|address)?)$/,
  semester: /^(current)?(sem|semester)(no|number)?$/,
  section: /^(sec|section|div|division)$/,
  phone: /^(student)?(phone|mobile|contact)(no|number)?$/,
  cgpa: /^(current)?cgpa$/,
  proctorName: /^(assigned)?(proctor|mentor|advisor|faculty)(name)?$/,
};
const LABELS = { usn: 'USN', name: 'Name', email: 'Email', semester: 'Semester', section: 'Section', phone: 'Phone', cgpa: 'CGPA', proctorName: 'Proctor' };
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'];
const clean = (c) => String(c ?? '').trim();
const input = 'mt-1 block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-[#0F1115] font-normal';
const button = 'rounded-full bg-[#0F1115] text-white px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-40';
const blank = Object.fromEntries(COLUMNS.map((c) => [c, '']));

function parseCsv(text) {
  const sample = text.split('\n').slice(0, 15).join('\n');
  const delimiter = [',', ';', '\t'].reduce((best, d) => (sample.split(d).length > sample.split(best).length ? d : best));
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  rows.at(-1).push(cell);
  return rows;
}

// Find the heading row (there may be a college title above it) and guess each column
function readTable(rows) {
  const filled = rows.filter((r) => r.some((c) => clean(c)));
  if (filled.length < 2) throw new Error('The file has no student rows.');
  const guess = (row) => Object.fromEntries(COLUMNS.map((field) => [
    field,
    Array.from(row, (h) => clean(h).toLowerCase().replace(/[^a-z]/g, '')).findIndex((h) => PATTERNS[field].test(h)),
  ]));
  const score = (row) => Object.values(guess(row)).filter((i) => i >= 0).length;
  let top = 0;
  filled.slice(0, 15).forEach((row, i) => { if (score(row) > score(filled[top])) top = i; });
  const width = Math.max(...filled.map((r) => r.length));
  return {
    header: Array.from({ length: width }, (_, i) => clean(filled[top][i]) || `Column ${i + 1}`),
    body: filled.slice(top + 1),
    map: guess(filled[top]),
  };
}

// Accepts 5, "5th", "Sem 5" or "V"
function semesterNumber(value) {
  const v = clean(value).toLowerCase().replace(/semester|sem|[^a-z0-9.]/g, '').replace(/(st|nd|rd|th)$|\.0*$/, '');
  return ROMAN.includes(v) ? String(ROMAN.indexOf(v) + 1) : v;
}

function toStudents(table, defaultSemester) {
  if (!table || table.map.usn < 0 || table.map.name < 0) return [];
  return table.body.map((r) => {
    const student = Object.fromEntries(COLUMNS.map((field) => [field, clean(r[table.map[field]])]));
    student.usn = student.usn.replace(/\s+/g, '').toUpperCase();
    student.semester = semesterNumber(student.semester || defaultSemester);
    return student;
  }).filter((student) => student.usn || student.name);
}

export default function AddStudents({ onAdd, defaultProctor = '' }) {
  const [password, setPassword] = useState('');
  const [proctorName, setProctorName] = useState(defaultProctor);
  const [table, setTable] = useState(null);
  const [defaultSemester, setDefaultSemester] = useState('');
  const [form, setForm] = useState(blank);
  const [message, setMessage] = useState('');
  const [skipped, setSkipped] = useState([]);
  const [busy, setBusy] = useState(false);

  const rows = toStudents(table, defaultSemester);
  const needsSemester = table && (table.map.semester < 0 || rows.some((r) => !r.semester));

  const readFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setTable(null);
    setMessage('');
    setSkipped([]);
    try {
      let cells;
      if (/\.csv$/i.test(file.name)) cells = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
      else if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        cells = await readSheet(file);
      } else throw new Error('Choose a .csv or .xlsx file. Save old .xls files as .xlsx first.');
      const next = readTable(cells);
      setTable(next);
      setMessage(`Read ${next.body.length} row(s) from ${file.name}. Check the columns, then click Import.`);
    } catch (err) {
      setMessage(err.message);
    }
  };

  const save = async (list) => {
    if (password.trim().length < 4) {
      setMessage('Set a temporary password of at least 4 characters first.');
      return false;
    }
    setBusy(true);
    try {
      const data = await onAdd(list, password, proctorName.trim());
      setSkipped(data.skipped);
      setMessage(`Added ${data.added.length}, skipped ${data.skipped.length}.`);
      return data.added.length > 0;
    } catch (err) {
      setMessage(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-5">
      <h2 className="font-display text-lg font-extrabold text-[#0F1115]">Add students</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <label className="block text-xs font-bold text-gray-500">
          Temporary login password for new students
          <input value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        <label className="block text-xs font-bold text-gray-500">
          Assigned Proctor Name (for separate proctor routing)
          <input
            value={proctorName}
            onChange={(e) => setProctorName(e.target.value)}
            placeholder="e.g. Sonali Mishra (optional)"
            className={input}
          />
        </label>
      </div>

      <div className="space-y-2 text-xs text-gray-600">
        <h3 className="text-sm font-bold text-[#0F1115]">Upload CSV or Excel</h3>
        <p>The file needs USN and name columns. Semester, email, section, phone and CGPA are optional. Students join your department.</p>
        <a className="font-bold underline" download="students-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(`${COLUMNS.join(',')}\n1XX22CS001,Sample Student,sample@example.com,5,A,9000000000,8.50\n`)}`}>Download template</a>
        <input type="file" aria-label="Student file" accept=".csv,.xlsx" onChange={readFile} className="block text-xs" />
        <p role="status" className="text-sm font-bold text-[#0F1115]">{message}</p>
        {skipped.length > 0 && (
          <ul className="text-rose-600">
            {skipped.map((s) => <li key={s.row}>Student {s.row} {s.usn}: {s.reason}</li>)}
          </ul>
        )}
        {table && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {COLUMNS.map((field) => (
                <label key={field} className="font-bold text-gray-500">
                  {LABELS[field]} column
                  <select value={table.map[field]} onChange={(e) => setTable({ ...table, map: { ...table.map, [field]: Number(e.target.value) } })} className={input}>
                    <option value={-1}>Not in file</option>
                    {table.header.map((h, i) => <option key={i} value={i}>{h}</option>)}
                  </select>
                </label>
              ))}
              {needsSemester && (
                <label className="font-bold text-gray-500">
                  Semester for rows without one
                  <select value={defaultSemester} onChange={(e) => setDefaultSemester(e.target.value)} className={input}>
                    <option value="">Choose semester</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Sem {n}</option>)}
                  </select>
                </label>
              )}
            </div>
            {rows.length === 0 && <p className="font-bold text-rose-600">Choose which columns hold the USN and the name.</p>}
            {rows.length > 0 && (
              <ul className="max-h-40 overflow-y-auto rounded-xl border border-gray-200 p-3">
                {rows.map((r, i) => <li key={i}>{r.usn} — {r.name} ({r.semester ? `Sem ${r.semester}` : 'semester not set'})</li>)}
              </ul>
            )}
            <button type="button" disabled={busy || !rows.length || rows.some((r) => !r.semester)} className={button} onClick={async () => { if (await save(rows)) setTable(null); }}>Import {rows.length} student(s)</button>
          </>
        )}
      </div>

      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await save([form])) setForm(blank); }}>
        <h3 className="text-sm font-bold text-[#0F1115]">Or enter one student manually</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {COLUMNS.map((c) => (
            <label key={c} className="text-xs font-bold text-gray-500">
              {c === 'usn' || c === 'cgpa' ? c.toUpperCase() : c[0].toUpperCase() + c.slice(1)}
              <input required={['usn', 'name', 'semester'].includes(c)} value={form[c]} onChange={(e) => setForm({ ...form, [c]: e.target.value })} className={input} />
            </label>
          ))}
        </div>
        <button type="submit" disabled={busy} className={button}>Add student</button>
      </form>

    </section>
  );
}
