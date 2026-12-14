import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { NEWSROOM_CONFIG } from '../../../../newsroom.config';

async function ensurePrimaryMenuId(db: any): Promise<string> {
  const row = await db
    .prepare(`SELECT id FROM _emdash_menus WHERE name = 'primary' LIMIT 1`)
    .first();
  if (row?.id) return String(row.id);

  const id = 'menu-primary';
  await db
    .prepare(
      `INSERT OR IGNORE INTO _emdash_menus (id, name, label, locale) VALUES (?, 'primary', 'Primary Navigation', 'en')`
    )
    .bind(id)
    .run();
  return id;
}

async function seedDefaultMenuItems(db: any, menuId: string) {
  const catRes = await db
    .prepare(`SELECT slug, label FROM taxonomies WHERE name = 'category' ORDER BY sort_order ASC, label ASC`)
    .all();
  const cats = (catRes?.results || []) as { slug: string; label: string }[];
  const deskItems =
    cats.length > 0
      ? cats.map((c) => ({ label: c.label, url: `/category/${c.slug}` }))
      : NEWSROOM_CONFIG.desks.map((d) => ({ label: d.name, url: `/category/${d.slug}` }));

  const defaults = [{ label: 'Home', url: '/' }, ...deskItems];
  const baseTs = Date.now();
  const stmts = defaults.map((d, i) =>
    db
      .prepare(
        `INSERT INTO _emdash_menu_items (id, menu_id, parent_id, label, type, custom_url, sort_order, locale)
         VALUES (?, ?, NULL, ?, 'custom', ?, ?, 'en')`
      )
      .bind(`mi-def-${baseTs}-${i}`, menuId, d.label, d.url, i + 1)
  );
  if (stmts.length > 0) await db.batch(stmts);
}

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  try {
    const db = (env as any).DB;
    const menuId = await ensurePrimaryMenuId(db);
    let res = await db
      .prepare(
        `SELECT id, label, custom_url AS url, sort_order AS position, parent_id, type
         FROM _emdash_menu_items
         WHERE menu_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      )
      .bind(menuId)
      .all();

    if (!res.results || res.results.length === 0) {
      await seedDefaultMenuItems(db, menuId);
      res = await db
        .prepare(
          `SELECT id, label, custom_url AS url, sort_order AS position, parent_id, type
           FROM _emdash_menu_items
           WHERE menu_id = ?
           ORDER BY sort_order ASC, created_at ASC`
        )
        .bind(menuId)
        .all();
    }
    return jsonResponse({ ok: true, items: res.results || [] });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to load menu items' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;
    const menuId = await ensurePrimaryMenuId(db);

    if (body.action === 'bulk_add' && Array.isArray(body.items)) {
      const countRow = await db
        .prepare(`SELECT COALESCE(MAX(sort_order), 0) AS max_pos FROM _emdash_menu_items WHERE menu_id = ?`)
        .bind(menuId)
        .first();
      let pos = Number(countRow?.max_pos ?? 0);
      const stmts: any[] = [];
      for (const item of body.items) {
        const label = String(item?.label || '').trim();
        const url = String(item?.url || '').trim();
        if (!label || !url) continue;
        pos += 1;
        const id = `mi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        stmts.push(
          db
            .prepare(
              `INSERT INTO _emdash_menu_items (id, menu_id, parent_id, label, type, custom_url, sort_order, locale)
               VALUES (?, ?, NULL, ?, 'custom', ?, ?, 'en')`
            )
            .bind(id, menuId, label, url, pos)
        );
      }
      if (stmts.length > 0) await db.batch(stmts);
      return jsonResponse({ ok: true });
    }

    if (body.action === 'reset_defaults') {
      await db.prepare(`DELETE FROM _emdash_menu_items WHERE menu_id = ?`).bind(menuId).run();
      await seedDefaultMenuItems(db, menuId);
      return jsonResponse({ ok: true });
    }

    const label = String(body.label || '').trim();
    const url = String(body.url || '').trim();
    const position = Number.isFinite(Number(body.position)) ? Number(body.position) : 1;
    const parentId = body.parent_id ? String(body.parent_id).trim() : null;

    if (!label || !url) return jsonResponse({ error: 'Label and URL required' }, 400);

    const id = `mi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await db
      .prepare(
        `INSERT INTO _emdash_menu_items (id, menu_id, parent_id, label, type, custom_url, sort_order, locale)
         VALUES (?, ?, ?, ?, 'custom', ?, ?, 'en')`
      )
      .bind(id, menuId, parentId, label, url, position)
      .run();

    return jsonResponse({ ok: true, id });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to create menu item' }, 500);
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;

    if (body.action === 'move') {
      const id = String(body.id || '').trim();
      const dir = body.direction === 'up' ? -1 : 1;
      if (!id) return jsonResponse({ error: 'Missing id' }, 400);

      const menuId = await ensurePrimaryMenuId(db);
      const res = await db
        .prepare(
          `SELECT id, sort_order FROM _emdash_menu_items WHERE menu_id = ? ORDER BY sort_order ASC, created_at ASC`
        )
        .bind(menuId)
        .all();
      const list = (res.results || []) as { id: string; sort_order: number }[];
      const idx = list.findIndex((x) => x.id === id);
      const swapIdx = idx + dir;
      if (idx === -1 || swapIdx < 0 || swapIdx >= list.length) {
        return jsonResponse({ ok: true });
      }
      // Normalize sequential sort_order and swap in a single D1 batch
      const moved = list[idx];
      list[idx] = list[swapIdx];
      list[swapIdx] = moved;
      const stmts = list.map((item, i) =>
        db.prepare(`UPDATE _emdash_menu_items SET sort_order = ? WHERE id = ?`).bind(i + 1, item.id)
      );
      if (stmts.length > 0) await db.batch(stmts);
      return jsonResponse({ ok: true, order: list.map((item, i) => ({ id: item.id, position: i + 1 })) });
    }

    const id = String(body.id || '').trim();
    const label = String(body.label || '').trim();
    const url = String(body.url || '').trim();
    const position = Number.isFinite(Number(body.position)) ? Number(body.position) : 1;
    const parentId = body.parent_id ? String(body.parent_id).trim() : null;

    if (!id || !label || !url) {
      return jsonResponse({ error: 'ID, label, and URL required' }, 400);
    }

    await db
      .prepare(
        `UPDATE _emdash_menu_items
         SET label = ?, custom_url = ?, sort_order = ?, parent_id = ?, type = 'custom'
         WHERE id = ?`
      )
      .bind(label, url, position, parentId, id)
      .run();

    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to update menu item' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await request.json();
    if (!id) return jsonResponse({ error: 'Missing id' }, 400);

    const db = (env as any).DB;
    await db
      .prepare(`DELETE FROM _emdash_menu_items WHERE id = ? OR parent_id = ?`)
      .bind(String(id), String(id))
      .run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to delete menu item' }, 500);
  }
};
