import React, { useState } from 'react';

interface BlockItem {
  id: string;
  block_id: string;
  sort_order: number;
  title: string;
  subtitle: string;
  body: string;
  media_url: string;
  cta_label: string;
  cta_url: string;
  is_active: number;
}

interface Props {
  mode: 'create' | 'edit';
  initialBlock?: {
    id: string;
    slug: string;
    title: string;
    block_type: 'slider' | 'testimonials' | 'faq' | 'grid';
    is_active: number;
  };
  initialItems?: BlockItem[];
}

const TYPE_META: Record<string, { label: string; desc: string; titleLabel: string; subtitleLabel: string; bodyLabel: string; showMedia: boolean; showCta: boolean; itemNoun: string }> = {
  testimonials: {
    label: 'Testimonials',
    desc: 'Customer quotes and reviews.',
    titleLabel: 'Client Name *',
    subtitleLabel: 'Company / Role',
    bodyLabel: 'Quote / Review *',
    showMedia: true,
    showCta: false,
    itemNoun: 'Testimonial',
  },
  faq: {
    label: 'FAQ Accordion',
    desc: 'Expandable questions & answers (includes Google FAQ schema).',
    titleLabel: 'Question *',
    subtitleLabel: 'Category (optional)',
    bodyLabel: 'Answer *',
    showMedia: false,
    showCta: false,
    itemNoun: 'Question',
  },
  slider: {
    label: 'Carousel / Slider',
    desc: 'Horizontal scrolling slides with images and buttons.',
    titleLabel: 'Slide Headline *',
    subtitleLabel: 'Eyebrow / Subheadline',
    bodyLabel: 'Description',
    showMedia: true,
    showCta: true,
    itemNoun: 'Slide',
  },
  grid: {
    label: 'Card Grid',
    desc: 'Structured grid of services, features, or portfolio cards.',
    titleLabel: 'Card Title *',
    subtitleLabel: 'Tag / Metric',
    bodyLabel: 'Short Summary',
    showMedia: true,
    showCta: true,
    itemNoun: 'Card',
  },
};

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
}

