export function akisYazimHataAnahtari(hata: unknown) {
  const e = hata as { durum?: number; status?: number; response?: { status?: number } } | null;
  switch (e?.durum ?? e?.status ?? e?.response?.status) {
    case 403: return 'feed:writeForbidden';
    case 404: return 'feed:writeNotFound';
    case 409: return 'feed:writeConflict';
    case 410: return 'feed:writeRetired';
    case 429: return 'feed:writeRateLimit';
    case 503: return 'feed:writeMaintenance';
  }
}
