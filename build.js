#!/usr/bin/env node
// Builds the whole static site into ./dist
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./src/astro');
const { computeAll, FESTIVALS } = require('./src/data');
const { CITIES, ALIASES } = require('./src/cities');
const U = require('./src/ui');
const P = require('./src/pages');
const ST = require('./src/static');
const R = require('./src/regional');
const M = require('./src/moon');

const t0 = Date.now();
// Settings: environment variables win; otherwise site.config.json (public IDs only — never put secrets there).
const fileCfg = fs.existsSync(path.join(__dirname, 'site.config.json')) ? JSON.parse(fs.readFileSync(path.join(__dirname, 'site.config.json'), 'utf8')) : {};
const pick = (envName, key) => (process.env[envName] || fileCfg[key] || '').trim();
const env = {
  SITE_URL: pick('SITE_URL', 'siteUrl'), BUILD_DATE: process.env.BUILD_DATE, REPO_URL: process.env.REPO_URL,
  ADSENSE_CLIENT: pick('ADSENSE_CLIENT', 'adsenseClient'), ADSENSE_SLOT: pick('ADSENSE_SLOT', 'adsenseSlot'),
  GA_ID: pick('GA_ID', 'gaId'), CF_BEACON_TOKEN: pick('CF_BEACON_TOKEN', 'cloudflareBeaconToken'), GSC_VERIFY: pick('GSC_VERIFY', 'googleSiteVerification'),
  CONTACT_EMAIL: pick('CONTACT_EMAIL', 'contactEmail'), AMAZON_TAG: pick('AMAZON_TAG', 'amazonTag'),
};
const siteUrl = new URL((env.SITE_URL || 'https://fullmoonfinder.com').replace(/\/+$/, '') + '/');
const now = env.BUILD_DATE ? new Date(env.BUILD_DATE + 'T06:00:00+05:30') : new Date();
const today = S.dayKey(now);
const y0 = Number(today.slice(0, 4));
const config = {
  origin: siteUrl.origin,
  base: siteUrl.pathname.replace(/\/$/, ''),
  adsClient: env.ADSENSE_CLIENT || '', adsSlot: env.ADSENSE_SLOT || '',
  gaId: env.GA_ID || '', cfToken: env.CF_BEACON_TOKEN || '', gscVerify: env.GSC_VERIFY || '',
  contactEmail: env.CONTACT_EMAIL || '', amazonTag: env.AMAZON_TAG || '', repoUrl: env.REPO_URL || 'https://github.com/Code-CHOUDHARY/moon-finder',
  policyDate: '9 November 2026',
  version: today.replace(/-/g, ''),
  buildLabel: today,
};
U.setConfig(config);

const OUT = path.join(__dirname, 'dist');
fs.rmSync(OUT, { recursive: true, force: true });
// ---------- What Google is asked to index ----------
// The site makes thousands of pages from the same templates, and Google crawls a new site's look-alike pages slowly.
// So the sitemap lists only the strongest pages, and the thinnest groups get <meta name="robots" content="noindex">
// (they stay on the site for visitors and are still linked; Google just isn't asked to index them).
//   index: false  → noindex, and left out of the sitemap
//   sitemap: false → indexable, but left out of the sitemap (Google can still find it through links)
//   daily: true   → the content really changes every day, so the sitemap gives it today's <lastmod>.
//                   Other pages get no <lastmod>: the site rebuilds daily, and a date that always says "today" teaches Google to ignore it.
const NOINDEX_FEST_CITY = new Set(['chandra-grahan']); // an eclipse is one event everywhere; its city pages differ only by local times
const INDEX_DISTRICTS = true;       // moonrise pages for the ~700 districts (some get search clicks, so keep them indexable)
const SITEMAP_DISTRICTS = false;    // …but don't list them in the sitemap (the 100 main cities are listed)
const INDEX_STATE_MONTHS = false;   // /moon-calendar/<state>/<year>/<month>/ (thin: the national calendar at the state capital's times)
const SITEMAP_FEST_CITY = true;     // festival × city pages: the pages that earn most search clicks, so they stay in the sitemap

const urls = [];
const pageFile = rel => path.join(OUT, rel.endsWith('/') ? rel + 'index.html' : rel);
function write(p, html, { lang = 'en', index = true, sitemap = true, daily = false } = {}) {
  const rel = (lang === 'hi' ? '/hi' : '') + p;
  const file = pageFile(rel);
  if (!index && !/<meta name="robots"/.test(html)) html = html.replace('<head>', '<head>\n<meta name="robots" content="noindex, follow">');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  if (index && sitemap) urls.push({ loc: config.origin + config.base + rel, daily });
}
// A URL that used to exist (an old month, last year's calendar) gets a small page that sends people and Google on to its
// replacement, instead of a 404. GitHub Pages has no server redirects, so this is a canonical + meta refresh + script.
let redirects = 0;
function redirect(p, to, lang = 'en') {
  const pre = lang === 'hi' ? '/hi' : '';
  const file = pageFile(pre + p);
  if (fs.existsSync(file)) return; // a real page always wins
  const target = config.origin + config.base + pre + to;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `<!doctype html>\n<html lang="${lang}"><head><meta charset="utf-8"><title>Moved</title><meta name="robots" content="noindex, follow"><link rel="canonical" href="${target}"><meta http-equiv="refresh" content="0; url=${target}"><script>location.replace(${JSON.stringify(target)})</script></head><body><p><a href="${target}">${lang === 'hi' ? 'यह पेज यहाँ चला गया है' : 'This page has moved here'}</a></p></body></html>\n`);
  redirects++;
}

