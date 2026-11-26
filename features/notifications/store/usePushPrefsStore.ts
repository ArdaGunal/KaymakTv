import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { logError } from '../../../utils/errorLog';

const STORAGE_KEY = 'kaymak-bildirim-gecici-ayarlar-v1';
const DEFAULT_CATEGORIES = {
  episodeToday: true,
  seasonPremiere: true,
  movieRelease: true,
  continueWatching: false,
  monthlyStats: false,
  social: true,
};
export type NotificationCategoryId = keyof typeof DEFAULT_CATEGORIES;
export const notificationCategories = Object.keys(DEFAULT_CATEGORIES) as NotificationCategoryId[];

type Prefs = {
  masterEnabled: boolean;
  categories: Record<NotificationCategoryId, boolean>;
  permissionPromptedAt: number | null;
  bannerDismissedAt: number | null;
};
const defaults: Prefs = {
  masterEnabled: true,
  categories: DEFAULT_CATEGORIES,
  permissionPromptedAt: null,
  bannerDismissedAt: null,
};

type State = {
  prefs: Prefs;
  isHydrated: boolean;
  setMasterEnabled: (enabled: boolean) => void;
  setCategoryEnabled: (id: NotificationCategoryId, enabled: boolean) => void;
  markPermissionPrompted: () => void;
  dismissPromptBanner: () => void;
};

let storageWrites = Promise.resolve();
let canReadDisk = true;

function writePrefs(write: () => Promise<void>): void {
  storageWrites = storageWrites.then(write).catch((error) => logError('notifications.prefs.persist', error));
}

export const usePushPrefsStore = create<State>((set) => {
  const update = (patch: (prefs: Prefs) => Partial<Prefs>) => set((state) => {
    if (!state.isHydrated) return state;
    const next = { ...state.prefs, ...patch(state.prefs) };
    writePrefs(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)));
    return { prefs: next };
  });
  return {
    prefs: defaults,
    isHydrated: false,
    setMasterEnabled: (masterEnabled) => update(() => ({ masterEnabled })),
    setCategoryEnabled: (id, enabled) => update(({ categories }) => ({ categories: { ...categories, [id]: enabled } })),
    markPermissionPrompted: () => update(() => ({ permissionPromptedAt: Date.now() })),
    dismissPromptBanner: () => update(() => ({ bannerDismissedAt: Date.now() })),
  };
});

function readPrefs(raw: string): Prefs {
  const saved = JSON.parse(raw);
  const categories = { ...DEFAULT_CATEGORIES };
  for (const id of notificationCategories) {
    if (typeof saved?.categories?.[id] === 'boolean') categories[id] = saved.categories[id];
  }
  return {
    masterEnabled: typeof saved?.masterEnabled === 'boolean' ? saved.masterEnabled : defaults.masterEnabled,
    categories,
    permissionPromptedAt: Number.isFinite(saved?.permissionPromptedAt) ? saved.permissionPromptedAt : null,
    bannerDismissedAt: Number.isFinite(saved?.bannerDismissedAt) ? saved.bannerDismissedAt : null,
  };
}

let hydrated: { session: number; result: Promise<void> } | undefined;

export function resetPushPrefsState(): void {
  hydrated = undefined;
  canReadDisk = false;
  writePrefs(async () => {
    canReadDisk = false;
    await AsyncStorage.removeItem(STORAGE_KEY);
    canReadDisk = true;
  });
  usePushPrefsStore.setState({ prefs: defaults, isHydrated: false });
}

/** Geçiş boyunca mevcut ayar ekranı ve izin şeridi yerel veriyi kullanır. */
export function ensurePushPrefsHydrated(): Promise<void> {
  const session = oturumKusagi();
  if (hydrated?.session === session) return hydrated.result;
  usePushPrefsStore.setState({ prefs: defaults, isHydrated: false });
  const result = storageWrites.then(async () => {
    let prefs = defaults;
    try {
      const raw = canReadDisk ? await AsyncStorage.getItem(STORAGE_KEY) : null;
      if (raw) prefs = readPrefs(raw);
    } catch (error) {
      logError('notifications.prefs.hydrate', error);
    }
    if (session === oturumKusagi() && hydrated?.result === result) {
      usePushPrefsStore.setState({ prefs, isHydrated: true });
    }
  });
  hydrated = { session, result };
  return result;
}
