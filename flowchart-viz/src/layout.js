import ELK from "elkjs/lib/elk.bundled.js";
import { isCollectorBadge } from "./simplify.js";
import { COLORS, typeColor, typeLabel } from "./theme.js";
import { buildIndex } from "./graph/index.js";
import { isSiblingLink } from "./graph/patterns.js";
import { T, isYesNo } from "./graph/types.js";

const NODE_W = 240;
const NODE_H = 90;
// IF collectors: a small empty circle where the conditions meet.
const BADGE_W = 36;
const BADGE_H = 36;

// Branch-marker types whose links to each other are sibling connectors rather
// than parent->child edges.
const SIBLING_TYPES = new Set([T.YES, T.NO, T.IF_COND]);

// A connector *between* two sibling branch nodes - the "OR"/"AND" chain linking
// if-conditions. These say how the siblings combine, not where to go next, so
// they are not drawn as edges: the connective is shown on the nodes instead.
function isSiblingConnector(e, typeOf) {
  const from = typeOf(e.from);
  // A Yes/No node leading into an if-condition is a parent->child edge.
  if (isYesNo(from) && typeOf(e.to) === T.IF_COND) return false;
  return SIBLING_TYPES.has(from) && SIBLING_TYPES.has(typeOf(e.to));
}

// Node boxes are sized from their text so the layout reserves the room each one
// really takes - a fixed height lets long labels spill over their neighbours.
const PAD = 8;
export const LINE_H = 16;
const HEAD_H = 16; // the small type line above the label
const MAX_LINES = 8; // longer text is clamped; the full text is in the detail card

let ctx;
function textWidth(s) {
  if (ctx === undefined) {
    ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (ctx) ctx.font = "12px system-ui, sans-serif";
  }
  return ctx ? ctx.measureText(s).width * 1.04 : s.length * 6.6;
}

function countLines(text, maxW) {
  let lines = 0;
  for (const para of text.split("\n")) {
    let cur = "";
    let n = 1;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && textWidth(next) > maxW) {
        n++;
        cur = word;
      } else cur = next;
    }
    lines += n;
  }
  return Math.max(1, lines);
}

const ANSWER_H = 40; // room for the Yes/No buttons inside a question node

const sizeCache = new Map();
// Option buttons for questions that are not plain Yes/No ("Do you: ... / ...").
const CHOICE_LINE_W = NODE_W - 2 * PAD - 2 - 4 - 16; // inside node, border and button padding
export const CHOICE_MAX_LINES = 3; // longer options are clamped; hover shows the full text
const choiceLines = (label) => Math.min(CHOICE_MAX_LINES, countLines(label, CHOICE_LINE_W));
const CHOICE_GAP = 6;
const choiceHeight = (labels) =>
  8 + labels.reduce((sum, l) => sum + choiceLines(l) * LINE_H + 14 + CHOICE_GAP, 0);

function sizeOf(n, extra = 0) {
  if (isCollectorBadge(n)) return { w: BADGE_W, h: BADGE_H, lines: 1 };
  const key = `${n.id}|${n.label}|${extra}`;
  const hit = sizeCache.get(key);
  if (hit) return hit;
  const lines = Math.min(MAX_LINES, countLines(n.label || "", NODE_W - 2 * PAD - 2));
  const size = { w: NODE_W, h: Math.max(NODE_H, 2 * PAD + 2 + HEAD_H + lines * LINE_H + 4) + extra, lines };
  sizeCache.set(key, size);
  return size;
}

const elk = new ELK();

// Taller than any node, so different rows never overlap on the layer axis.
const ROW_PITCH = 2000;

