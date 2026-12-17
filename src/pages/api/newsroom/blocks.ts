import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { normalizeSlug, type CmsBlockType } from '../../../lib/headlessCms';

const VALID_TYPES: CmsBlockType[] = ['slider', 'testimonials', 'faq', 'grid'];

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const db = (env as any).DB;
    const [blocksRes, itemsRes] = await Promise.all([
      db.prepare(`SELECT id, slug, title, block_type, config_json, is_active, updated_at FROM cms_blocks ORDER BY updated_at DESC`).all(),
      db.prepare(`SELECT id, block_id, sort_order, title, subtitle, body, media_url, cta_label, cta_url, meta_json, is_active, updated_at FROM cms_block_items ORDER BY sort_order ASC, updated_at ASC`).all(),
    ]);

    const itemsByBlock = new Map<string, any[]>();
    for (const item of itemsRes?.results || []) {
      const bid = String(item.block_id);
      if (!itemsByBlock.has(bid)) itemsByBlock.set(bid, []);
      itemsByBlock.get(bid)!.push(item);
    }

    const blocks = (blocksRes?.results || []).map((b: any) => ({
      ...b,
      items: itemsByBlock.get(String(b.id)) || [],
    }));

    return jsonResponse({ ok: true, blocks });
  } catch (err: any) {
    return jsonResponse({ ok: false, blocks: [], error: err?.message || 'Query failed' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;
    const now = new Date().toISOString();

    if (body.action === 'save_item') {
      const blockId = String(body.block_id || '').trim();
      if (!blockId) return jsonResponse({ error: 'block_id is required' }, 400);

      const itemId = String(body.id || '').trim() || `bi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const title = String(body.title || '').trim();
      const subtitle = String(body.subtitle || '').trim();
      const itemBody = String(body.body || '').trim();
      const mediaUrl = String(body.media_url || '').trim();
      const ctaLabel = String(body.cta_label || '').trim();
      const ctaUrl = String(body.cta_url || '').trim();
      const sortOrder = Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 0;
      const isActive = body.is_active === 0 ? 0 : 1;
      const metaJson = typeof body.meta === 'object' && body.meta ? JSON.stringify(body.meta) : '{}';

      const existing = await db.prepare(`SELECT id FROM cms_block_items WHERE id = ? LIMIT 1`).bind(itemId).first();
      if (existing) {
        await db
          .prepare(
            `UPDATE cms_block_items
             SET sort_order = ?, title = ?, subtitle = ?, body = ?, media_url = ?, cta_label = ?, cta_url = ?, meta_json = ?, is_active = ?, updated_at = ?
             WHERE id = ?`
          )
          .bind(sortOrder, title, subtitle, itemBody, mediaUrl, ctaLabel, ctaUrl, metaJson, isActive, now, itemId)
          .run();
      } else {
        await db
          .prepare(
            `INSERT INTO cms_block_items (id, block_id, sort_order, title, subtitle, body, media_url, cta_label, cta_url, meta_json, is_active, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(itemId, blockId, sortOrder, title, subtitle, itemBody, mediaUrl, ctaLabel, ctaUrl, metaJson, isActive, now)
          .run();
      }
      return jsonResponse({ ok: true, id: itemId });
    }

    if (body.action === 'move_item') {
      const blockId = String(body.block_id || '').trim();
      const itemId = String(body.id || '').trim();
      const dir = body.dir === -1 || Number(body.dir) < 0 || body.direction === 'up' ? -1 : 1;
      if (!blockId || !itemId) return jsonResponse({ error: 'block_id and id required' }, 400);

      const res = await db
        .prepare(`SELECT id FROM cms_block_items WHERE block_id = ? ORDER BY sort_order ASC, updated_at ASC`)
        .bind(blockId)
        .all();
      const list = (res?.results || []) as { id: string }[];
      const idx = list.findIndex((x) => x.id === itemId);
      const swapIdx = idx + dir;
      if (idx !== -1 && swapIdx >= 0 && swapIdx < list.length) {
        const tmp = list[idx];
        list[idx] = list[swapIdx];
        list[swapIdx] = tmp;
        for (let i = 0; i < list.length; i++) {
          await db.prepare(`UPDATE cms_block_items SET sort_order = ? WHERE id = ?`).bind(i + 1, list[i].id).run();
        }
      }
      return jsonResponse({ ok: true });
    }

    const id = String(body.id || '').trim() || `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const title = String(body.title || '').trim();
    const slug = normalizeSlug(String(body.slug || title));
    const blockType = VALID_TYPES.includes(body.block_type) ? body.block_type : 'grid';
    const isActive = body.is_active === 0 ? 0 : 1;
    const configJson = typeof body.config === 'object' && body.config ? JSON.stringify(body.config) : '{}';

    if (!title || !slug) return jsonResponse({ error: 'Title and valid slug are required' }, 400);

    const existingById = body.id
      ? await db.prepare(`SELECT id FROM cms_blocks WHERE id = ? LIMIT 1`).bind(id).first()
      : null;
    const existingBySlug = await db.prepare(`SELECT id FROM cms_blocks WHERE slug = ? LIMIT 1`).bind(slug).first();

    if (existingById) {
      if (existingBySlug && String(existingBySlug.id) !== String(existingById.id)) {
        return jsonResponse({ error: `Block slug "${slug}" is already used by another block.` }, 409);
      }
      await db
        .prepare(
          `UPDATE cms_blocks SET slug = ?, title = ?, block_type = ?, config_json = ?, is_active = ?, updated_at = ? WHERE id = ?`
        )
        .bind(slug, title, blockType, configJson, isActive, now, id)
        .run();
      return jsonResponse({ ok: true, id, slug });
    }

    if (existingBySlug) {
      return jsonResponse(
        { error: `Block "${slug}" already exists. Click it in the list to edit or add items, or choose a different slug.` },
        409
      );
    }

    await db
      .prepare(
        `INSERT INTO cms_blocks (id, slug, title, block_type, config_json, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, slug, title, blockType, configJson, isActive, now)
      .run();
    return jsonResponse({ ok: true, id, slug });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to save block' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;
    if (body.item_id) {
      await db.prepare(`DELETE FROM cms_block_items WHERE id = ?`).bind(String(body.item_id)).run();
      return jsonResponse({ ok: true });
    }
    if (!body.id) return jsonResponse({ error: 'Missing id' }, 400);
    await db.prepare(`DELETE FROM cms_block_items WHERE block_id = ?`).bind(String(body.id)).run();
    await db.prepare(`DELETE FROM cms_blocks WHERE id = ?`).bind(String(body.id)).run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to delete block' }, 500);
  }
};
