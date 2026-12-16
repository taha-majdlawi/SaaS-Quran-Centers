-- Deleting a student removed only the student record: the sign-in account stayed a member of the
-- center (role student), so the owner's console still listed them while the center's own list did
-- not. Now the membership goes with the record, from the website and the app alike.

create or replace function public._student_deleted_drop_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.member_id is not null then
    delete from public.organization_members
     where id = old.member_id
       and organization_id = old.organization_id
       and role = 'student';
  end if;
  return old;
end;
$$;

revoke all on function public._student_deleted_drop_membership() from public, anon, authenticated;

drop trigger if exists z_student_deleted_drop_membership on public.students_profile;
create trigger z_student_deleted_drop_membership
  after delete on public.students_profile
  for each row execute function public._student_deleted_drop_membership();

-- The ones left behind before this: a student membership whose account is a number account of
-- that center (made together with a student record, never on its own) and no record points to it.
delete from public.organization_members m
 using auth.users u
 where u.id = m.user_id
   and m.role = 'student'
   and u.email like '%.id.bustan-alquran.com'
   and not exists (select 1 from public.students_profile sp where sp.member_id = m.id);