// Rows (layers) for the nodes: longest path from the top, then every set of
// siblings (children of one parent) is pulled down to the deepest member's row,
// so alternative answers always sit side by side at the same level (only for
// the parents in `alignParents`).
export function assignRanks(nodeIds, edges, alignParents = null) {
  const out = new Map(nodeIds.map((id) => [id, []]));
  const inn = new Map(nodeIds.map((id) => [id, []]));
  for (const e of edges) {
    out.get(e.from).push(e.to);
    inn.get(e.to).push(e.from);
  }

  // Depth-first order with back edges (cycles) ignored.
  const state = new Map();
  const order = [];
  const back = new Set();
  const visit = (v) => {
    state.set(v, 1);
    for (const w of out.get(v)) {
      if (state.get(w) === 1) back.add(`${v}>${w}`);
      else if (!state.has(w)) visit(w);
    }
    state.set(v, 2);
    order.push(v);
  };
  for (const id of nodeIds) if (!state.has(id)) visit(id);
  order.reverse(); // topological over the forward edges

  const parents = (v) => inn.get(v).filter((p) => !back.has(`${p}>${v}`));
  const rank = new Map(nodeIds.map((id) => [id, 0]));
  const groups = [...out]
    .filter(([parent, kids]) => kids.length > 1 && (!alignParents || alignParents.has(parent)))
    .map(([, kids]) => kids);

  // A sibling that another sibling leads to (Yes -> No chains) can never share its
  // row, so it stays out of the group; including it would push both down forever.
  const reaches = (from, target) => {
    const seen = new Set();
    const stack = [from];
    while (stack.length) {
      const v = stack.pop();
      for (const w of out.get(v)) {
        if (back.has(`${v}>${w}`) || seen.has(w)) continue;
        if (w === target) return true;
        seen.add(w);
        stack.push(w);
      }
    }
    return false;
  };
  for (let i = 0; i < groups.length; i++) {
    groups[i] = groups[i].filter((m) => !groups[i].some((o) => o !== m && reaches(o, m)));
  }

  for (let pass = 0; pass < 60; pass++) {
    let changed = false;
    for (const v of order) {
      for (const p of parents(v)) {
        if (rank.get(v) < rank.get(p) + 1) {
          rank.set(v, rank.get(p) + 1);
          changed = true;
        }
      }
    }
    for (const kids of groups) {
      const deepest = Math.max(...kids.map((k) => rank.get(k)));
      for (const k of kids) {
        if (rank.get(k) < deepest) {
          rank.set(k, deepest);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return rank;
}

// Room reserved for an edge label (sized for the larger "clickable" pill).
const labelSize = (text) => ({ width: Math.ceil(text.length * 9 + 32), height: 30 });

const ELK_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "DOWN",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.separateConnectedComponents": "false",
  "elk.layered.layering.strategy": "INTERACTIVE",
  "elk.layered.cycleBreaking.strategy": "INTERACTIVE",
  "elk.alignment": "TOP",
  "elk.spacing.nodeNode": "40",
  "elk.spacing.edgeNode": "24",
  "elk.spacing.edgeEdge": "16",
  "elk.layered.spacing.nodeNodeBetweenLayers": "70",
  "elk.layered.spacing.edgeNodeBetweenLayers": "24",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "16",
  "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
  "elk.layered.crossingMinimization.thoroughness": "20",
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
  "elk.layered.nodePlacement.favorStraightEdges": "true",
  "elk.layered.mergeEdges": "false",
};

// Lays the graph out with ELK's layered algorithm: ranks nodes, minimises edge
// crossings, then routes every edge orthogonally around the nodes in its way,
// on its own track, so edges neither cross boxes nor run on top of each other.
// Returns plain data: React Flow nodes (type "flow") and edges (type "routed").
export async function buildGraph(data, via = new Map(), choicesOf = new Map()) {
  const g = buildIndex(data);
  const typeOf = g.type;
  const edges = data.edges.filter((e) => g.node(e.from) && g.node(e.to));

  // How the sibling conditions around a node combine ("OR" / "AND").
  const connective = new Map();
  const drawn = [];
  // An OR/AND link between two children of the same parent says how the siblings
  // combine, whatever their type, so it is a connector too - drawn as an edge it
  // would stack the siblings in a staircase.
  for (const e of edges) {
    if (!isSiblingConnector(e, typeOf) && !isSiblingLink(e, g)) {
      drawn.push(e);
      continue;
    }
    const word = (e.label || "").trim();
    if (!word) continue;
    connective.set(e.from, word);
    connective.set(e.to, word);
  }

  // Questions whose Yes/No nodes were folded into edges answer in the node itself.
  const answersOf = new Map();
  for (const e of drawn) {
    if (!(via.get(e.id)?.length > 0) || isCollectorBadge(g.node(e.from))) continue;
    const list = answersOf.get(e.from) ?? [];
    for (const part of (e.label || "").split(" / ")) if (part && !list.includes(part)) list.push(part);
    list.sort((x, y) => Number(/^no/i.test(x)) - Number(/^no/i.test(y))); // Yes before No
    if (list.length > 0) answersOf.set(e.from, list);
  }

  // Extra height each question needs for the buttons drawn inside it.
  const extraOf = (n) => {
    if (answersOf.has(n.id)) return ANSWER_H;
    const choices = choicesOf.get(n.id);
    return choices && !isCollectorBadge(n) ? choiceHeight(choices.map((c) => c.label)) : 0;
  };

  // Only the answers of a question are kept level with each other; unrelated
  // fan-outs (an obligation with many duties) keep their natural depth.
  const questions = new Set(drawn.filter((e) => via.get(e.id)?.length > 0).map((e) => e.from));
  const rank = assignRanks(
    data.nodes.map((n) => n.id),
    drawn,
    questions,
  );

  const laid = await elk.layout({
    id: "root",
    layoutOptions: ELK_OPTIONS,
    children: data.nodes.map((n) => {
      const { w, h } = sizeOf(n, extraOf(n));
      return {
        id: n.id,
        width: w,
        height: h,
        // Interactive layering reads these: a node lands in the layer of its row.
        x: 0,
        y: rank.get(n.id) * ROW_PITCH,
      };
    }),
    // Labels go through ELK so it widens the gap between layers for them and
    // places each one by the target, clear of every node and of other labels.
    edges: drawn.map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      labels: e.label
        ? [{ text: e.label, ...labelSize(e.label), layoutOptions: { "elk.edgeLabels.placement": "HEAD" } }]
        : [],
    })),
  });

  const box = new Map(laid.children.map((c) => [c.id, c]));
  const labelAt = new Map(
    (laid.edges ?? [])
      .filter((e) => e.labels?.length)
      .map((e) => {
        const l = e.labels[0];
        return [e.id, { x: l.x + l.width / 2, y: l.y + l.height / 2 }];
      }),
  );
  const route = new Map(
    (laid.edges ?? []).map((e) => {
      const sec = e.sections?.[0];
      return [e.id, sec && [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint]];
    }),
  );

  const nodes = data.nodes.map((n) => {
    const p = box.get(n.id);
    const bg = typeColor(n.reverse_engineering_type);
    const badge = isCollectorBadge(n);
    const { w, h, lines } = sizeOf(n, extraOf(n));
    const kind = typeLabel(n.reverse_engineering_type);
    const word = connective.get(n.id);
    return {
      id: n.id,
      type: "flow", // drawn by chart/FlowNode.jsx
      className: "react-flow__node-default", // keep React Flow's default node look
      position: { x: p.x, y: p.y },
      // Fixed size from the layout. React Flow only learns measured sizes via
      // onNodesChange, which this controlled chart doesn't use; without these
      // the minimap (and fitView before first paint) see size-less nodes.
      width: w,
      height: h,
      data: {
        type: n.reverse_engineering_type,
        text: n.label,
        badge,
        heading: word ? `${kind} · ${word}` : kind,
        lines,
        answers: answersOf.get(n.id),
        choices: answersOf.has(n.id) || badge ? undefined : choicesOf.get(n.id),
      },
      style: {
        width: w,
        height: h,
        boxSizing: "border-box",
        overflow: "hidden",
        background: bg,
        border: COLORS.nodeBorder,
        borderRadius: badge ? "50%" : 8,
        padding: badge ? 0 : 8,
        fontSize: 12,
      },
    };
  });

  return { nodes, edges: drawn.map((e) => makeEdge(e, via.get(e.id), route.get(e.id), labelAt.get(e.id), e.note)) };
}

function makeEdge(e, viaNodes, points, labelPos, note) {
  return {
    id: e.id,
    type: points?.length >= 2 ? "routed" : undefined,
    source: e.from,
    target: e.to,
    label: e.label || undefined,
    data: { via: viaNodes ?? [], points, labelPos, note },
    labelStyle: { fontSize: 12, fontWeight: 600 },
    labelBgStyle: { fill: "#fff" },
    markerEnd: { type: "arrowclosed" },
  };
}
