import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from '../../icons';

// Tanıtım görüntüsü: sabit örnek kartlar. Veri çekmez, tıklanmaz, ekran okuyucuya kapalıdır.
const AFIS = 'https://image.tmdb.org/t/p/w185';
const KARTLAR = [
  { dizi: 'Severance', kod: 'S02 | E04', bolum: "Woe's Hollow", afis: '/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg', izlendi: true },
  { dizi: 'Frieren', kod: 'S01 | E07', bolum: 'Like a Fairy Tale', afis: '/dqZENchTd7lp5zht7BdlqM7RBhD.jpg' },
  { dizi: 'Stranger Things', kod: 'S05 | E04', bolum: 'Sorcerer', afis: '/hjVNQA2a12OxkpDEOQTBMbKVZ1K.jpg' },
  { dizi: 'The Bear', kod: 'S03 | E01', bolum: 'Tomorrow', afis: '/eKfVzzEazSIjJMrw9ADa2x8ksLz.jpg' },
];

export default function TelefonOnizleme() {
  const { t } = useTranslation('navigation');
  return (
    <div className="kt-dl-telefon" aria-hidden="true">
      <div className="kt-dl-telefon-baslik">{t('shows')}</div>
      {KARTLAR.map((kart) => (
        <div className="kt-dl-kart" key={kart.dizi}>
          <img src={`${AFIS}${kart.afis}`} alt="" width={61} height={92} decoding="async" />
          <div>
            {/* Özgün ad: Türkçe büyük harf kuralı «FRİEREN» yapıyordu. */}
            <i lang="en">{kart.dizi}</i>
            <b>{kart.kod}</b>
            <small>{kart.bolum}</small>
          </div>
          <span className={kart.izlendi ? 'kt-dl-tik kt-dl-tik-acik' : 'kt-dl-tik'}><Check size={18} aria-hidden /></span>
        </div>
      ))}
    </div>
  );
}
