import type { SupabaseClient } from '@supabase/supabase-js';
import { isEmail, toLoginEmail } from './login-id';
import { normalizeNationalId } from '@/lib/auth/national-id';
import { staffStrings } from '@/lib/i18n/server';
import type { Dictionary } from '@/lib/i18n/dictionaries/ar';

type AccountStrings = Dictionary['staff']['accounts'];

/** Error whose message is safe (and written) to show the user. */
export class AccountError extends Error {}

interface CallerMembership {
  role: 'admin' | 'teacher' | 'student' | 'guardian';
  permissions: string[] | null;
}

async function membershipOf(admin: SupabaseClient, userId: string, orgId: string): Promise<CallerMembership | null> {
  const { data } = await admin
    .from('organization_members')
    .select('role, permissions')
    .eq('organization_id', orgId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  return (data as CallerMembership | null) ?? null;
}

/** The caller's membership; the platform owner, browsing a center they are not a member of (support
 *  mode), counts as its admin - `owner` only after the caller checked is_platform_owner() with the
 *  user's own session (that check includes the second factor, 0094). */
/** Options only a server action may set, after checking the caller's own session - never read from a
 *  request body (the mobile API passes none). `owner`: is_platform_owner() returned true (support mode). */
export interface CallerOpts {
  owner?: boolean;
}

/** Asks the database, with the user's OWN session, whether they are the platform owner (2FA included, 0094). */
export async function isPlatformOwner(userClient: Pick<SupabaseClient, 'rpc'>): Promise<boolean> {
  const { data } = await userClient.rpc('is_platform_owner');
  return data === true;
}

async function callerOrOwner(admin: SupabaseClient, userId: string, orgId: string, owner?: boolean): Promise<CallerMembership | null> {
  return (await membershipOf(admin, userId, orgId)) ?? (owner ? { role: 'admin', permissions: null } : null);
}

/** The account belongs to this center alone and is not the owner's (0093 _account_only_here). */
export async function onlyHere(admin: SupabaseClient, orgId: string, userId: string): Promise<boolean> {
  const { data, error } = await admin.rpc('_account_only_here', { p_org: orgId, p_user: userId });
  return !error && data === true;
}

function friendlyAuthError(message: string, A: AccountStrings): string {
  if (/already|registered|exists/i.test(message)) return A.idTaken;
  if (/password/i.test(message)) return A.passwordInvalid;
  return A.createFailed;
}

function requirePassword(password: string | undefined, A: AccountStrings): string {
  if (!password || password.length < 8) throw new AccountError(A.passwordShort);
  return password;
}

/** Admins may manage any student; a teacher only in their own circle (or one they assist), with the
 *  students permission, while the center lets teachers manage students. */
async function mayManageCircle(
  admin: SupabaseClient,
  caller: CallerMembership,
  callerId: string,
  orgId: string,
  circle: { id: string; teacher_id: string | null },
  A: AccountStrings,
) {
  if (caller.role === 'teacher') {
    const { data: flag } = await admin
      .from('organization_settings')
      .select('value')
      .eq('organization_id', orgId)
      .eq('key', 'flag_teacher_manage_students')
      .maybeSingle();
    if (flag?.value === 'false') throw new AccountError(A.teacherAddOff);
    if (!(caller.permissions ?? []).includes('students')) throw new AccountError(A.noStudentsPermission);
    if (circle.teacher_id !== callerId) {
      const { data: assist } = await admin.from('circle_assistants').select('user_id').eq('circle_id', circle.id).eq('user_id', callerId).maybeSingle();
      if (!assist) throw new AccountError(A.ownCircleOnly);
    }
  } else if (caller.role !== 'admin') {
    throw new AccountError(A.notAllowed);
  }
}

export interface ProvisionStudentInput {
  orgId: string;
  fullName: string;
  studentCode: string;
  circleId: string;
  password: string;
  /** Optional real email; otherwise the student signs in with the number. */
  email?: string | null;
  birthDate?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  /** National ID (0095), normalised by the caller (lib/auth/national-id.ts); a second way to sign in. */
  nationalId?: string | null;
}

/**
 * Creates a student's login AND record in one step (eqraa's
 * provision_student_account). Admins may add anyone; a teacher only into
 * their own circle, and only while the center allows teachers to manage
 * students (organization_settings.flag_teacher_manage_students).
 */
export async function provisionStudent(admin: SupabaseClient, callerId: string, input: ProvisionStudentInput, opts: CallerOpts = {}) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, opts.owner);
  if (!caller) throw new AccountError(A.notAllowed);

  const fullName = input.fullName?.trim();
  const studentCode = input.studentCode?.trim();
  if (!fullName) throw new AccountError(A.studentNameRequired);
  if (!studentCode) throw new AccountError(A.studentCodeRequired);
  const password = requirePassword(input.password, A);

  const { data: circle } = await admin
    .from('circles')
    .select('id, teacher_id')
    .eq('id', input.circleId)
    .eq('organization_id', input.orgId)
    .maybeSingle();
  if (!circle) throw new AccountError(A.circleRequired);

  await mayManageCircle(admin, caller, callerId, input.orgId, circle, A);

  const { data: org } = await admin.from('organizations').select('slug').eq('id', input.orgId).single();
  if (!org) throw new AccountError(A.noCenter);

  const email = input.email?.trim() ? input.email.trim().toLowerCase() : toLoginEmail(org.slug, studentCode);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created.user) throw new AccountError(friendlyAuthError(createError?.message ?? '', A));
  const userId = created.user.id;

  const undo = async () => {
    await admin.auth.admin.deleteUser(userId);
  };

  const { data: member, error: memberError } = await admin
    .from('organization_members')
    .insert({ organization_id: input.orgId, user_id: userId, role: 'student', status: 'active', invited_by: callerId })
    .select('id')
    .single();
  if (memberError || !member) {
    await undo();
    throw new AccountError(A.linkFailed);
  }

  const { data: student, error: studentError } = await admin
    .from('students_profile')
    .insert({
      organization_id: input.orgId,
      student_code: studentCode,
      full_name: fullName,
      circle_id: input.circleId,
      member_id: member.id,
      birth_date: input.birthDate || null,
      phone: input.phone?.trim() || null,
      whatsapp: input.whatsapp?.trim() || null,
      address: input.address?.trim() || null,
      national_id: normalizeNationalId(input.nationalId) ?? null,
    })
    .select('id')
    .single();
  if (studentError || !student) {
    await undo();
    if (studentError?.code === '23505' && /national/i.test(studentError.message)) throw new AccountError((await staffStrings()).students.nationalIdTaken);
    throw new AccountError(studentError?.code === '23505' ? A.codeTaken : A.studentFailed);
  }

  return { studentId: student.id as string, loginEmail: email, loginId: email.includes('.id.bustan') ? studentCode : email };
}

