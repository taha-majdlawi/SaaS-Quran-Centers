'use client';

import { useActionState, useRef, useState } from 'react';
import { importStudents, type ImportState } from '@/app/(tenant)/[org]/(protected)/(staff)/students/import/actions';
import { fmt } from '@/lib/i18n/config';
import type { Dictionary } from '@/lib/i18n/dictionaries/ar';
import { BulkStudentLogins } from '@/components/student-logins';
import { readXlsx, toCsv } from '@/lib/xlsx';

export function StudentsImportForm({
  orgId,
  labels,
  logins,
  circles,
}: {
  orgId: string;
  /** for the default-circle choice */
  circles: { id: string; name: string }[];
  labels: Dictionary['staff']['studentsImport'];
  /** admins only: create the new students' sign-in accounts right after the import */
  logins?: { labels: Dictionary['staff']['studentLogins']; howTo: string; dir: 'rtl' | 'ltr' };
}) {
  const L = { studentsImport: labels };
  const [state, action, pending] = useActionState<ImportState | null, FormData>(importStudents, null);
  const [sharedPw, setSharedPw] = useState('');
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const [fileNote, setFileNote] = useState<{ ok: boolean; text: string } | null>(null);

  // the file is read here, on the device, into the box below: Excel too, and a CSV that Excel saved
  // in the Arabic Windows encoding rather than UTF-8. The user sees the rows before importing.
  const readFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    setFileNote(null);
    if (!file || !pasteRef.current) return;
    try {
      let text: string;
      if (/\.xlsx$/i.test(file.name)) {
        text = toCsv(await readXlsx(file));
      } else if (/\.xls$/i.test(file.name)) {
        throw new Error('xls');
      } else {
        const bytes = await file.arrayBuffer();
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          text = new TextDecoder('windows-1256').decode(bytes);
        }
      }
      text = text.replace(/^\uFEFF/, '').trim();
      pasteRef.current.value = text;
      input.value = '';
      const n = text ? text.split(/\r?\n/).length - 1 : 0;
      setFileNote({ ok: true, text: fmt(L.studentsImport.fileRead, { n }) });
    } catch {
      input.value = '';
      setFileNote({ ok: false, text: L.studentsImport.fileFail });
    }
  };
  return (
    <form
      action={action}
      onSubmit={(e) => setSharedPw(String(new FormData(e.currentTarget).get('loginPassword') ?? ''))}
      className="flex max-w-2xl flex-col gap-3 rounded-lg border bg-white p-6">
      <input type="hidden" name="orgId" value={orgId} />
      <label className="text-sm font-medium text-gray-700">
        {L.studentsImport.file}
        <input
          type="file"
          name="file"
          accept=".xlsx,.csv,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={readFile}
          className="mt-1 block w-full text-sm"
        />
        {fileNote && <span className={`mt-1 block text-xs ${fileNote.ok ? 'text-green-700' : 'text-red-600'}`}>{fileNote.text}</span>}
      </label>
      <label className="text-sm font-medium text-gray-700">
        {L.studentsImport.defaultCircle}
        <select name="defaultCircle" defaultValue={circles.length === 1 ? circles[0].id : ''} className="mt-1 block w-full rounded border px-3 py-2 text-sm">
          <option value="">{L.studentsImport.noDefault}</option>
          {circles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium text-gray-700">
        {L.studentsImport.paste}
        <textarea ref={pasteRef} name="csv" rows={6} dir="ltr" placeholder={'name,circle,birth_date,phone\nأحمد علي,حلقة النور,2014-03-05,0790000000'} className="mt-1 w-full rounded border px-3 py-2 font-mono text-xs" />
      </label>
      {logins && (
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" name="logins" defaultChecked className="mt-1" />
          <span>{L.studentsImport.withLogins}</span>
        </label>
      )}
      {logins && (
        <label className="text-sm text-gray-700">
          {logins.labels.sharedLabel}
          <input name="loginPassword" minLength={8} autoComplete="new-password" dir="ltr" className="mt-1 w-full rounded border px-3 py-2" />
          <span className="mt-1 block text-xs text-amber-700">{logins.labels.sharedWarn}</span>
        </label>
      )}
      <button disabled={pending} className="self-start rounded bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {pending ? L.studentsImport.importing : L.studentsImport.submit}
      </button>
      {state && (
        <div className="text-sm">
          <p className={state.created ? 'text-green-700' : 'text-gray-600'}>{fmt(L.studentsImport.added, { n: state.created })}</p>
          {logins && state.logins && !!state.ids?.length && (
            <div className="mt-3">
              <BulkStudentLogins
                key={state.ids.join()}
                orgId={orgId}
                total={state.ids.length}
                only={state.ids}
                autoStart
                password={sharedPw}
                labels={logins.labels}
                howTo={logins.howTo}
                dir={logins.dir}
              />
            </div>
          )}
          {state.errors.length > 0 && (
            <ul className="mt-2 list-disc ps-5 text-xs text-red-600">
              {state.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

/** A ready CSV with the column titles and one example row; the BOM makes Excel read the Arabic right. */
export function TemplateDownload({ headers, example, label }: { headers: string[]; example: string[]; label: string }) {
  const download = () => {
    const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = '﻿' + [headers, example].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'students-template.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <button type="button" onClick={download} className="rounded border border-brand px-3 py-1.5 text-sm font-medium text-brand hover:bg-brand/5">
      {label}
    </button>
  );
}
