import { buildIndex } from "./graph/index.js";
import { conditionGroup } from "./graph/patterns.js";
import { cleanText } from "./graph/text.js";
import { T } from "./graph/types.js";

// The Visio export types many nodes as "unknown" (or as "Elements of
// control/obligation") that are, structurally, if-conditions and IF collectors.
// Retyping them once, up front, lets the navigator and the drawing treat them
// like the correctly typed ones. Only the type is changed - never the graph.

const CONDITION_LIKE = new Set([T.IF_COND, T.UNKNOWN, T.ELEMENTS]);
const OWNERS = new Set([T.QUESTION, T.YES, T.NO]);

export function normalizeTypes(raw) {
  const g = buildIndex(raw);
  const type = new Map(raw.nodes.map((n) => [n.id, n.reverse_engineering_type]));
  const typeOf = (id) => type.get(id);

  // An "IF" node that branches into Yes and No is a collector.
  for (const n of raw.nodes) {
    if (typeOf(n.id) === T.COLLECTOR || cleanText(n.label).toUpperCase() !== "IF") continue;
    const kids = g.kids(n.id).map(typeOf);
    if (kids.includes(T.YES) && kids.includes(T.NO)) type.set(n.id, T.COLLECTOR);
  }

  // Siblings of a question (or of a "Yes, but ..." node) that are joined by
  // OR/AND are its conditions.
  for (const n of raw.nodes) {
    if (!OWNERS.has(typeOf(n.id))) continue;
    const grp = conditionGroup(n.id, g, { typeOf, isCondition: (t) => CONDITION_LIKE.has(t) });
    if (!grp || grp.chainWords.length + grp.ownerWords.length === 0) continue;
    for (const c of grp.conditions) type.set(c.id, T.IF_COND);
  }

  return {
    ...raw,
    nodes: raw.nodes.map((n) =>
      typeOf(n.id) === n.reverse_engineering_type ? n : { ...n, reverse_engineering_type: typeOf(n.id) },
    ),
  };
}
