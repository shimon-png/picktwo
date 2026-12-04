/**
 * Brain top-screen layout (Alex, Dec 1 2026): the sections can be pinned to the top and dragged to swap places, and
 * the order is shared by every admin (saved in app_config `brain_layout`). Pure, tested. Collapsing is per browser and
 * lives in the client (`BrainBoard`), not here.
 */
export const BRAIN_BLOCKS = [
  { id: "day", label: "Day by day" },
  { id: "signupvotes", label: "Votes per sign-up, by sign-up day" },
  { id: "pageviews", label: "Page views per voter / sign-up" },
  { id: "demovotes", label: "Votes from people with demographics" },
  { id: "votesperhour", label: "Votes per hour since posting" },
  { id: "focus", label: "In focus: creators" },
  { id: "tiles", label: "Headline numbers" },
  { id: "funnel", label: "Funnel" },
  { id: "live", label: "Live experiments" },
  { id: "retention", label: "Retention curves" },
] as const;
export type BrainBlockId = (typeof BRAIN_BLOCKS)[number]["id"];
export const DEFAULT_ORDER: BrainBlockId[] = BRAIN_BLOCKS.map((b) => b.id);

/** `order` = every block once, in display order. `pinned` = the ones held at the top (always first in `order`). */
export type BrainLayout = { order: BrainBlockId[]; pinned: BrainBlockId[] };
export const DEFAULT_LAYOUT: BrainLayout = { order: DEFAULT_ORDER, pinned: [] };

const isBlock = (x: unknown): x is BrainBlockId => typeof x === "string" && (DEFAULT_ORDER as string[]).includes(x);

/**
 * Any saved value → a valid layout: unknown ids dropped, duplicates dropped, new blocks added where the default puts
 * them (after the block they follow by default), pinned blocks moved to the front.
 */
export function normalizeLayout(raw: unknown): BrainLayout {
  const r = (raw && typeof raw === "object" ? raw : {}) as { order?: unknown; pinned?: unknown };
  const seen = new Set<BrainBlockId>();
  const order: BrainBlockId[] = [];
  for (const id of Array.isArray(r.order) ? r.order : []) {
    if (!isBlock(id) || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  DEFAULT_ORDER.forEach((id, i) => {
    if (seen.has(id)) return;
    const before = DEFAULT_ORDER.slice(0, i).reverse().find((b) => seen.has(b));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
    seen.add(id);
  });
  const pinSet = new Set((Array.isArray(r.pinned) ? r.pinned : []).filter(isBlock));
  const pinned = order.filter((id) => pinSet.has(id));
  return { order: [...pinned, ...order.filter((id) => !pinSet.has(id))], pinned };
}

/** Pin = move to the top (above earlier pins, so the newest pin is first). Unpin = drop to just below the pins. */
export function togglePin(l: BrainLayout, id: BrainBlockId): BrainLayout {
  const rest = l.order.filter((b) => b !== id);
  if (l.pinned.includes(id)) {
    const pinned = l.pinned.filter((b) => b !== id);
    rest.splice(pinned.length, 0, id);
    return { order: rest, pinned };
  }
  return { order: [id, ...rest], pinned: [id, ...l.pinned] };
}

/** Swap two blocks' places. Each takes the other's pinned state, so the pinned group stays a block at the top. */
export function swapBlocks(l: BrainLayout, a: BrainBlockId, b: BrainBlockId): BrainLayout {
  if (a === b) return l;
  const order = [...l.order];
  const i = order.indexOf(a);
  const j = order.indexOf(b);
  if (i < 0 || j < 0) return l;
  [order[i], order[j]] = [order[j], order[i]];
  const pa = l.pinned.includes(a);
  const pb = l.pinned.includes(b);
  const pinSet = new Set(l.pinned);
  if (pa !== pb) {
    pinSet.delete(pa ? a : b);
    pinSet.add(pa ? b : a);
  }
  return { order, pinned: order.filter((id) => pinSet.has(id)) };
}

/** One step up or down (keyboard / buttons), as a swap with the neighbour. */
export function moveBlock(l: BrainLayout, id: BrainBlockId, dir: -1 | 1): BrainLayout {
  const i = l.order.indexOf(id);
  const other = l.order[i + dir];
  return other ? swapBlocks(l, id, other) : l;
}

export const sameLayout = (a: BrainLayout, b: BrainLayout) => a.order.join() === b.order.join() && a.pinned.join() === b.pinned.join();
