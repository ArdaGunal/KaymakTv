// M722 liste deneyimi: varsayılan açık + Trakt içe alma gizli kalır, iyimser yerinde silme (kaydırma korunur),
// düzenleme kipinde toplu çıkarma, ⋮ menüsünden gizlilik ve «Listeye Ekle» seçicisi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beklet, dugme, hataCevabi, id, kapali, kaymakId, kaynak, kutu, liste, listeOgesi, menudenSec, ortam, raf } from './liste-ortam.mjs';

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
  test(`Listeye Ekle (${sayi} liste): yeni liste eylemi sınırda pasif`, async t => {
    const { dom, goster, load, i18n, istekler } = await ortam(t, yol => yol === '/list/mine'
      ? raf(Array.from({ length: sayi }, (_, i) => liste(i + 1))) : { kaymak_id: null, listeler: [] }, { web: true });
    let kapandi = 0;
    await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() { kapandi++; }, mediaId: 12, mediaType: 'movie' });
    const kota = i18n.t('media:listeKota', { toplam: sayi, sinir: 3 });
    assert.equal(dom.document.body.textContent.includes(kota), dolu, `${sayi} liste: kota metni`);
    const yeni = dugme(dom, i18n.t('media:createNewList'));
    assert.equal(kapali(yeni), dolu, `${sayi} liste: yeni liste düğmesi`);
    assert.equal(dom.dugumler().filter(n => n.getAttribute('role') === 'checkbox').length, sayi);
    if (dolu) {
      await dom.tikla(yeni);
      assert.equal(dugme(dom, i18n.t('media:listeOlusturKisa')), undefined);
      assert.equal(istekler.filter(r => r.yol === '/list/create').length, 0);
    }
    await dom.tikla(dugme(dom, i18n.t('common:close')));
    assert.equal(kapandi, 1);
  });
}

test('Listeye Ekle: misafir mesajı görünür ve API çağrılmaz', async t => {
  const { dom, goster, load, istekler, i18n } = await ortam(t, yol => assert.fail(yol), { web: true, misafir: true });
  await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
  assert.ok(dom.document.body.textContent.includes(i18n.t('common:guestRestrictedMessage')));
  assert.equal(dugme(dom, i18n.t('media:createNewList')), undefined);
  const kaydet = dugme(dom, i18n.t('media:listeSeciciKaydet'));
  assert.ok(kapali(kaydet));
  await dom.tikla(kaydet);
  assert.ok(!dom.dugumler().some(n => n.getAttribute('role') === 'checkbox'));
  assert.deepEqual(istekler, []);
});

test('Listeye Ekle: dolu listeye ekleme kapalı, dolu listeden çıkarma açık', async t => {
  const kanonikId = kaymakId('movie', 1);
  const { dom, goster, load, istekler, i18n } = await ortam(t, yol => {
    if (yol === '/list/mine') return raf([liste(1, { oge_sayisi: 200 }), liste(2, { oge_sayisi: 200 })]);
    if (yol === '/list/memberships') return { kaymak_id: kanonikId, listeler: [id(2)] };
    assert.equal(yol, '/list/membership');
    return { kaymak_id: kanonikId, eklenen: [], cikarilan: [id(2)], listeler: [] };
  }, { web: true });
  await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
  assert.ok(kapali(kutu(dom, liste(1).ad)));
  assert.ok(!kapali(kutu(dom, liste(2).ad)));
  await dom.tikla(kutu(dom, liste(1).ad));
  assert.equal(istekler.filter(r => r.yol === '/list/membership').length, 0);
  await dom.tikla(kutu(dom, liste(2).ad));
  assert.equal(kutu(dom, liste(2).ad).getAttribute('aria-checked'), 'false');
  await dom.tikla(kutu(dom, liste(2).ad));
  assert.ok(kapali(dugme(dom, i18n.t('media:listeSeciciKaydet'))), 'Mevcut üyeliğin işareti geri alınabilir');
  await dom.tikla(kutu(dom, liste(2).ad));
  await dom.tikla(dugme(dom, i18n.t('media:listeSeciciKaydet')));
  assert.deepEqual(istekler.filter(r => r.yol === '/list/membership').map(r => r.body.listIds), [[]]);
  assert.equal(kutu(dom, liste(2).ad).getAttribute('aria-checked'), 'false');
});