export interface ProvisionTeacherInput {
  orgId: string;
  fullName: string;
  /** ID number (signs in with number + center code) or a real email. */
  identifier: string;
  password: string;
  phone?: string | null;
  whatsapp?: string | null;
  /** National ID (0095); when the identifier itself is an ID number, that is used. */
  nationalId?: string | null;
}

export async function provisionTeacher(admin: SupabaseClient, callerId: string, input: ProvisionTeacherInput, opts: CallerOpts = {}) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, opts.owner);
  if (caller?.role !== 'admin') throw new AccountError(A.notAllowed);

  const fullName = input.fullName?.trim();
  const identifier = input.identifier?.trim();
  if (!fullName) throw new AccountError(A.teacherNameRequired);
  if (!identifier) throw new AccountError(A.idRequired);
  const password = requirePassword(input.password, A);

  const { data: org } = await admin.from('organizations').select('slug').eq('id', input.orgId).single();
  if (!org) throw new AccountError(A.noCenter);

  const email = toLoginEmail(org.slug, identifier);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created.user) throw new AccountError(friendlyAuthError(createError?.message ?? '', A));

  // a second way in: the national ID (an ID-number login is its own ID)
  const nationalId = normalizeNationalId(input.nationalId) ?? (isEmail(identifier) ? null : normalizeNationalId(identifier));
  const { error: memberError } = await admin.from('organization_members').insert({
    organization_id: input.orgId,
    user_id: created.user.id,
    role: 'teacher',
    status: 'active',
    invited_by: callerId,
    national_id: nationalId,
  });
  if (memberError) {
    await admin.auth.admin.deleteUser(created.user.id);
    if (memberError.code === '23505' && /national/i.test(memberError.message)) throw new AccountError((await staffStrings()).students.nationalIdTaken);
    throw new AccountError(A.linkFailed);
  }

  const contact = { phone: input.phone?.trim() || null, whatsapp: input.whatsapp?.trim() || null };
  if (contact.phone || contact.whatsapp) {
    await admin.from('profiles').update(contact).eq('id', created.user.id);
  }
  return { userId: created.user.id as string, loginEmail: email };
}

export interface ProvisionGuardianInput {
  orgId: string;
  studentId: string;
  fullName: string;
  identifier: string;
  password: string;
  phone?: string | null;
}

/**
 * Creates a guardian login and links it to a student (students_profile.
 * guardian_member_id). Admin only. RLS then limits the guardian to the
 * children linked to them.
 */
