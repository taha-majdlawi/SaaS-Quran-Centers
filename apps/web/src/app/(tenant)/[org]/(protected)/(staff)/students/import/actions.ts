'use server';

import { createClient } from '@/lib/supabase/server';
import { isoDate } from '@/lib/import-date';
import { parseCsv } from '@/lib/csv';
import { staffStrings } from '@/lib/i18n/server';
import { fmt } from '@/lib/i18n/config';
import { nationalIdField } from '@/lib/auth/national-id';

export interface ImportState {
  created: number;
  errors: string[];
  /** the new students, and whether to create their sign-in accounts now */
  ids?: string[];
  logins?: boolean;
}

const ALIASES: Record<string, string[]> = {
  name: ['name', 'full_name', 'fullname', 'الاسم', 'اسم الطالب', 'الاسم الرباعي', 'الاسم الكامل', 'اسم الطالب الرباعي', 'اسم الطالب رباعي', 'الاسم رباعي'],
  circle: ['circle', 'الحلقة', 'حلقة', 'اسم الحلقة'],
  code: ['code', 'student_code', 'الرقم', 'رقم الطالب', 'الكود'],
  birth: ['birth_date', 'birth', 'تاريخ الميلاد', 'الميلاد', 'تاريخ الولادة', 'الولادة'],
  phone: ['phone', 'mobile', 'الهاتف', 'الجوال', 'رقم الهاتف', 'رقم الجوال', 'جوال', 'هاتف', 'الموبايل', 'رقم الموبايل', 'جوال ولي الأمر', 'هاتف ولي الأمر'],
  whatsapp: ['whatsapp', 'واتساب', 'الواتساب', 'رقم الواتساب', 'رقم واتساب'],
  address: ['address', 'العنوان'],
  // the national ID (0095): saved on the student, who can then sign in with it
  national_id: ['national_id', 'id_number', 'national id', 'رقم الهوية', 'الهوية', 'رقم الهويه', 'هوية', 'رقم هوية الطالب', 'هوية الطالب'],
};
const MAX_ROWS = 500;

export async function importStudents(_prev: ImportState | null, formData: FormData): Promise<ImportState> {
  const orgId = (formData.get('orgId') as string) ?? '';
  const I = (await staffStrings()).studentsImport;
  const file = formData.get('file');
  const pasted = ((formData.get('csv') as string) ?? '').trim();
  const text = file instanceof File && file.size > 0 ? await file.text() : pasted;
  if (!text) return { created: 0, errors: [I.eEmpty] };

  const rows = parseCsv(text);
  const sharedPw = String(formData.get('loginPassword') ?? '').trim();
  if (formData.get('logins') === 'on' && sharedPw && sharedPw.length < 8) return { created: 0, errors: [I.ePassword] };
  if (rows.length < 2) return { created: 0, errors: [I.eShort] };
  if (rows.length - 1 > MAX_ROWS) return { created: 0, errors: [fmt(I.eMax, { n: MAX_ROWS })] };

  // the titles line need not be the first: a sheet often starts with a heading ("كشف بيانات الطلاب")
  const norm = (h: string) => h.replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const headAt = rows.slice(0, 10).findIndex((r) => r.some((h) => ALIASES.name.includes(norm(h))));
  if (headAt < 0) return { created: 0, errors: [I.eNoName] };
  const header = rows[headAt].map(norm);
  const col = (key: string) => header.findIndex((h) => ALIASES[key].includes(h));
  const idx = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k)]));

  const supabase = await createClient();
  const { data: circles } = await supabase.from('circles').select('id, name, stage_id').eq('organization_id', orgId);
  const byName = new Map((circles ?? []).map((c) => [(c.name as string).trim().toLowerCase(), c]));
  // the circle chosen on the form, for rows (or files) that name none
  const fallbackId = String(formData.get('defaultCircle') ?? '');
  const fallback = (circles ?? []).find((c) => c.id === fallbackId);

  // checked here, then sent to the database in ONE call (0106): row by row, each student cost two
  // requests and a Cloudflare Worker may only make 50, so the 25th student and after failed
  const errors: string[] = [];
  const batch: Record<string, unknown>[] = [];
  for (let i = headAt + 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (k: string) => (idx[k] >= 0 ? (r[idx[k]] ?? '').trim() : '');
    const line = i + 1;
    const name = get('name');
    if (!name) {
      if (r.some((cell) => cell.trim())) errors.push(fmt(I.eBlank, { line }));
      continue;
    }
    const circle = get('circle') ? byName.get(get('circle').toLowerCase()) : fallback;
    if (get('circle') && !circle) {
      errors.push(fmt(I.eCircle, { line, name, circle: get('circle') }));
      continue;
    }
    if (!circle) {
      errors.push(fmt(I.eNeedCircle, { line, name }));
      continue;
    }
    const birth = isoDate(get('birth'));
    if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) {
      errors.push(fmt(I.eBirth, { line, name }));
      continue;
    }
    const nationalId = nationalIdField(get('national_id'));
    if (nationalId === undefined) {
      errors.push(fmt(I.eRow, { line, name, error: get('national_id') }));
      continue;
    }
    batch.push({
      line,
      name,
      circle_id: circle.id,
      code: get('code'),
      birth_date: birth,
      phone: get('phone'),
      whatsapp: get('whatsapp'),
      address: get('address'),
      national_id: nationalId ?? '',
    });
  }
  if (!batch.length) return { created: 0, errors: errors.slice(0, 50) };

  const { data, error } = await supabase.rpc('import_students', { p_org: orgId, p_rows: batch });
  if (error) return { created: 0, errors: [...errors, error.message].slice(0, 50) };
  const result = data as { created: number; ids?: string[]; errors: { line: number; name: string; state: string; message: string }[] };
  for (const e of result.errors) {
    errors.push(fmt(I.eRow, { line: e.line, name: e.name, error: e.state === '23505' ? I.eTaken : e.message }));
  }
  errors.sort((a, b) => (Number(a.match(/\d+/)?.[0]) || 0) - (Number(b.match(/\d+/)?.[0]) || 0));
  return { created: result.created, ids: result.ids ?? [], logins: formData.get('logins') === 'on', errors: errors.slice(0, 50) };
}