test('Listeye Ekle: yeni liste seçili açılır ve üyelik yalnız Kaydet ile yazılır', async t => {
  const yeni = liste(2, { ad: 'Yeni liste', oge_sayisi: 0 });
  let olustu = false;
  const kanonikId = kaymakId('movie', 1);
  const { dom, goster, load, istekler, i18n } = await ortam(t, (yol, b) => {
    if (yol === '/list/mine') return raf(olustu ? [liste(1), yeni] : [liste(1)]);
    if (yol === '/list/memberships') return { kaymak_id: kanonikId, listeler: [id(1)] };
    if (yol === '/list/create') {
      assert.equal(b.ad, yeni.ad);
      olustu = true;
      return { liste: yeni };
    }
    assert.equal(yol, '/list/membership');
    return { kaymak_id: kanonikId, eklenen: [id(2)], cikarilan: [], listeler: [id(1), id(2)] };
  }, { web: true });
  await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
  await dom.tikla(dugme(dom, i18n.t('media:createNewList')));
  const olustur = () => dugme(dom, i18n.t('media:listeOlusturKisa'));
  assert.ok(kapali(olustur()));
  const input = dom.dugumler().find(n => n.tagName === 'INPUT' && n.getAttribute('aria-label') === i18n.t('media:listeAd'));
  assert.ok(input);
  await dom.yaz(input, yeni.ad);
  assert.ok(!kapali(olustur()));
  await dom.tikla(olustur());
  assert.equal(kutu(dom, yeni.ad)?.getAttribute('aria-checked'), 'true');
  assert.equal(istekler.filter(r => r.yol === '/list/membership').length, 0);
  await dom.tikla(dugme(dom, i18n.t('media:listeSeciciKaydet')));
  assert.deepEqual(istekler.filter(r => r.yol === '/list/membership').map(r => r.body.listIds), [[id(1), id(2)]]);
  assert.equal(istekler.filter(r => r.yol === '/list/create').length, 1);
});

const heroProps = {
  type: 'movie', data: { title: 'Film', ids: { trakt: 12 } },
  poster: null, backdrop: null, trailerId: null, userRating: null,
  onRate() {}, onRemoveRating() {}, onToggleWatchlist() {},
};

function listeIkonunuDogrula(dom, i18n, etkin) {
  const dugum = dugme(dom, i18n.t(etkin ? 'media:listedeListeleriDuzenle' : 'media:addToList'));
  assert.ok(dugum, 'Liste düğmesinin etiketi üyelik durumunu söylemeli');
  assert.ok(dom.dugumler(dugum).some(n => n.getAttribute('data-icon') === (etkin ? 'list-check' : 'list-plus')));
  return dugum;
}

for (const [durum, masaustu] of [['üyelik', true], ['boş', false], ['hata', true], ['misafir', false]]) {
  test(`Yapım başlığında liste ikonu (${durum})`, async t => {
    const { dom, goster, load, istekler, i18n } = await ortam(t, yol => {
      if (yol === '/list/mine') return raf([liste(1)]);
      assert.equal(yol, '/list/memberships');
      if (durum === 'hata') return hataCevabi('sunucu_hatasi');
      return { kaymak_id: kaymakId('movie', 1), listeler: durum === 'üyelik' ? [id(1)] : [] };
    }, { web: true, masaustu, misafir: durum === 'misafir' });
    await goster(load('components/MediaHero.tsx').default, heroProps);
    listeIkonunuDogrula(dom, i18n, durum === 'üyelik');
    assert.equal(istekler.filter(r => r.yol === '/list/memberships').length, durum === 'misafir' ? 0 : 1);
  });
}