// ---------- Data ----------
const from = new Date(`${y0}-01-01T00:00:00+05:30`), to = new Date(`${y0 + 1}-12-31T23:59:59+05:30`);
const data = computeAll(from, to);
const monthList = [];
for (const y of [y0, y0 + 1]) for (let m = 0; m < 12; m++) monthList.push([String(y), m]);
P.init({ today, now, occ: data.occ, months: data.months, festivals: FESTIVALS, cities: CITIES, aliases: ALIASES, years: [String(y0), String(y0 + 1)], monthList });
console.log(`Data ready in ${Date.now() - t0} ms (today ${today})`);

// ---------- Pages ----------
for (const lang of ['en', 'hi']) {
  write('/', P.home(lang), { lang, daily: true });
  write('/festivals/', P.festivalsIndex(lang), { lang });
  write('/moonrise/', P.citiesIndex(lang), { lang });
  write('/calendar/', P.calendarIndex(lang), { lang });
  for (const f of FESTIVALS) {
    write(P.fpath(f), P.festivalPage(f, lang), { lang });
    if (P.hasCityPages(f) && P.nextOcc(f)) for (const c of CITIES.filter(c => P.fcOk(f, c))) write(P.fcpath(f, c), P.festCityPage(f, c, lang), { lang, index: !NOINDEX_FEST_CITY.has(f.slug), sitemap: SITEMAP_FEST_CITY });
    if (f.type === 'series') for (const y of [String(y0), String(y0 + 1)]) write(`/calendar/${f.slug}-${y}/`, P.seriesYearPage(f, y, lang), { lang });
  }
  for (const c of CITIES) write(P.cpath(c), P.cityPage(c, lang), { lang, daily: true, index: !!c.top || INDEX_DISTRICTS, sitemap: !!c.top || SITEMAP_DISTRICTS });
  for (const [y, m] of monthList) write(P.monthPath(y, m), P.monthPage(y, m, lang), { lang });
  for (const st of P.states()) for (const [y, m] of P.stateMonths()) write(P.stateMonthPath(st, y, m), P.monthPage(y, m, lang, st), { lang, index: INDEX_STATE_MONTHS });
  // The moon itself, and the calendars of each language/state
  write('/moon-today/', M.moonToday(lang), { lang, daily: true });
  write('/sun-today/', M.sunToday(lang), { lang, daily: true });
  // Districts' sunrise/sunset is on their moonrise page (7-day table), so sun pages are for the 100 cities only.
  for (const c of CITIES.filter(c => c.top)) write(M.sunPath(c), M.sunToday(lang, c), { lang, daily: true });
  write('/tithi-today/', M.tithiToday(lang), { lang, daily: true });
  write('/full-moon/', M.fullMoon(lang), { lang });
  write('/new-moon/', M.newMoon(lang), { lang });
  for (const cal of R.CALS) {
    write(R.calPath(cal), R.hubPage(cal, lang), { lang });
    for (const y of [String(y0), String(y0 + 1)]) write(R.calYearPath(cal, y), R.yearPage(cal, y, lang), { lang });
    for (const [y, m] of monthList) write(R.calMonthPath(cal, y, m), R.monthPage(cal, y, m, lang), { lang });
  }
  console.log(`${lang}: pages done (${Date.now() - t0} ms)`);
}
write('/learn/', ST.learnIndex());
for (const a of ST.ARTICLES) write(`/learn/${a.slug}/`, ST.learnPage(a));
for (const [s, html] of ST.legalPages()) write(`/${s}/`, html);
write('/moon-finder/', ST.finderPage());
write('/solar-system/', ST.spacePage());
write('/star-finder/', ST.starPage());

