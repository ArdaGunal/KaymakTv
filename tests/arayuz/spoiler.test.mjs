import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const oku = (dosya) => readFileSync(path.join(root, dosya), 'utf8');
const { spoilerAyristir, spoilerMaskele, spoilerVar, spoilerSar, spoilerDenetle } = tsLoader(root)('utils/spoiler.ts');
const sol = 'a'.repeat(493);
const tersCizgi = String.fromCharCode(92);
const sag = 'b'.repeat(498);
const duz = (metin) => ({ tur: 'metin', metin });
const gizli = (metin) => ({ tur: 'spoiler', metin });

const tablo = [
  ['boş metin', '', [], ''],
  ['düz metin ve tek çizgi', 'düz | metin', [duz('düz | metin')], 'düz | metin'],
  ['tek parça', 'a ||bir|| b', [duz('a '), gizli('bir'), duz(' b')], 'a [spoiler] b'],
  ['baş ve sondaki parçalar', '||baş|| ara ||son||', [gizli('baş'), duz(' ara '), gizli('son')], '[spoiler] ara [spoiler]'],
  ['kapanmayan işaret', '||bir|| ve ||yarım', [gizli('bir'), duz(' ve ||yarım')], '[spoiler] ve ||yarım'],
  ['yalnız kapanmayan işaret', 'önce ||sonra', [duz('önce ||sonra')], 'önce ||sonra'],
  ['boş çift', '||||', [duz('||||')], '||||'],
  ['beyaz boşluk', 'a ||  || b', [duz('a ||  || b')], 'a ||  || b'],
  ['boş çiftten sonra spoiler', '||||||SIR||', [duz('||||'), gizli('SIR')], '||||[spoiler]'],
  ['boşluk çiftinden sonra spoiler', '||  ||||SIR||', [duz('||  ||'), gizli('SIR')], '||  ||[spoiler]'],
  ['boş çiftlerin arasında düz metin', '||||SIR||||', [duz('||||SIR||||')], '||||SIR||||'],
  ['üç çizgi', '|||x|||', [gizli('|x'), duz('|')], '[spoiler]|'],
  ['çok satır', '||bir\nik i||', [gizli('bir\nik i')], '[spoiler]'],
  ['emoji ve Türkçe', 'önce 🫣 ||İğüş😀|| sonra', [duz('önce 🫣 '), gizli('İğüş😀'), duz(' sonra')], 'önce 🫣 [spoiler] sonra'],
  ['yalnız spoiler', '||sır||', [gizli('sır')], '[spoiler]'],
  ['bitişik parçalar', '||a||||b||', [gizli('a'), gizli('b')], '[spoiler][spoiler]'],
  ['kaçış yok', tersCizgi + '||sır||', [duz(tersCizgi), gizli('sır')], tersCizgi + '[spoiler]'],
  ['1000 karakter', sol + '||12345||' + sag, [duz(sol), gizli('12345'), duz(sag)], sol + '[spoiler]' + sag],
];

for (const [ad, girdi, parcalar, maske] of tablo) {
  test('ayrıştırıcı · ' + ad, () => {
    if (ad === '1000 karakter') assert.equal(girdi.length, 1000);
    assert.equal(JSON.stringify(spoilerAyristir(girdi)), JSON.stringify(parcalar));
    assert.equal(spoilerMaskele(girdi), maske);
    assert.equal(spoilerVar(girdi), parcalar.some((parca) => parca.tur === 'spoiler'));
  });
}

test('spoilerSar seçimi sarar, imleçte ve sonda ekler, iç metni seçer', () => {
  const sar = (s, a, b, p) => JSON.parse(JSON.stringify(spoilerSar(s, { start: a, end: b }, p)));
  assert.deepEqual(sar('😀İzle', 2, 6), { metin: '😀||İzle||', secim: { start: 4, end: 8 } });
  assert.deepEqual(sar('ab', 1, 1), { metin: 'a||spoiler||b', secim: { start: 3, end: 10 } });
  assert.deepEqual(sar('ab', 2, 2, 'sır'), { metin: 'ab||sır||', secim: { start: 4, end: 7 } });
});

