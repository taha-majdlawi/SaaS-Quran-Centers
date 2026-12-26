import type { Email } from '@/lib/email/send';
import { emailPage, esc } from '@/lib/email/layout';

/** To the platform's owner: a center applied for «خطة تعزيز الصمود». Every value was typed by the applicant. */
export function applicationEmail(i: {
  to: string;
  orgName: string;
  area: string;
  address: string;
  phone: string;
  students: string;
  teachers: string;
  note: string;
  link: string;
}): Email {
  const oneLine = (v: string) => v.replace(/\s+/g, ' ').trim();
  const rows: [string, string][] = [
    ['المركز', i.orgName],
    ['المنطقة', i.area],
    ['العنوان', i.address],
    ['الجوال', i.phone],
    ['الطلاب', i.students],
    ['المعلمون', i.teachers],
  ];
  if (i.note) rows.push(['ملاحظة', i.note]);
  const subject = `طلب جديد: خطة تعزيز الصمود - ${oneLine(i.orgName).slice(0, 80)}`;
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nالمراجعة: ${i.link}`;
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<body dir="rtl" style="margin:0;padding:24px;background:#f5f5f2;direction:rtl;font-family:Tahoma,'Segoe UI',Arial,sans-serif;color:#222222;">
<div dir="rtl" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4e4de;border-radius:8px;padding:24px 28px;text-align:right;">
<p style="margin:0 0 16px;font-size:17px;font-weight:bold;">طلب جديد لخطة تعزيز الصمود</p>
<table role="presentation" cellpadding="0" cellspacing="0" dir="rtl" style="font-size:14px;line-height:1.8;">
${rows.map(([k, v]) => `<tr><td style="padding:2px 0 2px 16px;color:#777777;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:2px 0;"><bdi>${esc(v)}</bdi></td></tr>`).join('\n')}
</table>
<p style="margin:20px 0 0;"><a href="${esc(i.link)}" style="display:inline-block;background:#1E7A54;color:#ffffff;font-weight:bold;text-decoration:none;padding:10px 24px;border-radius:6px;">مراجعة الطلب</a></p>
</div>
</body>
</html>`;
  return { to: i.to, subject, html, text };
}

/** To each admin of a center: its application was approved. In Arabic, like the platform's other emails. */
export function approvedEmail(i: { to: string; orgName: string; until: string; fee: string; students: number | null; teachers: number | null; link: string }): Email {
  const org = i.orgName.replace(/\s+/g, ' ').trim();
  const subject = 'تمت الموافقة على طلبكم: خطة تعزيز الصمود';
  const size = i.students && i.teachers ? `تتسع الخطة حتى ${i.students} طالب و${i.teachers} معلمًا. ` : '';
  const after = `${size}وبعد هذا التاريخ تصبح الرسوم التشغيلية ${i.fee} شهريًا، وسنذكّركم قبل انتهاء المدة.`;
  const html = emailPage({
    subject,
    title: 'تمت الموافقة على طلبكم',
    paragraphs: [
      'السلام عليكم ورحمة الله،',
      `يسرّنا إبلاغكم بالموافقة على طلب <b>${esc(org)}</b> للانضمام إلى <b>خطة تعزيز الصمود</b>. مركزكم الآن على الخطة <b>مجانًا حتى ${esc(i.until)}</b>.`,
      esc(after),
    ],
    button: 'صفحة الاشتراك',
    link: i.link,
    note: 'لا يلزمكم أي إجراء الآن. بارك الله في جهودكم.',
    footer: `The Steadfastness plan was approved for ${esc(org)} on Bustan Al-Quran.`,
  });
  const text = `السلام عليكم ورحمة الله،
تمت الموافقة على طلب ${org} للانضمام إلى خطة تعزيز الصمود. مركزكم الآن على الخطة مجانًا حتى ${i.until}.
${after}

صفحة الاشتراك: ${i.link}`;
  return { to: i.to, subject, html, text };
}
