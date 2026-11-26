function isoDate(date: Date): string {
  return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export function createInboxDateFormatter(language?: string): (value: string) => string {
  let formatter: Intl.DateTimeFormat | undefined;
  for (const locale of language ? [language, undefined] : [undefined]) {
    try {
      formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
      break;
    } catch {
      // Geçersiz dil etiketi ya da eksik ICU desteği.
    }
  }
  return (value) => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    try {
      return formatter?.format(date) ?? isoDate(date);
    } catch {
      return isoDate(date);
    }
  };
}