test('eşleşmeyen ayraç ve boş çift uyarı üretir', () => {
  for (const metin of ['x || y ||SIR||', '||||', '||  ||', '||||SIR||||', '||  ||||||||SIR||']) {
    assert.equal(spoilerDenetle(metin), true, metin);
  }
  assert.equal(spoilerMaskele('x || y ||SIR||'), 'x [spoiler]SIR||');
  assert.equal(spoilerDenetle('||SIR||'), false);
  assert.equal(spoilerDenetle('tek | ayraç'), false);
});

test('spoilerSar yeniden basışta kaldırır, kesişen parçaları sınırlarından birleştirir', () => {
  const sar = (metin, start, end) => spoilerSar(metin, { start, end });
  const ilk = sar('SIR', 0, 3);
  assert.equal(spoilerSar(ilk.metin, ilk.secim).metin, 'SIR');
  assert.equal(sar('||SIR||', 0, 7).metin, 'SIR');
  assert.equal(sar('||SIR|| ve ||DİĞER||', 4, 4).metin, 'SIR ve ||DİĞER||');
  assert.equal(sar('a ||SIR|| b', 0, 11).metin, '||a SIR b||');
  assert.equal(sar('a ||SIR|| ve ||BİR|| b', 5, 18).metin, 'a ||SIR ve BİR|| b');
  assert.equal(sar('x || y ||SIR||', 0, 14).metin, 'x || y ||SIR||');
});

test('tohumlu 2500 metinde ardışık üç düzenleme yalnız bilerek çözülen parçayı açabilir', () => {
  let tohum = 0xdec4f;
  const rastgele = (sinir) => {
    tohum = (Math.imul(tohum, 1664525) + 1013904223) >>> 0;
    return Math.floor(tohum / 2 ** 32 * sinir);
  };
  const sinirlar = (metin) => {
    const araliklar = [];
    let at = 0;
    for (const parca of spoilerAyristir(metin)) {
      if (parca.tur === 'spoiler') {
        araliklar.push({ start: at, end: at + parca.metin.length + 4, icerik: parca.metin });
        at += 4;
      }
      at += parca.metin.length;
    }
    return araliklar;
  };
  let korunan = 0;
  let degisen = 0;
  for (let tur = 0; tur < 2500; tur++) {
    // Her içerik harfi metinde tekil. Çıktıda görülmesi konuma bağlı kalmadan sızıntı gösterir.
    let metin = Array.from({ length: 10 + rastgele(20) }, (_, i) => (
      ['|', '||', '||||', ' ', '\n', ''][rastgele(6)] + String.fromCharCode(0x410 + i)
    )).join('');
    for (let adim = 0; adim < 3; adim++) {
      const a = rastgele(metin.length + 1);
      const b = rastgele(3) === 0 ? a : rastgele(metin.length + 1);
      const bas = Math.min(a, b);
      const son = Math.max(a, b);
      const koru = sinirlar(metin).filter(({ start, end }) => (
        !(bas === start && son === end) && !(bas >= start + 2 && son <= end - 2)
      ));
      const sonuc = spoilerSar(metin, { start: bas, end: son }, 'yer');
      const maske = spoilerMaskele(sonuc.metin);
      const yeniGizliler = sinirlar(sonuc.metin);
      for (const { icerik } of koru) {
        assert.ok(yeniGizliler.some((parca) => parca.icerik.includes(icerik)), JSON.stringify({ tur, adim, metin, bas, son, sonuc }));
        for (const harf of icerik.match(/[\u0410-\u042d]/g) ?? []) {
          assert.ok(!maske.includes(harf), JSON.stringify({ tur, adim, metin, bas, son, sonuc }));
          korunan++;
        }
      }
      assert.equal(sonuc.metin.replace(/[^\u0410-\u042d]/g, ''), metin.replace(/[^\u0410-\u042d]/g, ''));
      if (sonuc.metin !== metin) degisen++;
      metin = sonuc.metin;
    }
  }
  assert.ok(korunan > 2000 && degisen > 1000, JSON.stringify({ korunan, degisen }));
});

