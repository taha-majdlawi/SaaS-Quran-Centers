export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FONT = "Tahoma,'Segoe UI',Arial,sans-serif";

/**
 * The platform's emails to centers, in the same design as supabase/templates/*.html (white card,
 * small logo beside the name, green button, fallback link under a rule).
 * `title`, `paragraphs`, `note` and `footer` are HTML: what a person typed goes through esc() first.
 */
export function emailPage(i: { subject: string; title: string; paragraphs: string[]; button: string; link: string; note: string; footer: string }): string {
  const link = esc(i.link);
  const body = [
    `<p dir="rtl" style="margin:0 0 18px;font-size:18px;font-weight:bold;color:#111111;">${i.title}</p>`,
    ...i.paragraphs.map((p) => `<p dir="rtl" style="margin:0 0 14px;">${p}</p>`),
  ].join('\n');
  const note = `<p dir="rtl" style="margin:0 0 18px;">${i.note}</p>`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(i.subject)}</title>
</head>
<body dir="rtl" style="margin:0;padding:0;background:#f5f5f2;direction:rtl;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" bgcolor="#f5f5f2" style="background:#f5f5f2;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" bgcolor="#ffffff" style="max-width:540px;background:#ffffff;border:1px solid #e4e4de;border-radius:8px;">
<tr><td dir="rtl" style="direction:rtl;text-align:right;padding:24px 32px;border-bottom:1px solid #eeeeea;">
<table role="presentation" cellpadding="0" cellspacing="0" dir="rtl"><tr>
<td style="padding-left:10px;"><img src="https://bustan-alquran.com/email/logo.png" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border:0;border-radius:18px;"></td>
<td dir="rtl" style="font-family:${FONT};font-size:16px;font-weight:bold;color:#1E7A54;">بستان القرآن</td>
</tr></table>
</td></tr>
<tr><td dir="rtl" style="direction:rtl;text-align:right;padding:28px 32px 8px;font-family:${FONT};font-size:15px;line-height:1.9;color:#222222;">
${body}
</td></tr>
<tr><td dir="rtl" style="direction:rtl;text-align:right;padding:6px 32px 22px;">
<a href="${link}" target="_blank" style="display:inline-block;background:#1E7A54;color:#ffffff;font-family:${FONT};font-size:15px;font-weight:bold;text-decoration:none;padding:11px 26px;border-radius:6px;">${esc(i.button)}</a>
</td></tr>
<tr><td dir="rtl" style="direction:rtl;text-align:right;padding:0 32px 8px;font-family:${FONT};font-size:14px;line-height:1.9;color:#444444;">
${note}
<p dir="rtl" style="margin:0 0 4px;">مع التحية،</p>
<p dir="rtl" style="margin:0 0 22px;">فريق بستان القرآن</p>
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #eeeeea;">
<p dir="rtl" style="direction:rtl;text-align:right;margin:0 0 4px;font-family:${FONT};font-size:12px;color:#888888;">إذا لم يعمل الزر، انسخ هذا الرابط في المتصفح:</p>
<p dir="ltr" style="direction:ltr;text-align:left;margin:0;font-family:${FONT};font-size:12px;line-height:1.6;word-break:break-all;"><a href="${link}" target="_blank" style="color:#1E7A54;">${link}</a></p>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;">
<tr><td align="center" style="padding:16px 24px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:#999999;">
<a href="https://bustan-alquran.com" style="color:#999999;">bustan-alquran.com</a> &middot; <a href="mailto:support@bustan-alquran.com" style="color:#999999;">support@bustan-alquran.com</a><br>
<span dir="ltr">${i.footer}</span>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
