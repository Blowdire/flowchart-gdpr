// Turns a Visio .vsdx file into the chart JSON the app reads ({ start, nodes,
// edges }), in the browser or in Node.
//
// This is a port of the repo-root generate_subtree_json.py and reproduces its
// output exactly, including the quirks of the Python `vsdx` library it used:
//   - shapes are walked page by page, depth first through groups;
//   - a shape is a connector if some <Connect> starts at it (FromSheet);
//     its ends are the first Connects with FromCell BeginX / EndX;
//   - text is the shape's <Text> (all nested text), else its master's;
//   - FillForegnd / PinX / PinY come from the shape's own cell, else the
//     master shape's (no style sheet or theme lookup);
//   - only shapes with text become nodes; the chart is what is reachable
//     from the root question.
import { openZip } from "./unzip.js";
import { attrLocal, descendants, kid, kids, parseXml, textOf } from "./xml.js";

// keyed by fill colour + master name, as in generate_subtree_json.py
const TYPE_MAPPING = new Map(
  [
    ["#fff2cc", "Process", "Question Node"],
    ["#fff2cc", "Unknown", "Question Node"],
    ["#9dbb61", "Process", "Yes Node"],
    ["#c05046", "Process", "No Node"],
    ["#b7dde8", "Decision", "status node"],
    ["#e5b9b5", "Process", "obligation"],
    ["#e5b9b5", "Subprocess", "Obligations Node"],
    ["#ddd6e5", "Process", "if condition"],
    ["#ddd6e5", "Unknown", "if condition"],
    [null, "Subprocess", "Intermediate Conclusion"],
    [null, "Process", "Elements of control/obligation"],
    ["#f2f2f2", "Custom 4", "Explanatory Node"],
    ["#ab9ac0", "Start/End", "IF collector node"],
    ["#fcebdd", "Data", "control"],
  ].map(([color, master, type]) => [`${color}|${master}`, type]),
);

export const ROOT_TEXT =
  "Does your dataset contain information that identifies directly a natural person, without the need for additional information?";

const typeFor = (color, master) => TYPE_MAPPING.get(`${color ?? null}|${master}`) ?? "unknown";

// Python float() semantics as used by vsdx's to_float: missing -> null,
// unparsable -> 0.
function toFloat(v) {
  if (v == null) return null;
  const n = Number(v.trim());
  return v.trim() === "" || Number.isNaN(n) ? 0 : n;
}

// ---- package parts -------------------------------------------------------

async function readRels(zip, path) {
  if (!zip.has(path)) return new Map();
  const root = parseXml(await zip.readText(path));
  return new Map(kids(root, "Relationship").map((r) => [r.attrs.Id, r.attrs.Target]));
}

async function loadMasters(zip) {
  const masters = new Map(); // master ID -> { name, top }
  if (!zip.has("visio/masters/masters.xml")) return masters;
  const rels = await readRels(zip, "visio/masters/_rels/masters.xml.rels");
  const root = parseXml(await zip.readText("visio/masters/masters.xml"));
  for (const m of kids(root, "Master")) {
    const target = rels.get(attrLocal(kid(m, "Rel"), "id"));
    if (!target) continue;
    const xml = parseXml(await zip.readText(`visio/masters/${target}`));
    const shapes = kid(xml, "Shapes");
    const top = shapes ? kids(shapes, "Shape")[0] : undefined;
    masters.set(m.attrs.ID, { name: m.attrs.NameU || m.attrs.Name || "Unknown", top });
  }
  return masters;
}

async function loadPages(zip) {
  const rels = await readRels(zip, "visio/pages/_rels/pages.xml.rels");
  const root = parseXml(await zip.readText("visio/pages/pages.xml"));
  const pages = [];
  for (const p of kids(root, "Page")) {
    const target = rels.get(attrLocal(kid(p, "Rel"), "id"));
    if (!target) continue;
    pages.push(parseXml(await zip.readText(`visio/pages/${target}`)));
  }
  return pages;
}

// ---- shapes ----------------------------------------------------------------

// Every <Shape> inside a <Shapes>, parent before children (groups recursed).
// Sub-shapes without their own Master inherit their parent's.
function allShapes(shapesEl, inheritedMaster = undefined, out = []) {
  for (const el of kids(shapesEl, "Shape")) {
    const master = el.attrs.Master ?? inheritedMaster;
    out.push({ el, master });
    if (el.attrs.Type === "Group") {
      const inner = kid(el, "Shapes");
      if (inner) allShapes(inner, master, out);
    }
  }
  return out;
}

function makeResolver(masters) {
  const masterShapeCache = new Map();

  // The master shape a page shape inherits from, or null.
  function masterShapeOf({ el, master }) {
    const m = master != null ? masters.get(master) : undefined;
    if (!m || !m.top) return null;
    const sub = el.attrs.MasterShape;
    if (sub == null) return { el: m.top, master: undefined };
    const key = `${master}|${sub}`;
    if (!masterShapeCache.has(key)) {
      const inner = kid(m.top, "Shapes");
      const found = inner ? allShapes(inner).find((s) => s.el.attrs.ID === sub) : undefined;
      masterShapeCache.set(key, found ? { el: found.el, master: undefined } : null);
    }
    return masterShapeCache.get(key);
  }

  function cellValue(shape, name) {
    const cell = kids(shape.el, "Cell").find((c) => c.attrs.N === name);
    if (cell) return cell.attrs.V ?? null;
    if (shape.master == null) return null;
    const ms = masterShapeOf(shape);
    return ms ? cellValue(ms, name) : null;
  }

  function text(shape) {
    const t = kid(shape.el, "Text");
    if (t) return textOf(t);
    if (shape.master != null) {
      const ms = masterShapeOf(shape);
      if (ms) {
        const mt = text(ms);
        if (mt) return mt;
      }
    }
    return "";
  }

  return { cellValue, text };
}