// Gizli parçanın ekrandaki karşılığı: her görünür karakter U+2007, boşluk ve satır sonu korunur (gerçek harf yok).
const serit = (metin) => metin.replace(/[^ \n]/g, '\u2007');

async function bilesenOrtami(t, kaynaklar) {
  const dom = domKur(t);
  const i18n = require('i18next').createInstance();
  await i18n.init({ lng: 'tr', defaultNS: 'feed', resources: { tr: { feed: JSON.parse(oku('locales/tr/feed.json')) } } });
  const reactI18next = require('react-i18next');
  const { React, nativeWeb } = dom;
  let sonrakiKare = 0;
  const kareler = new Map();
  const ortam = {
    react: { ...React, default: React }, 'react-native': nativeWeb, 'react-i18next': reactI18next,
    // SVG çizicisi test edilen metnin veya etkileşimin parçası değil.
    './icons': { EyeOff: () => React.createElement('svg', { 'aria-hidden': 'true' }) },
  };
  const zaman = {
    requestAnimationFrame: (is) => { kareler.set(++sonrakiKare, is); return sonrakiKare; },
    cancelAnimationFrame: (id) => kareler.delete(id),
  };
  const load = tsLoader(root, ortam, zaman);
  const mutasyonYukle = tsLoader(root, ortam, zaman, kaynaklar);
  const h = React.createElement;
  const kareyiBitir = () => React.act(() => {
    const isler = [...kareler.values()];
    kareler.clear();
    isler.forEach((is) => is());
  });
  return { ...dom, h, load, mutasyonYukle, kareyiBitir, goster: (cocuk) => dom.goster(h(reactI18next.I18nextProvider, { i18n }, cocuk)) };
}

test('gerçek bileşen iki perdeyi ayrı açar, diğer parçayı gizli tutar ve değişen metni sıfırlar', async (t) => {
  const { document, dugumler, goster, tikla, h, load, nativeWeb } = await bilesenOrtami(t);
  const SpoilerMetin = load('components/SpoilerMetin.tsx').default;
  const etiket = JSON.parse(oku('locales/tr/feed.json'));
  const yerTutucular = () => dugumler().filter((d) => d.getAttribute('aria-label') === etiket.inlineSpoilerReveal);
  const agac = () => JSON.stringify(dugumler().map((d) => ({ metin: d.data, nitelikler: d.attributes })));
  let detay = 0;
  const gosterMetin = (metin) => goster(h(SpoilerMetin, { metin, perde: true, onPressText: () => detay++ }));
  await gosterMetin('giriş ||GİZLİ-BİR|| ve ||GİZLİ-İKİ||');
  assert.equal(document.body.textContent, etiket.spoilerReveal);
  assert.doesNotMatch(agac(), /GİZLİ|giriş/);
  await tikla(dugumler().find((d) => d.getAttribute('role') === 'button'));
  assert.equal(document.body.textContent, 'giriş ' + serit('GİZLİ-BİR') + ' ve ' + serit('GİZLİ-İKİ'));
  assert.equal(yerTutucular().length, 2);
  const siniflar = yerTutucular()[0].getAttribute('class').split(' ');
  const css = nativeWeb.StyleSheet.getSheet().textContent;
  assert.ok(siniflar.some((sinif) => css.match(new RegExp('\\.' + sinif + '\\{[^}]*user-select:\\s*none[;}]'))));
  assert.doesNotMatch(agac(), /GİZLİ/);
  await tikla(yerTutucular()[0]);
  assert.equal(document.body.textContent, 'giriş GİZLİ-BİR ve ' + serit('GİZLİ-İKİ'));
  assert.equal(detay, 0);
  assert.doesNotMatch(agac(), /GİZLİ-İKİ/);
  // Aç / kapat: açık parçaya yeniden dokununca tekrar sansürlenir, gerçek metin ağaçtan çıkar.
  const aciklar = () => dugumler().filter((d) => d.getAttribute('aria-label') === etiket.inlineSpoilerHide);
  assert.equal(aciklar().length, 1);
  await tikla(aciklar()[0]);
  assert.equal(document.body.textContent, 'giriş ' + serit('GİZLİ-BİR') + ' ve ' + serit('GİZLİ-İKİ'));
  assert.doesNotMatch(agac(), /GİZLİ/);
  assert.equal(detay, 0);
  await tikla(yerTutucular()[0]);
  assert.equal(document.body.textContent, 'giriş GİZLİ-BİR ve ' + serit('GİZLİ-İKİ'));
  await gosterMetin('yeni ||YENİ-GİZLİ||');
  assert.equal(document.body.textContent, etiket.spoilerReveal);
  await tikla(dugumler().find((d) => d.getAttribute('role') === 'button'));
  assert.equal(document.body.textContent, 'yeni ' + serit('YENİ-GİZLİ'));
  assert.doesNotMatch(agac(), /YENİ-GİZLİ|GİZLİ-BİR/);

  const acik = (metin) => goster(h(SpoilerMetin, { metin }));
  await acik('||ESKİ||');
  await tikla(yerTutucular()[0]);
  assert.equal(document.body.textContent, 'ESKİ');
  await acik('||YENİ||');
  assert.equal(document.body.textContent, serit('YENİ'));
  assert.doesNotMatch(agac(), /ESKİ|YENİ/);
});

