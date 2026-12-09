import { T } from "./types.js";
import { connectiveOf, norm } from "./text.js";

// Condition groups: an owner node (a question, or a "Yes, but ..." branch)
// whose children are two or more conditions, joined by OR / AND edges.
//
//   owner ─▶ condition ──(OR)──▶ condition ──(OR)──▶ ...
//                │                    │
//                └──▶ IF collector ◀──┘      (optional)
//                          │
//                       Yes / No
//
// With a collector the user ticks every condition that applies and the
// collector answers Yes/No (see evaluateGroup). Without one, the conditions are
// alternative branches: the user picks one and follows it.
//
// `typeOf` can be overridden while types are still being fixed up (normalize.js).

/**
 * @returns {null | {
 *   ownerId: string,
 *   conditions: { id: string, label: string }[],
 *   chainWords: string[],   // connectives on condition -> condition edges
 *   ownerWords: string[],   // connectives on owner -> condition edges
 *   collectors: string[],   // IF collectors any condition points at
 * }}
 */
export function conditionGroup(ownerId, g, { typeOf = g.type, isCondition = (t) => t === T.IF_COND } = {}) {
  const ids = [...new Set(g.kids(ownerId))];
  if (ids.length < 2 || !ids.every((id) => isCondition(typeOf(id)))) return null;
  const inGroup = new Set(ids);
  const words = (edges) => [...new Set(edges.filter((e) => inGroup.has(e.to)).map((e) => connectiveOf(e.label)).filter(Boolean))];
  const collectors = new Set();
  for (const id of ids) for (const k of g.kids(id)) if (typeOf(k) === T.COLLECTOR) collectors.add(k);
  return {
    ownerId,
    conditions: ids.map((id) => ({ id, label: norm(g.node(id)?.label) })),
    chainWords: words(ids.flatMap((id) => g.out(id))),
    ownerWords: words(g.out(ownerId)),
    collectors: [...collectors],
  };
}

const combine = (words) => (words.length === 1 ? words[0] : "OR"); // mixed / unlabelled -> OR

const hasConnective = (grp) => grp.chainWords.length + grp.ownerWords.length > 0;

// "Select all that apply": the conditions feed one shared IF collector that
// branches Yes / No. Connectives are read off the condition chain only.
export function ifGroup(ownerId, g) {
  const grp = conditionGroup(ownerId, g);
  if (!grp || grp.collectors.length !== 1) return null;
  const collectorId = grp.collectors[0];
  const outs = g.kids(collectorId);
  const yesId = outs.find((id) => g.type(id) === T.YES);
  const noId = outs.find((id) => g.type(id) === T.NO);
  if (!yesId || !noId) return null;
  return { connective: combine(grp.chainWords), conditions: grp.conditions, collectorId, yesId, noId };
}

// "Pick one": OR/AND-joined conditions with no collector variant matching.
export function branchGroup(ownerId, g) {
  if (ifGroup(ownerId, g)) return null;
  const grp = conditionGroup(ownerId, g);
  if (!grp || !hasConnective(grp)) return null;
  const words = [...new Set([...grp.ownerWords, ...grp.chainWords])];
  return { connective: combine(words), options: grp.conditions };
}

// A pick-one fork as drawn: joined conditions, none of which reaches a collector.
export function isPickOneFork(ownerId, g) {
  const grp = conditionGroup(ownerId, g);
  return !!grp && hasConnective(grp) && grp.collectors.length === 0;
}

// Where a collector group sends the navigator once `selectedIds` are ticked.
export function evaluateGroup(group, selectedIds) {
  const some = group.conditions.some((c) => selectedIds.has(c.id));
  const every = group.conditions.every((c) => selectedIds.has(c.id));
  const satisfied = group.connective === "AND" ? every : some;
  return satisfied ? group.yesId : group.noId;
}

// An OR / AND edge between two children of the same parent: it says how the
// siblings combine, not where to go next.
export function isSiblingLink(e, g) {
  if (!connectiveOf(e.label)) return false;
  const parents = new Set(g.parents(e.from));
  return g.parents(e.to).some((p) => parents.has(p));
}
