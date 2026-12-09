import { resolveStep } from "./resolvers.js";
import { evaluateGroup } from "../graph/patterns.js";

// Navigation state is a *frontier* of active nodes, not a single cursor, so
// parallel branches (an Obligations Node that fans out into several ongoing
// paths) are all live at once.
//
//   state = {
//     visited:  string[]            // every node touched, in order
//     frontier: { id, step }[]      // nodes awaiting the user
//     answers:  { [nodeId]: { key, label } | { keys, label } }  // choice | multi
//   }
//
// All functions here are pure: (state, g, ...) -> new state.

// An ordered, duplicate-free list of visited ids with O(1) membership.
function trail(ids) {
  const list = [...ids];
  const seen = new Set(list);
  return {
    list,
    add(id) {
      if (!seen.has(id)) {
        seen.add(id);
        list.push(id);
      }
    },
  };
}

// Walk from `startId` through `auto` steps, recording each node in `visited`,
// and return the node where it comes to rest plus that node's step.
function settle(g, startId, visited) {
  let cur = startId;
  const local = new Set();
  while (cur != null && !local.has(cur)) {
    local.add(cur);
    visited.add(cur);
    const step = resolveStep(cur, g);
    // A step can cover more than its own node (an obligation block absorbs its
    // duties and their detail) - those count as visited too.
    for (const id of step.visits ?? []) visited.add(id);
    if (step.kind === "auto" && step.to != null) {
      cur = step.to;
      continue;
    }
    return { id: cur, step };
  }
  return { id: cur, step: { kind: "terminal", reason: "loop or dead end" } };
}

const dedupe = (entries) => {
  const seen = new Set();
  return entries.filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));
};

// An entry whose path has ended: a terminal step with nothing to continue to.
// Ended entries stay in the frontier until the user acknowledges them
// (`dismiss`), so a parallel branch never disappears without notice.
export const isEnded = (f) => f.step.kind === "terminal" && !(f.step.continuations?.length > 0);

// Replace one frontier entry, in place, with the settled result of advancing to
// `targets`. Keeping the position stable matters: acting on the 2nd branch must
// not shuffle the list under the user.
function expand(state, g, entryId, targets, answerPatch) {
  const visited = trail(state.visited);
  const landed = targets.filter((t) => t != null).map((t) => settle(g, t, visited));
  const next = state.frontier.flatMap((f) => (f.id === entryId ? landed : [f]));
  return {
    visited: visited.list,
    frontier: dedupe(next),
    answers: { ...state.answers, ...answerPatch },
  };
}

export function initState(g) {
  const visited = trail([]);
  const frontier = [settle(g, g.start, visited)];
  return { visited: visited.list, frontier, answers: {} };
}

// Pick one option at a `choice` entry.
export function choose(state, g, entryId, opt) {
  if (opt?.to == null) return state;
  return expand(state, g, entryId, [opt.to], { [entryId]: { key: opt.key, label: opt.answerLabel ?? opt.label } });
}

// "Next" at a `fork` (or a `terminal` with continuations): every branch becomes
// live in parallel.
export function proceed(state, g, entryId) {
  const entry = state.frontier.find((f) => f.id === entryId);
  const branches = entry?.step.branches ?? entry?.step.continuations ?? [];
  if (branches.length === 0) return state;
  return expand(state, g, entryId, branches.map((b) => b.to), {});
}

// Submit selections at a `multi` entry (if-condition group -> collector Yes/No).
export function submit(state, g, entryId, keys) {
  const entry = state.frontier.find((f) => f.id === entryId);
  if (entry?.step.kind !== "multi") return state;

  const selected = new Set(keys);
  const { group } = entry.step;
  const picked = group.conditions.filter((c) => selected.has(c.id));

  const visited = trail(state.visited);
  for (const c of picked) visited.add(c.id);
  visited.add(group.collectorId);
  const landed = settle(g, evaluateGroup(group, selected), visited);
  const next = state.frontier.flatMap((f) => (f.id === entryId ? [landed] : [f]));

  return {
    visited: visited.list,
    frontier: dedupe(next),
    answers: {
      ...state.answers,
      [entryId]: {
        keys: picked.map((c) => c.id),
        label: picked.length ? picked.map((c) => c.label).join(", ") : "(none apply)",
      },
    },
  };
}

// Acknowledge an ended path: drop it, as long as another path is still open
// (the last one standing stays, showing where the walk-through ended).
export function dismiss(state, g, entryId) {
  const entry = state.frontier.find((f) => f.id === entryId);
  if (!entry || !isEnded(entry) || state.frontier.length < 2) return state;
  return { ...state, frontier: state.frontier.filter((f) => f !== entry) };
}

// Rewind to an already-visited node: drop everything after it and make it the
// sole frontier entry.
export function jumpTo(state, g, nodeId) {
  const idx = state.visited.indexOf(nodeId);
  if (idx < 0) return state;
  const visited = trail(state.visited.slice(0, idx));
  const frontier = [settle(g, nodeId, visited)];
  const kept = new Set(visited.list);
  const answers = {};
  for (const [k, v] of Object.entries(state.answers)) {
    if (kept.has(k)) answers[k] = v;
  }
  return { visited: visited.list, frontier, answers };
}
