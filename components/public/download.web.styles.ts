import { MOBILE_PALETTE as p } from '../../constants/mobilePalette';

// Telefon öncelikli: temel kurallar dar ekrana, 900 px üstü iki sütuna aittir. Site gibi hep koyu.
export const DownloadCSS = `
.kt-dl {
  height: 100vh;
  height: 100dvh;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  color-scheme: dark;
  background: ${p.background};
  color: ${p.text};
  font: 16px/1.5 system-ui, -apple-system, sans-serif;
  -webkit-text-size-adjust: 100%;
  -webkit-user-select: text;
  user-select: text;
}
.kt-dl *, .kt-dl *::before, .kt-dl *::after { box-sizing: border-box; }
:where(.kt-dl) :where(h1, h2, p, ul, ol) { margin: 0; padding: 0; }
:where(.kt-dl) :where(ul, ol) { list-style: none; }
.kt-dl i { font-style: normal; }
.kt-dl a { color: inherit; text-decoration: none; }
.kt-dl a:focus-visible { outline: 2px solid ${p.steel}; outline-offset: 3px; }
.kt-dl svg { flex: none; }
.kt-dl-sayfa { max-width: 460px; margin: 0 auto; padding: 26px 20px 34px; }
.kt-dl-marka { display: flex; align-items: center; gap: 12px; font-size: 18px; font-weight: 700; }
.kt-dl-marka img { display: block; border-radius: 12px; }
.kt-dl h1 {
  margin: 20px 0 10px;
  font: 600 33px/1.14 Outfit_600SemiBold, system-ui, sans-serif;
  letter-spacing: -.3px;
  text-wrap: balance;
}
.kt-dl-aciklama { color: ${p.body}; text-wrap: pretty; }

.kt-dl-dugmeler { display: flex; gap: 10px; margin-top: 20px; }
.kt-dl-dugme {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 0 12px;
  border: 1px solid ${p.border};
  border-radius: 12px;
  background: ${p.surface};
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  transition: background .15s;
}
.kt-dl a.kt-dl-dugme:hover { background: ${p.raised}; }
.kt-dl-ana { border-color: ${p.primary}; background: ${p.primary}; }
.kt-dl a.kt-dl-ana:hover { background: #13568f; }
.kt-dl-yakinda { border-style: dashed; background: none; color: ${p.muted}; }
.kt-dl-yakinda small { padding: 1px 8px; border-radius: 20px; background: ${p.raised}; color: ${p.body}; font-size: 12px; }

.kt-dl-ekle { margin-top: 16px; padding: 16px; border: 1px solid ${p.border}; border-radius: 14px; background: ${p.surface}; }
.kt-dl-ekle h2 { font-size: 16px; line-height: 1.35; }
.kt-dl-ekle p { margin-top: 2px; color: ${p.muted}; font-size: 14px; }
.kt-dl-ekle ol { display: grid; gap: 10px; margin-top: 14px; }
.kt-dl-ekle li { display: flex; align-items: center; gap: 12px; color: ${p.body}; font-size: 15px; line-height: 1.4; }
.kt-dl-ekle li i {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: ${p.raised};
  color: ${p.steel};
}
.kt-dl-ekle li svg { width: 20px; height: 20px; }
.kt-dl-qr { display: none; }

.kt-dl-telefon {
  position: relative;
  height: 300px;
  margin-top: 26px;
  padding: 16px 12px 0;
  overflow: hidden;
  border: 1px solid ${p.border};
  border-bottom: 0;
  border-radius: 26px 26px 0 0;
  background: #0a1824;
  -webkit-user-select: none;
  user-select: none;
}
.kt-dl-telefon::after {
  position: absolute;
  inset: auto 0 0;
  height: 90px;
  content: '';
  background: linear-gradient(transparent, ${p.background});
}
.kt-dl-telefon-baslik { margin: 0 4px 12px; font: 600 20px/1.5 Outfit_600SemiBold, system-ui, sans-serif; }
.kt-dl-kart {
  display: flex;
  align-items: center;
  height: 92px;
  margin-bottom: 9px;
  overflow: hidden;
  border: 1px solid ${p.border};
  border-radius: 12px;
  background: ${p.surface};
}
.kt-dl-kart img { flex: none; width: 61px; height: 100%; object-fit: cover; background: ${p.raised}; }
.kt-dl-kart div { flex: 1; min-width: 0; padding: 0 12px; }
.kt-dl-kart i {
  display: inline-block;
  padding: 1px 9px;
  border-radius: 20px;
  background: ${p.raised};
  color: ${p.muted};
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}
.kt-dl-kart b { display: block; font-size: 16px; line-height: 1.35; }
.kt-dl-kart small { color: ${p.muted}; font-size: 12px; }
.kt-dl-tik { display: grid; flex: none; place-items: center; width: 36px; height: 36px; margin-right: 12px; border-radius: 50%; background: #26343f; }
.kt-dl-tik-acik { background: #10b981; color: #06281f; }
.kt-dl-tik svg { stroke-width: 2.8; }

.kt-dl-ozellikler { display: grid; gap: 16px; margin-top: 22px; }
.kt-dl-ozellikler li { display: flex; gap: 14px; }
.kt-dl-ozellikler svg { margin-top: 1px; color: ${p.steel}; }
.kt-dl-ozellikler h2, .kt-dl-takip h2 { font-size: 16px; line-height: 1.5; }
.kt-dl-ozellikler p { color: ${p.muted}; font-size: 15px; }
.kt-dl-takip { margin-top: 34px; }
.kt-dl-takip .kt-dl-dugmeler { margin-top: 12px; }
.kt-dl-altbilgi { display: flex; flex-wrap: wrap; gap: 0 20px; margin-top: 26px; color: ${p.muted}; font-size: 14px; }
.kt-dl-altbilgi a { display: inline-flex; align-items: center; min-height: 44px; overflow-wrap: anywhere; }
.kt-dl-altbilgi a:hover { color: ${p.text}; }

@media (max-width: 359px) {
  .kt-dl-sayfa { padding-inline: 16px; }
  .kt-dl-dugme { gap: 6px; padding: 0 6px; font-size: 14px; }
}
@media (min-width: 900px) {
  .kt-dl-sayfa { max-width: 1080px; padding: 44px 32px 40px; }
  .kt-dl-ust, .kt-dl-alt { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 0 80px; }
  .kt-dl-ust { align-items: center; }
  .kt-dl h1 { margin: 34px 0 14px; font-size: 50px; }
  .kt-dl-aciklama { max-width: 480px; font-size: 18px; }
  .kt-dl-ust .kt-dl-dugmeler { margin-top: 26px; }
  .kt-dl-ust .kt-dl-dugme { flex: none; padding: 0 20px; }
  .kt-dl-ekle { max-width: 460px; }
  .kt-dl-qr { display: flex; align-items: center; gap: 18px; max-width: 420px; margin-top: 26px; color: ${p.muted}; font-size: 15px; }
  .kt-dl-qr svg { width: 104px; height: 104px; border-radius: 8px; }
  .kt-dl-qr b { display: block; color: ${p.text}; font-size: 16px; }
  .kt-dl-telefon { height: 470px; margin: 0; padding: 22px 18px 0; border-radius: 34px 34px 0 0; }
  .kt-dl-kart { height: 104px; }
  .kt-dl-kart img { width: 70px; }
  .kt-dl-alt { margin-top: 44px; padding-top: 34px; border-top: 1px solid ${p.border}; }
  .kt-dl-ozellikler { gap: 22px; margin-top: 0; }
  .kt-dl-takip { margin-top: 0; }
  .kt-dl-altbilgi { margin-top: 34px; }
}
`;