export async function provisionGuardian(admin: SupabaseClient, callerId: string, input: ProvisionGuardianInput, opts: CallerOpts = {}) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, opts.owner);
  if (caller?.role !== 'admin') throw new AccountError(A.notAllowed);

  const fullName = input.fullName?.trim();
  const identifier = input.identifier?.trim();
  if (!fullName) throw new AccountError(A.guardianNameRequired);
  if (!identifier) throw new AccountError(A.loginRequired);
  const password = requirePassword(input.password, A);

  const { data: student } = await admin
    .from('students_profile')
    .select('id, guardian_member_id')
    .eq('id', input.studentId)
    .eq('organization_id', input.orgId)
    .maybeSingle();
  if (!student) throw new AccountError(A.noStudent);
  if (student.guardian_member_id) throw new AccountError(A.hasGuardian);

  const { data: org } = await admin.from('organizations').select('slug').eq('id', input.orgId).single();
  if (!org) throw new AccountError(A.noCenter);

  const email = toLoginEmail(org.slug, identifier);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created.user) throw new AccountError(friendlyAuthError(createError?.message ?? '', A));

  const { data: member, error: memberError } = await admin
    .from('organization_members')
    .insert({ organization_id: input.orgId, user_id: created.user.id, role: 'guardian', status: 'active', invited_by: callerId })
    .select('id')
    .single();
  if (memberError || !member) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new AccountError(A.linkFailed);
  }

  const { error: linkError } = await admin
    .from('students_profile')
    .update({ guardian_member_id: member.id })
    .eq('id', input.studentId)
    .eq('organization_id', input.orgId);
  if (linkError) {
    await admin.from('organization_members').delete().eq('id', member.id);
    await admin.auth.admin.deleteUser(created.user.id);
    throw new AccountError(A.guardianLinkFailed);
  }

  if (input.phone?.trim()) {
    await admin.from('profiles').update({ phone: input.phone.trim() }).eq('id', created.user.id);
  }
  return { memberId: member.id as string, loginEmail: email };
}

/** Links an EXISTING guardian (e.g. one with several children) to another student. */
export async function linkGuardian(
  admin: SupabaseClient,
  callerId: string,
  input: { orgId: string; studentId: string; guardianMemberId: string | null },
  opts: CallerOpts = {},
) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, opts.owner);
  if (caller?.role !== 'admin') throw new AccountError(A.notAllowed);

  if (input.guardianMemberId) {
    const { data: guardian } = await admin
      .from('organization_members')
      .select('id')
      .eq('id', input.guardianMemberId)
      .eq('organization_id', input.orgId)
      .eq('role', 'guardian')
      .maybeSingle();
    if (!guardian) throw new AccountError(A.noGuardian);
  }

  const { error } = await admin
    .from('students_profile')
    .update({ guardian_member_id: input.guardianMemberId })
    .eq('id', input.studentId)
    .eq('organization_id', input.orgId);
  if (error) throw new AccountError(A.relinkFailed);
}

/** Admin resets any member's password (students have no real email to recover with). */
export async function resetMemberPassword(
  admin: SupabaseClient,
  callerId: string,
  input: { orgId: string; memberId: string; password: string },
  opts: CallerOpts = {},
) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, opts.owner);
  if (caller?.role !== 'admin') throw new AccountError(A.notAllowed);
  const password = requirePassword(input.password, A);

  const { data: member } = await admin
    .from('organization_members')
    .select('user_id')
    .eq('id', input.memberId)
    .eq('organization_id', input.orgId)
    .maybeSingle();
  if (!member) throw new AccountError(A.noMember);
  // never an account that is also elsewhere (another center, the owner): being a member here
  // is not owning the account (0093)
  if (!(await onlyHere(admin, input.orgId, member.user_id))) throw new AccountError(A.sharedAccount);

  const { error } = await admin.auth.admin.updateUserById(member.user_id, { password });
  if (error) throw new AccountError(A.passwordFailed);
}

/** Random digits for a student's first password: easy to type on a phone, and the login throttle
 *  (0105) stops guessing. */
export function studentPassword(): string {
  const n = new Uint32Array(8);
  crypto.getRandomValues(n);
  return Array.from(n, (v) => String(v % 10)).join('');
}

interface LoginTarget {
  id: string;
  full_name: string;
  student_code: string;
  national_id: string | null;
  member_id: string | null;
}

