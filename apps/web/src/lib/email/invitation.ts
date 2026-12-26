import { emailPage, esc } from './layout';
import type { Email } from './send';

/**
 * The invitation email. The link opens the center's /join
 * page, where the invited person sets their own password (or enters it, if the email already has
 * an account) - the link alone never signs anyone in.
 */
export function invitationEmail(input: { to: string; orgName: string; roleLabel: string; link: string; days: number }): Email {
  const org = esc(input.orgName);
  const role = esc(input.roleLabel);
  const subject = `دعوة للانضمام إلى ${input.orgName} - بستان القرآن`;
  const html = emailPage({
    subject,
    title: `دعوة للانضمام إلى ${org}`,
    paragraphs: [
      'السلام عليكم ورحمة الله،',
      `دعاك مدير <b>${org}</b> للانضمام إلى المركز على بستان القرآن بصفة <b>${role}</b>. اضغط الزر التالي، ثم اختر كلمة سر لحسابك (أو أدخل كلمة سرك إن كان لهذا البريد حساب):`,
    ],
    button: 'قبول الدعوة',
    link: input.link,
    note: `الدعوة صالحة ${input.days} أيام، ولهذا البريد فقط. إذا لم تكن تتوقعها، يمكنك تجاهل هذه الرسالة.`,
    footer: `You were invited to join ${org} on Bustan Al-Quran. The invitation is valid for ${input.days} days, for this email only.`,
  });
  const text = `السلام عليكم ورحمة الله،
دعاك مدير ${input.orgName} للانضمام إلى المركز على بستان القرآن بصفة ${input.roleLabel}.
افتح الرابط واختر كلمة سر لحسابك: ${input.link}
الدعوة صالحة ${input.days} أيام، ولهذا البريد فقط.

You were invited to join ${input.orgName} on Bustan Al-Quran: ${input.link}`;
  return { to: input.to, subject, html, text };
}
