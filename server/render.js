/* Renderiza a página pública do formulário (com OG tags e scripts de rastreamento) */
const { publicConfig } = require('./forms');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));
const idOk = (s, re) => s && re.test(String(s).trim()) ? String(s).trim() : '';

function fontsLink(theme) {
  const fams = [...new Set([theme.font || 'Plus Jakarta Sans', theme.headingFont || theme.font || 'Plus Jakarta Sans'])];
  const q = fams.map((f) => 'family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':ital,wght@0,400;0,500;0,600;0,700;1,400').join('&');
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?${q}&display=swap" rel="stylesheet">`;
}

function trackingHead(t, preview) {
  if (preview || !t) return '';
  let h = '';
  const gtm = idOk(t.gtmId, /^GTM-[A-Z0-9]+$/i);
  const px = idOk(t.metaPixelId, /^\d{6,20}$/);
  const ga = idOk(t.ga4Id, /^G-[A-Z0-9]+$/i);
  const ads = idOk(t.googleAdsId, /^AW-\d+$/i);
  const tt = idOk(t.tiktokPixelId, /^[A-Z0-9]{10,30}$/i);
  if (gtm) h += `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');</script>`;
  if (px) h += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${px}');window.__wtafPv='pv.'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);fbq('track','PageView',{},{eventID:window.__wtafPv});</script>`;
  if (ga || ads) h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga || ads}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());${ga ? `gtag('config','${ga}');` : ''}${ads ? `gtag('config','${ads}');` : ''}</script>`;
  if (tt) h += `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=i,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript",o.async=!0,o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${tt}');ttq.page();}(window,document,'ttq');</script>`;
  if (t.customHead) h += '\n' + t.customHead + '\n';
  return h;
}

function renderForm(form, cfg, opts = {}) {
  const theme = cfg.theme || {};
  const seo = cfg.seo || {};
  const base = opts.baseUrl || '';
  const title = seo.title || (cfg.welcome && cfg.welcome.title) || form.name;
  const desc = seo.description || '';
  const img = seo.image || theme.bgImage || '';
  const absImg = img && img.startsWith('/') ? base + img : img;
  const gtm = !opts.preview && cfg.tracking ? idOk(cfg.tracking.gtmId, /^GTM-[A-Z0-9]+$/i) : '';
  const boot = { form: { id: form.id, slug: form.slug, name: form.name }, config: publicConfig(cfg), preview: !!opts.preview };
  const v = opts.version || '1';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="${esc(theme.background || '#0E1116')}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${absImg ? `<meta property="og:image" content="${esc(absImg)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${opts.url ? `<meta property="og:url" content="${esc(opts.url)}"><link rel="canonical" href="${esc(opts.url)}">` : ''}
${theme.logo ? `<link rel="icon" href="${esc(theme.logo)}">` : '<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22><rect width=%2232%22 height=%2232%22 rx=%228%22 fill=%22%23C9A45C%22/></svg>">'}
${opts.preview ? '<meta name="robots" content="noindex">' : ''}
${fontsLink(theme)}
<link rel="stylesheet" href="/assets/form.css?v=${v}">
${trackingHead(cfg.tracking, opts.preview)}
</head>
<body>
${gtm ? `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtm}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>` : ''}
<div id="bg" aria-hidden="true"></div>
<main id="app" aria-live="polite"></main>
<script id="boot" type="application/json">${safeJson(boot)}</script>
<script src="/shared/br.js?v=${v}"></script>
<script src="/shared/engine.js?v=${v}"></script>
<script src="/assets/form.js?v=${v}"></script>
</body>
</html>`;
}

function renderMessage(title, text) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0E1116;color:#F4F1EA;font:16px/1.6 system-ui,sans-serif;padding:24px}
div{max-width:460px;text-align:center}h1{font-size:28px;margin:0 0 8px}p{opacity:.7}</style></head>
<body><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div></body></html>`;
}

module.exports = { renderForm, renderMessage, esc };