// ---- public API ----------------------------------------------------------

// All text shapes and connectors in the drawing (parse_all in the Python).
export async function parseAll(input) {
  const zip = openZip(input);
  if (!zip.has("visio/pages/pages.xml")) throw new Error("Not a Visio drawing (no visio/pages/pages.xml).");
  const masters = await loadMasters(zip);
  const pages = await loadPages(zip);
  const { cellValue, text } = makeResolver(masters);

  const nodes = [];
  const edges = [];
  for (const page of pages) {
    const shapesEl = kid(page, "Shapes");
    if (!shapesEl) continue;
    // A shape's connects are those that start or end at it.
    const connects = descendants(page, "Connect").map((c) => ({
      from: c.attrs.FromSheet,
      to: c.attrs.ToSheet,
      fromRel: c.attrs.FromCell,
    }));
    const touching = new Map();
    for (const c of connects) {
      for (const id of new Set([c.from, c.to])) {
        if (!touching.has(id)) touching.set(id, []);
        touching.get(id).push(c);
      }
    }

    for (const shape of allShapes(shapesEl, shapesEl.attrs.Master)) {
      const id = shape.el.attrs.ID ?? null;
      const mine = touching.get(id) ?? [];
      const label = text(shape);
      if (mine.some((c) => c.from === id)) {
        const begin = mine.find((c) => c.fromRel === "BeginX");
        const end = mine.find((c) => c.fromRel === "EndX");
        edges.push({ id, label, from: begin ? begin.to : null, to: end ? end.to : null });
      } else if (label) {
        const color = cellValue(shape, "FillForegnd");
        const masterName = shape.master != null && masters.has(shape.master) ? masters.get(shape.master).name : "Unknown";
        nodes.push({
          id,
          label,
          shape_type: shape.el.attrs.Type ?? null,
          color,
          mp_name: masterName,
          reverse_engineering_type: typeFor(color, masterName),
          x: toFloat(cellValue(shape, "PinX")),
          y: toFloat(cellValue(shape, "PinY")),
        });
      }
    }
  }
  return { nodes, edges };
}

const normText = (s) => (s ?? "").toLowerCase().replaceAll("\n", " ").trim();

// Everything reachable from `startId`, keeping document order.
export function subtree({ nodes, edges }, startId) {
  const out = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) if (out.has(e.from)) out.get(e.from).push(e);

  const seenNodes = new Set();
  const seenEdges = new Set();
  const queue = [startId];
  while (queue.length) {
    const id = queue.shift();
    if (seenNodes.has(id)) continue;
    seenNodes.add(id);
    for (const e of out.get(id) ?? []) {
      seenEdges.add(e.id);
      if (e.to && !seenNodes.has(e.to)) queue.push(e.to);
    }
  }
  return {
    start: startId,
    nodes: nodes.filter((n) => seenNodes.has(n.id)),
    edges: edges.filter((e) => seenEdges.has(e.id)),
  };
}

// Picks the start node: the one whose text is `rootText`; failing that, the
// node with no incoming edge that reaches the most of the drawing.
export function findStart(all, rootText = ROOT_TEXT) {
  const wanted = normText(rootText);
  const exact = all.nodes.find((n) => normText(n.label) === wanted);
  if (exact) return { id: exact.id, matched: true };

  const hasIncoming = new Set(all.edges.map((e) => e.to));
  let best = null;
  for (const n of all.nodes) {
    if (hasIncoming.has(n.id)) continue;
    const size = subtree(all, n.id).nodes.length;
    if (!best || size > best.size) best = { id: n.id, size };
  }
  if (!best) throw new Error("Could not find where the flowchart starts (every node has an incoming arrow).");
  return { id: best.id, matched: false };
}

// .vsdx bytes -> chart JSON. `warnings` explains anything that needed a guess.
export async function vsdxToFlowchart(input, { rootText = ROOT_TEXT } = {}) {
  const all = await parseAll(input);
  if (all.nodes.length === 0) throw new Error("The drawing has no shapes with text.");
  const start = findStart(all, rootText);
  const chart = subtree(all, start.id);
  const warnings = [];
  if (!start.matched) {
    const label = all.nodes.find((n) => n.id === start.id).label.replace(/\s+/g, " ").trim();
    warnings.push(`Root question not found; starting from node ${start.id} ("${label.slice(0, 80)}").`);
  }
  return { chart, warnings };
}

// The chart as the text of src/flowchart.json. Non-ASCII is escaped like
// Python's json.dump, so re-importing an unchanged drawing leaves the
// committed file byte-for-byte identical.
export function formatFlowchartJson(chart) {
  return JSON.stringify(chart, null, 4).replace(
    /[\u0080-\uffff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
