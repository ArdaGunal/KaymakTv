// Hata nesnesine sayaçların kopyası numaralandırılamaz alan olarak eklenir (loglara ve JSON'a sızmaz).
// Kesilen turun tur satırı o ana kadarki kimliksiz toplamları yazar (104b §3.11; planla için MOTOR_AC_KALMA_COZUM §4).
function kismiSayacEkle(hata, sayac) {
  if (hata === null || typeof hata !== 'object') return;
  try { Object.defineProperty(hata, 'kismiSayac', { value: { ...sayac }, configurable: true }); } catch { /* donmuş hata nesnesi */ }
}

module.exports = { kismiSayacEkle };
