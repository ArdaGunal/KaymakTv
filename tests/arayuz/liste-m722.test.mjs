// M722 liste deneyimi: varsayılan açık + Trakt içe alma gizli kalır, iyimser yerinde silme (kaydırma korunur),
// düzenleme kipinde toplu çıkarma, ⋮ menüsünden gizlilik, «Listeye Ekle» çekmecesinde kota ve + düğmesi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beklet, dugme, hataCevabi, id, kapali, kaynak, kutu, liste, listeOgesi, menudenSec, ortam, raf } from './liste-ortam.mjs';

const sahip = { id: id(9), username: 'sahip', display_name: null, avatar_url: null };
const ogeler = [listeOgesi('movie', 1, 11, 'Birinci', 1), listeOgesi('movie', 2, 12, 'İkinci', 2), listeOgesi('movie', 3, 13, 'Üçüncü', 3)];
const metinDugumu = (dom, metin) => dom.dugumler().find(n => n.nodeType === 3 && n.data === metin);

async function detay(t, { cikar, kalan = ogeler } = {}) {
  let silindi = new Set();
  const ortamlar = await ortam(t, async (yol, b) => {
    if (yol === '/list/mine') return raf([liste(1)]);
    if (yol === '/list/detail') {
      const o = kalan.filter(x => !silindi.has(x.kaymak_id)).map((x, i) => ({ ...x, sira: i + 1 }));
      return { liste: liste(1, { sahip, oge_sayisi: o.length }), ogeler: o, sonraki_imlec: null };
    }
    if (yol === '/list/item/remove') {
      const sonuc = cikar ? await cikar(b) : { silindi: true };
      if (sonuc.success !== false) silindi.add(b.kaymakId);
      return sonuc;
    }
    if (yol === '/list/update') return { liste: liste(1, b.degisim) };
    assert.fail(yol);
  }, { web: true });
  await ortamlar.goster(ortamlar.load('screens/KaymakListeDetayScreen.tsx').default);
  return ortamlar;
}

test('Yeni liste varsayılan herkese açık; içe alma istemciden gizlilik göndermez', async t => {
  const { load } = await ortam(t, () => ({}), { web: true });
  assert.equal(load('components/lists/ListeFormAlanlari.tsx').BOS_LISTE_FORMU.gizlilik, 'herkes');
  // Trakt'tan içe alınan liste SQL'de 'gizli' başlar; istemci içe alma yolu gizlilik alanı taşımamalı.
  assert.doesNotMatch(kaynak('services/lists/listeAktarimi.ts'), /gizlilik/);
  assert.match(kaynak('components/lists/ListeFormAlanlari.tsx'), /t\('listeGizle'\)/);
});

test('Silinen satır istekten önce yerinde kalkar, diğer satırların DOM düğümü korunur', async t => {
  const istek = beklet();
  const { dom, i18n, istekler } = await detay(t, { cikar: () => istek.promise });
  const birinci = metinDugumu(dom, 'Birinci');
  const silDugmeleri = () => dom.dugumler().filter(n => n.getAttribute('aria-label') === i18n.t('media:listeOgeCikar'));
  assert.equal(silDugmeleri().length, 3, 'Web: her satırda üstüne gelince beliren silme düğmesi');
  await dom.tikla(silDugmeleri()[1]);
  assert.ok(!dom.document.body.textContent.includes('İkinci'), 'Satır sunucu yanıtı beklenmeden kalkmalı');
  assert.strictEqual(metinDugumu(dom, 'Birinci'), birinci, 'Liste yeniden bağlanmamalı (kaydırma konumu)');
  await dom.React.act(async () => { istek.coz({ silindi: true }); });
  assert.deepEqual(istekler.filter(r => r.yol === '/list/item/remove').map(r => r.body.kaymakId), [ogeler[1].kaymak_id]);
  assert.ok(!dom.document.body.textContent.includes('İkinci'));
  assert.strictEqual(metinDugumu(dom, 'Birinci'), birinci, 'Yenileme sonrası da aynı düğüm');
});

test('Silme isteği düşerse satır geri gelir ve uyarı görünür', async t => {
  const { dom, i18n } = await detay(t, { cikar: () => hataCevabi('sunucu_hatasi', { status: 500 }) });
  const sil = dom.dugumler().filter(n => n.getAttribute('aria-label') === i18n.t('media:listeOgeCikar'))[0];
  await dom.tikla(sil);
  assert.ok(dom.document.body.textContent.includes('Birinci'), 'Düşen silmede satır geri konmalı');
  assert.ok(dom.dugumler().some(n => n.getAttribute('role') === 'alert'), 'Hata uyarısı gösterilmeli');
});

test('Düzenleme kipinde seçilenler sırayla çıkarılır, «Bitti» kipi kapatır', async t => {
  const { dom, i18n, istekler } = await detay(t);
  await menudenSec(dom, i18n, 'media:listeIcerikSirala');
  assert.equal(dom.dugumler().filter(n => n.getAttribute('aria-label') === i18n.t('media:listeOgeCikar')).length, 0,
    'Düzenleme kipinde tek satır silme düğmesi yok');
  await dom.tikla(kutu(dom, 'Birinci'));
  await dom.tikla(kutu(dom, 'Üçüncü'));
  assert.ok(dom.document.body.textContent.includes(i18n.t('media:listeSecildi', { count: 2 })));
  await dom.tikla(dugme(dom, i18n.t('media:listeSecilenleriCikar')));
  assert.deepEqual(istekler.filter(r => r.yol === '/list/item/remove').map(r => r.body.kaymakId),
    [ogeler[0].kaymak_id, ogeler[2].kaymak_id]);
  assert.ok(!dom.document.body.textContent.includes('Birinci') && !dom.document.body.textContent.includes('Üçüncü'));
  assert.ok(dom.document.body.textContent.includes('İkinci'));
  await dom.tikla(dugme(dom, i18n.t('media:listeBitti')));
  assert.ok(!dugme(dom, i18n.t('media:listeBitti')));
});

test('⋮ menüsünden «Listeyi gizle» tek alanlı güncelleme gönderir', async t => {
  const { dom, i18n, istekler } = await detay(t);
  await menudenSec(dom, i18n, 'media:listeGizle');
  assert.deepEqual(istekler.find(r => r.yol === '/list/update').body.degisim, { gizlilik: 'gizli' });
});

for (const [sayi, dolu] of [[1, false], [3, true]]) {
  test(`Listeye Ekle (${sayi} liste): kota yalnız dolunca, + düğmesi sınırda pasif`, async t => {
    const { dom, goster, load, i18n } = await ortam(t, yol => yol === '/list/mine'
      ? raf(Array.from({ length: sayi }, (_, i) => liste(i + 1))) : { kaymak_id: null, listeler: [] }, { web: true });
    await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
    const kota = i18n.t('media:listeKota', { toplam: sayi, sinir: 3 });
    assert.equal(dom.document.body.textContent.includes(kota), dolu, `${sayi} liste: kota metni`);
    assert.equal(kapali(dugme(dom, i18n.t('media:createNewList'))), dolu, `${sayi} liste: + düğmesi`);
    assert.equal(dom.dugumler().filter(n => n.getAttribute('role') === 'checkbox').length, sayi);
    assert.ok(!dugme(dom, i18n.t('common:close')), 'Ayrı «Kapat» satırı yok');
  });
}
