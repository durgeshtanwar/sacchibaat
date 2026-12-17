export interface YouTubeVideoInfo {
  id: string;
  isShort: boolean;
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a YouTube video ID and whether it is a Short from common YouTube URLs.
 */
export function extractYouTubeInfo(rawUrl: string): YouTubeVideoInfo | null {
  const cleaned = String(rawUrl || '')
    .trim()
    .replace(/&amp;/g, '&');
  if (!cleaned) return null;

  let url: URL;
  try {
    url = new URL(cleaned);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  let id = '';
  let isShort = false;

  if (host === 'youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0] || '';
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') {
      id = url.searchParams.get('v') || '';
    } else if (parts[0] === 'shorts' && parts[1]) {
      id = parts[1];
      isShort = true;
    } else if ((parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'v') && parts[1]) {
      id = parts[1];
    }
  }

  if (!YT_ID_RE.test(id)) return null;
  return { id, isShort };
}

function buildYouTubeEmbedHtml(info: YouTubeVideoInfo): string {
  const src = `https://www.youtube-nocookie.com/embed/${info.id}`;
  if (info.isShort) {
    return `<div class="article-video-embed article-video-embed--short" style="position:relative;width:100%;max-width:380px;aspect-ratio:9/16;margin:20px auto;overflow:hidden;border-radius:10px;background:#000;"><iframe src="${src}" title="YouTube Shorts video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe></div>`;
  }
  return `<div class="article-video-embed" style="position:relative;width:100%;aspect-ratio:16/9;margin:20px 0;overflow:hidden;border-radius:10px;background:#000;"><iframe src="${src}" title="YouTube video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe></div>`;
}

/**
 * Replaces standalone YouTube URLs (plain text or auto-linked inside a <p> or <figure>)
 * with responsive YouTube-nocookie iframe embeds.
 */
export function autoEmbedYouTubeLinks(html: string): string {
  if (!html || !/(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(html)) {
    return html;
  }

  // 1. Standalone <p><a href="https://youtube...">...</a></p>
  let out = html.replace(
    /<p\b[^>]*>\s*(?:&nbsp;|\s)*<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>[\s\S]*?<\/a>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi,
    (match, href) => {
      const info = extractYouTubeInfo(href);
      return info ? buildYouTubeEmbedHtml(info) : match;
    }
  );

  // 2. Standalone <p>https://youtube...</p> (plain text URL in its own paragraph)
  out = out.replace(
    /<p\b[^>]*>\s*(?:&nbsp;|\s)*(https?:\/\/[^\s<]+)(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi,
    (match, urlText) => {
      const info = extractYouTubeInfo(urlText);
      return info ? buildYouTubeEmbedHtml(info) : match;
    }
  );

  return out;
}
