// Display-only clean-up of the raw Visio-derived graph. The navigator keeps
// working on the original data; only the drawn graph goes through this.
import { buildIndex } from "./graph/index.js";
import { isPickOneFork } from "./graph/patterns.js";
import { cleanText } from "./graph/text.js";
import { T, isYesNo } from "./graph/types.js";

export { cleanText };

// "Yes,\n" -> "Yes"
function branchLabel(s) {
  return cleanText(s).replace(/[,:;.\s]+$/, "");
}

// "No, but at least one of the following applies" -> "No, but…" (the full text
// stays available as the edge's note).
function shortLabel(s) {
  const m = /^(yes|no),/i.exec(s);
  return m ? `${m[1]}, but…` : s;
}

export function isCollectorBadge(n) {
  return n.reverse_engineering_type === T.COLLECTOR && cleanText(n.label) === "IF";
}

// Folds pure-routing Yes/No nodes (one edge in, one edge out) into a labelled
// edge parent -> child. Yes/No nodes with other shapes (fan-out, several
// parents) are kept as real nodes so nothing is lost.
//
// Returns { data, via }. Each folded edge records the ids of the nodes it
// replaced in `via` (edge id -> node ids) so progress can still be shown.
export function simplify(raw) {
  const g = buildIndex(raw);

  // "Pick one" forks: a question whose children are if-conditions joined by
  // OR/AND (no IF collector). Choosing a condition means it applies, so only its
  // Yes exit matters. The source also wires each condition's No back to the next
  // condition - that is just the OR chain again, so those No nodes are dropped
  // and the Yes edge is left unlabelled.
  const dropped = new Set();
  const unlabelled = new Set();
  for (const q of raw.nodes) {
    if (!isPickOneFork(q.id, g)) continue;
    const kids = g.kids(q.id);
    const group = new Set(kids);
    for (const k of kids) {
      const exits = g.kids(k);
      const yes = exits.filter((id) => g.type(id) === T.YES);
      if (yes.length !== 1) continue;
      unlabelled.add(yes[0]);
      for (const id of exits) {
        if (g.type(id) !== T.NO) continue;
        if (g.kids(id).every((to) => group.has(to))) dropped.add(id);
      }
    }
  }
  const folded = new Map(); // node id -> node
  for (const n of raw.nodes) {
    if (!isYesNo(n.reverse_engineering_type)) continue;
    const ins = g.parents(n.id);
    const outs = g.kids(n.id);
    if (ins.length === 0 || outs.length === 0) continue;
    // Chains of Yes/No nodes stay as they are.
    if ([...ins, ...outs].some((id) => isYesNo(g.type(id)))) continue;
    folded.set(n.id, n);
  }
  for (const id of dropped) folded.delete(id);

  const edges = [];
  const via = new Map();
  const merged = new Map(); // "from|to" -> edge, for Yes and No pointing at the same child
  const keep = [];

  for (const e of raw.edges) {
    if (dropped.has(e.to) || dropped.has(e.from)) continue;
    if (folded.has(e.to)) continue; // parent -> YesNo, replaced below
    if (folded.has(e.from)) {
      // Every parent of the Yes/No node gets its own edge to this child.
      const n = folded.get(e.from);
      const full = unlabelled.has(n.id) ? "" : branchLabel(n.label);
      for (const parent of g.parents(n.id)) {
        const key = `${parent}|${e.to}`;
        const prev = merged.get(key);
        if (prev) {
          prev.label = `${prev.label} / ${shortLabel(full)}`;
          via.get(prev.id).push(n.id);
          continue;
        }
        const edge = { id: `fold:${n.id}:${parent}:${e.to}`, from: parent, to: e.to, label: shortLabel(full), note: full };
        merged.set(key, edge);
        via.set(edge.id, [n.id]);
        edges.push(edge);
      }
      continue;
    }
    keep.push({ ...e, label: cleanText(e.label) });
  }

  const nodes = raw.nodes
    .filter((n) => !folded.has(n.id) && !dropped.has(n.id))
    .map((n) => ({ ...n, label: cleanText(n.label) }));

  return { data: { ...raw, nodes, edges: [...keep, ...edges] }, via };
}
