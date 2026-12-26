import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { hareketAzaltilsinMi } from '../../utils/hareketAzalt';
import { KAYMA_MS, VURGU_SONME_MS, type Tasinan } from '../../utils/kartSirasi';

const EGRI = 'cubic-bezier(0.65, 0, 0.35, 1)';
interface Once {
  kutular: Map<string, DOMRect>;
  /** Kaydırılmış kaplar: tarayıcı taşınan kartı izleyip listeyi başa atmasın diye yerleri korunur. */
  kaplar: { e: HTMLElement; ust: number; sol: number }[];
}

/** Kaymaya katılan öğeyi işaretler (`data-kart`): kartta dizi kimliği, başlıkta `#bölüm`. */
export const kartIsareti = (ad: string | number) => ({ dataSet: { kart: String(ad) } }) as object;
/** Parlak kenarın çizileceği yüzey; yoksa işaretli öğenin ilk çocuğu (kartın kendisi). */
export const KENAR_YUZEYI = { dataSet: { kartKenar: '' } } as object;

interface Props {
  tasinan: Tasinan | null;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Web'de kartların yeni yerlerine kayması: DOM değişmeden önceki ve sonraki yerler
 * ölçülür, aradaki fark tarayıcının kendi animasyonuyla kapatılır. Izgarada (tablet)
 * ve yatay şeritte (masaüstü) de aynı çalışır. Sınıf bileşeni: `getSnapshotBeforeUpdate`
 * kancalarda yok.
 */
export default class KartKaymasiWeb extends React.Component<Props> {
  private kok: HTMLElement | null = null;

  private ogeler(): HTMLElement[] {
    return Array.from(this.kok?.querySelectorAll<HTMLElement>('[data-kart]') ?? []);
  }

  getSnapshotBeforeUpdate(onceki: Props): Once | null {
    if (!this.props.tasinan || this.props.tasinan === onceki.tasinan) return null;
    const ogeler = this.ogeler();
    const kaplar = new Set<HTMLElement>();
    for (const o of ogeler) {
      for (let a = o.parentElement; a && !kaplar.has(a); a = a.parentElement) if (a.scrollTop || a.scrollLeft) kaplar.add(a);
    }
    for (const e of kaplar) e.style.setProperty('overflow-anchor', 'none');
    return {
      kutular: new Map(ogeler.map((e) => [e.dataset.kart!, e.getBoundingClientRect()])),
      kaplar: [...kaplar].map((e) => ({ e, ust: e.scrollTop, sol: e.scrollLeft })),
    };
  }

  componentDidUpdate(_p: Props, _s: unknown, once: Once | null) {
    if (!once || !this.props.tasinan) return;
    for (const { e, ust, sol } of once.kaplar) {
      e.scrollTop = ust;
      e.scrollLeft = sol;
      setTimeout(() => e.style.removeProperty('overflow-anchor'), KAYMA_MS);
    }
    const yukselenler = new Set(this.props.tasinan.ids.map(String));
    const yerinde = hareketAzaltilsinMi();
    // Önce hepsi ölçülür, sonra oynatılır: animasyon ölçüyü bozmasın.
    const olculen = this.ogeler().map((e) => ({ e, ad: e.dataset.kart!, kutu: e.getBoundingClientRect() }));
    for (const { e, ad, kutu } of olculen) {
      const eski = once.kutular.get(ad);
      const yukselen = yukselenler.has(ad);
      const x = eski ? eski.left - kutu.left : 0;
      const y = eski ? eski.top - kutu.top : 0;
      if (!yerinde && (x || y)) {
        const kareler: Keyframe[] = [
          { transform: `translate(${x}px, ${y}px)` },
          ...(yukselen ? [{ transform: `translate(${x / 2}px, ${y / 2}px) scale(1.03)` }] : []),
          { transform: 'none' },
        ];
        // Eğri bütün yola uygulanır; kare başına verilse ortada duraklar.
        e.animate(kareler, { duration: KAYMA_MS, easing: EGRI });
      }
      if (!yukselen) continue;
      // Her web görünümü kendi katmanıdır: kart, kökün altındaki atalarıyla birlikte öne alınır.
      for (let a: HTMLElement | null = e; a && a !== this.kok; a = a.parentElement) {
        a.animate([{ zIndex: 5 }, { zIndex: 5 }], { duration: KAYMA_MS });
      }
      // `outline` kartın içeriğinin üstüne çizilir (iç gölge afişin altında kalırdı).
      const kenar = (renk: string) => ({ outline: `1.5px solid ${renk}`, outlineOffset: '-1.5px' });
      const sure = KAYMA_MS + VURGU_SONME_MS;
      (e.querySelector('[data-kart-kenar]') ?? e.firstElementChild)?.animate(
        [kenar(MOBILE_PALETTE.steel), { ...kenar(MOBILE_PALETTE.steel), offset: KAYMA_MS / sure }, kenar('transparent')],
        { duration: sure }
      );
    }
  }

  render() {
    return (
      <View ref={(v) => { this.kok = v as unknown as HTMLElement | null; }} style={this.props.style}>
        {this.props.children}
      </View>
    );
  }
}
