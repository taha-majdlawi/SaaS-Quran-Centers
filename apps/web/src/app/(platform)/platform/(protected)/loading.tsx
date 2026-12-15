import { FullScreenLoader } from '@/components/seedling-loader';
import { getI18n } from '@/lib/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return <FullScreenLoader label={t.client.loading} />;
}
