#!/usr/bin/env node
// Regenerates the chart the app and the MCP server are built from.
//
//   npm run import-visio -- path/to/drawing.vsdx            writes src/flowchart.json
//   npm run import-visio -- drawing.vsdx --out other.json   writes elsewhere
//   npm run import-visio -- drawing.vsdx --root "Question text?"
//
// Same conversion as the "Upload .vsdx" button in the app (src/visio/), and
// as the old generate_subtree_json.py. Commit the result to deploy it.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { formatFlowchartJson, vsdxToFlowchart, ROOT_TEXT } from "../src/visio/parseVsdx.js";
import { normalizeTypes } from "../src/normalize.js";
import { buildIndex } from "../src/graph/index.js";

const DEFAULT_OUT = fileURLToPath(new URL("../src/flowchart.json", import.meta.url));

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", short: "o", default: DEFAULT_OUT },
    root: { type: "string", default: ROOT_TEXT },
    help: { type: "boolean", short: "h" },
  },
});

if (values.help || positionals.length !== 1) {
  console.error("Usage: npm run import-visio -- <drawing.vsdx> [--out file.json] [--root \"root question\"]");
  process.exit(values.help ? 0 : 2);
}

const [input] = positionals;
try {
  const { chart, warnings } = await vsdxToFlowchart(readFileSync(input), { rootText: values.root });
  // Fail before writing if the app could not load it.
  buildIndex(normalizeTypes(chart));

  let before = null;
  if (existsSync(values.out)) {
    try {
      before = JSON.parse(readFileSync(values.out, "utf8"));
    } catch {
      // unreadable old file: just overwrite it
    }
  }
  writeFileSync(values.out, formatFlowchartJson(chart));

  for (const w of warnings) console.warn(`warning: ${w}`);
  console.log(`Wrote ${values.out}: start=${chart.start}, ${chart.nodes.length} nodes, ${chart.edges.length} edges`);
  if (before?.nodes && before?.edges) {
    const ids = (xs) => new Set(xs.map((x) => x.id));
    const diff = (a, b) => [...a].filter((x) => !b.has(x)).length;
    const [n0, n1, e0, e1] = [ids(before.nodes), ids(chart.nodes), ids(before.edges), ids(chart.edges)];
    console.log(`  vs previous: nodes +${diff(n1, n0)} -${diff(n0, n1)}, edges +${diff(e1, e0)} -${diff(e0, e1)}`);
  }
} catch (err) {
  console.error(`import-visio: ${err.message}`);
  process.exit(1);
}
