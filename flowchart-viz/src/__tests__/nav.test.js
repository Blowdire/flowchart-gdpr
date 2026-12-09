import { describe, expect, it } from "vitest";
import { buildIndex } from "../graph/index.js";
import * as F from "../nav/frontier.js";
import { applyCommand } from "../nav/commands.js";
import { collectControls, collectObligations, collectStatuses, resolveStep } from "../nav/resolvers.js";
import { data, policyAction, view } from "./helpers.js";

const g = buildIndex(data);

const apply = (s, a) => applyCommand(s, g, a);

// Always act on the first actionable frontier entry with the given policy.
function walk(pickOption, multiKeys, max = 150) {
  let s = F.initState(g);
  const trace = [view(s)];
  for (let i = 0; i < max; i++) {
    const a = s.frontier.map((f) => policyAction(f, pickOption, multiKeys)).find(Boolean);
    if (!a) break;
    const next = apply(s, a);
    if (next === s) break;
    s = next;
    trace.push(view(s));
  }
  return { s, trace };
}

const first = (opts) => opts[0];
const last = (opts) => opts[opts.length - 1];
const none = () => [];
const all = (opts) => opts.map((o) => o.key);

describe("navigator walks", () => {
  it("always first option, multi: none", () => {
    expect(walk(first, none).trace).toMatchSnapshot();
  });
  it("always last option, multi: all", () => {
    expect(walk(last, all).trace).toMatchSnapshot();
  });
  it("always first option, multi: all", () => {
    expect(walk(first, all).trace).toMatchSnapshot();
  });
  it("collected statuses and obligations after a long walk", () => {
    const { s } = walk(last, all);
    expect(collectStatuses(s.visited, g)).toMatchSnapshot();
    expect(collectObligations(s.visited, g)).toMatchSnapshot();
  });
  it("jumpTo rewinds to a visited node", () => {
    const { s } = walk(first, none);
    const target = s.visited[Math.floor(s.visited.length / 2)];
    expect(view(apply(s, { t: "jump", id: target }))).toMatchSnapshot();
  });
});

describe("ended paths", () => {
  it("stay in the frontier until dismissed, except the last one", () => {
    // Find a reachable state where one of several paths has ended.
    const queue = [F.initState(g)];
    let found = null;
    for (let i = 0; i < 5000 && queue.length && !found; i++) {
      const s = queue.shift();
      if (s.frontier.length > 1 && s.frontier.some(F.isEnded)) found = s;
      for (const f of s.frontier) {
        if (f.step.kind === "choice") for (const opt of f.step.options) queue.push(F.choose(s, g, f.id, opt));
        if (f.step.kind === "fork") queue.push(F.proceed(s, g, f.id));
        if (f.step.kind === "multi") queue.push(F.submit(s, g, f.id, []));
      }
    }
    expect(found).not.toBeNull();
    const ended = found.frontier.find(F.isEnded);
    const after = F.dismiss(found, g, ended.id);
    expect(after.frontier).toHaveLength(found.frontier.length - 1);
    expect(after.frontier).not.toContain(ended);
    // An open path cannot be dismissed, nor the last path standing.
    const open = found.frontier.find((f) => !F.isEnded(f));
    if (open) expect(F.dismiss(found, g, open.id)).toBe(found);
    const lone = { ...found, frontier: [ended] };
    expect(F.dismiss(lone, g, ended.id)).toBe(lone);
  });
});

describe("resolvers", () => {
  it("step kind of every node", () => {
    const kinds = Object.fromEntries(data.nodes.map((n) => [n.id, resolveStep(n.id, g).kind]));
    expect(kinds).toMatchSnapshot();
  });

  // Acknowledge ended paths straight away (what the user does with "Continue"),
  // keeping the last one if every path has ended.
  const dismissEnded = (s) => {
    for (const f of s.frontier.filter(F.isEnded)) s = F.dismiss(s, g, f.id);
    return s;
  };

  it("explores reachable states without throwing", () => {
    const seen = new Set();
    const queue = [F.initState(g)];
    let explored = 0;
    const reached = new Set();
    const visits = new Set();
    while (queue.length && explored < 3000) {
      const s = queue.shift();
      const key = s.frontier.map((f) => f.id).join(",") + "|" + s.visited.length;
      if (seen.has(key)) continue;
      seen.add(key);
      explored++;
      for (const id of s.visited) visits.add(id);
      for (const f of s.frontier) {
        reached.add(`${f.id}:${f.step.kind}:${(f.step.options ?? f.step.branches ?? f.step.continuations ?? []).map((o) => o.to ?? o.key).join(",")}`);
        expect(["choice", "multi", "auto", "fork", "terminal"]).toContain(f.step.kind);
        const acts = [];
        if (f.step.kind === "choice") acts.push(...f.step.options.map((opt) => ({ t: "choose", id: f.id, opt })));
        if (f.step.kind === "multi") acts.push({ t: "submit", id: f.id, keys: [] }, { t: "submit", id: f.id, keys: all(f.step.options) });
        if (f.step.kind === "fork") acts.push({ t: "proceed", id: f.id });
        for (const c of f.step.continuations ?? []) acts.push({ t: "choose", id: f.id, opt: c });
        for (const a of acts) queue.push(dismissEnded(apply(s, a)));
      }
    }
    expect(explored).toBeGreaterThan(50);
    expect({ explored, reached: [...reached].sort(), visited: visits.size }).toMatchSnapshot();
  }, 30000);
});

