import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from '../../icons';
import { EkleSimgesi, PaylasSimgesi, TarayiciSimgesi } from './Simgeler';

/**
 * iPhone ve iPad: mağaza uygulaması gelene dek siteyi ana ekrana ekleme anlatımı.
 * iOS bunu bir düğmeyle başlatmaya izin vermez; adımları kullanıcı Safari'de kendisi yapar.
 */
export default function AnaEkranaEkle({ uygulamaIci }: { uygulamaIci: boolean }) {
  const { t } = useTranslation('common');
  const adimlar = [
    ...(uygulamaIci ? [{ Simge: TarayiciSimgesi, metin: t('dlHomeStepSafari') }] : []),
    { Simge: PaylasSimgesi, metin: t('dlHomeStepShare') },
    { Simge: EkleSimgesi, metin: t('dlHomeStepAdd') },
    { Simge: Check, metin: t('dlHomeStepConfirm') },
  ];

  return (
    <section className="kt-dl-ekle" aria-labelledby="dl-ekle">
      <h2 id="dl-ekle">{t('dlHomeTitle')}</h2>
      <p>{t('dlHomeText')}</p>
      <ol>
        {adimlar.map(({ Simge, metin }) => (
          <li key={metin}><i aria-hidden><Simge /></i><span>{metin}</span></li>
        ))}
      </ol>
    </section>
  );
}
