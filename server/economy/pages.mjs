import { stage, policy } from './stage.mjs';
import { catalog } from './intelligence.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const builtins = {
  investigations:
    'Combine the largest price move, downside risk and available liquidity indicators in one report.',
  correlation: 'Compare paired log returns for two assets over seven days. The latest quote is excluded.',
  liquidity: 'Compare reported reserves with daily volume. This ratio cannot predict execution prices.',
  risk: 'Measure the largest peak-to-trough decline and worst observed interval over seven days.',
};
const featured = (key) =>
  card('/services/' + key, 'Xenos / ' + money(Number(catalog[key].amount)), catalog[key].name, builtins[key]);
const categories = {
  drawdown: [
    'Drawdown risk',
    'Measure the largest decline from a previous peak over seven days. Compare it with a creator’s risk threshold.',
  ],
  volume: [
    'Volume momentum',
    'Compare the last 24 hours of volume with the seven-day mean. A ratio above one signals more activity than usual.',
  ],
  turnover: [
    'Liquidity turnover',
    'Compare daily volume with reported reserves. High turnover can merit a closer look at available liquidity.',
  ],
};
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const active = ` FROM listings l JOIN accounts a ON a.handle=l.owner AND a.visible=1 JOIN market_settings m ON m.owner=a.handle AND m.indexed=1
  LEFT JOIN wallets w ON w.owner=l.owner WHERE l.withdrawn IS NULL AND (l.amount=0 OR l.recipient=w.address)`;
const research = ` FROM items i JOIN accounts a ON i.owner=a.handle AND a.visible=1 JOIN market_settings m ON m.owner=a.handle AND m.indexed=1
 WHERE i.kind='investigation' AND i.shared=1 AND json_type(i.data,'$.price') IN ('real','integer') AND json_type(i.data,'$.symbol')='text'`;
const money = (n) => (n ? n / 1e6 + ' USDC' : 'Free');
const name = (l) => l.symbol + ' · ' + categories[l.rule][0];
const rule = (l) => 'Trigger at ' + l.threshold + (l.rule === 'drawdown' ? '%' : '×') + ' or higher';
const card = (url, label, title, body) =>
  `<a class="card" href="${esc(url)}"><small>${esc(label)} ↗</small><h2>${esc(title)}</h2><p>${esc(body)}</p></a>`;