test('Başlık ve pencere üyelik okumasını paylaşır; kaydetme ve listeden çıkarma ikonu günceller', async t => {
  const ilkOkuma = beklet();
  const ikinciOkuma = beklet();
  const film = listeOgesi('movie', 1, 12, 'Film', 1);
  let listede = false;
  let okumaSayisi = 0;
  const { dom, goster, load, istekler, i18n } = await ortam(t, async (yol, b) => {
    if (yol === '/list/mine') return raf([liste(1)]);
    if (yol === '/list/memberships') {
      if (++okumaSayisi === 1) await ilkOkuma.promise;
      if (okumaSayisi === 2) await ikinciOkuma.promise;
      return { kaymak_id: film.kaymak_id, listeler: listede ? [id(1)] : [] };
    }
    if (yol === '/list/membership') {
      assert.deepEqual(b.listIds, [id(1)]);
      listede = true;
      return { kaymak_id: film.kaymak_id, eklenen: [id(1)], cikarilan: [], listeler: [id(1)] };
    }
    if (yol === '/list/detail') return {
      liste: liste(1, { sahip, oge_sayisi: Number(listede) }), ogeler: listede ? [film] : [], sonraki_imlec: null,
    };
    assert.equal(yol, '/list/item/remove');
    listede = false;
    return { degisti: true };
  }, { web: true });
  const Hero = load('components/MediaHero.tsx').default;
  const Detay = load('screens/KaymakListeDetayScreen.tsx').default;
  const { createElement: h } = dom.React;
  const Sayfa = ({ detay }) => [h(Hero, { key: 'hero', ...heroProps }), detay && h(Detay, { key: 'detay' })];
  await goster(Sayfa, { detay: false });
  await dom.tikla(listeIkonunuDogrula(dom, i18n, false));
  assert.equal(okumaSayisi, 1, 'Pencere, başlığın bekleyen okumasını paylaşmalı');
  await dom.React.act(async () => { ilkOkuma.coz(); });
  await dom.tikla(kutu(dom, liste(1).ad));
  listeIkonunuDogrula(dom, i18n, false);
  await dom.tikla(dugme(dom, i18n.t('media:listeSeciciKaydet')));
  const etkinIkon = listeIkonunuDogrula(dom, i18n, true);
  assert.equal(okumaSayisi, 1, 'Yazım yanıtı ikonu yeniden okumadan güncellemeli');
  await dom.tikla(etkinIkon);
  assert.equal(okumaSayisi, 2, 'Pencere her açılışta üyeliği tazelemeli (kayıt tüm kümeyi yazar)');
  listeIkonunuDogrula(dom, i18n, true);
  assert.ok(kapali(dugme(dom, i18n.t('media:listeSeciciKaydet'))), 'Tazeleme bitmeden kayıt yapılamaz');
  await dom.React.act(async () => { ikinciOkuma.coz(); });
  assert.equal(kutu(dom, liste(1).ad).getAttribute('aria-checked'), 'true');
  await dom.tikla(dugme(dom, i18n.t('common:close')));
  await goster(Sayfa, { detay: true });
  await dom.tikla(dom.dugumler().find(n => n.getAttribute('aria-label') === i18n.t('media:listeOgeCikar')));
  listeIkonunuDogrula(dom, i18n, false);
  assert.equal(okumaSayisi, 3);
  assert.equal(istekler.filter(r => r.yol === '/list/item/remove').length, 1);
});

test('Listeye Ekle: kimlik henüz çözülmediyse kayıt sahibinin rafını raftaki satırdan geçersiz kılar', async t => {
  const kanonikId = kaymakId('movie', 1);
  const { dom, goster, load, i18n } = await ortam(t, yol => {
    if (yol === '/list/mine') return raf([liste(1)]);
    if (yol === '/list/memberships') return { kaymak_id: kanonikId, listeler: [] };
    assert.equal(yol, '/list/membership');
    return { kaymak_id: kanonikId, eklenen: [id(1)], cikarilan: [], listeler: [id(1)] };
  }, { web: true, benimId: null });
  const { useKaymakListeStore } = load('store/kaymakListeStore.ts');
  const anahtar = 'user:' + liste(1).sahip_id;
  useKaymakListeStore.setState(s => ({ kayitlar: { ...s.kayitlar, [anahtar]: { veri: raf([liste(1)]) } } }));
  await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
  await dom.tikla(kutu(dom, liste(1).ad));
  await dom.tikla(dugme(dom, i18n.t('media:listeSeciciKaydet')));
  assert.equal(useKaymakListeStore.getState().kayitlar[anahtar]?.bayat, true, 'user:<sahip> rafı bayat işaretlenmeli');
});
