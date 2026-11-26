import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { logWarning } from '../../utils/errorLog';

const CHANNELS = ['episodes', 'premieres', 'movies', 'social'] as const;
let installed: { language: string; result: Promise<boolean> } | undefined;

async function install(translate: (key: string) => string): Promise<boolean> {
  const results = await Promise.all(CHANNELS.map(async (id) => {
    try {
      const channel = await Notifications.setNotificationChannelAsync(id, {
        name: translate(`channels.${id}.name`),
        description: translate(`channels.${id}.description`),
        importance: id === 'premieres'
          ? Notifications.AndroidImportance.HIGH : Notifications.AndroidImportance.DEFAULT,
      });
      return channel?.id === id;
    } catch {
      logWarning('notifications.channels', new Error(`Kanal kurulamadı: ${id}`));
      return false;
    }
  }));
  return results.every(Boolean);
}

export function ensureNotificationChannels(
  language: string, translate: (key: string) => string,
): Promise<boolean> {
  if (Platform.OS !== 'android' || (typeof Platform.Version === 'number' && Platform.Version < 26)) {
    return Promise.resolve(true);
  }
  if (installed?.language === language) return installed.result;
  const result = Promise.resolve(installed?.result).then(() => install(translate)).then((ready) => {
    if (!ready && installed?.result === result) installed = undefined;
    return ready;
  });
  installed = { language, result };
  return result;
}
