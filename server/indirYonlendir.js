const { PLAY_STORE_URL } = require('../utils/constants.ts');

module.exports = function indirYonlendir(req, res) {
  const hedef = /android/i.test(req.get('User-Agent') ?? '') ? PLAY_STORE_URL : '/';
  res.set('Cache-Control', 'no-store');
  res.vary('User-Agent');
  return res.redirect(302, hedef);
};