test('iç içe RNW Text dokunuşu parçayı açar, onPress kaldırılınca üst öğe tetiklenir', async (t) => {
  const dosya = 'components/SpoilerMetin.tsx';
  const kaynak = oku(dosya);
  const mutasyon = kaynak.replaceAll('onPress={() => parcayiDegistir(sira)}', '');
  assert.notEqual(mutasyon, kaynak);
  const { document, dugumler, goster, tikla, h, load, mutasyonYukle } = await bilesenOrtami(t, {
    [path.join(root, dosya)]: mutasyon,
  });
  const Mutasyon = mutasyonYukle(dosya).default;
  const SpoilerMetin = load(dosya).default;

  async function denetle(Bilesen, anahtar) {
    let ust = 0;
    await goster(h(Bilesen, { key: anahtar, metin: 'a ||SIR||', onPressText: () => ust++ }));
    const yerTutucu = dugumler().find((d) => d.getAttribute('role') === 'button');
    await tikla(yerTutucu.parentNode);
    assert.equal(ust, 1, 'üst RNW Text tıklanabiliyor');
    await tikla(yerTutucu);
    assert.deepEqual({ ust, govde: document.body.textContent }, { ust: 1, govde: 'a SIR' });
  }
  await denetle(SpoilerMetin, 'gercek');
  await assert.rejects(denetle(Mutasyon, 'mutasyon'), {
    code: 'ERR_ASSERTION',
    actual: { ust: 2, govde: 'a ' + serit('SIR') },
  });
});

