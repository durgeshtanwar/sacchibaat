interface PtSpan {
  _type: 'span';
  _key: string;
  text: string;
  marks: string[];
}

interface PtMarkDef {
  _type: 'link';
  _key: string;
  href: string;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseInlineHtml(
  html: string,
  blockIdx: number
): { children: PtSpan[]; markDefs: PtMarkDef[] } {
  const children: PtSpan[] = [];
  const markDefs: PtMarkDef[] = [];
  const tokenRe = /(<\/?(?:strong|b|em|i|del|s|strike|code|u|a|br|span)\b[^>]*>)/gi;
  const parts = html.split(tokenRe);

  const activeMarks: string[] = [];
  const linkStack: string[] = [];
  let spanIdx = 0;

  const pushText = (raw: string) => {
    const text = decodeHtmlEntities(raw);
    if (!text) return;
    children.push({
      _type: 'span',
      _key: `s${blockIdx}_${spanIdx++}`,
      text,
      marks: [...activeMarks],
    });
  };

  for (const part of parts) {
    if (!part) continue;
    if (!part.startsWith('<')) {
      pushText(part);
      continue;
    }

    const lower = part.toLowerCase();
    if (/^<br\s*\/?>$/i.test(lower)) {
      pushText('\n');
      continue;
    }

    const closeMatch = /^<\/([a-z0-9]+)/i.exec(lower);
    if (closeMatch) {
      const tag = closeMatch[1];
      if (tag === 'strong' || tag === 'b') {
        const idx = activeMarks.lastIndexOf('strong');
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (tag === 'em' || tag === 'i') {
        const idx = activeMarks.lastIndexOf('em');
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (tag === 'del' || tag === 's' || tag === 'strike') {
        const idx = activeMarks.lastIndexOf('strike-through');
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (tag === 'code') {
        const idx = activeMarks.lastIndexOf('code');
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (tag === 'a') {
        const key = linkStack.pop();
        if (key) {
          const idx = activeMarks.lastIndexOf(key);
          if (idx !== -1) activeMarks.splice(idx, 1);
        }
      }
      continue;
    }

    const openMatch = /^<([a-z0-9]+)\b([^>]*)>/i.exec(part);
    if (!openMatch) continue;
    const tag = openMatch[1].toLowerCase();
    const attrs = openMatch[2] || '';

    if (tag === 'strong' || tag === 'b') {
      if (!activeMarks.includes('strong')) activeMarks.push('strong');
    } else if (tag === 'em' || tag === 'i') {
      if (!activeMarks.includes('em')) activeMarks.push('em');
    } else if (tag === 'del' || tag === 's' || tag === 'strike') {
      if (!activeMarks.includes('strike-through')) activeMarks.push('strike-through');
    } else if (tag === 'code') {
      if (!activeMarks.includes('code')) activeMarks.push('code');
    } else if (tag === 'a') {
      const hrefMatch = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const href = decodeHtmlEntities(hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '').trim();
      if (href) {
        const key = `lnk${blockIdx}_${markDefs.length}`;
        markDefs.push({ _type: 'link', _key: key, href });
        activeMarks.push(key);
        linkStack.push(key);
      }
    }
  }

  if (children.length === 0) {
    children.push({ _type: 'span', _key: `s${blockIdx}_0`, text: '', marks: [] });
  }

  return { children, markDefs };
}

/** Convert rich HTML (from Classic Editor) or plain text into EmDash PortableText block array. */
export function textToPortableText(input: string) {
  const raw = String(input || '').trim();
  if (!raw) {
    return [
      {
        _type: 'block',
        _key: 'b0',
        style: 'normal',
        markDefs: [],
        children: [{ _type: 'span', _key: 's0', text: '', marks: [] }],
      },
    ];
  }

  const looksLikeHtml = /<(?:p|h[1-6]|blockquote|ul|ol|li|img|div|br)\b/i.test(raw);
  if (!looksLikeHtml) {
    const paragraphs = raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return paragraphs.map((para, idx) => ({
      _type: 'block',
      _key: `b${idx}`,
      style: 'normal',
      markDefs: [],
      children: [{ _type: 'span', _key: `s${idx}`, text: para, marks: [] }],
    }));
  }

  const blocks: any[] = [];
  let blockIdx = 0;

  const pushBlock = (
    style: string,
    innerHtml: string,
    listItem?: 'bullet' | 'number'
  ) => {
    // Split any inline <img ...> tags out into standalone PortableText image blocks
    const imgSplitRe = /(<img\b[^>]*>)/gi;
    if (imgSplitRe.test(innerHtml)) {
      const segments = innerHtml.split(/(<img\b[^>]*>)/gi);
      for (const seg of segments) {
        if (!seg || !seg.trim()) continue;
        const imgTagMatch = /^<img\b([^>]*)>$/i.exec(seg.trim());
        if (imgTagMatch) {
          const attrs = imgTagMatch[1];
          const srcMatch = /src\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
          const altMatch = /alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
          const src = decodeHtmlEntities(srcMatch?.[1] || srcMatch?.[2] || '').trim();
          const alt = decodeHtmlEntities(altMatch?.[1] || altMatch?.[2] || '').trim();
          if (src) {
            blocks.push({
              _type: 'image',
              _key: `img${blockIdx++}`,
              asset: { src },
              alt,
            });
          }
        } else {
          pushBlock(style, seg, listItem);
        }
      }
      return;
    }

    const { children, markDefs } = parseInlineHtml(innerHtml, blockIdx);
    const hasText = children.some((c) => c.text.trim().length > 0);
    if (!hasText) return;

    const block: any = {
      _type: 'block',
      _key: `b${blockIdx++}`,
      style,
      markDefs,
      children,
    };
    if (listItem) block.listItem = listItem;
    blocks.push(block);
  };

  // Tokenize top-level HTML blocks
  const blockRe =
    /<(h[1-6]|blockquote|p|div)\b[^>]*>([\s\S]*?)<\/\1>|<(ul|ol)\b[^>]*>([\s\S]*?)<\/\3>|<img\b([^>]*)>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(raw)) !== null) {
    const gap = raw.slice(lastIndex, match.index).trim();
    if (gap) {
      pushBlock('normal', gap);
    }
    lastIndex = blockRe.lastIndex;

    if (match[1]) {
      const tag = match[1].toLowerCase();
      const inner = match[2];
      const style =
        tag === 'h1' || tag === 'h2'
          ? 'h2'
          : tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6'
            ? 'h3'
            : tag === 'blockquote'
              ? 'blockquote'
              : 'normal';
      pushBlock(style, inner);
    } else if (match[3]) {
      const listType = match[3].toLowerCase() === 'ol' ? 'number' : 'bullet';
      const listInner = match[4];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(listInner)) !== null) {
        pushBlock('normal', liMatch[1], listType);
      }
    } else if (match[5] !== undefined) {
      const attrs = match[5];
      const srcMatch = /src\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      const altMatch = /alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      const src = decodeHtmlEntities(srcMatch?.[1] || srcMatch?.[2] || '').trim();
      const alt = decodeHtmlEntities(altMatch?.[1] || altMatch?.[2] || '').trim();
      if (src) {
        blocks.push({
          _type: 'image',
          _key: `img${blockIdx++}`,
          asset: { src },
          alt,
        });
      }
    }
  }

  const tail = raw.slice(lastIndex).trim();
  if (tail) {
    pushBlock('normal', tail);
  }

  if (blocks.length === 0) {
    return [
      {
        _type: 'block',
        _key: 'b0',
        style: 'normal',
        markDefs: [],
        children: [{ _type: 'span', _key: 's0', text: '', marks: [] }],
      },
    ];
  }

  return blocks;
}

/** Convert EmDash PortableText JSON into editable HTML for the Classic Editor. */
export function portableTextToEditableHtml(raw: string): string {
  if (!raw) return '';
  let blocks: any[];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return raw;
    blocks = parsed;
  } catch {
    return raw;
  }

