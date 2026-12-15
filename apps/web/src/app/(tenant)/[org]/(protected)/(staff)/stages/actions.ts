'use server';

import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { deleteErrorMessage } from '@/lib/db-errors';
import { logAudit } from '@/lib/audit/log';
import { staffStrings } from '@/lib/i18n/server';

function readStageFields(formData: FormData) {
  const sortOrder = formData.get('sortOrder') as string;
  return {
    name: (formData.get('name') as string)?.trim(),
    code: (formData.get('code') as string)?.trim() || null,
    sort_order: sortOrder ? Number(sortOrder) : 0,
  };
}

export async function createStage(formData: FormData) {
  const orgId = formData.get('orgId') as string;
  const fields = readStageFields(formData);

  const supabase = await createClient();
  const { error } = await supabase.from('stages').insert({ organization_id: orgId, ...fields });

  if (error) {
    const message = error.code === '23505' ? (await staffStrings()).stages.taken : error.message;
    return redirect(`/stages/new?error=${encodeURIComponent(message)}` as never);
  }

  return redirect('/stages');
}

export async function updateStage(formData: FormData) {
  const id = formData.get('id') as string;
  const fields = readStageFields(formData);

  const supabase = await createClient();
  const { error } = await supabase.from('stages').update(fields).eq('id', id);

  if (error) {
    const message = error.code === '23505' ? (await staffStrings()).stages.taken : error.message;
    return redirect(`/stages/${id}?error=${encodeURIComponent(message)}` as never);
  }

  return redirect('/stages');
}

export async function deleteStage(formData: FormData) {
  const id = formData.get('id') as string;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: stage } = await supabase.from('stages').select('organization_id').eq('id', id).maybeSingle();

  const { data: removed, error: delError } = await supabase.from('stages').delete().eq('id', id).select('id');
  if (delError || !removed?.length) return redirect(`/stages/${id}?error=${encodeURIComponent(await deleteErrorMessage(delError))}` as never);

  if (stage && user) {
    await logAudit(supabase, {
      organizationId: stage.organization_id,
      actorId: user.id,
      action: 'delete',
      entityTable: 'stages',
      entityId: id,
    });
  }

  return redirect('/stages');
}