describe("controls", () => {
  it("lists a reached control with all its elements, nested", () => {
    const [dpa] = collectControls(["1380"], g);
    expect(dpa.label).toBe("Data Processing Agreement");
    expect(dpa.elements.map((e) => e.id)).toEqual(["670", "672", "673", "674", "675", "679", "680", "682", "683"]);
    expect(dpa.elements.find((e) => e.id === "675").children.map((e) => e.id)).toEqual(["677", "678"]);
  });

  it("keeps controls out of the statuses", () => {
    expect(collectStatuses(["1380"], g)).toEqual([]);
    expect(collectControls(["1380", "1380"], g)).toHaveLength(1);
  });
});

describe("parallel paths", () => {
  it("never lose another open path when one is acted on", () => {
    const key = (s) => s.frontier.map((f) => f.id).join(",") + "|" + Object.keys(s.answers).sort().join(",");
    const init = F.initState(g);
    const seen = new Set([key(init)]);
    const queue = [init];
    while (queue.length && seen.size < 1500) {
      const s = queue.shift();
      for (const f of s.frontier) {
        const a = policyAction(f, (opts) => opts[0], () => []) ?? (F.isEnded(f) ? { t: "dismiss", id: f.id } : null);
        if (!a) continue;
        const n = apply(s, a);
        if (n === s) continue;
        const ids = new Set(n.frontier.map((x) => x.id));
        expect(s.frontier.filter((x) => x.id !== f.id && !ids.has(x.id))).toEqual([]);
        if (!seen.has(key(n))) {
          seen.add(key(n));
          queue.push(n);
        }
      }
    }
  });
});

describe("report export", () => {
  it("renders the same walk-through as JSON, Markdown and HTML", async () => {
    const { buildReport, toJson, toMarkdown, toHtml } = await import("../nav/report.js");
    // Walk with the first option everywhere, then add a reached control.
    let s = F.initState(g);
    for (let i = 0; i < 40; i++) {
      const a = s.frontier.map((f) => policyAction(f, (o) => o[0], () => [])).find(Boolean);
      if (!a) break;
      const n = apply(s, a);
      if (n === s) break;
      s = n;
    }
    s = { ...s, visited: [...s.visited, "1380"] };
    const r = buildReport({ g, ...s }, { chart: "test.vsdx", now: new Date("2026-12-01T10:00:00Z") });

    expect(JSON.parse(toJson(r))).toEqual(r);
    expect(r.path).toHaveLength(s.visited.length);
    const dpa = r.controls.find((c) => c.node_id === "1380");
    expect(dpa.text).toBe("Data Processing Agreement");
    expect(dpa.elements[4].items).toHaveLength(2);

    const md = toMarkdown(r);
    expect(md).toContain("# GDPR assessment");
    expect(md).toContain("### Data Processing Agreement");
    expect(md).toContain("  - Consent requirement");
    for (const st of r.statuses) expect(md).toContain(st.text.slice(0, 20));

    const html = toHtml(r);
    expect(html).toContain("<h3>Data Processing Agreement</h3>");
    expect(html).not.toMatch(/<script/i);
  });

  it("escapes text in Markdown and HTML", async () => {
    const { toMarkdown, toHtml } = await import("../nav/report.js");
    const r = {
      chart: "a<b>.vsdx", generated_at: "2026-12-01T10:00:00Z", status: "complete", open_paths: 0,
      statuses: [{ node_id: "1", text: "<img src=x onerror=alert(1)> *bold*" }],
      obligations: [], controls: [], path: [],
    };
    expect(toHtml(r)).not.toContain("<img");
    expect(toMarkdown(r)).toContain("\\<img src=x onerror=alert(1)\\> \\*bold\\*");
  });
});
