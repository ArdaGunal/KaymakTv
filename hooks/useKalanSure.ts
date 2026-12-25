import { useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { kalanSaniye, kalanSureMetni } from '../utils/kalanSure';

/** İstek sınırı bitene dek kalan süre («4 dk», «35 sn»); süre dolunca boş metin. Yalnız metin değişince çizer. */
export function useKalanSure(bitis: number | null | undefined): string {
  const { t } = useTranslation('common');
  const [, ciz] = useReducer((n: number) => n + 1, 0);
  const metin = kalanSureMetni(t, kalanSaniye(bitis, Date.now()));
  const ekrandaki = useRef(metin);
  useEffect(() => { ekrandaki.current = metin; });
  useEffect(() => {
    if (!kalanSaniye(bitis, Date.now())) return;
    const zamanlayici = setInterval(() => {
      const kalan = kalanSaniye(bitis, Date.now());
      if (kalanSureMetni(t, kalan) !== ekrandaki.current) ciz();
      if (!kalan) clearInterval(zamanlayici);
    }, 1000);
    return () => clearInterval(zamanlayici);
  }, [bitis, t]);
  return metin;
}
