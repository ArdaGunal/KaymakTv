import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ensureNotificationChannels } from '../channels';
import { getPermissionStatus, requestPermission } from '../permissions';
import { ensurePushPrefsHydrated, usePushPrefsStore } from '../store/usePushPrefsStore';

export function useExistingNotificationPrompt(accessToken: string | null): void {
  const { i18n } = useTranslation('notifications');
  const isHydrated = usePushPrefsStore((state) => state.isHydrated);
  const { masterEnabled, permissionPromptedAt } = usePushPrefsStore((state) => state.prefs);

  useEffect(() => {
    if (accessToken && !isHydrated) void ensurePushPrefsHydrated();
  }, [accessToken, isHydrated]);

  useEffect(() => {
    if (!accessToken || !isHydrated || !masterEnabled || permissionPromptedAt !== null) return;
    let active = true;
    void (async () => {
      if (await getPermissionStatus() !== 'undetermined' || !active) return;
      const language = i18n.resolvedLanguage ?? i18n.language ?? 'en';
      await ensureNotificationChannels(language, i18n.getFixedT(language, 'notifications'));
      if (!active) return;
      usePushPrefsStore.getState().markPermissionPrompted();
      await requestPermission();
    })();
    return () => { active = false; };
  }, [accessToken, i18n, isHydrated, masterEnabled, permissionPromptedAt]);
}
