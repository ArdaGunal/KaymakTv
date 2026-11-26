import { ensureNotificationChannels } from '../channels';
import { requestPermission } from '../permissions';

export async function requestNotificationPermission(
  language: string, translate: (key: string) => string, isCurrent = () => true,
) {
  if (!await ensureNotificationChannels(language, translate)) {
    throw new Error('Bildirim kanalları hazırlanamadı');
  }
  return isCurrent() ? requestPermission() : null;
}