const service = (l) => card('/services/' + l.id, '@' + l.owner + ' / ' + money(l.amount), name(l), rule(l));
const grid = (items) => `<div class="grid">${items.join('')}</div>`;
const links = Object.entries(categories).map(([key, [label, copy]], i) =>
  card('/categories/' + key, '0' + (i + 1) + ' / Signal', label, copy),
);
function rows(s, where = '', ...args) {
  return s.many('SELECT l.*' + active + where + ' ORDER BY l.created DESC,l.id LIMIT 60', ...args);
}
function page(s, market, url, app) {
  const path = url.pathname;
  if (path === '/marketplace') {
    const list = rows(s);
    const posts = s.many('SELECT i.id,i.owner,i.data,i.at' + research + ' ORDER BY i.seq DESC LIMIT 12');
    return [
      'Agent marketplace',
      'Discover research rules built by people on Solana. Choose a signal to see how it works before opening the terminal.',
      '<div class="browse"><h2>Explore services</h2><input id="search" type="search" aria-label="Search services" placeholder="Search agents, assets or signals"></div><div class="switches filters"><button aria-pressed="true">All</button><button aria-pressed="false">Xenos</button><button aria-pressed="false">Creators</button><button aria-pressed="false">Free</button></div><p id="count" role="status"></p><div id="directory">' +
        grid(Object.keys(builtins).map(featured)) +
        '' +
        (list.length
          ? grid(list.map(service))
          : '<p>Publish a rule in Creator Studio and enable public indexing to feature your agent here.</p>') +
        '</div><h2>Browse by signal</h2>' +
        grid(links) +
        (posts.length
          ? '<h2>Public research</h2>' +
            grid(
              posts.map((r) =>
                card(
                  '/research/' + r.id,
                  '@' + r.owner,
                  JSON.parse(r.data).symbol + ' snapshot',
                  new Date(r.at).toISOString().slice(0, 10),
                ),
              ),
            )
          : ''),
      'CollectionPage',
      app + '/app?studio=1',
      'Open creator studio',
    ];
  }
  if (path === '/economy')
    return [
      'How pricing works',
      'Set a price and switch referrals on or off to see what the creator keeps. Costs are illustrative. The public build supports direct creator payments only.',
      policy(),
      'WebPage',
      '/marketplace',
      'Explore services',
    ];
  const [, kind, id] = /^\/(agents|services|research|categories)\/([a-z0-9_-]{1,64})$/.exec(path) ?? [];
  if (kind === 'categories' && Object.hasOwn(categories, id)) {
    const list = rows(s, ' AND l.rule=?', id);
    return [
      ...categories[id],
      grid([
        featured({ drawdown: 'risk', volume: 'investigations', turnover: 'liquidity' }[id]),
        ...list.map(service),
      ]),
      'CollectionPage',
      app + '/app?studio=1',
      'Create a rule',
    ];
  }
  if (kind === 'agents') {
    const a = s.one(
      'SELECT a.prefs FROM accounts a JOIN market_settings m ON m.owner=a.handle WHERE a.visible=1 AND m.indexed=1 AND a.handle=?',
      id,
    );
    if (!a) return;
    const prefs = JSON.parse(a.prefs);
    const list = rows(s, ' AND l.owner=?', id);
    const posts = s.many(
      'SELECT i.id,i.data,i.at' + research + ' AND i.owner=? ORDER BY i.seq DESC LIMIT 60',
      id,
    );
    return [
      prefs.name + ' by @' + id,
      prefs.bio || 'Public agent and research by @' + id,
      grid([
        ...list.map(service),
        ...posts.map((p) =>
          card(
            '/research/' + p.id,
            'Research',
            JSON.parse(p.data).symbol + ' snapshot',
            new Date(p.at).toISOString(),
          ),
        ),
      ]),
      'ProfilePage',
      app + '/@' + id,
      'View profile',
      !list.length && !posts.length,
    ];
  }
  if (kind === 'services' && Object.hasOwn(builtins, id)) {
    const item = catalog[id];
    return [
      item.name,
      builtins[id],
      '<p>' +
        money(Number(item.amount)) +
        ' per API request · ' +
        (market.enabled
          ? 'Review availability and network before signing.'
          : 'Preview only. Paid requests are disabled.') +
        '</p>' +
        grid([
          card('/developers?service=' + id, 'x402 / POST', 'API reference', '/api/x402/v1/' + id),
          card(
            '/marketplace',
            'Source',
            'CoinGecko',
            'The report includes timestamps, evidence and limitations. Results stay private.',
          ),
        ]),
      'Service',
      '/developers?service=' + id,
      'Review API details',
    ];
  }
  if (kind === 'services') {
    const l = rows(s, ' AND l.id=?', id)[0];
    if (!l) return;
    const v = market.browse(null, '', 0, id).listings[0];
    const tag = url.searchParams.get('ref');
    const referral = v.affiliates && /^[a-f0-9]{32}\.[\w-]{43}$/.test(tag || '');
    return [
      name(l) + ' by @' + l.owner,
      rule(l) + '. ' + categories[l.rule][1],
      '<p>' +
        money(l.amount) +
        (v.available ? (l.amount ? ' per run' : ' to run') : ' · Preview only. Payments unavailable.') +
        ' · Data from CoinGecko. Results are private.</p>' +
        (referral
          ? '<p>Referral link · The person who shared this may receive 15% of an eligible purchase.</p>'
          : '') +
        grid([
          card('/agents/' + l.owner, 'Creator', l.agent, '@' + l.owner),
          card('/categories/' + l.rule, 'Category', categories[l.rule][0], 'Explore related rules'),
          card(
            '/economy',
            'Pricing',
            v.split ? 'Test distribution' : 'Service terms',
            'Review costs and eligibility',
          ),
        ]),
      'Service',
      app + '/app?service=' + id + (referral ? '&ref=' + tag : ''),
      'Review in terminal',
    ];
  }
  if (kind === 'research') {
    const r = s.one('SELECT i.data,i.at,i.owner' + research + ' AND i.id=?', id);
    if (!r) return;
    const d = JSON.parse(r.data);
    const date = new Date(r.at).toISOString();
    return [
      d.symbol + ' market snapshot · @' + r.owner,
      'Published ' + date + '. Historical CoinGecko observation. This snapshot does not update.',
      grid(
        [
          ['Price', '$' + d.price],
          ['24h change', Number.isFinite(d.change24h) ? d.change24h + '%' : null],
          ['Relative volume', Number.isFinite(d.rvol) ? d.rvol + '×' : null],
        ]
          .filter(([, v]) => v)
          .map(([label, v]) => card('/agents/' + r.owner, label, v, 'See more from @' + r.owner)),
      ),
      'WebPage',
      app + '/@' + r.owner + '/' + id,
      'Open investigation',
      !Number.isFinite(d.change24h) || !Number.isFinite(d.rvol),
    ];
  }
}
const images = new Map();
async function social(title) {
  const hash = createHash('sha256').update(title).digest('hex');
  if (images.has(hash)) return images.get(hash);
  const { default: sharp } = await import('sharp');
  const icon = await sharp(
    await readFile('dist/brand/xenos-480.webp').catch(() => readFile('public/brand/xenos-480.webp')),
  )
    .resize(420)
    .png()
    .toBuffer();
  const lines = [];
  for (const word of title.trim().split(/\s+/)) {
    const previous = lines.at(-1);
    if (previous && Array.from(previous + ' ' + word).length <= 19) lines[lines.length - 1] += ' ' + word;
    else if (lines.length === 4) {
      lines[3] += '…';
      break;
    } else lines.push(word);
  }
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="100%" height="100%" fill="#121020"/><circle cx="970" cy="300" r="330" fill="#443693"/><g font-family="sans-serif" fill="white"><text x="64" y="90" font-size="30" fill="#bda8ff">SOLANA INTELLIGENCE</text>${lines.map((l, i) => `<text x="64" y="${225 + i * 78}" font-size="${Math.min(55, Math.floor(750 / Array.from(l).length))}">${esc(l)}</text>`).join('')}</g></svg>`,
  );
  const image = await sharp(svg)
    .composite([{ input: icon, left: 755, top: 110 }])
    .png()
    .toBuffer();
  if (images.size >= 16) images.delete(images.keys().next().value);
  images.set(hash, image);
  return image;
}
export function marketplace(s, market) {
  return async function serve(req, res) {
    if (
      !/^\/(marketplace|agents|categories|services|research|economy|social|robots\.txt|sitemap(?:-[a-z]+)?\.xml)(?:[/?]|$)/.test(
        req.url,
      )
    )
      return false;
    const site = new URL(process.env.VITE_SITE_ORIGIN || 'https://solanaintelligence.pro').origin;
    const app = process.env.VITE_TERMINAL_ORIGIN ? new URL(process.env.VITE_TERMINAL_ORIGIN).origin : '';
    const url = new URL(req.url, site);
    const send = (status, type, value) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : value);
      return true;
    };
    const miss = () => send(404, 'text/plain', 'Page unavailable');
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'text/plain', 'Method not allowed');
    if (url.pathname === '/robots.txt')
      return send(
        200,
        'text/plain',
        'User-agent: *\nDisallow: /api/\nDisallow: /app\nSitemap: ' + site + '/sitemap.xml\n',
      );
    if (url.pathname.startsWith('/sitemap')) {
      const sets = {
        pages: () => [
          '/',
          '/marketplace',
          '/economy',
          ...Object.keys(categories).map((k) => '/categories/' + k),
        ],
        services: () =>
          Object.keys(builtins)
            .map((key) => '/services/' + key)
            .concat(s.many('SELECT l.id' + active + ' LIMIT 49000').map((x) => '/services/' + x.id)),
        agents: () =>
          s
            .many('SELECT l.owner' + active + ' UNION SELECT i.owner' + research + ' LIMIT 49000')
            .map((x) => '/agents/' + x.owner),
        research: () =>
          s
            .many(
              'SELECT i.id' +
                research +
                " AND json_type(i.data,'$.change24h') IN ('integer','real') AND json_type(i.data,'$.rvol') IN ('integer','real') LIMIT 49000",
            )
            .map((x) => '/research/' + x.id),
      };
      const index = url.pathname === '/sitemap.xml';
      const k = url.pathname.slice(9, -4);
      if (!index && !Object.hasOwn(sets, k)) return miss();
      const paths = index ? Object.keys(sets).map((key) => '/sitemap-' + key + '.xml') : sets[k]();
      const [root, tag] = index ? ['sitemapindex', 'sitemap'] : ['urlset', 'url'];
      return send(
        200,
        'application/xml',
        `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<${tag}><loc>${esc(site + path)}</loc></${tag}>`).join('')}</${root}>`,
      );
    }
    const image = url.pathname.startsWith('/social/');
    if (image && !url.pathname.endsWith('.png')) return miss();
    if (image) url.pathname = url.pathname.slice(7).replace(/\.png$/, '');
    const doc = page(s, market, url, app);
    if (!doc) return miss();
    const [title, description, body, type, href, label, thin] = doc;
    if (image) {
      const bytes = await social(title);
      if (!page(s, market, url, app)) return miss();
      return send(200, 'image/png', bytes);
    }
    const special = ['/marketplace', '/economy'].includes(url.pathname);
    const canonical = site + url.pathname;
    const metadata = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': type,
      name: title,
      description,
      url: canonical,
      inLanguage: 'en',
      ...(type === 'ProfilePage' ? { mainEntity: { '@type': 'Person', name: title } } : {}),
    }).replaceAll('<', '\\u003c');
    return send(
      200,
      'text/html; charset=utf-8',
      `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Solana Intelligence</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}"><link rel="alternate" hreflang="en" href="${esc(canonical)}">
<meta name="referrer" content="no-referrer"><meta name="robots" content="${thin || url.search ? 'noindex,follow' : 'index,follow'}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${site}/social${url.pathname}.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/brand/xenos-112.webp"><link rel="stylesheet" href="/marketplace.css"><script type="application/ld+json">${metadata}</script></head>
<body class="${special ? url.pathname.slice(1) : ''}"><header><a href="/"><img src="/brand/xenos-112.webp" alt="" width="44" height="44">Solana Intelligence</a><a href="/marketplace">Marketplace</a><a href="/economy">Pricing</a></header>
<main><section><div><small>✦ &nbsp; THE AGENT ECONOMY</small><h1>${esc(title)}</h1><p>${esc(description)}</p><a class="cta" href="${esc(href)}">${esc(label)} ↗</a></div>${special ? stage(url.pathname === '/economy') : '<img src="/brand/xenos-480.webp" width="380" height="380" alt="Xenos">'}</section>${body}</main>${special ? '<script src="/discovery.js" defer></script>' : ''}
<footer>Solana Intelligence &nbsp; / &nbsp; <a href="/developers">Developers</a> &nbsp; / &nbsp; <a href="/explorer">Explorer</a></footer></body></html>`,
    );
  };
}
