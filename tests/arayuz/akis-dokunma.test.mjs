import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';

// C1 · Kart dokunma haritası — kaynak denetimi (RN bileşeni Node'da çizilmez;
// davranış emülatörde ayrıca doğrulanır, bkz. docs/testler/2.6.5.md AKIS-DOKUN-*).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKIS DOKUNMA HARITASI (C1)', { kokOneki: 'akis-dokunma-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const kart = oku('features/feed/components/FeedCard.tsx');
const maraton = oku('features/feed/components/MarathonFeedCard.tsx');
const detay = oku('app/activity/[id].tsx');

const eylem = oku('features/feed/hooks/useActivityActions.tsx');
T.ok('Kart govdesi Pressable detay baglantisini acar', kart.includes('onPress={() => actions.openDetail()}'));
T.ok('Detay sayfasi karti tekrar cizmiyor (kendine yonlendirme yok)', !/<FeedCard/.test(detay) && /PublishedActivityDetail/.test(detay) && /SystemActivityBody/.test(detay));
T.ok('Ic hedefler korunuyor: avatar/ad -> profil, yapim adi/poster -> yapim', (kart.match(/onPress=\{handlePressProfile\}/g) || []).length >= 2 && (kart.match(/onPress=\{handlePressShow\}/g) || []).length >= 2);
T.ok('Maraton govdesi detaya, poster yapima gider', maraton.includes('router.push(`/activity/') && maraton.includes('onPress={handlePressShow}'));
T.ok('Web hover geri bildirimi', /hovered/.test(kart) && /cardHover/.test(kart) && /hovered/.test(maraton));
T.bitir();
