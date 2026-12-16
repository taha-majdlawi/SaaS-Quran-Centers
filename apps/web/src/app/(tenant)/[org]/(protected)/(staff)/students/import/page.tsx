import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getOrgContext } from '@/lib/tenant/get-org-context';
import { StudentsImportForm, TemplateDownload } from '@/components/students-import-form';
import { getI18n } from '@/lib/i18n/server';
import { createClient } from '@/lib/supabase/server';
import { fmt } from '@/lib/i18n/config';

export default async function ImportStudentsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const org = await getOrgContext(slug);
  const { t: T, dir } = await getI18n();
  const L = T.staff.studentsImport;
  if (!org.myPermissions.includes('students')) notFound();
  const { data: circleRows } = await (await createClient()).from('circles').select('id, name').eq('organization_id', org.id).order('name');
  const host = (await headers()).get('host') ?? `${org.slug}.bustan-alquran.com`;
  const SL = T.staff.studentLogins;
  // only an admin may create accounts in bulk (provision.ts createMissingStudentLogins)
  const logins = org.myRole === 'admin' ? { labels: SL, howTo: fmt(SL.howTo, { url: `${host}/login`, slug: org.slug }), dir } : undefined;

  // the columns the import reads (actions.ts ALIASES), titled exactly as the file should have them
  const cols: { title: string; required: boolean; example: string; note?: string; ltr?: boolean }[] = [
    { title: L.hName, required: true, example: L.exName, note: L.noteName },
    { title: L.hCircle, required: false, example: L.exCircle, note: L.noteCircle },
    { title: L.hNationalId, required: false, example: '400123456', ltr: true },
    { title: L.hBirth, required: false, example: '2014-03-05', note: L.noteBirth, ltr: true },
    { title: L.hPhone, required: false, example: '0599000000', ltr: true },
    { title: L.hWhatsapp, required: false, example: '0599000000', ltr: true },
    { title: L.hCode, required: false, example: '', note: L.noteCode },
  ];

  return (
    <div className="max-w-3xl">
      <a href="/students" className="text-sm text-brand hover:underline">
        {L.back}
      </a>
      <h1 className="mb-4 mt-2 text-2xl font-bold">{L.title}</h1>

      <section className="mb-5 rounded-lg border bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{L.exampleTitle}</h2>
          <TemplateDownload headers={cols.map((c) => c.title)} example={cols.map((c) => c.example)} label={L.template} />
        </div>
        <p className="mb-3 text-sm text-gray-600">{L.exampleHint}</p>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="bg-brand/10">
                {cols.map((c) => (
                  <th key={c.title} className="border-e px-3 py-2 text-start align-top last:border-e-0">
                    <span className="font-semibold text-brand">{c.title}</span>
                    <span className={`mt-0.5 block text-[11px] font-normal ${c.required ? 'text-red-600' : 'text-gray-500'}`}>
                      {c.required ? L.required : L.optional}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[0, 1].map((row) => (
                <tr key={row} className="border-t">
                  {cols.map((c) => (
                    <td key={c.title} dir={c.ltr ? 'ltr' : undefined} className="border-e px-3 py-2 text-gray-700 last:border-e-0">
                      {row === 0 ? c.example || <span className="text-gray-300">—</span> : <span className="text-gray-300">…</span>}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t bg-gray-50">
                {cols.map((c) => (
                  <td key={c.title} className="border-e px-3 py-1.5 text-[11px] leading-snug text-gray-500 last:border-e-0">
                    {c.note ?? ''}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-500">{L.notes}</p>
      </section>

      <StudentsImportForm orgId={org.id} labels={L} logins={logins} circles={(circleRows ?? []) as { id: string; name: string }[]} />
    </div>
  );
}
