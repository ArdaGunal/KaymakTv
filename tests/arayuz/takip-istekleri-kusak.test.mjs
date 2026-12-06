// M725 — gelen takip istekleri oturum kuşağıyla etiketli: hesap değişince önceki hesabın istekleri, yeni okuma
// bitmeden ya da okuma düşse bile ekranda kalmaz; aynı oturumda token yenilemesi listeyi boşaltmaz.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const ertele = () => { let coz, red; const p = new Promise((a, b) => { coz = a; red = b; }); return { p, coz, red }; };

test('Hesap degisince onceki hesabin takip istekleri gorunmez', async t => {
  const dom = domKur(t, { tarayici: true });
  const React = require('react');
  const auth = { accessToken: 'A', isGuest: false };
  let okuma = async () => [{ userId: 'eski-1' }, { userId: 'eski-2' }];
  const load = tsLoader(root, {
    react: { ...React, default: React },
    'react-i18next': { useTranslation: () => ({ t: (k, d) => d ?? k }) },
    '../context/AuthContext': { useAuth: () => auth },
    '../services/api/kaymakSocial': {
      fetchIncomingRequests: () => okuma(), approveIncomingRequest: async () => {}, denyIncomingRequest: async () => {},
      KaymakAramaHatasi: class extends Error {},
    },
    '../utils/confirmDialog': { notify() {} },
    '../store/followStore': { useFollowStore: { getState: () => ({ setIncomingRequestCount() {} }) } },
    '../utils/errorLog': { logError() {} },
  });
  const epoch = load('services/auth/sessionEpoch.ts');
  const { useFollowRequests } = load('hooks/useFollowRequests.ts');
  function Gosterge() {
    const { requests } = useFollowRequests();
    return React.createElement('span', { id: 'istekler' }, requests.map(r => r.userId).join(','));
  }
  const metin = () => dom.document.body.textContent;
  const ciz = async () => {
    await dom.goster(React.createElement(Gosterge, { anahtar: auth.accessToken }));
    await dom.React.act(async () => {});
  };

  await ciz();
  assert.equal(metin(), 'eski-1,eski-2');

  // Aynı oturumda token yenilemesi: yeni okuma sürerken liste boşalmaz (iskelet/titreme yok).
  const yenileme = ertele();
  okuma = () => yenileme.p;
  auth.accessToken = 'A2';
  await ciz();
  assert.equal(metin(), 'eski-1,eski-2', 'Token yenilemesi listeyi silmemeli');
  await dom.React.act(async () => { yenileme.coz([{ userId: 'eski-1' }]); });
  assert.equal(metin(), 'eski-1');

  // Hesap değişimi: çıkış kuşağı ilerletir; yeni hesabın okuması bitmeden eski istekler gizli.
  const yeniOkuma = ertele();
  okuma = () => yeniOkuma.p;
  await dom.React.act(async () => { epoch.oturumKusaginiIlerlet(); });
  auth.accessToken = 'B';
  await ciz();
  assert.equal(metin(), '', 'Onceki hesabin istegi yeni hesapta gorunmemeli');
  // Yeni okuma düşerse de eski liste geri gelmez.
  await dom.React.act(async () => { yeniOkuma.red(new Error('ag')); });
  assert.equal(metin(), '');

  // Yeni hesabın okuması geldiğinde kendi istekleri görünür.
  okuma = async () => [{ userId: 'yeni-1' }];
  auth.accessToken = 'B2';
  await ciz();
  await dom.React.act(async () => {});
  assert.equal(metin(), 'yeni-1');
});
