// Server-render smoke tests: every UI piece renders without throwing for real
// navigator states and real layout data.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ReactFlowProvider } from "@xyflow/react";
import { App as AntApp } from "antd";
import { buildIndex } from "../graph/index.js";
import * as F from "../nav/frontier.js";
import { nodeChoices, stepActions } from "../nav/actions.js";
import { simplify } from "../simplify.js";
import { buildGraph } from "../layout.js";
import NavPanel from "../nav/NavPanel.jsx";
import FlowNode from "../chart/FlowNode.jsx";
import { data } from "./helpers.js";

const g = buildIndex(data);
const noop = () => {};

// A sample of states: the first few hundred found breadth-first, taking every
// option at each step.
function states(limit = 80) {
  const out = [];
  const seen = new Set();
  const queue = [F.initState(g)];
  while (queue.length && out.length < limit) {
    const s = queue.shift();
    const key = s.frontier.map((f) => f.id).join(",") + "|" + s.visited.length;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    for (const f of s.frontier) {
      const opts = f.step.options ?? f.step.continuations ?? [];
      if (f.step.kind === "multi") queue.push(F.submit(s, g, f.id, []), F.submit(s, g, f.id, opts.map((o) => o.key)));
      else if (f.step.kind === "fork") queue.push(F.proceed(s, g, f.id));
      else for (const opt of opts) queue.push(F.choose(s, g, f.id, opt));
    }
  }
  return out;
}

const navOf = (s) => ({
  g, ...s, picks: new Set(), togglePick: noop, run: noop, choose: noop, submit: noop,
  proceed: noop, jumpTo: noop, back: noop, reset: noop, canBack: true,
});

describe("render smoke", () => {
  it("NavPanel renders every path of every sampled state", () => {
    const all = states();
    expect(all.length).toBe(80);
    for (const s of all) {
      const nav = navOf(s);
      for (let i = 0; i < s.frontier.length; i++) {
        const html = renderToString(<AntApp><NavPanel nav={nav} current={i} onSwitch={noop} onHide={noop} /></AntApp>);
        expect(html).toContain("Navigation");
        if (s.frontier.length > 1) expect(html.replaceAll("<!-- -->", "")).toContain(`Path ${i + 1} of ${s.frontier.length}`);
      }
    }
  }, 30000);

  it("FlowNode renders every laid-out node, live and answered", async () => {
    const { data: d, via } = simplify(data);
    const { nodes } = await buildGraph(d, via, nodeChoices(g));
    let interactive = 0;
    for (const n of nodes) {
      const live = n.data.answers || n.data.choices;
      if (live) interactive++;
      const variants = live
        ? [
            { ...n.data, run: noop },
            { ...n.data, run: noop, chosen: "yes", actions: stepActions(n.id, { kind: "choice", options: [{ key: "yes", label: "Yes", to: "x" }, { key: "no", label: "No", to: "y" }] }) },
          ]
        : [n.data];
      for (const v of variants) {
        const html = renderToString(
          <ReactFlowProvider>
            <FlowNode id={n.id} data={v} isConnectable={false} />
          </ReactFlowProvider>,
        );
        if (!n.data.badge && n.data.text) expect(html.length).toBeGreaterThan(50);
      }
    }
    expect(interactive).toBeGreaterThan(10);
  });
});
