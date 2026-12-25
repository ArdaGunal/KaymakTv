import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);

/**
 * `secenek.depo`: başka bir `tarayici()`'nın `storage`'ı → iki sekme aynı tarayıcı deposunu paylaşır
 * (modüller, bellek ve oturum kuşağı sekmeye özel kalır). `secenek.navigator`: ör. ortak `locks`.
 */
export function tarayici(t, secenek = {}) {
  // Üretimdeki web AsyncStorage ve secureStorage aynı tarayıcı deposunu kullanır.
  // Bu koşuda depolama için Node'un SQLite motoru, ağ için yerel yanıtlar kullanılır.
  const db = secenek.depo ? null : new DatabaseSync(':memory:');
  db?.exec('CREATE TABLE storage (k TEXT PRIMARY KEY, v TEXT)');
  const storage = secenek.depo ?? {
    getItem: (k) => db.prepare('SELECT v FROM storage WHERE k = ?').get(k)?.v ?? null,
    setItem: (k, v) => db.prepare('INSERT OR REPLACE INTO storage VALUES (?, ?)').run(k, v),
    removeItem: (k) => db.prepare('DELETE FROM storage WHERE k = ?').run(k),
    key: (i) => db.prepare('SELECT k FROM storage ORDER BY rowid LIMIT 1 OFFSET ?').get(i)?.k ?? null,
    get length() { return db.prepare('SELECT count(*) AS n FROM storage').get().n; },
  };
  const eskiWindow = globalThis.window;
  // Web'de bilgi ve onay kutuları `window.alert/confirm`: koşu bunları kaydeder; `onay.cevap` yanıtı seçer.
  const uyarilar = [];
  const onay = { cevap: true, sorulan: [] };
  globalThis.window = {
    localStorage: storage, navigator: { language: "tr-TR" },
    alert: (metin) => { uyarilar.push(String(metin)); },
    confirm: (metin) => { onay.sorulan.push(String(metin)); return onay.cevap; },
  };
  t.after(() => { globalThis.window = eskiWindow; db?.close(); });
  const ag = {
    axios: async (config) => { throw new Error('Beklenmeyen istek ' + config.url); },
    fetch: async (url) => { throw new Error('Beklenmeyen fetch ' + url); },
  };
  const axios = require('axios').create({
    adapter: async (config) => {
      const sonuc = await ag.axios(config);
      const yanit = { config, status: sonuc.status ?? 200, headers: sonuc.headers ?? {}, data: sonuc.data };
      if (yanit.status >= 400) throw new (require('axios').AxiosError)('HTTP ' + yanit.status, undefined, config, undefined, yanit);
      return yanit;
    },
  });
  const asyncStorage = require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage');
  const React = require('react');
  const { renderToString } = require('react-dom/server');
  let etkiler = [];
  const load = tsLoader(root, {
    react: { ...React, default: React, useEffect: (etki) => etkiler.push(etki) },
    '@react-native-community/netinfo': { default: { addEventListener: () => () => {} } },
    'expo-crypto': { randomUUID },
    'expo-router': { useRouter: () => ({ replace() {}, push() {}, back() {} }) },
    'expo-device': {},
    'expo-notifications': {},
    'expo-image': { Image: { clearDiskCache: async () => true, clearMemoryCache: async () => true } },
    axios: { default: axios },
    '@react-native-async-storage/async-storage': asyncStorage,
    '@supabase/supabase-js': require('@supabase/supabase-js'),
    zustand: require('zustand'),
    'react-native': { Platform: { OS: 'web' }, AppState: { addEventListener: () => ({ remove() {} }) } },
    'expo-secure-store': {},
    'react-native-url-polyfill/auto': {},
    'expo-localization': { getLocales: () => [{ languageTag: 'tr-TR' }] },
    i18next: { default: require('i18next').createInstance() },
    'react-i18next': require('react-i18next'),
  }, {
    localStorage: storage, window: globalThis.window, navigator: secenek.navigator, performance, AbortController, Request, Response, Headers, URL,
    fetch: (...args) => ag.fetch(...args),
    process: { env: {
      EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid',
      EXPO_PUBLIC_SUPABASE_URL: 'https://db.invalid',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-test-id',
    } },
  });
  function render(Agac) {
    renderToString(React.createElement(Agac));
    const buTur = etkiler;
    etkiler = [];
    for (const etki of buTur) {
      const kapat = etki();
      if (typeof kapat === 'function') t.after(kapat);
    }
  }
  function authProvider() {
    const { AuthProvider, useAuth } = load('context/AuthContext.tsx');
    let auth;
    function Tuketici() { auth = useAuth(); return null; }
    render(() => React.createElement(AuthProvider, null, React.createElement(Tuketici)));
    return auth;
  }
  return { load, storage, ag, axios, authProvider, render, uyarilar, onay };
}

