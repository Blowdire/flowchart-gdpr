import { describe, expect, it } from "vitest";
import { raw } from "./helpers.js";
import { simplify } from "../simplify.js";
import { buildGraph } from "../layout.js";
import { data } from "./helpers.js";
import { buildIndex } from "../graph/index.js";
import { nodeChoices } from "../nav/actions.js";

const choicesOf = () => nodeChoices(buildIndex(data));

const r = (n) => Math.round(n);

describe("graph pipeline", () => {
  it("normalizeTypes retypes these nodes", () => {
    const before = new Map(raw.nodes.map((n) => [n.id, n.reverse_engineering_type]));
    const changed = data.nodes
      .filter((n) => before.get(n.id) !== n.reverse_engineering_type)
      .map((n) => `${n.id}: ${before.get(n.id)} -> ${n.reverse_engineering_type}`);
    expect(changed).toMatchSnapshot();
  });

  it("simplify folds Yes/No nodes into edges", () => {
    const { data: s, via } = simplify(data);
    expect({
      nodes: s.nodes.map((n) => n.id),
      edges: s.edges.map((e) => `${e.id} ${e.from}->${e.to} [${e.label ?? ""}]`),
      via: [...via].map(([k, v]) => `${k}: ${v.join(",")}`),
    }).toMatchSnapshot();
  });

  // Captures ranks, sizes, connectives, folded answers and ELK routes in one go.
  for (const simplified of [true, false]) {
    it(`layout (${simplified ? "simplified" : "full"})`, async () => {
      const { data: d, via } = simplified ? simplify(data) : { data, via: undefined };
      const out = await buildGraph(d, via, choicesOf());
      expect({
        nodes: out.nodes.map(
          (n) => `${n.id} ${r(n.position.x)},${r(n.position.y)} ${n.style.width}x${n.style.height} ${n.data.type}` +
            `${n.data.answers ? ` answers=${n.data.answers.join("|")}` : ""}` +
            `${n.data.choices ? ` choices=${n.data.choices.length}` : ""}`,
        ),
        edges: out.edges.map(
          (e) => `${e.id} ${e.source}->${e.target} [${e.label ?? ""}] via=${e.data.via.join(",")} pts=${e.data.points?.length ?? 0}`,
        ),
      }).toMatchSnapshot();
    });
  }
});
