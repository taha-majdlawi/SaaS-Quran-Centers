'use server';

import { redirect } from '@/lib/platform/redirect';
import { safeNext } from '@/lib/auth/next';
import { createClient } from '@/lib/supabase/server';
import { accountKey, loginBlocked, loginFailed, loginSucceeded, requestIp, tooManyAuthRequests } from '@/lib/auth/throttle';
import { TOO_MANY_REQUESTS } from '@/lib/rate-limit';

export async function signInToPlatform(formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  // the console is Arabic-only
  if (await tooManyAuthRequests()) {
    return redirect(`/login?error=${encodeURIComponent(TOO_MANY_REQUESTS.ar)}`);
  }

  const supabase = await createClient();

  const account = accountKey('platform', email ?? '');
  const ip = await requestIp();
  if (await loginBlocked(account, ip)) {
    return redirect(`/login?error=${encodeURIComponent('محاولات كثيرة خاطئة. حاول مرة أخرى بعد ١٥ دقيقة')}`);
  }

  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });

  if (signInError || !signInData.user) {
    await loginFailed(account, ip);
    return redirect(`/login?error=${encodeURIComponent('البريد الإلكتروني أو كلمة السر غير صحيحة')}`);
  }

  await loginSucceeded(account);

  const { data: owner } = await supabase
    .from('platform_owners')
    .select('user_id')
    .eq('user_id', signInData.user.id)
    .maybeSingle();

  if (!owner) {
    await supabase.auth.signOut();
    return redirect(`/login?error=${encodeURIComponent('حسابك ليس من مالكي المنصة')}`);
  }

  // a full address on admin.{ROOT_DOMAIN} (lib/platform/redirect.ts); the console's layout asks for the code next
  return redirect(safeNext(formData.get('next')) ?? '/');
}
