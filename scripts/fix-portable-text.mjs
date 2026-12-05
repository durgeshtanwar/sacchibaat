import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const SQL_DIR = path.join(SITE_DIR, '.wrangler', 'wp-migration', 'pt-sql');

function decodeEntities(str = '') {
  return str
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html = '') {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

let keyCounter = 0;
function nextKey(prefix = 'k') {
  keyCounter += 1;
  return `${prefix}${keyCounter.toString(36)}`;
}

function htmlToPortableText(html = '') {
  const blocks = [];
  // Split into block-level chunks: headings, blockquotes, list items, paragraphs, figures/images
  const tokenRegex =
    /<(h[1-6]|blockquote|p|li|figure)[^>]*>([\s\S]*?)<\/\1>|<img[^>]+src=["']([^"']+)["'][^>]*>/gi;

  let lastIndex = 0;
  let m;

  const pushTextBlock = (text, style = 'normal', listItem = null) => {
    const clean = text.trim();
    if (!clean) return;
    const block = {
      _type: 'block',
      _key: nextKey('b'),
      style,
      markDefs: [],
      children: [
        {
          _type: 'span',
          _key: nextKey('s'),
          text: clean,
          marks: [],
        },
      ],
    };
    if (listItem) {
      block.listItem = listItem;
      block.level = 1;
    }
    blocks.push(block);
  };

  const pushImageBlock = (url, alt = '') => {
    if (!url) return;
    blocks.push({
      _type: 'image',
      _key: nextKey('i'),
      asset: {
        _type: 'reference',
        _ref: '',
        url,
      },
      ...(alt ? { alt } : {}),
    });
  };

  while ((m = tokenRegex.exec(html)) !== null) {
    if (m.index > lastIndex) {
      const gap = stripTags(html.slice(lastIndex, m.index));
      if (gap) pushTextBlock(gap, 'normal');
    }
    lastIndex = tokenRegex.lastIndex;

    if (m[3]) {
      // Standalone <img>
      pushImageBlock(m[3]);
      continue;
    }

    const tag = m[1].toLowerCase();
    const inner = m[2];

    // Check for images inside the block
    const imgMatches = [...inner.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)];
    const textContent = stripTags(inner);

    if (tag === 'h1' || tag === 'h2') {
      pushTextBlock(textContent, 'h2');
    } else if (tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      pushTextBlock(textContent, 'h3');
    } else if (tag === 'blockquote') {
      pushTextBlock(textContent, 'blockquote');
    } else if (tag === 'li') {
      pushTextBlock(textContent, 'normal', 'bullet');
    } else {
      pushTextBlock(textContent, 'normal');
    }

    for (const im of imgMatches) {
      pushImageBlock(im[1]);
    }
  }

  if (lastIndex < html.length) {
    const tail = stripTags(html.slice(lastIndex));
    if (tail) pushTextBlock(tail, 'normal');
  }

  if (blocks.length === 0) {
    pushTextBlock('', 'normal');
  }
  return blocks;
}

function sqlStr(v) {
  return "'" + String(v).replace(/'/g, "''") + "'";
}

async function main() {
  await fs.mkdir(SQL_DIR, { recursive: true });
  console.log('Fetching all ec_posts from D1...');
  const { stdout } = await execFileAsync(
    'npx',
    ['wrangler', 'd1', 'execute', 'sacchi-baat-db', '--remote', '--json', '--command', 'SELECT id, content FROM ec_posts;'],
    { cwd: SITE_DIR, maxBuffer: 50 * 1024 * 1024 }
  );

  const parsed = JSON.parse(stdout);
  const rows = parsed?.[0]?.results ?? [];
  console.log(`Loaded ${rows.length} posts from D1.`);

  const updates = [];
  for (const row of rows) {
    let c;
    try {
      c = typeof row.content === 'string' ? JSON.parse(row.content) : row.content;
    } catch {
      continue;
    }
    if (Array.isArray(c)) {
      continue; // Already PortableText array
    }
    const html = c?.html ?? (typeof row.content === 'string' ? row.content : '');
    const pt = htmlToPortableText(html);
    updates.push(`UPDATE ec_posts SET content = ${sqlStr(JSON.stringify(pt))} WHERE id = ${sqlStr(row.id)};`);
  }

  console.log(`Posts to convert to PortableText: ${updates.length}`);
  const BATCH_SIZE = 50;
  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const chunk = updates.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(updates.length / BATCH_SIZE);
    const file = path.join(SQL_DIR, `pt-${String(batchNum).padStart(3, '0')}.sql`);
    await fs.writeFile(file, chunk.join('\n') + '\n', 'utf-8');
    await execFileAsync(
      'npx',
      ['wrangler', 'd1', 'execute', 'sacchi-baat-db', '--remote', '--file', file],
      { cwd: SITE_DIR, maxBuffer: 20 * 1024 * 1024 }
    );
    console.log(`[D1:PT] Updated batch ${batchNum}/${totalBatches} (${chunk.length} posts)`);
  }
  console.log('Done converting all posts to PortableText.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
