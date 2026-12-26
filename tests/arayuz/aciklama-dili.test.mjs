import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

// Dizi/film detay açıklaması uygulama dilinde, yoksa İngilizce (K-63/4). Açıklama başlıkla AYNI TMDB yanıtından
// gelir (ek istek yok); çeviri yoksa alan dönmez, Trakt'ın İngilizce metni kalır. Gerçek servis + gerçek kanca,
// sahte TMDB ve küçük sahte React (durum + etki).
const root = fileURLToPath(new URL('../..', import.meta.url));
const tur = () => new Promise((r) => setImmediate(r));

function ortam() {
  const istekler = [];
  let yanit = () => ({});
  const i18n = { language: 'tr' };
  const hucre = []; let i = 0; let etkiler = [];
  const degisti = (a, b) => !a || a.some((x, k) => !Object.is(x, b[k]));
  const react = {
    useState: (ilk) => { const k = i++; if (!(k in hucre)) hucre[k] = { v: ilk }; return [hucre[k].v, (v) => { hucre[k].v = v; }]; },
    useMemo: (f) => f(),
    useEffect: (f, d) => { const k = i++; if (degisti(hucre[k]?.d, d)) { hucre[k]?.temiz?.(); hucre[k] = { d }; etkiler.push([k, f]); } },
  };
  const load = tsLoader(root, {
    react,
    'react-i18next': { useTranslation: () => ({ i18n }) },
    './tmdbApi': { fetchFromTmdb: async (yol, p) => { istekler.push([yol, p.language]); return { data: await yanit(yol, p) }; } },
  });
  const { getTmdbBasliklari } = load('services/tmdbBasliklari.ts');
  const { useTmdbBasliklari } = load('hooks/useTmdbBasliklari.ts');
  /** Kancayı bir kez çizer, etkileri çalıştırır. */
  const ciz = (yapim, t = 'tv') => {
    i = 0; const sonuc = useTmdbBasliklari(yapim, t);
    const e = etkiler; etkiler = [];
    for (const [k, f] of e) hucre[k].temiz = f();
    return sonuc;
  };
  return { istekler, i18n, getTmdbBasliklari, ciz, yanitla: (f) => { yanit = f; } };
}

const trakt = (tmdb = 11) => ({ title: 'Dark', overview: 'English summary from Trakt.', ids: { trakt: 1, tmdb } });
const tmdbVeri = (overview) => ({ name: 'Dark', original_name: 'Dark', original_language: 'de', poster_path: '/a.jpg', ...(overview === undefined ? {} : { overview }) });

test('servis: TR dolu → açıklama; boş, boşluk, metin değil ya da İngilizce → alan HİÇ yok', async () => {
  const o = ortam();
  o.yanitla(() => tmdbVeri('  Türkçe açıklama.  '));
  assert.equal((await o.getTmdbBasliklari(11, 'tv', 'tr')).overview, 'Türkçe açıklama.');
  for (const deger of ['', '   ', null, 42, undefined]) {
    o.yanitla(() => tmdbVeri(deger));
    const v = await o.getTmdbBasliklari(11, 'tv', 'tr');
    assert.equal('overview' in v, false, JSON.stringify(deger));
  }
  o.yanitla(() => tmdbVeri('English from TMDB'));
  assert.equal('overview' in (await o.getTmdbBasliklari(11, 'movie', 'en')), false, 'İngilizcede Trakt metni kalır');
  o.yanitla(() => { throw new Error('500'); });
  assert.equal(await o.getTmdbBasliklari(11, 'tv', 'tr'), null);
});

test('kanca: TR dolu → Türkçe; TR boş ve TMDB hatası → Trakt İngilizcesi; istek sayısı artmaz', async () => {
  const o = ortam();
  o.yanitla(() => tmdbVeri('Türkçe açıklama.'));
  const yapim = trakt();
  assert.equal(o.ciz(yapim).overview, 'English summary from Trakt.', 'gelene kadar Trakt metni, ekran beklemez');
  await tur();
  assert.equal(o.ciz(yapim).overview, 'Türkçe açıklama.');
  o.ciz(yapim); o.ciz(yapim); await tur();
  assert.deepEqual(o.istekler, [['/tv/11', 'tr-TR']], 'başlıkla tek istek, ek istek yok');

  const b = ortam();
  b.yanitla(() => tmdbVeri(''));
  b.ciz(trakt(12)); await tur();
  assert.equal(b.ciz(trakt(12)).overview, 'English summary from Trakt.', 'TR boş → İngilizce');
  const c = ortam();
  c.yanitla(() => { throw new Error('ağ'); });
  c.ciz(trakt(13)); await tur();
  assert.equal(c.ciz(trakt(13)).overview, 'English summary from Trakt.', 'TMDB hatası → İngilizce');
});

test('kanca: dil ve yapım değişince eski dilin / yapımın metni kalmaz', async () => {
  const o = ortam();
  o.yanitla((yol, p) => tmdbVeri(p.language === 'tr-TR' ? 'Türkçe ' + yol : 'English ' + yol));
  const a = trakt(11);
  o.ciz(a); await tur();
  assert.equal(o.ciz(a).overview, 'Türkçe /tv/11');
  o.i18n.language = 'en';
  assert.equal(o.ciz(a).overview, 'English summary from Trakt.', 'İngilizceye geçince Türkçe kalmaz');
  await tur();
  assert.equal(o.ciz(a).overview, 'English summary from Trakt.', 'İngilizcede Trakt metni');
  o.i18n.language = 'tr';
  o.ciz(a); await tur();
  assert.equal(o.ciz(a).overview, 'Türkçe /tv/11');
  const b = { ...trakt(22), overview: 'Other English.' };
  assert.equal(o.ciz(b).overview, 'Other English.', 'başka yapıma geçince öncekinin metni kalmaz');
  await tur();
  assert.equal(o.ciz(b).overview, 'Türkçe /tv/22');
});
