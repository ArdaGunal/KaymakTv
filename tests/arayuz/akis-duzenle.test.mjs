import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';

// C3 / M477 · Düzenle/sil (yalnız bugün var olan yollar) + puan güncellemesinde asılı kart.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKIS DUZENLE / SIL (C3 / M477)', { kokOneki: 'akis-duzenle-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const puan = oku('features/feed/hooks/useOwnRatingEdit.ts');
T.ok('Puan duzenleyici YALNIZ sahibine (isOwnActivity) ve yalniz puan kartinda', /actions\.isOwnActivity &&\s*!isGuest &&\s*activity\.activityType === 'rated'/.test(puan) && /canEditRating \? \{ visible/.test(puan));
T.ok('Dizi/film sayfasiyla AYNI yol: setLocalRating+rateMedia / removeLocalRating+unrateMedia', /setLocalRating\(id, tur, val\)[\s\S]*rateMedia\(id, tur, val\)/.test(puan) && /removeLocalRating\(id, tur\)[\s\S]*unrateMedia\(id, tur\)/.test(puan));
T.ok('Hata olursa kutuphane ve kart geri alinir', /setLocalRating\(id, tur, onceki\)[\s\S]{0,60}actions\.patch\(\{ rating: onceki \}\)/.test(puan));
const detay = oku('app/activity/[id].tsx');
T.ok('Detayda Sil yalniz sahibine; silinince sayfadan cikar', /onDelete: actions\.isOwnActivity/.test(detay) && /if \(await actions\.deleteOwn\(\)\) geri\(\)/.test(detay));
T.ok('Puan modalini detay bileseni cizer', /<RatingModal \{\.\.\.puan\.ratingEditor\}/.test(detay));
T.ok('Yildizlar yalniz sahibine dokunulabilir', /onPressRating=\{puan\.canEditRating \? puan\.openRatingEditor : undefined\}/.test(detay));
const eylem = oku('features/feed/hooks/useActivityActions.tsx');
T.ok('Silme sonrasinda profil ve inceleme yenilenir', /await deleteActivitiesBulk/.test(eylem) && /invalidateFeedCache/.test(oku('features/feed/services/feedApi.ts')) && /invalidateMediaReviewsCache/.test(eylem));
T.ok('Yorum silme onayi kendi metniyle (DIL-02)', /commentDeleteConfirmTitle/.test(oku('features/feed/components/FeedCommentItem.tsx')) && /deleteConfirm\?\.title \?\?/.test(oku('features/feed/components/CardMenu.tsx')));
const puanMut = oku('services/library/mutations/ratings.ts');
T.ok('Dizi ve film puani metadata olmadan kutuphane yazimina gider', /libraryApi.rateShow\(id, rating\)/.test(puanMut) && /libraryApi.rateMovie\(id, rating\)/.test(puanMut));
T.bitir();
