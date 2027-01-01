'use strict';

const PLACEHOLDER = '/__FLASH_BASE__';

const TEXT_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.map',
  '.svg',
  '.txt',
]);

const SERVICE_WORKER_NAMES = new Set(['sw.js', 'service-worker.js', 'serviceworker.js']);

const LAYOUT_CSS = [
  'html,body,#root{max-width:100%;overflow-x:hidden;min-width:0}',
  'body{padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px)}',
  'a,button,[role="button"],[role="link"],[role="tab"]{min-height:44px;box-sizing:border-box}',
].join('');

function normalizeBasePath(value) {
  if (value == null) return '';
  let s = String(value).trim();
  if (!s || s === '/') return '';
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/+$/, '');
  return !s || s === '/' ? '' : s;
}

function stripBasePath(pathname, basePath) {
  const path = pathname || '/';
  if (!basePath) {
    return { inBase: true, rest: path, isExactBase: path === '/' };
  }
  if (path === basePath) {
    return { inBase: true, rest: '/', isExactBase: true };
  }
  if (path.startsWith(`${basePath}/`)) {
    const rest = path.slice(basePath.length) || '/';
    return { inBase: true, rest, isExactBase: false };
  }
  return { inBase: false, rest: path, isExactBase: false };
}

function applyPlaceholder(text, basePath) {
  if (typeof text !== 'string' || !text.includes(PLACEHOLDER)) return text;
  return text.split(PLACEHOLDER).join(basePath);
}

function rewriteRootAbsoluteUrls(html, basePath) {
  if (!basePath) return html;
  return html.replace(/(href|src)="(\/(?!\/)[^"]*)"/g, (match, attr, url) => {
    if (url === basePath || url.startsWith(`${basePath}/`) || url.startsWith(PLACEHOLDER)) {
      return match;
    }
    return `${attr}="${basePath}${url}"`;
  });
}

function injectBaseIntoHtml(html, basePath) {
  let out = applyPlaceholder(html, basePath);
  out = rewriteRootAbsoluteUrls(out, basePath);
  out = out.replace(
    /navigator\.serviceWorker\.register\s*\([^)]*\)/g,
    'Promise.reject(new Error("service worker disabled"))'
  );

  out = out.replace(
    /content="width=device-width, initial-scale=1, shrink-to-fit=no"/,
    'content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"'
  );

  const script = `<script>window.__BASE_PATH__=${JSON.stringify(basePath)};</script>`;
  const baseTag = basePath ? `<base href="${basePath}/">` : '';
  const layout = `<style id="flash-layout">${LAYOUT_CSS}</style>`;
  const snippet = `${baseTag}${script}${layout}`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (open) => `${open}${snippet}`);
  } else {
    out = snippet + out;
  }
  return out;
}

function rewriteManifest(jsonText, basePath) {
  const text = applyPlaceholder(jsonText, basePath);
  try {
    const manifest = JSON.parse(text);
    const start = basePath ? `${basePath}/` : '/';
    const scope = typeof manifest.scope === 'string' ? applyPlaceholder(manifest.scope, basePath) : '';
    if (!scope || scope === '/' || (basePath && (scope === '/' || !scope.startsWith(basePath)))) {
      manifest.scope = start;
    } else {
      manifest.scope = scope;
    }
    const startUrl =
      typeof manifest.start_url === 'string' ? applyPlaceholder(manifest.start_url, basePath) : '';
    if (
      !startUrl ||
      startUrl === '/' ||
      (basePath && startUrl.startsWith('/') && !startUrl.startsWith(basePath))
    ) {
      manifest.start_url = start;
    } else {
      manifest.start_url = startUrl;
    }
    return JSON.stringify(manifest);
  } catch {
    return text;
  }
}

function firstForwarded(value) {
  if (!value) return '';
  return String(value).split(',')[0].trim();
}

function redirectLocation(req, path) {
  const proto = firstForwarded(req.headers['x-forwarded-proto']);
  const host = firstForwarded(req.headers['x-forwarded-host']);
  if (proto && host) {
    return `${proto}://${host}${path}`;
  }
  return path;
}

function shouldRewriteText(ext) {
  return TEXT_EXTS.has(ext);
}

function isServiceWorkerFile(filePath) {
  const name = require('path').basename(filePath).toLowerCase();
  return SERVICE_WORKER_NAMES.has(name) || name.startsWith('workbox-');
}

function transformTextAsset(filePath, ext, text, basePath) {
  const name = require('path').basename(filePath).toLowerCase();
  if (ext === '.html') {
    return injectBaseIntoHtml(text, basePath);
  }
  if (ext === '.webmanifest' || name === 'manifest.json' || name === 'manifest.webmanifest') {
    return rewriteManifest(text, basePath);
  }
  return applyPlaceholder(text, basePath);
}

module.exports = {
  PLACEHOLDER,
  normalizeBasePath,
  stripBasePath,
  applyPlaceholder,
  injectBaseIntoHtml,
  rewriteManifest,
  redirectLocation,
  shouldRewriteText,
  isServiceWorkerFile,
  transformTextAsset,
};
