import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { yenidenAbonelikPlani } from '../utils/realtimeYenidenAbonelik';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';

export function akisCanliliginaAboneOl(misafir: boolean, epoch: number, guncellemeBildir: () => void) {
  let kapali = false;
  let kanal: RealtimeChannel | undefined;
  let deneme = 0;
  let aboneAni: number | null = null;
  let baglandi = false;
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const guncel = () => !kapali && epoch === oturumKusagi();

  const aboneOl = () => {
    if (!guncel()) return;
    const yeni = supabase.channel(`akis-guncellemeleri-${epoch}`);
    kanal = yeni;
    const bildir = () => {
      if (guncel() && kanal === yeni) guncellemeBildir();
    };
    yeni.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feed_posts' }, ({ new: satir }) => {
      if (satir.tur !== 'inceleme' && (!misafir || satir.tur === 'gonderi')) bildir();
    });
    yeni.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'system_events' }, () => {
      if (!misafir) bildir();
    });
    yeni.subscribe((durum) => {
      if (!guncel() || kanal !== yeni) return;
      if (durum === 'SUBSCRIBED') {
        aboneAni = Date.now();
        if (baglandi) bildir();
        baglandi = true;
      }
      if (durum !== 'CLOSED') return;
      kanal = undefined;
      const plan = yenidenAbonelikPlani(deneme, aboneAni === null ? null : Date.now() - aboneAni);
      aboneAni = null;
      if (!plan) return;
      deneme = plan.deneme;
      zamanlayici = setTimeout(() => {
        zamanlayici = undefined;
        aboneOl();
      }, plan.beklemeMs);
    });
  };

  const kapat = () => {
    kapali = true;
    clearTimeout(zamanlayici);
    if (kanal) void supabase.removeChannel(kanal);
  };
  const oturum = onOturumKusagiDegisti(kapat);
  aboneOl();
  return {
    oneGeldi: () => {
      if (!kanal && !zamanlayici) {
        deneme = 0;
        aboneOl();
      }
    },
    birak: () => {
      if (!kapali) kapat();
      oturum();
    },
  };
}