  const out: string[] = [];
  let activeListTag: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (activeListTag) {
      out.push(`</${activeListTag}>`);
      activeListTag = null;
    }
  };

  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    if (b._type === 'image') {
      closeList();
      const url = b.asset?.url || b.asset?.src || (b.asset?._ref ? `/_emdash/api/media/file/${b.asset._ref}` : '');
      if (url) {
        out.push(`<p><img src="${escapeHtml(String(url))}" alt="${escapeHtml(String(b.alt || ''))}" /></p>`);
      }
      continue;
    }
    if (b._type === 'block') {
      const markDefs = Array.isArray(b.markDefs) ? b.markDefs : [];
      const children = Array.isArray(b.children) ? b.children : [];
      const inner = children
        .map((c: any) => {
          let txt = escapeHtml(String(c?.text ?? '')).replace(/\n/g, '<br />');
          const marks: string[] = Array.isArray(c?.marks) ? c.marks : [];
          for (const mk of marks) {
            if (mk === 'strong') txt = `<strong>${txt}</strong>`;
            else if (mk === 'em') txt = `<em>${txt}</em>`;
            else if (mk === 'code') txt = `<code>${txt}</code>`;
            else if (mk === 'strike-through') txt = `<del>${txt}</del>`;
            else {
              const def = markDefs.find((d: any) => d?._key === mk);
              if (def?._type === 'link' && def?.href) {
                txt = `<a href="${escapeHtml(String(def.href))}" target="_blank" rel="noopener noreferrer">${txt}</a>`;
              }
            }
          }
          return txt;
        })
        .join('');

      if (b.listItem) {
        const wanted = b.listItem === 'number' ? 'ol' : 'ul';
        if (activeListTag !== wanted) {
          closeList();
          out.push(`<${wanted}>`);
          activeListTag = wanted;
        }
        out.push(`<li>${inner}</li>`);
        continue;
      }

      closeList();
      const style = String(b.style || 'normal');
      if (style === 'h1' || style === 'h2') out.push(`<h2>${inner}</h2>`);
      else if (style === 'h3' || style === 'h4') out.push(`<h3>${inner}</h3>`);
      else if (style === 'blockquote') out.push(`<blockquote>${inner}</blockquote>`);
      else if (inner.trim()) out.push(`<p>${inner}</p>`);
    }
  }
  closeList();
  return out.join('\n');
}

/** Extract editable plain text paragraphs from EmDash PortableText JSON or string. */
export function portableTextToPlain(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return raw;
    return parsed
      .map((block: any) =>
        Array.isArray(block?.children)
          ? block.children.map((c: any) => String(c?.text || '')).join('')
          : ''
      )
      .filter(Boolean)
      .join('\n\n');
  } catch {
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}
