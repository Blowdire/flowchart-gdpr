import { useEffect, useMemo, useState } from "react";
import { buildGraph } from "../layout.js";
import { simplify } from "../simplify.js";

const EMPTY = { nodes: [], edges: [] };

// The laid-out chart (always the simplified view: pure Yes/No nodes folded
// into labelled edges). ELK runs once, asynchronously.
//
// Also returns lookups: `byId` (node by id) and `anchor(id)` - the drawn node
// that stands in for a Yes/No node folded into an edge (the question it hangs
// off), or the id itself.
export function useChartLayout(data, choicesOf) {
  const [layout, setLayout] = useState(EMPTY);

  useEffect(() => {
    let live = true;
    const { data: shown, via } = simplify(data);
    buildGraph(shown, via, choicesOf).then((l) => live && setLayout(l));
    return () => {
      live = false;
    };
  }, [data, choicesOf]);

  return useMemo(() => {
    const byId = new Map(layout.nodes.map((n) => [n.id, n]));
    const hiddenAt = new Map();
    for (const e of layout.edges) for (const id of e.data.via) hiddenAt.set(id, e.source);
    return { ...layout, byId, anchor: (id) => hiddenAt.get(id) ?? id };
  }, [layout]);
}
