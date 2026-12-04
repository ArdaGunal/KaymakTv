// ==========================================================================
// ARAYUZ — M424: takip istegi reddi SATIRI SILER ("sessiz duvar" kalkti)
// ==========================================================================
// URUN KARARI (kullanici, 2026-09-21): *"Kullaniciya yalan soyleyen UX
// yapilari her zaman sorun cikarir. Tacizi engellemenin durust ve sektor
// standardi yolu ENGELLE'dir."*
//
// Eski tasarim reddi `state='denied'` yaparak satiri BIRAKIYORDU ve isteyen
// kisi ekraninda SONSUZA DEK "onay bekliyor" goruyordu. Dort kusur uretmisti:
//   1. "Geri cek" denied satirda SESSIZCE hicbir sey yapmiyordu
//   2. Hedef reddini geri alamiyordu (liste ve RPC yalniz pending goruyor)
//   3. Bayat satir hesap acilip kapaninca duvari yeniden kuruyordu
//   4. Istemcide cozulmeyen yerel kayit kaliyordu
//
// Bu takim sunucu durumu ve istemci takip istegi gorunumunu denetler.
// Worker tarafi `kaymaktv-feedback-worker/test/social.spec.js`te.
//
// Cikti ASCII (tests/yardimci.js kurali).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const { baslat } = yardimci;
const T = baslat('ARAYUZ TAKIP ISTEGI (M424)', { kokOneki: 'arayuz-istek-' });
const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const oku = (...y) => fs.readFileSync(path.join(KOK, ...y), 'utf8');

// ─────────────────────────────────────────────────────────────────────────
T.H('Migration 059 — duvarlari kaldiriyor ve kolonu dusuruyor');
const m = oku('supabase', 'schema', '059_ret_siler.sql');
T.ok('Mevcut denied satirlar SILINIYOR (kilitli kullanicilar kurtuluyor)',
  /DELETE FROM follow_requests WHERE state = 'denied';/.test(m));
T.ok('state kolonu ve CHECK dusuyor',
  /DROP CONSTRAINT IF EXISTS follow_requests_durum/.test(m)
  && /DROP COLUMN IF EXISTS state/.test(m));
T.ok('Indeks tek kolonla yeniden kuruluyor',
  /CREATE INDEX IF NOT EXISTS idx_follow_requests_target\s*\n?\s*ON follow_requests\(target_id\)/.test(m));
T.ok('Tek islem (BEGIN/COMMIT)', /BEGIN;/.test(m) && /COMMIT;/.test(m));
T.ok('Idempotent (IF EXISTS kullaniliyor)', (m.match(/IF EXISTS/g) || []).length >= 2);
// 🔴 KOLONA BAKAN FONKSIYONLAR: kolon dusunce gövdesinde `state` gecen her
// fonksiyon CALISMA ANINDA patlar. Ikisi de 059'da yeniden taniminlaniyor.
T.ok('approve_follow_request yeniden tanimlanmis ve state sarti kalkmis',
  /CREATE OR REPLACE FUNCTION public\.approve_follow_request/.test(m)
  && !/AND state\s*=\s*'pending'/.test(m));
T.ok('gizliligi_ayarla yeniden tanimlanmis (acigA gecince bekleyenleri onaylar)',
  /CREATE OR REPLACE FUNCTION public\.gizliligi_ayarla/.test(m));
T.ok('Iki fonksiyonun yetkisi ROLLERIN ADIYLA geri aliniyor (M405 dersi)',
  (m.match(/FROM PUBLIC, anon, authenticated;/g) || []).length === 2
  && (m.match(/GRANT EXECUTE[\s\S]*?TO service_role;/g) || []).length === 2);
T.ok('PostgREST sema onbellegi tazeleniyor', /NOTIFY pgrst, 'reload schema';/.test(m));