test('gerçek RNW editörü seçimi izler, sarar, çözer ve seçimi serbest bırakır', async (t) => {
  const { React, nativeWeb, document, dugumler, goster, tikla, sec, h, load, kareyiBitir, yaz } = await bilesenOrtami(t);
  const { useSpoilerEditor } = load('hooks/useSpoilerEditor.ts');
  const { default: SpoilerDugmesi, SpoilerUyarisi } = load('components/SpoilerDugmesi.tsx');
  const etiket = JSON.parse(oku('locales/tr/feed.json'));
  const disRef = React.createRef();
  const secimler = [];
  function Editor({ ilk }) {
    const [metin, setMetin] = React.useState(ilk);
    const { girdiProps, spoilerEkle, uyari, degismedi, uzunluk } = useSpoilerEditor(metin, setMetin, disRef);
    React.useLayoutEffect(() => { secimler.push(girdiProps.selection); });
    return h(React.Fragment, null,
      h(nativeWeb.TextInput, { ...girdiProps, multiline: true, value: metin }),
      h(SpoilerDugmesi, { onPress: spoilerEkle }),
      h(SpoilerUyarisi, { gorunur: uyari, degismedi }),
      h(nativeWeb.Text, null, uzunluk),
    );
  }
  const dugme = () => dugumler().find((d) => d.getAttribute('aria-label') === etiket.inlineSpoilerInsertLabel);
  await goster(h(Editor, { key: 'duz', ilk: '  a SIR z  ' }));
  const input = disRef.current;
  assert.equal(input, dugumler().find((d) => d.nodeName === 'TEXTAREA'));
  assert.ok(document.body.textContent.endsWith('7'));
  await sec(input, 4, 7);
  await tikla(dugme());
  assert.equal(input.value, '  a ||SIR|| z  ');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [6, 9]);
  assert.equal(document.activeElement, input);
  await tikla(dugme());
  assert.equal(input.value, '  a SIR z  ');
  await kareyiBitir();
  assert.equal(secimler.at(-1), undefined);
  await sec(input, 3, 3);
  await tikla(dugme());
  assert.equal(input.value, '  a||spoiler|| SIR z  ');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [5, 12]);
  await kareyiBitir();
  assert.equal(secimler.at(-1), undefined);
  await sec(input, 0, 0);
  assert.equal(input.selectionStart, 0);
  await goster(h(Editor, { key: 'uyari', ilk: 'x || y ||SIR||' }));
  assert.ok(document.body.textContent.includes(etiket.inlineSpoilerUnmatched));
  assert.notEqual(disRef.current, input);

  await t.test('değişiklik yapmayan basış ipucu verir, yeni seçim veya yazı ipucunu kapatır', async () => {
    const ipucuVar = () => document.body.textContent.includes(etiket.inlineSpoilerCannotInsert);
    for (const [ilk, start, end] of [['a   b', 1, 4], ['a|SIR', 2, 5], ['||SIR||', 1, 1]]) {
      await goster(h(Editor, { key: ilk, ilk }));
      const girdi = disRef.current;
      assert.equal(ipucuVar(), false);
      await sec(girdi, start, end);
      await tikla(dugme());
      assert.equal(girdi.value, ilk);
      assert.equal(ipucuVar(), true, ilk);
      await sec(girdi, start, end);
      assert.equal(ipucuVar(), true, 'aynı seçim ipucunu kapatmaz');
      await sec(girdi, 0, 0);
      assert.equal(ipucuVar(), false, 'yeni seçim ipucunu kapatır');
      await sec(girdi, start, end);
      await tikla(dugme());
      assert.equal(ipucuVar(), true);
      await yaz(girdi, ilk + '!');
      assert.equal(girdi.value, ilk + '!');
      assert.equal(ipucuVar(), false, 'yazınca ipucu kapanır');
    }
    await goster(h(Editor, { key: 'bos-cift', ilk: '||||SIR||||' }));
    assert.ok(document.body.textContent.includes(etiket.inlineSpoilerUnmatched));
  });

  await goster(null);
  assert.equal(disRef.current, null);
});

const icerikAlanlari = new Set(['note', 'body', 'text']);
const metinNitelikleri = new Set(['accessibilityLabel', 'title', 'text', 'message']);
// Katalog, takvim ve sabit arayüz metinlerinden gelen, kullanıcı girdisi olmayan değerler.
const yerlesikMetinler = new Map([
  ['components/EpisodeCard.web.tsx', ['airStatus.text']],
  ['components/EpisodeCardActions.tsx', ['airStatus.text']],
  ['components/movies/MovieCard.web.tsx', ['airStatus.text']],
  ['components/movies/MovieCardMobile.tsx', ['airStatus.text']],
  ['components/ExpandableText.tsx', ['text', 'text.substring(0, limit)']],
  ['components/LoadFailedState.tsx', ['text']],
  ['components/devPanel/EmptyState.tsx', ['text']],
  ['components/public/LegalDocument.tsx', ['section.text']],
  ['components/reviews/WriteReviewSheet.tsx', ['hint.text']],
  ['components/rules/KuralOnayiHost.tsx', ['bolum.text']],
  ['components/settings/LegalTermsModal.tsx', ['section.text']],
  ['features/feed/components/ReportContentModal.tsx', ['notice.text']],
]);