/** The sign-in account for a student record that has none (imported, or added without a password). */
async function addLogin(admin: SupabaseClient, callerId: string, orgId: string, slug: string, s: LoginTarget, password: string, A: AccountStrings) {
  if (s.member_id) throw new AccountError(A.hasLogin);
  const email = toLoginEmail(slug, s.student_code);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: s.full_name },
  });
  if (createError || !created.user) throw new AccountError(friendlyAuthError(createError?.message ?? '', A));
  const userId = created.user.id;

  const { data: member, error: memberError } = await admin
    .from('organization_members')
    .insert({ organization_id: orgId, user_id: userId, role: 'student', status: 'active', invited_by: callerId })
    .select('id')
    .single();
  if (memberError || !member) {
    await admin.auth.admin.deleteUser(userId);
    throw new AccountError(A.linkFailed);
  }
  // only while it still has none: two admins pressing at once must not leave two accounts
  const { data: linked } = await admin
    .from('students_profile')
    .update({ member_id: member.id })
    .eq('id', s.id)
    .eq('organization_id', orgId)
    .is('member_id', null)
    .select('id');
  if (!linked?.length) {
    await admin.from('organization_members').delete().eq('id', member.id);
    await admin.auth.admin.deleteUser(userId);
    throw new AccountError(A.hasLogin);
  }
  return { loginId: s.student_code };
}

/** One student: from the student's page. */
export async function createStudentLogin(
  admin: SupabaseClient,
  callerId: string,
  input: { orgId: string; studentId: string; password?: string | null; owner?: boolean },
) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, input.owner);
  if (!caller) throw new AccountError(A.notAllowed);
  const password = input.password?.trim() ? requirePassword(input.password.trim(), A) : studentPassword();

  const { data: student } = await admin
    .from('students_profile')
    .select('id, full_name, student_code, national_id, member_id, circle_id')
    .eq('id', input.studentId)
    .eq('organization_id', input.orgId)
    .maybeSingle();
  if (!student) throw new AccountError(A.noStudent);
  if (caller.role !== 'admin') {
    const { data: circle } = await admin.from('circles').select('id, teacher_id').eq('id', student.circle_id).maybeSingle();
    if (!circle) throw new AccountError(A.notAllowed);
    await mayManageCircle(admin, caller, callerId, input.orgId, circle, A);
  }
  const { data: org } = await admin.from('organizations').select('slug').eq('id', input.orgId).single();
  if (!org) throw new AccountError(A.noCenter);

  const { loginId } = await addLogin(admin, callerId, input.orgId, org.slug, student as LoginTarget, password, A);
  return { loginId, password };
}

export interface CreatedLogin {
  id: string;
  name: string;
  circle: string | null;
  loginId: string;
  nationalId: string | null;
  password: string;
}

/** Several students without an account, a few per call: each takes three requests, and a Worker
 *  may make only 50 (the page calls again until none are left). Admins only. */
export async function createMissingStudentLogins(
  admin: SupabaseClient,
  callerId: string,
  input: { orgId: string; skip: string[]; only?: string[]; batch?: number; password?: string | null; owner?: boolean },
) {
  const A = (await staffStrings()).accounts;
  const caller = await callerOrOwner(admin, callerId, input.orgId, input.owner);
  if (caller?.role !== 'admin') throw new AccountError(A.notAllowed);
  // one password for all of them when the admin gives one (easier for young students), else one each
  const shared = input.password?.trim() ? requirePassword(input.password.trim(), A) : null;
  const { data: org } = await admin.from('organizations').select('slug').eq('id', input.orgId).single();
  if (!org) throw new AccountError(A.noCenter);

  let q = admin
    .from('students_profile')
    .select('id, full_name, student_code, national_id, member_id, circles(name)')
    .eq('organization_id', input.orgId)
    .is('member_id', null)
    .eq('status', 'active')
    .order('student_code')
    .limit(Math.min(input.batch ?? 10, 12));
  const skip = input.skip.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  // just these students (the ones an import has just added)
  if (input.only) q = q.in('id', input.only.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500));
  if (skip.length) q = q.not('id', 'in', `(${skip.join(',')})`);
  const { data: rows } = await q;

  const created: CreatedLogin[] = [];
  const failed: { id: string; name: string; error: string }[] = [];
  for (const r of (rows ?? []) as unknown as (LoginTarget & { circles: { name: string } | null })[]) {
    const password = shared ?? studentPassword();
    try {
      const { loginId } = await addLogin(admin, callerId, input.orgId, org.slug, r, password, A);
      created.push({ id: r.id, name: r.full_name, circle: r.circles?.name ?? null, loginId, nationalId: r.national_id, password });
    } catch (e) {
      if (!(e instanceof AccountError)) throw e;
      failed.push({ id: r.id, name: r.full_name, error: e.message });
    }
  }
  return { created, failed, more: (rows ?? []).length > 0 };
}
