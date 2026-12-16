'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { createLoginForStudent, createLoginsBatch, type OneLoginState } from '@/app/(tenant)/[org]/(protected)/(staff)/students/logins/actions';
import type { CreatedLogin } from '@/lib/accounts/provision';
import { fmt } from '@/lib/i18n/config';
import type { Dictionary } from '@/lib/i18n/dictionaries/ar';

type L = Dictionary['staff']['studentLogins'];

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** All students without an account, a batch per call, then the list to print or download (once). */
export function BulkStudentLogins({
  orgId,
  total,
  labels: T,
  howTo,
  dir,
  only,
  autoStart,
  password,
}: {
  orgId: string;
  total: number;
  labels: L;
  howTo: string;
  dir: 'rtl' | 'ltr';
  /** just these students (an import's new ones) */
  only?: string[];
  autoStart?: boolean;
  /** the import's shared password; on the logins page the admin types it here */
  password?: string;
}) {
  const [running, setRunning] = useState(false);
  const [created, setCreated] = useState<CreatedLogin[]>([]);
  const [failed, setFailed] = useState<{ id: string; name: string; error: string }[]>([]);
  const [error, setError] = useState('');
  const [shared, setShared] = useState('');

  const run = async () => {
    setRunning(true);
    setError('');
    const skip: string[] = failed.map((f) => f.id);
    let all: CreatedLogin[] = [...created];
    let bad = [...failed];
    for (let round = 0; round < 100; round++) {
      const r = await createLoginsBatch(orgId, skip, only, (password ?? shared).trim() || undefined);
      if ('error' in r) {
        setError(r.error);
        break;
      }
      all = [...all, ...r.created];
      bad = [...bad, ...r.failed];
      skip.push(...r.failed.map((f) => f.id));
      setCreated(all);
      setFailed(bad);
      if (!r.more) break;
    }
    setRunning(false);
  };
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && !started.current && total > 0) {
      started.current = true;
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const cols = [T.colName, T.colCircle, T.colLogin, T.colNationalId, T.colPassword];
  const rowsOf = (c: CreatedLogin) => [c.name, c.circle ?? '', c.loginId, c.nationalId ?? '', c.password];

  const download = () => {
    const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = '﻿' + [cols, ...created.map(rowsOf)].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'student-logins.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const head = cols.map((c) => `<th>${esc(c)}</th>`).join('');
    const body = created.map((c) => `<tr>${rowsOf(c).map((v, i) => `<td${i >= 2 ? ' dir="ltr"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('');
    w.document.write(`<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><title>${esc(T.title)}</title><style>
      body{font-family:system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 4px}p{font-size:12px;color:#444;margin:0 0 12px}
      table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #999;padding:6px 8px;text-align:start}
      th{background:#eee}td[dir=ltr]{font-family:ui-monospace,monospace;text-align:center}tr{page-break-inside:avoid}
    </style></head><body><h1>${esc(T.title)}</h1><p>${esc(howTo)}</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const remaining = Math.max(total - created.length - failed.length, 0);
  return (
    <div className="flex flex-col gap-4">
      {remaining > 0 && !autoStart && !running && (
        <label className="max-w-md text-sm text-gray-700">
          {T.sharedLabel}
          <input
            value={shared}
            onChange={(e) => setShared(e.target.value)}
            minLength={8}
            autoComplete="new-password"
            dir="ltr"
            className="mt-1 w-full rounded border px-3 py-2"
          />
          <span className="mt-1 block text-xs text-amber-700">{T.sharedWarn}</span>
        </label>
      )}
      {remaining > 0 && (
        <button
          type="button"
          onClick={run}
          disabled={running || (shared.trim().length > 0 && shared.trim().length < 8)}
          className="self-start rounded bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {running ? fmt(T.creating, { done: created.length + failed.length, total }) : fmt(T.createAll, { n: remaining })}
        </button>
      )}
      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {created.length > 0 && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-green-800">{fmt(T.doneN, { n: created.length })}</p>
            <div className="flex gap-2">
              <button type="button" onClick={print} className="rounded border border-brand bg-white px-3 py-1.5 text-sm text-brand">
                {T.print}
              </button>
              <button type="button" onClick={download} className="rounded border border-brand bg-white px-3 py-1.5 text-sm text-brand">
                {T.download}
              </button>
            </div>
          </div>
          <p className="mb-3 text-sm font-medium text-amber-800">{T.onceWarn}</p>
          <p className="mb-3 text-xs text-gray-600">{howTo}</p>
          <div className="overflow-x-auto rounded border bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {cols.map((c) => (
                    <th key={c} className="px-3 py-2 text-start font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {created.map((c) => (
                  <tr key={c.id} className="border-t">
                    {rowsOf(c).map((v, i) => (
                      <td key={i} dir={i >= 2 ? 'ltr' : undefined} className={`px-3 py-1.5 ${i >= 2 ? 'font-mono' : ''} ${i === 4 ? 'font-semibold' : ''}`}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {failed.length > 0 && (
        <div className="text-sm text-red-600">
          <p className="font-medium">{T.failedTitle}</p>
          <ul className="list-disc ps-5 text-xs">
            {failed.map((f) => (
              <li key={f.id}>
                {f.name}: {f.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The student's page: one account, with a chosen or generated password shown once. */
export function StudentLoginForm({ orgId, studentId, labels: T }: { orgId: string; studentId: string; labels: L }) {
  const [state, action, pending] = useActionState<OneLoginState, FormData>(createLoginForStudent, null);
  if (state && 'loginId' in state) {
    return (
      <div className="rounded bg-green-50 p-3 text-sm text-green-800">
        <p className="font-semibold" dir="auto">
          {fmt(T.createdOne, { login: state.loginId, password: state.password })}
        </p>
        <p className="mt-1 text-xs">{T.createdOneHint}</p>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2 text-sm">
      <p className="text-gray-600">{T.profileNone}</p>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="studentId" value={studentId} />
      <label className="text-gray-700">
        {T.passwordLabel}
        <input name="password" minLength={8} autoComplete="new-password" dir="ltr" className="mt-1 w-full rounded border px-3 py-2" />
      </label>
      {state && 'error' in state && <p className="text-red-600">{state.error}</p>}
      <button disabled={pending} className="self-start rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60">
        {T.createOne}
      </button>
    </form>
  );
}
