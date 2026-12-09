// The .vsdx importer must reproduce what generate_subtree_json.py produced
// from gdpr_demo.vsdx (the frozen test fixture) exactly.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { raw } from "./helpers.js";
import { formatFlowchartJson, vsdxToFlowchart } from "../visio/parseVsdx.js";
import { parseXml, textOf, kids } from "../visio/xml.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const drawing = readFileSync(here("../../../gdpr_demo.vsdx"));

describe("vsdx import", () => {
  it("reproduces the Python output for gdpr_demo.vsdx", async () => {
    const { chart, warnings } = await vsdxToFlowchart(drawing);
    expect(warnings).toEqual([]);
    expect(chart).toEqual(raw);
  });

  it("writes the same file byte for byte", async () => {
    const { chart } = await vsdxToFlowchart(drawing);
    expect(formatFlowchartJson(chart)).toBe(readFileSync(here("./fixtures/gdpr_demo.json"), "utf8"));
  });

  it("falls back to the largest top-level tree when the root question is missing", async () => {
    const { chart, warnings } = await vsdxToFlowchart(drawing, { rootText: "no such question" });
    expect(chart.start).toBe(raw.start);
    expect(warnings[0]).toMatch(/Root question not found/);
  });

  it("rejects files that are not .vsdx packages", async () => {
    await expect(vsdxToFlowchart(new TextEncoder().encode("not a zip"))).rejects.toThrow(/not a ZIP/);
  });
});

describe("xml reader", () => {
  it("handles entities, CDATA, nested text and '>' inside attributes", () => {
    const root = parseXml(
      `<?xml version="1.0"?><!-- c --><a x='1 &gt; 0' y="b>c"><T>Yes&#160;<cp IX="0"/>a &amp; b<![CDATA[<raw>]]></T><b/></a>`,
    );
    expect(root.attrs).toEqual({ x: "1 > 0", y: "b>c" });
    expect(textOf(kids(root, "T")[0])).toBe("Yes a & b<raw>");
    expect(kids(root).map((k) => k.name)).toEqual(["T", "b"]);
  });
});
