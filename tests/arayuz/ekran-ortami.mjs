// Gerçek ekranları ağsız çizen küçük ortam (öz-denetim testleri). React ve kancalar GERÇEK;
// native bileşenler düz DOM kutusu, `gercek` listesinde olmayan arayüz bileşenleri boş yer tutucu.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';

export const root = fileURLToPath(new URL('../..', import.meta.url));
const React = createRequire(import.meta.url)('react');
const h = React.createElement;

const kutu = ({ children }) => h('div', null, children);
const dugme = React.forwardRef(({ children, onPress, disabled, accessibilityLabel }, ref) => {
  React.useImperativeHandle(ref, () => ({ measureInWindow: (f) => f(0, 0, 10, 10) }));
  return h('div', { role: 'button', 'aria-label': accessibilityLabel, onClick: (e) => { if (!disabled) onPress?.(e); } }, children);
});
const native = {
  Platform: { OS: 'web', select: (s) => s.web ?? s.default },
  StyleSheet: { create: (s) => s, absoluteFill: {}, absoluteFillObject: {}, flatten: (s) => s },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  useWindowDimensions: () => ({ width: 1200, height: 900 }),
  View: kutu, Text: kutu, ScrollView: kutu, ActivityIndicator: () => h('div', null, '<bekliyor>'),
  TouchableOpacity: dugme, Pressable: ({ children }) => h('div', null, children),
  Modal: ({ visible, children }) => (visible ? h('div', null, children) : null),
  Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} }, KeyboardAvoidingView: kutu,
  FlatList: ({ data, renderItem, ListHeaderComponent: Ust, ListEmptyComponent: Bos }) => h('div', null, React.isValidElement(Ust) ? Ust : null, data.length
    ? data.map((item, index) => h('div', { key: index }, renderItem({ item, index }))) : React.isValidElement(Bos) ? Bos : Bos ? h(Bos) : null),
  RefreshControl: () => null, StatusBar: () => null,
};

/** @param sahte ek modüller · @param gercek yer tutucu yerine kendisi yüklenecek bileşen adları */
export function ekranOrtami(t, { sahte = {}, gercek = [], params = {} } = {}) {
  const dom = domKur(t);
  /** Yer tutucu bileşenlere en son verilen özellikler: `son.OptionsModal.onHideFromProgress` */
  const son = {}; const gidilen = [];
  const yerTutucu = (yol) => {
    const ad = yol.split('/').at(-1);
    const F = (p) => { son[ad] = p; return null; };
    return new Proxy({ __esModule: true, default: F }, { get: (o, k) => o[k] ?? (typeof k === 'string' && /^[A-Z]/.test(k) ? () => null : undefined) });
  };
  const bilesenMi = (ad) => ad.startsWith('.') && !gercek.some((g) => ad.endsWith('/' + g))
    && !/\/screens\/|Context$/.test(ad) && (/\/icons$/.test(ad) || /\/components\/|\/[A-Z][A-Za-z]+$/.test(ad));
  const router = { push: (y) => gidilen.push(y), replace() {}, navigate() {} };
  const temel = {
    react: { ...React, default: React, __esModule: true }, 'react-native': native,
    'react-i18next': { useTranslation: () => ({ t: (k) => k.split(':').at(-1), i18n: { language: 'tr' } }) },
    'expo-router': { useRouter: () => router, useLocalSearchParams: () => params, useFocusEffect: (f) => React.useEffect(f, [f]) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    'expo-linear-gradient': { LinearGradient: kutu }, 'expo-image': { Image: () => null },
    ...sahte,
  };
  const mocks = new Proxy(temel, {
    has: (o, ad) => ad in o || (typeof ad === 'string' && bilesenMi(ad)),
    get: (o, ad) => (ad in o ? o[ad] : yerTutucu(ad)),
  });
  const load = tsLoader(root, mocks, { console: { ...console, warn() {}, error() {} } });
  const metin = () => dom.document.body.textContent;
  return {
    dom, load, son, params, gidilen, metin,
    /** `expo-router` yer tutucusu; test kendi davranışını buraya yazar. */
    router: temel['expo-router'], native,
    goster: (F, p) => React.act(async () => { await dom.goster(h(F, p)); }),
    otur: () => React.act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); }),
    is: (f) => React.act(async () => { await f(); }),
    bas: async (yazi) => {
      const d = dom.dugumler().filter((n) => n.getAttribute?.('role') === 'button' && n.textContent === yazi).at(-1);
      if (!d) throw new Error('Düğme yok: ' + yazi + ' | ' + metin());
      await React.act(async () => { d.dispatch('click'); });
    },
  };
}

export const beklet = () => { let coz; let dus; const soz = new Promise((r, x) => { coz = r; dus = x; }); return { soz, coz, dus }; };
