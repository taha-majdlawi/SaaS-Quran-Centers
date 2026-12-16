import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getOrgContext } from '@/lib/tenant/get-org-context';
import { createClient } from '@/lib/supabase/server';
import { getI18n } from '@/lib/i18n/server';
import { fmt } from '@/lib/i18n/config';
import { BulkStudentLogins } from '@/components/student-logins';

export default async function StudentLoginsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const org = await getOrgContext(slug);
  if (org.myRole !== 'admin') notFound();
  const { t, dir } = await getI18n();
  const T = t.staff.studentLogins;
  const supabase = await createClient();
  const { count } = await supabase
    .from('students_profile')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', org.id)
    .is('member_id', null)
    .eq('status', 'active');
  const host = (await headers()).get('host') ?? `${org.slug}.bustan-alquran.com`;
  const howTo = fmt(T.howTo, { url: `${host}/login`, slug: org.slug });
  const total = count ?? 0;

  return (
    <div className="max-w-4xl">
      <a href="/students" className="text-sm text-brand hover:underline">
        {T.back}
      </a>
      <h1 className="mb-2 mt-2 text-2xl font-bold">{T.title}</h1>
      <p className="mb-4 text-sm text-gray-600">{T.intro}</p>
      <div className="rounded-lg border bg-white p-5">
        <p className="mb-4 font-semibold">{total ? fmt(T.withoutN, { n: total }) : T.allHave}</p>
        <BulkStudentLogins orgId={org.id} total={total} labels={T} howTo={howTo} dir={dir} />
      </div>
    </div>
  );
}