// ---------- Redirects for URLs that have rolled off ----------
// State calendars cover the next 12 months, and the other calendars cover this year and next, so every month (and every
// 1 January) some URLs stop being built. Keep them working for links and for Google instead of turning into 404s.
{
  const prev = String(y0 - 1), cur = String(y0);
  const win = P.stateMonths(), first = win[0];
  const inWin = (y, m) => win.some(([a, b]) => a === y && b === m);
  for (const lang of ['en', 'hi']) {
    for (const st of P.states()) for (const y of [prev, cur]) for (let m = 0; m < 12; m++) if (!inWin(y, m)) redirect(P.stateMonthPath(st, y, m), P.stateMonthPath(st, ...first), lang);
    for (let m = 0; m < 12; m++) redirect(P.monthPath(prev, m), P.monthPath(cur, m), lang);
    for (const f of FESTIVALS) if (f.type === 'series') redirect(`/calendar/${f.slug}-${prev}/`, `/calendar/${f.slug}-${cur}/`, lang);
    for (const cal of R.CALS) {
      redirect(R.calYearPath(cal, prev), R.calYearPath(cal, cur), lang);
      for (let m = 0; m < 12; m++) redirect(R.calMonthPath(cal, prev, m), R.calMonthPath(cal, cur, m), lang);
    }
  }
}
write('/404.html', ST.notFound(CITIES.map(c => c.slug)), { index: false });

// ---------- Assets ----------
const A = path.join(OUT, 'assets');
fs.mkdirSync(A, { recursive: true });
for (const f of ['style.css', 'finder.js', 'space.js', 'sky.js', 'sky.css', 'sky.json', 'icon.svg', 'og.png', 'favicon-48.png', 'favicon-96.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'logo.png']) if (fs.existsSync(path.join(__dirname, 'assets', f))) fs.copyFileSync(path.join(__dirname, 'assets', f), path.join(A, f));
// Every place for the city picker and 'near me': [slug, lat, lng, hasFestivalPages, English, Hindi, state]; aliases: [English, Hindi, state, slug]
const cityJs = 'window.MF_CITIES=' + JSON.stringify(CITIES.map(c => [c.slug, c.lat, c.lng, c.top ? 1 : 0, c.name.en, c.name.hi, c.state, c.major ? 1 : 0])) + ';\nwindow.MF_ALIASES=' + JSON.stringify(ALIASES.map(a => [a.name.en, a.name.hi, a.state, a.slug])) + ';\n';
fs.writeFileSync(path.join(A, 'app.js'), cityJs + fs.readFileSync(path.join(__dirname, 'assets', 'app.src.js'), 'utf8'));

// 3D page: libraries are copied from node_modules so nothing loads from another site.
const V = path.join(A, 'vendor'), NM = path.join(__dirname, 'node_modules');
fs.mkdirSync(V, { recursive: true });
fs.copyFileSync(path.join(NM, 'three', 'build', 'three.module.min.js'), path.join(V, 'three.module.min.js'));
fs.copyFileSync(path.join(NM, 'three', 'examples', 'jsm', 'controls', 'OrbitControls.js'), path.join(V, 'OrbitControls.js'));
fs.copyFileSync(path.join(NM, 'astronomy-engine', 'astronomy.browser.min.js'), path.join(V, 'astronomy.browser.min.js'));
// Coastlines for the globe: Natural Earth 1:110m land (public domain) from world-atlas, unpacked from TopoJSON
// into plain [[ring of [lng, lat]], …] polygons.
{
  const topo = JSON.parse(fs.readFileSync(path.join(NM, 'world-atlas', 'land-110m.json'), 'utf8'));
  const { scale: sc, translate: tr } = topo.transform;
  const arcs = topo.arcs.map(arc => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return [Math.round((x * sc[0] + tr[0]) * 100) / 100, Math.round((y * sc[1] + tr[1]) * 100) / 100]; }); });
  const ring = idxs => idxs.flatMap((i, n) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; return n ? a.slice(1) : a; });
  const polys = [];
  for (const g of topo.objects.land.geometries) for (const poly of g.type === 'Polygon' ? [g.arcs] : g.arcs) polys.push(poly.map(ring));
  fs.writeFileSync(path.join(V, 'land.json'), JSON.stringify(polys));
}

// ---------- Site files ----------
const root = config.origin + config.base;
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${root}/sitemap.xml\n`);
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u.loc}</loc>${u.daily ? `<lastmod>${today}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
if (config.adsClient) fs.writeFileSync(path.join(OUT, 'ads.txt'), `google.com, ${config.adsClient.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
if (!siteUrl.hostname.endsWith('github.io') && config.base === '') fs.writeFileSync(path.join(OUT, 'CNAME'), siteUrl.hostname + '\n');
fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), JSON.stringify({
  name: 'Moon Finder', short_name: 'Moon Finder', start_url: config.base + '/', display: 'standalone', background_color: '#1B1440', theme_color: '#1B1440',
  icons: [{ src: config.base + '/assets/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: config.base + '/assets/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: config.base + '/assets/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
}));
// Google and older browsers look for the icon at the site root.
fs.copyFileSync(path.join(__dirname, 'assets', 'favicon.ico'), path.join(OUT, 'favicon.ico'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`Sitemap: ${urls.length} URLs; ${redirects} redirect pages for old URLs`);
console.log(`Built into dist/ in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
