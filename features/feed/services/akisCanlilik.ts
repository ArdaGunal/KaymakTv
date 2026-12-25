import type { RealtimeChannel } from '@supabase/supabase-js';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import { yenidenAbonelikPlani } from '../utils/realtimeYenidenAbonelik';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';

type OlayTablosu = 'feed_posts' | 'system_events';
let yetkiSirasi: Promise<void> = Promise.resolve();
let kanalSirasi = 0;

// AKIS-BALON: dönen sekmeler artık yalnız «bir bak» işareti alır (akisBakis.ts); balonu bakışın kararı açar.
// Kişinin kendi gönderisi de işaret bırakır: bakış onu balon saymaz, en üstteyse listeyi sessizce tazeler.
export async function akisCanlilikSekmeleri(tablo: OlayTablosu, yazar: string, sahip: string | null, takipte: boolean, misafir: boolean): Promise<("takip" | "kesfet")[]> {
  if (tablo === "system_events") return !misafir && (yazar === sahip || takipte) ? ["takip"] : [];
  if (yazar === sahip) return misafir ? [] : ["takip", "kesfet"];
  if (misafir) return ["kesfet"]; // Misafir INSERT politikasında yalnız açık hesaplar var.
  const sekmeler: ("takip" | "kesfet")[] = takipte ? ["takip"] : [];
  const { data, error } = await supabase.rpc("kaymak_hesap_acik", { p_kullanici: yazar }, { get: true });
  if (error) console.warn("[Akış] Gönderi yazarının görünürlüğü alınamadı:", error);
  if (!error && data === true) sekmeler.push("kesfet");
  return sekmeler;
}

export function akisCanliliginaAboneOl(misafir: boolean, epoch: number, guncellemeBildir: (yazar: string, tablo: OlayTablosu, olayAt: string | null) => void) {
  let kapali = false;
  let kanal: RealtimeChannel | undefined;
  let deneme = 0;
  let aboneAni: number | null = null;
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const guncel = () => !kapali && epoch === oturumKusagi();

  const yenidenDene = () => {
    if (!guncel() || zamanlayici) return;
    const plan = yenidenAbonelikPlani(deneme, aboneAni === null ? null : Date.now() - aboneAni);
    aboneAni = null;
    if (!plan) return;
    deneme = plan.deneme;
    zamanlayici = setTimeout(() => {
      zamanlayici = undefined;
      void aboneOl();
    }, plan.beklemeMs);
  };

  let yetkilendiriliyor = false;
  const aboneOl = async () => {
    if (!guncel() || yetkilendiriliyor) return;
    yetkilendiriliyor = true;
    try {
      const yetki = yetkiSirasi.then(async () => {
        if (!guncel()) return;
        if (!misafir) await akisUyeBelgesiniDogrula();
        if (guncel()) await supabase.realtime.setAuth();
      });
      yetkiSirasi = yetki.catch(() => {});
      await yetki;
    } catch (error) {
      if (guncel()) console.warn("[Akış] Realtime yetkisi alınamadı:", error);
      yenidenDene();
      return;
    } finally {
      yetkilendiriliyor = false;
    }
    if (!guncel()) return;
    const yeni = supabase.channel(`akis-guncellemeleri-${epoch}-${++kanalSirasi}`);
    kanal = yeni;
    const bildir = (yazar: unknown, tablo: OlayTablosu, at?: unknown) => {
      if (guncel() && kanal === yeni && typeof yazar === "string") guncellemeBildir(yazar, tablo, typeof at === "string" ? at : null);
    };
    yeni.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feed_posts' }, ({ new: satir }) => {
      if (satir.akista !== false && satir.tur !== 'inceleme' && (!misafir || satir.tur === 'gonderi')) bildir(satir.user_id, 'feed_posts', satir.activity_at);
    });
    if (!misafir) yeni.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'system_events' }, ({ new: satir }) => {
      bildir(satir.user_id, 'system_events', satir.activity_at);
    });
    yeni.subscribe((durum) => {
      if (!guncel() || kanal !== yeni) return;
      if (durum === 'SUBSCRIBED') {
        aboneAni = Date.now();
      }
      if (durum !== 'CLOSED') return;
      kanal = undefined;
      yenidenDene();
    });
  };

  const kapat = () => {
    kapali = true;
    clearTimeout(zamanlayici);
    if (kanal) void supabase.removeChannel(kanal);
  };
  const oturum = onOturumKusagiDegisti(kapat);
  void aboneOl();
  return {
    oneGeldi: () => {
      if (!kanal && !zamanlayici) {
        deneme = 0;
        void aboneOl();
      }
    },
    birak: () => {
      if (!kapali) kapat();
      oturum();
    },
  };
}
