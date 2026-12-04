import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../src/data/dry-run-seed.json');

const WP_ENDPOINT = 'https://sacchibaat.in/wp-json/wp/v2/posts?per_page=20&_embed';

const CAT_TO_DESK = {
  56: { slug: 'bikaner', name_hi: 'बीकानेर' },
  1: { slug: 'bikaner', name_hi: 'बीकानेर' },
  61: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  73: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  74: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  75: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  76: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  590: { slug: 'rajasthan', name_hi: 'राजस्थान' },
  57: { slug: 'bikaner-politics', name_hi: 'राजनीति' },
  85: { slug: 'bikaner-politics', name_hi: 'राजनीति' },
  190: { slug: 'bikaner-politics', name_hi: 'राजनीति' },
  60: { slug: 'bikaner-dharma', name_hi: 'धर्म' },
  59: { slug: 'bikaner-business', name_hi: 'व्यापार' },
  83: { slug: 'bikaner-business', name_hi: 'व्यापार' },
  219: { slug: 'bikaner-business', name_hi: 'व्यापार' },
  58: { slug: 'bikaner-sports', name_hi: 'खेल' },
  62: { slug: 'bikaner-sports', name_hi: 'खेल' },
  68: { slug: 'bikaner-sports', name_hi: 'खेल' },
  70: { slug: 'bikaner-sports', name_hi: 'खेल' },
  71: { slug: 'bikaner-sports', name_hi: 'खेल' },
  64: { slug: 'science-tech', name_hi: 'टेक & शिक्षा' },
  65: { slug: 'science-tech', name_hi: 'टेक & शिक्षा' },
  209: { slug: 'science-tech', name_hi: 'टेक & शिक्षा' },
  63: { slug: 'lifestyle', name_hi: 'भारत & अन्य' },
  110: { slug: 'lifestyle', name_hi: 'भारत & अन्य' },
  86: { slug: 'lifestyle', name_hi: 'भारत & अन्य' },
};

function decodeEntities(str = '') {
  return str
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtml(html = '') {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '));
}

function resolveDesk(catIds = []) {
  for (const id of catIds) {
    if (CAT_TO_DESK[id] && id !== 1) return CAT_TO_DESK[id];
  }
  for (const id of catIds) {
    if (CAT_TO_DESK[id]) return CAT_TO_DESK[id];
  }
  return { slug: 'bikaner', name_hi: 'बीकानेर' };
}

function normalizeTags(embeddedTerms = []) {
  const tagGroup = embeddedTerms.find(
    (grp) => Array.isArray(grp) && grp[0]?.taxonomy === 'post_tag'
  );
  if (!tagGroup) return [];
  return tagGroup
    .map((t) => ({
      name: decodeEntities(t.name || '').replace(/^#+/, '').trim(),
      slug: String(t.slug || '').trim(),
    }))
    .filter((t) => t.name.length > 0 && t.name.length <= 40 && t.slug.length > 0)
    .slice(0, 6);
}

async function main() {
  console.log(`Fetching 20 sample posts from ${WP_ENDPOINT} ...`);
  const res = await fetch(WP_ENDPOINT, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
  });
  if (!res.ok) {
    throw new Error(`WP REST API returned HTTP ${res.status}`);
  }
  const posts = await res.json();
  console.log(`Fetched ${posts.length} posts (X-WP-Total: ${res.headers.get('X-WP-Total')}).`);

  const articles = posts.map((p, idx) => {
    const pub = String(p.date || '2026-12-03T00:00:00');
    const [datePart] = pub.split('T');
    const [year = '2026', month = '12', day = '03'] = datePart.split('-');
    const desk = resolveDesk(p.categories || []);
    const emb = p._embedded || {};
    const author = emb.author?.[0] || {};
    const fm = emb['wp:featuredmedia']?.[0] || {};

    return {
      id: `wp-${p.id}`,
      title: decodeEntities(p.title?.rendered || ''),
      slug: String(p.slug || `post-${p.id}`),
      dek: stripHtml(p.excerpt?.rendered || ''),
      body_html: String(p.content?.rendered || ''),
      published_at: pub,
      updated_at: String(p.modified || pub),
      year,
      month,
      day,
      legacy_wp_id: Number(p.id),
      legacy_permalink: String(p.link || ''),
      is_breaking: idx < 4,
      is_featured: idx === 0,
      desk_slug: desk.slug,
      desk_name_hi: desk.name_hi,
      tags: normalizeTags(emb['wp:term'] || []),
      author_name: String(author.name || 'Mahesh Bhadani'),
      author_slug: String(author.slug || 'mahesh'),
      featured_image_url: String(fm.source_url || ''),
      featured_image_alt: decodeEntities(fm.alt_text || p.title?.rendered || ''),
    };
  });

  const payload = {
    generated_at: new Date().toISOString(),
    source: WP_ENDPOINT,
    count: articles.length,
    articles,
  };

  await fs.writeFile(OUT_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`Wrote ${articles.length} dry-run articles to ${OUT_FILE}`);
  console.log('Desk breakdown:', articles.reduce((acc, a) => {
    acc[a.desk_slug] = (acc[a.desk_slug] || 0) + 1;
    return acc;
  }, {}));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
