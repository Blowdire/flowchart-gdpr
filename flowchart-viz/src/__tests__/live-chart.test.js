// Smoke test for whatever drawing is currently imported as src/flowchart.json:
// it loads, lays out its steps, and a walk-through runs to the end.
import { describe, expect, it } from "vitest";
import raw from "../flowchart.json";
import { normalizeTypes } from "../normalize.js";
import { buildIndex } from "../graph/index.js";
import * as F from "../nav/frontier.js";
import { applyCommand } from "../nav/commands.js";
import { resolveStep } from "../nav/resolvers.js";
import { buildReport, toMarkdown } from "../nav/report.js";
import { policyAction } from "./helpers.js";

describe("live chart (src/flowchart.json)", () => {
  const g = buildIndex(normalizeTypes(raw));

  it("has a start node and resolves a step for every node", () => {
    expect(g.node(g.start)).toBeTruthy();
    for (const n of raw.nodes) expect(resolveStep(n.id, g).kind).toBeTruthy();
  });

  it("walks to the end taking the first option everywhere", () => {
    let s = F.initState(g);
    for (let i = 0; i < 2000; i++) {
      const a = s.frontier
        .map((f) => policyAction(f, (o) => o[0], () => []) ?? (F.isEnded(f) && s.frontier.length > 1 ? { t: "dismiss", id: f.id } : null))
        .find(Boolean);
      if (!a) break;
      const next = applyCommand(s, g, a);
      if (next === s) break;
      s = next;
    }
    expect(s.frontier).toHaveLength(1);
    expect(F.isEnded(s.frontier[0])).toBe(true);
    expect(toMarkdown(buildReport({ g, ...s }))).toContain("# GDPR assessment");
  });
});