// ─────────────────────────────────────────────────────────────────────────
T.H('Istemci — dugme durumu sunucudan geliyor, tahmin YOK');
const kanca = oku('hooks', 'useFollowState.ts');
// 2b3: takip/istek durumu `followStore.takipDurumunuDegistir`'de sunucu yanıtından okunur.
const takipDeposu = oku('store', 'followStore.ts');
T.ok('Durum sunucunun yanitindan (takip/istek) okunuyor',
  /durum === ["']istek["'] \? ["']pending["'] : ["']following["']/.test(takipDeposu));
T.ok('Misafir kapisi var', /guestRestrictedMessage/.test(kanca));

T.H('Rozet TTL ve kutu bos durumu');
const graphCalls = [];
const graph = { incomingRequestCount: 1, fetchFollowGraph: (...args) => graphCalls.push(args) };
const emptyInbox = { rows: [], next: null, unread: 0, busy: false, loaded: true, error: null };
let screenInbox;
const renderInbox = (props) => screenInbox(props);
const react = {
  createElement: (type, props, ...children) => type === renderInbox ? type(props) : { type, props, children },
  Fragment: 'Fragment',
  useEffect: (fn) => fn(),
  useState: (value) => [value, () => {}],
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
};
let requests = [];
let isLoading = false;
const load = tsLoader(KOK, {
  react: { ...react, default: react },
  'react-native': {
    View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
    ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
    StyleSheet: { create: (styles) => styles }, useWindowDimensions: () => ({ width: 400 }),
  },
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  'react-i18next': { useTranslation: () => ({ t: (key) => key, i18n: { language: 'tr' } }) },
  'expo-router': { useRouter: () => ({ push() {} }) },
  '../../../constants/mobilePalette': { nativeColor: () => '#000' },
  '../../constants/mobilePalette': { nativeColor: () => '#000' },
  '../../../components/icons': { Bell: 'Bell' },
  '../../components/icons': {},
  '../../../context/AuthContext': { useAuth: () => ({ accessToken: 'ornek', isGuest: false }) },
  '../../../store/followStore': { useFollowStore: (selector) => selector(graph) },
  '../store/notificationInbox': { inboxBelongsTo: () => true, useNotificationInbox: (selector) => selector(emptyInbox) },
  '../../components/Avatar': { default: 'Avatar' },
  '../../components/settings/SettingsHeader': { SettingsHeader: 'SettingsHeader' },
  '../../hooks/useAppBack': { useAppBack: () => () => {} },
  '../../features/notifications/hooks/useInboxScreen': { useInboxScreen: () => ({ requests, isLoading, inbox: emptyInbox }) },
  '../../features/notifications/components/InboxList': { InboxList: renderInbox },
});
screenInbox = load('features/notifications/components/InboxList.tsx').InboxList;
load('features/notifications/components/NotificationBadge.tsx').NotificationBadge();
T.ok('Rozet grafi varsayilan TTL ve backoff ile cagirir', graphCalls.length === 1 && graphCalls[0].length === 0);

const screen = load('app/(protected)/notifications.tsx').default;
requests = [{ userId: 'ornek' }];
const waiting = JSON.stringify(screen());
T.ok('Bekleyen istek gorunur ve bos kutu gorunmez', waiting.includes('followRequests') && !waiting.includes('timeline.emptyTitle'));
requests = [];
isLoading = true;
T.ok('Yuklenirken bos kutu gorunmez', !JSON.stringify(screen()).includes('timeline.emptyTitle'));
isLoading = false;
T.ok('Istek yoksa bos kutu gorunur', JSON.stringify(screen()).includes('timeline.emptyTitle'));
emptyInbox.rows = [{
  id: 'row', title: 'Ornek bildirim', body: 'Icerik', read: false, createdAt: '2026-11-26T10:00:00Z',
}];
T.ok('Okunmamis satirin erisilebilir etiketi durumu bildirir', JSON.stringify(screen()).includes('"accessibilityLabel":"timeline.unread. Ornek bildirim'));
emptyInbox.rows[0].read = true;
T.ok('Okunmus satir okunmamis olarak anons edilmez', !JSON.stringify(screen()).includes('timeline.unread'));

T.bitir();
