// v1.0.4 · Ç7 kabul 3: başka hesapla girişte önce sorulur; vazgeçilirse oturum yazılmaz (Google ve Trakt yolu).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { uuidA, belge } from './google-oturum-yardimci.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const ortak = (olay, cevap) => ({
  react: { useState: (x) => [x, () => {}], useRef: (current) => ({ current }), useLayoutEffect: (f) => { f(); }, useCallback: (f) => f },
  'expo-router': { useRouter: () => ({ replace: () => olay.push('rota') }) },
  'react-i18next': { useTranslation: () => ({ t: (k) => k }) },
  '../context/AuthContext': { useAuth: () => ({ saveGoogleSession: async () => olay.push('oturum'), saveTokens: async () => olay.push('kasa') }) },
  './useBekleyenIsOnayi': { useBaskaHesapOnayi: () => async (sahip) => { olay.push(`sor:${sahip}`); return cevap; } },
  '../utils/errorLog': { logError: (_, e) => { throw e; }, logWarning: () => {} },
});

for (const cevap of [false, true]) {
  test(`Google girişi · onay ${cevap ? 'verildi → oturum' : 'yok → oturum yazılmaz, hesap açılmaz'}`, async () => {
    const durumlar = [
      [{ status: 'linked', userId: uuidA, kasaGirisi: { erisim: 'e', kaymakOturum: belge(uuidA) } }, `sor:${uuidA}`, 'kasa'],
      [{ status: 'linked', userId: uuidA, traktLinked: false, sessionToken: belge(uuidA) }, `sor:${uuidA}`, 'oturum'],
      [{ status: 'linked', traktLinked: false, sessionToken: belge(uuidA) }, `sor:${uuidA}`, 'oturum'],
      [{ status: 'unlinked' }, 'sor:yeni', 'create_new'],
    ];
    for (const [kontrol, soru, yazim] of durumlar) {
      const olay = [];
      const { girisYap } = tsLoader(root, {
        ...ortak(olay, cevap),
        '../services/api/googleAuth': {
          checkGoogleAccount: async () => kontrol,
          createGoogleOnlyAccount: async () => { olay.push('create_new'); return { sessionToken: belge(uuidA) }; },
        },
        '../services/auth/cikisTemizligi': { googleOturumunuKapat: () => olay.push('google-kapat') },
      })('hooks/useGoogleHesapGiris.ts').useGoogleHesapGiris({ current: true });
      await girisYap('idToken');
      assert.equal(olay[0], soru, JSON.stringify(olay));
      assert.equal(olay.includes(yazim), cevap, JSON.stringify(olay));
      if (!cevap) assert.deepEqual(olay.filter((o) => ['kasa', 'oturum', 'create_new', 'rota'].includes(o)), []);
    }
  });

  test(`Trakt girişi · onay ${cevap ? 'verildi → saveTokens' : 'yok → saveTokens yok'}`, async () => {
    const olay = [];
    const tamamla = tsLoader(root, {
      ...ortak(olay, cevap),
      '../services/api/traktKasa': { kasaBiletiniBirak: () => {} },
      '../services/auth/traktOturumu': { girisOturumuAc: async () => ({ kaymakOturum: belge(uuidA), userId: uuidA }) },
      '../services/auth/traktHesapKilidi': { traktHesapKilidiDenetle: async () => ({ durum: 'tamam' }) },
      '../utils/confirmDialog': { notify: () => {} },
      './useGoogleTraktLink': { useGoogleTraktLink: () => ({ completeIfPending: async () => {} }) },
      './useTraktBaglamaTamamla': { useTraktBaglamaTamamla: () => async () => false },
    })('hooks/useTraktGirisiniTamamla.ts').useTraktGirisiniTamamla(() => {});
    await tamamla({ erisim: 'trakt-erisim', kasaBileti: 'bilet', kimlik: {} });
    assert.deepEqual(olay, cevap ? [`sor:${uuidA}`, 'kasa', 'rota'] : [`sor:${uuidA}`]);
  });
}
