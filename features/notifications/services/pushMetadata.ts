import * as Application from 'expo-application';
import { getCalendars, getLocales } from 'expo-localization';

export type PushMetadata = {
  build?: number;
  tz: string;
  dil: string;
  bolge?: string;
  yetenekler?: ['sunucu_bildirim_v1'];
};

function ianaTimeZone(value: string | null | undefined): string | undefined {
  if (!value || /^[+-]/.test(value)) return;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return;
  }
}

export function readPushMetadata(language: string): PushMetadata {
  const rawBuild = Application.nativeBuildVersion;
  const build = rawBuild && /^\d+$/.test(rawBuild) ? Number(rawBuild) : undefined;
  const tz = ianaTimeZone(getCalendars()[0]?.timeZone)
    ?? ianaTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? 'UTC';
  const region = getLocales()[0]?.regionCode?.toUpperCase();
  return {
    ...(build !== undefined && build <= 2147483647 ? { build } : {}),
    tz,
    dil: /^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?$/i.test(language) ? language : 'en',
    ...(region && /^[A-Z]{2}$/.test(region) ? { bolge: region } : {}),
  };
}
