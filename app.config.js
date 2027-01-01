const appJson = require('./app.json');

function normalizeBasePath(value) {
  if (value == null) return '';
  let s = String(value).trim();
  if (!s || s === '/') return '';
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/+$/, '');
  return !s || s === '/' ? '' : s;
}

// Prefer EXPO_BASE_URL so `npm run export:web` can bake the runtime placeholder
// `/__FLASH_BASE__` which server/index.js rewrites from BASE_PATH.
const baseUrl = normalizeBasePath(process.env.EXPO_BASE_URL ?? process.env.BASE_PATH);

const expo = { ...appJson.expo };
if (baseUrl) {
  expo.experiments = { ...(expo.experiments || {}), baseUrl };
}

module.exports = { expo };
