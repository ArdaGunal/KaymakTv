import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { get } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import express from 'express';

const sunucuDosyasi = new URL('../../server.js', import.meta.url);
const require = createRequire(sunucuDosyasi);
const { PLAY_STORE_URL } = require('./utils/constants.ts');
const kaynak = readFileSync(sunucuDosyasi, 'utf8');
const baslangic = kaynak.indexOf('const CSP_POLICY =');
const rota = kaynak.indexOf("app.get('/indir', require('./server/indirYonlendir'))");
const statik = kaynak.indexOf('app.use(express.static(');
const spa = kaynak.indexOf("res.sendFile(path.join(__dirname, 'dist', 'index.html'))");

test('server.js, /indir rotasini web basliklarindan sonra ve statik dosyalar ile SPA oncesinde baglar', () => {
  assert.ok(baslangic >= 0 && baslangic < rota && rota < statik && statik < spa);
});

test('/indir HTTP yonlendirmeleri', async (t) => {
  const app = express();
  app.use((_req, res, next) => {
    res.vary('Origin');
    next();
  });

  // Ana sunucuyu baslatmadan gercek web basliklarini ve rota baglamasini kur.
  runInNewContext(kaynak.slice(baslangic, statik), { app, require });
  const sunucu = app.listen(0, '127.0.0.1');
  t.after(() => sunucu[Symbol.asyncDispose]());
  await once(sunucu, 'listening');
  const adres = `http://127.0.0.1:${sunucu.address().port}/indir`;

  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
  const instagram = 'Mozilla/5.0 (Linux; aNdRoId 15; Pixel 9; wv) AppleWebKit/537.36 Instagram 380.0.0.0';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15';
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
  const sorgu = '?u=https://ornek.com';

  for (const [ad, userAgent, hedef, method = 'GET', ek = ''] of [
    ['Android', android, PLAY_STORE_URL],
    ['Android Instagram (karisik harf)', instagram, PLAY_STORE_URL],
    ['iPhone', iphone, '/'],
    ['iPad (Mac kimligi)', ipad, '/'],
    ['Windows', windows, '/'],
    ['Bos User-Agent', '', '/'],
    ['Android HEAD', android, PLAY_STORE_URL, 'HEAD'],
    ['iPhone HEAD', iphone, '/', 'HEAD'],
    ['Android sorgu ve baslikla', android, PLAY_STORE_URL, 'GET', sorgu],
    ['Windows sorgu ve baslikla', windows, '/', 'GET', sorgu],
  ]) {
    await t.test(ad, async () => {
      const headers = { 'User-Agent': userAgent };
      if (ek) headers['X-Forwarded-Host'] = 'ornek.com';
      const yanit = await fetch(adres + ek, { method, headers, redirect: 'manual', signal: AbortSignal.timeout(5000) });
      const govde = await yanit.text();
      assert.equal(yanit.status, 302);
      assert.equal(yanit.headers.get('Location'), hedef);
      assert.equal(yanit.headers.get('Cache-Control'), 'no-store');
      const vary = yanit.headers.get('Vary')?.toLowerCase().split(/,\s*/) ?? [];
      assert.ok(vary.includes('origin'), 'Vary, onceki Origin degerini korumali');
      assert.ok(vary.includes('user-agent'), 'Vary, User-Agent degerini icermeli');
      assert.equal(yanit.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.equal(yanit.headers.get('X-Frame-Options'), 'DENY');
      assert.equal(yanit.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
      assert.equal(yanit.headers.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
      assert.equal(yanit.headers.get('Strict-Transport-Security'), 'max-age=15552000');
      assert.match(yanit.headers.get('Content-Security-Policy') ?? '', /^default-src 'self';/);
      if (method === 'HEAD') assert.equal(govde, '');
    });
  }

  await t.test('User-Agent basligi yok', async () => {
    // fetch varsayilan olarak User-Agent ekler. node:http baslik eklemez ve yonlendirmeyi izlemez.
    const istek = get(adres, { signal: AbortSignal.timeout(5000) });
    const [yanit] = await once(istek, 'response');
    yanit.resume();
    await once(yanit, 'end');
    assert.equal(yanit.statusCode, 302);
    assert.equal(yanit.headers.location, '/');
  });
});