export default function BlockEditor({ mode, initialBlock, initialItems = [] }: Props) {
  const [blockId, setBlockId] = useState(initialBlock?.id || '');
  const [title, setTitle] = useState(initialBlock?.title || '');
  const [slug, setSlug] = useState(initialBlock?.slug || '');
  const [slugTouched, setSlugTouched] = useState(mode === 'edit' || Boolean(initialBlock?.slug));
  const [blockType, setBlockType] = useState<'slider' | 'testimonials' | 'faq' | 'grid'>(initialBlock?.block_type || 'testimonials');
  const [isActive, setIsActive] = useState(initialBlock?.is_active !== 0);
  const [savingBlock, setSavingBlock] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [items, setItems] = useState<BlockItem[]>(initialItems);
  const [itemId, setItemId] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [itemSubtitle, setItemSubtitle] = useState('');
  const [itemBody, setItemBody] = useState('');
  const [itemMediaUrl, setItemMediaUrl] = useState('');
  const [itemCtaLabel, setItemCtaLabel] = useState('');
  const [itemCtaUrl, setItemCtaUrl] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  const [libOpen, setLibOpen] = useState(false);
  const [libItems, setLibItems] = useState<Array<{ id: string; src: string; filename: string; alt: string }>>([]);
  const [libLoading, setLibLoading] = useState(false);

  const meta = TYPE_META[blockType] || TYPE_META.grid;

  const resetItemForm = () => {
    setItemId('');
    setItemTitle('');
    setItemSubtitle('');
    setItemBody('');
    setItemMediaUrl('');
    setItemCtaLabel('');
    setItemCtaUrl('');
  };

  const editItem = (it: BlockItem) => {
    setItemId(it.id);
    setItemTitle(it.title || '');
    setItemSubtitle(it.subtitle || '');
    setItemBody(it.body || '');
    setItemMediaUrl(it.media_url || '');
    setItemCtaLabel(it.cta_label || '');
    setItemCtaUrl(it.cta_url || '');
    document.getElementById('item-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const refreshItems = async () => {
    if (!blockId) return;
    const res = await fetch('/api/newsroom/blocks');
    const data = await res.json();
    const found = (data?.blocks || []).find((b: any) => String(b.id) === String(blockId));
    if (found && Array.isArray(found.items)) setItems(found.items);
  };

  const saveBlockSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) {
      setNotice({ type: 'err', text: 'Block name is required.' });
      return;
    }
    const finalSlug = slug.trim() || slugify(title);
    setSavingBlock(true);
    setNotice(null);
    try {
      const res = await fetch('/api/newsroom/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(blockId ? { id: blockId } : {}),
          title: title.trim(),
          slug: finalSlug,
          block_type: blockType,
          is_active: isActive ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save block');
      setBlockId(data.id);
      setSlug(data.slug);
      setNotice({ type: 'ok', text: mode === 'create' ? 'Block created! Redirecting…' : 'Block settings saved.' });
      if (mode === 'create' && data?.id) {
        window.location.href = `/newsroom/blocks/${data.id}`;
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save block' });
    } finally {
      setSavingBlock(false);
    }
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockId) {
      setNotice({ type: 'err', text: 'Save the block first before adding items.' });
      return;
    }
    if (!itemTitle.trim()) {
      setNotice({ type: 'err', text: `${meta.titleLabel.replace(' *', '')} is required.` });
      return;
    }
    setSavingItem(true);
    setNotice(null);
    try {
      const res = await fetch('/api/newsroom/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_item',
          block_id: blockId,
          ...(itemId ? { id: itemId } : {}),
          title: itemTitle.trim(),
          subtitle: itemSubtitle.trim(),
          body: itemBody.trim(),
          media_url: itemMediaUrl.trim(),
          cta_label: itemCtaLabel.trim(),
          cta_url: itemCtaUrl.trim(),
          sort_order: itemId ? undefined : items.length + 1,
          is_active: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save item');
      await refreshItems();
      resetItemForm();
      setNotice({ type: 'ok', text: itemId ? `${meta.itemNoun} updated.` : `${meta.itemNoun} added!` });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save item' });
    } finally {
      setSavingItem(false);
    }
  };

  const deleteItem = async (id: string) => {
    if (!window.confirm(`Delete this ${meta.itemNoun.toLowerCase()}?`)) return;
    const res = await fetch('/api/newsroom/blocks', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_item', id }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((x) => x.id !== id));
      if (itemId === id) resetItemForm();
    }
  };

  const moveItem = async (id: string, dir: -1 | 1) => {
    const res = await fetch('/api/newsroom/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'move_item', block_id: blockId, id, dir }),
    });
    if (res.ok) await refreshItems();
  };

  const deleteBlock = async () => {
    if (!blockId || !window.confirm('Delete this entire block and all of its items?')) return;
    const res = await fetch('/api/newsroom/blocks', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: blockId }),
    });
    if (res.ok) window.location.href = '/newsroom/blocks';
  };

  const openLibrary = async () => {
    setLibOpen(true);
    setLibLoading(true);
    try {
      const res = await fetch('/api/newsroom/media?limit=60');
      const data = await res.json();
      setLibItems(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setLibItems([]);
    } finally {
      setLibLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 11px',
    border: '1px solid #cbd5e1',
    borderRadius: 7,
    fontSize: 13,
    background: '#fff',
    color: '#0f172a',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 700,
    color: '#334155',
    marginBottom: 4,
  };

  return (
    <div style={{ display: 'grid', gap: 20, maxWidth: 980 }}>
      {notice && (
        <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: notice.type === 'ok' ? '#dcfce7' : '#fee2e2', color: notice.type === 'ok' ? '#166534' : '#991b1b', border: `1px solid ${notice.type === 'ok' ? '#86efac' : '#fca5a5'}` }}>
          {notice.text}
        </div>
      )}

      {/* Step 1: Block Settings */}
      <form onSubmit={saveBlockSettings} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
              {mode === 'create' ? 'Step 1 — Create Block' : 'Block Settings'}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>{meta.desc}</p>
          </div>
          {mode === 'edit' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <a href={`/api/public/blocks/${slug}`} target="_blank" rel="noopener noreferrer" style={{ padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#f8fafc', color: '#1d4ed8', textDecoration: 'none', fontSize: 12, fontWeight: 600 }}>
                JSON API ↗
              </a>
              <button type="button" onClick={deleteBlock} style={{ padding: '6px 10px', border: '1px solid #fecaca', borderRadius: 6, background: '#fef2f2', color: '#991b1b', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                Delete Block
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div>
            <label style={labelStyle}>Block Name *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => {
                const v = e.target.value;
                setTitle(v);
                if (mode === 'create' && !slugTouched) setSlug(slugify(v));
              }}
              placeholder="e.g. Client Testimonials"
              style={inputStyle}
            />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>Slug (Unique ID) *</label>
              <button
                type="button"
                onClick={() => { setSlug(slugify(title)); setSlugTouched(false); }}
                style={{ border: 'none', background: 'none', color: '#1d4ed8', fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                Auto from name
              </button>
            </div>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }}
              placeholder="client-testimonials"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Layout Type</label>
            <select value={blockType} onChange={(e) => setBlockType(e.target.value as any)} style={inputStyle}>
              <option value="testimonials">Testimonials</option>
              <option value="slider">Carousel / Slider</option>
              <option value="faq">FAQ Accordion</option>
              <option value="grid">Card Grid</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#0f172a', cursor: 'pointer' }}>
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active (visible on site &amp; API)
          </label>
          <button
            type="submit"
            disabled={savingBlock}
            style={{ padding: '9px 18px', border: '1px solid #1d4ed8', borderRadius: 8, background: '#1d4ed8', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            {savingBlock ? 'Saving…' : mode === 'create' ? 'Create Block & Add Items →' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Step 2: Items List & Smart Add/Edit Form */}
      {blockId && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 18, alignItems: 'start' }} className="blk-split">
          {/* Existing Items */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>{meta.itemNoun}s ({items.length})</strong>
              <button type="button" onClick={resetItemForm} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                + New {meta.itemNoun}
              </button>
            </div>
            {items.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                No {meta.itemNoun.toLowerCase()}s yet. Add your first one on the right →
              </div>
            ) : (
              <div>
                {items.map((it, idx) => (
                  <div
                    key={it.id}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid #f1f5f9',
                      background: itemId === it.id ? '#eff6ff' : '#fff',
                      display: 'flex',
                      gap: 12,
                      alignItems: 'center',
                    }}
                  >
                    {it.media_url && (
                      <img src={it.media_url} alt="" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid #e2e8f0', flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {idx + 1}. {it.title}
                      </div>
                      {it.subtitle && <div style={{ fontSize: 12, color: '#1d4ed8', fontWeight: 600 }}>{it.subtitle}</div>}
                      {it.body && (
                        <div style={{ fontSize: 12, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {it.body}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button type="button" onClick={() => moveItem(it.id, -1)} title="Move up" style={{ padding: '4px 7px', border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', cursor: 'pointer', fontSize: 12 }}>↑</button>
                      <button type="button" onClick={() => moveItem(it.id, 1)} title="Move down" style={{ padding: '4px 7px', border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', cursor: 'pointer', fontSize: 12 }}>↓</button>
                      <button type="button" onClick={() => editItem(it)} style={{ padding: '4px 9px', border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Edit</button>
                      <button type="button" onClick={() => deleteItem(it.id)} style={{ padding: '4px 7px', border: '1px solid #fecaca', borderRadius: 5, background: '#fef2f2', color: '#991b1b', cursor: 'pointer', fontSize: 12 }}>✕</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add / Edit Item Form */}
          <form id="item-editor-card" onSubmit={saveItem} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 12, padding: 18, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>{itemId ? `Edit ${meta.itemNoun}` : `Add ${meta.itemNoun}`}</strong>
              {itemId && (
                <button type="button" onClick={resetItemForm} style={{ border: 'none', background: 'none', color: '#64748b', fontSize: 12, cursor: 'pointer' }}>
                  Cancel edit
                </button>
              )}
            </div>
            <div>
              <label style={labelStyle}>{meta.titleLabel}</label>
              <input type="text" required value={itemTitle} onChange={(e) => setItemTitle(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>{meta.subtitleLabel}</label>
              <input type="text" value={itemSubtitle} onChange={(e) => setItemSubtitle(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>{meta.bodyLabel}</label>
              <textarea rows={3} value={itemBody} onChange={(e) => setItemBody(e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
            </div>
            {meta.showMedia && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>Image URL</label>
                  <button type="button" onClick={openLibrary} style={{ border: 'none', background: 'none', color: '#1d4ed8', fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                    Choose from Media Library
                  </button>
                </div>
                {itemMediaUrl && (
                  <img src={itemMediaUrl} alt="" style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 6 }} />
                )}
                <input type="text" value={itemMediaUrl} onChange={(e) => setItemMediaUrl(e.target.value)} placeholder="/_emdash/api/media/file/..." style={inputStyle} />
              </div>
            )}
            {meta.showCta && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={labelStyle}>Button Label</label>
                  <input type="text" value={itemCtaLabel} onChange={(e) => setItemCtaLabel(e.target.value)} placeholder="Learn More" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Button URL</label>
                  <input type="text" value={itemCtaUrl} onChange={(e) => setItemCtaUrl(e.target.value)} placeholder="/contact" style={inputStyle} />
                </div>
              </div>
            )}
            <button
              type="submit"
              disabled={savingItem}
              style={{ padding: '10px 16px', border: '1px solid #0f172a', borderRadius: 8, background: '#0f172a', color: '#fde047', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
            >
              {savingItem ? 'Saving…' : itemId ? `Update ${meta.itemNoun}` : `+ Add ${meta.itemNoun}`}
            </button>
          </form>
        </div>
      )}

      {libOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setLibOpen(false)}>
          <div style={{ width: '100%', maxWidth: 780, maxHeight: '80vh', background: '#fff', borderRadius: 12, border: '2px solid #0f172a', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Select Image from R2 Media Library</strong>
              <button type="button" onClick={() => setLibOpen(false)} style={{ padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 12 }}>✕ Close</button>
            </div>
            <div style={{ padding: 16, overflowY: 'auto' }}>
              {libLoading ? (
                <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>Loading…</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
                  {libItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => { setItemMediaUrl(it.src); setLibOpen(false); }}
                      style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 5, background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                    >
                      <img src={it.src} alt={it.alt} style={{ width: '100%', height: 84, objectFit: 'cover', borderRadius: 4, display: 'block', marginBottom: 4 }} />
                      <div style={{ fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.filename}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 900px) { .blk-split { grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  );
}
