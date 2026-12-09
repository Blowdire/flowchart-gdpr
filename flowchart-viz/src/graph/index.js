// Indexed view over a flowchart { start, nodes, edges }: O(1) node lookup and
// edge adjacency. Edges with a missing endpoint are dropped.
export function buildIndex(data) {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const outEdges = new Map();
  const inEdges = new Map();
  for (const n of data.nodes) {
    outEdges.set(n.id, []);
    inEdges.set(n.id, []);
  }
  for (const e of data.edges) {
    if (!byId.has(e.from) || !byId.has(e.to)) continue;
    outEdges.get(e.from).push(e);
    inEdges.get(e.to).push(e);
  }
  const out = (id) => outEdges.get(id) ?? [];
  const inn = (id) => inEdges.get(id) ?? [];
  return {
    data,
    start: data.start,
    node: (id) => byId.get(id) ?? null,
    type: (id) => byId.get(id)?.reverse_engineering_type,
    out,
    in: inn,
    kids: (id) => out(id).map((e) => e.to),
    parents: (id) => inn(id).map((e) => e.from),
  };
}