function hamMetinIhlalleri(dosya, kaynak) {
  const agac = ts.createSourceFile(dosya, kaynak, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const ihlaller = [];
  const yerlesik = yerlesikMetinler.get(dosya.replaceAll(path.sep, '/')) ?? [];
  const ham = (n) => {
    if (yerlesik.includes(n.getText(agac))) return false;
    if (ts.isConditionalExpression(n)) return ham(n.whenTrue) || ham(n.whenFalse);
    if (ts.isCallExpression(n) && n.expression.getText(agac) === 'spoilerMaskele') return false;
    if (ts.isPropertyAccessExpression(n)) {
      return n.name.text !== 'length' && (icerikAlanlari.has(n.name.text) || ham(n.expression));
    }
    if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression)) {
      return icerikAlanlari.has(n.argumentExpression.text) || ham(n.expression);
    }
    if (ts.isIdentifier(n)) return icerikAlanlari.has(n.text);
    return ts.forEachChild(n, (cocuk) => !ts.isJsxElement(cocuk) && !ts.isJsxSelfClosingElement(cocuk) && ham(cocuk) || undefined) ?? false;
  };
  const tara = (n) => {
    if (ts.isJsxExpression(n) && n.expression) {
      let metinAlani = false;
      if (ts.isJsxAttribute(n.parent)) {
        const etiket = n.parent.parent.parent.tagName.getText(agac);
        metinAlani = etiket !== 'SpoilerMetin' && metinNitelikleri.has(n.parent.name.getText(agac));
      } else {
        let ust = n.parent;
        while (ust && !(ts.isJsxElement(ust) && ust.openingElement.tagName.getText(agac) === 'Text')) ust = ust.parent;
        metinAlani = Boolean(ust);
      }
      if (metinAlani && ham(n.expression)) ihlaller.push(agac.getLineAndCharacterOfPosition(n.getStart(agac)).line + 1);
    }
    ts.forEachChild(n, tara);
  };
  tara(agac);
  return ihlaller;
}

function tsxDosyalari(dizin) {
  return readdirSync(path.join(root, dizin)).flatMap((ad) => {
    const yol = path.join(dizin, ad);
    if (statSync(path.join(root, yol)).isDirectory()) return tsxDosyalari(yol);
    return yol.endsWith('.tsx') ? [yol] : [];
  });
}

test('ham içerik Text veya metin niteliklerine sızmaz ve yedi mutasyon yakalanır', () => {
  const dizinler = ['features', 'components', 'app'];
  const ihlaller = dizinler.flatMap(tsxDosyalari).flatMap((dosya) => hamMetinIhlalleri(dosya, oku(dosya)).map((satir) => dosya + ':' + satir));
  assert.deepEqual(ihlaller, []);
  const yorum = 'features/feed/components/FeedCommentItem.tsx';
  const gercek = oku(yorum);
  for (const kacak of ['<Text>{text}</Text>', '<Text>{item?.body}</Text>', '<Text accessibilityLabel={activity.note} />', '<X text={note} />',
    '<Text>{comment.body}</Text>', '<X title={farkli?.text} />', '<X message={item["body"]} />']) {
    const mutasyon = gercek.replace('<SpoilerMetin metin={comment.body} perde={!!comment.spoiler} style={styles.text} />', kacak);
    assert.notEqual(mutasyon, gercek);
    assert.equal(hamMetinIhlalleri(yorum, mutasyon).length, 1, kacak);
  }
  assert.deepEqual(hamMetinIhlalleri(yorum, '<X title={spoilerMaskele(item?.body)} />'), []);
  assert.deepEqual(hamMetinIhlalleri(yorum, '<TextInput value={item?.body} />'), []);
});

test('paylaşım gövdesi sabit çeviri ve bağlantıdan oluşur', () => {
  const eylem = oku('features/feed/hooks/useActivityActions.tsx');
  assert.ok(eylem.includes("paylasHedefi({ tur: 'activity', id: activity.id }, t('shareActivityMsg'))"));
  assert.ok(oku('hooks/usePaylasim.ts').includes('Clipboard.setStringAsync(url)'));
});
