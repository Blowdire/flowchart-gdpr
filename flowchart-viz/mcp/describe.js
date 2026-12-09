// Plain-JSON views of a navigator session, written for an LLM: every step says
// what it is, what the options are, and which tool acts on it.
import { answerWord, norm, truncate } from "../src/graph/text.js";
import { typeLabel } from "../src/theme.js";
import { isEnded } from "../src/nav/frontier.js";
import { collectObligations, collectStatuses, collectControls } from "../src/nav/resolvers.js";

const base = (id, g) => ({
  node_id: id,
  node_type: typeLabel(g.type(id)),
  text: norm(g.node(id)?.label),
});

const optionsOf = (opts) => opts.map((o) => ({ key: o.key, label: o.label }));

// One open path: the step waiting at its end and how to act on it.
// `alone`: it is the only open path.
export function describeStep(entry, g, alone) {
  const { id, step } = entry;
  const out = base(id, g);

  if (step.kind === "choice") {
    return {
      ...out,
      kind: "question",
      tool: "answer",
      options: optionsOf(step.options),
      ...(step.unhandled && { note: "Not a plain yes/no question: the options are the raw branches of the chart." }),
    };
  }
  if (step.kind === "multi") {
    return {
      ...out,
      kind: "select_conditions",
      tool: "select_conditions",
      instruction:
        `Select every condition below that applies (an empty list means none apply). ` +
        `They combine with ${step.connective}: the group is satisfied if ` +
        `${step.connective === "AND" ? "all of them apply" : "at least one applies"}.`,
      conditions: step.options.map((o) => ({ id: o.key, label: o.label })),
    };
  }
  if (step.kind === "fork") {
    return {
      ...out,
      kind: "fork",
      tool: "continue_path",
      instruction: step.branches.length > 1
        ? `${step.branches.length} branches continue from here in parallel; continue_path opens all of them.`
        : "Continue to the next step.",
      branches: step.branches.map((b) => b.label),
      ...(step.reason && { reached: step.reason }),
    };
  }
  if (step.kind === "terminal" && step.continuations?.length) {
    return {
      ...out,
      kind: "continue_choice",
      tool: "answer",
      instruction: "The chart does not interpret this node type yet; pick where to continue.",
      options: optionsOf(step.continuations),
      ...(step.reason && { reason: step.reason }),
    };
  }
  return {
    ...out,
    kind: "ended",
    ended: true,
    reason: step.reason ?? "end of path",
    tool: alone ? "restart" : "continue_path",
    instruction: alone
      ? "The walk-through is complete. Call get_results for the outcome."
      : "This parallel path has ended. Call continue_path on it to acknowledge and move on to the other open paths.",
  };
}

export function describeState(session) {
  const { g, state } = session;
  const alone = state.frontier.length === 1;
  const done = alone && isEnded(state.frontier[0]);
  const obligations = collectObligations(state.visited, g);
  return {
    status: done ? "complete" : "in_progress",
    open_paths: state.frontier.length,
    steps: state.frontier.map((f) => describeStep(f, g, alone)),
    progress: {
      steps_visited: state.visited.length,
      statuses_reached: collectStatuses(state.visited, g).map((s) => s.label),
      obligations_so_far: obligations.reduce((n, grp) => n + grp.items.length, 0),
      controls_reached: collectControls(state.visited, g).map((c) => c.label),
    },
    can_go_back: session.canBack,
  };
}

const elementTree = (elements) =>
  elements.map((el) => {
    const text = el.via ? `${el.via}: ${el.label}` : el.label;
    return el.children.length ? { text, items: elementTree(el.children) } : text;
  });

const requirementTree = (details) =>
  details.map((d) => (d.children.length ? { text: d.label, items: requirementTree(d.children) } : d.label));

export function describeResults(session) {
  const { g, state } = session;
  return {
    statuses_reached: collectStatuses(state.visited, g).map((s) => ({ node_id: s.id, text: s.label })),
    obligations: collectObligations(state.visited, g).map((grp) => ({
      heading: grp.mainLabel,
      obligations: grp.items.map((it) => ({
        node_id: it.id,
        text: it.label,
        requirements: requirementTree(it.details),
      })),
    })),
    controls: collectControls(state.visited, g).map((c) => ({
      node_id: c.id,
      text: c.label,
      elements: elementTree(c.elements),
    })),
  };
}

export function describePath(session) {
  const { g, state } = session;
  return state.visited.map((id, i) => ({
    step: i + 1,
    ...base(id, g),
    ...(state.answers[id] && { answer: state.answers[id].label }),
  }));
}

const neighbour = (id, edgeLabel, g) => ({
  node_id: id,
  node_type: typeLabel(g.type(id)),
  text: truncate(norm(g.node(id)?.label), 120),
  ...(norm(edgeLabel) && { edge_label: norm(edgeLabel) }),
});

export function describeNode(id, g) {
  if (!g.node(id)) return null;
  return {
    ...base(id, g),
    parents: g.in(id).map((e) => neighbour(e.from, e.label, g)),
    children: g.out(id).map((e) => neighbour(e.to, e.label, g)),
  };
}

export function searchNodes(query, g, limit = 10) {
  const needle = norm(query).toLowerCase();
  if (!needle) return [];
  return g.data.nodes
    .filter((n) => `${norm(n.label)} ${typeLabel(n.reverse_engineering_type)}`.toLowerCase().includes(needle))
    .slice(0, limit)
    .map((n) => ({ ...base(n.id, g), text: truncate(norm(n.label), 160) }));
}

// Resolves what the model typed to one of the step's options: exact key, exact
// label (case-insensitive), or a bare "yes" / "no".
export function findOption(options, wanted) {
  const w = norm(wanted).toLowerCase();
  const byKey = options.filter((o) => String(o.key).toLowerCase() === w);
  if (byKey.length === 1) return byKey[0];
  const byLabel = options.filter((o) => norm(o.label).toLowerCase() === w);
  if (byLabel.length === 1) return byLabel[0];
  if (w === "yes" || w === "no") {
    const byWord = options.filter((o) => answerWord(o.label) === w);
    if (byWord.length === 1) return byWord[0];
  }
  return null;
}
