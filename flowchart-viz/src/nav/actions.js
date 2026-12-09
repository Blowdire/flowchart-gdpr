import { answerWord } from "../graph/text.js";
import { T } from "../graph/types.js";
import { resolveStep } from "./resolvers.js";

// What the user can do at one frontier entry, independent of where it is drawn
// (side panel, bottom bar, buttons inside the node). Each action carries the
// navigator command it runs (`act`, see useNavigator's `run`).
//
//   { key, label, tone, act, count? }
//   tone: "yes" | "no" | "accent" | "multi" | "outline"
//
// Steps of kind "multi" give one "submit" action whose `count` is the number of
// ticked conditions in `picks`. An ended path gives "Continue" (dismiss it) while
// other paths are still open (`alone` false), otherwise "Restart".

const toneOf = (label) => {
  const w = answerWord(label);
  return w === "yes" || w === "no" ? w : "accent";
};

export function stepActions(id, step, picks = new Set(), { alone = true } = {}) {
  switch (step.kind) {
    case "choice":
      return step.options.map((opt) => ({
        key: opt.key,
        label: opt.label,
        tone: toneOf(opt.label),
        act: { t: "choose", id, opt },
      }));
    case "multi": {
      const keys = step.options.map((o) => o.key).filter((k) => picks.has(k));
      return [{ key: "submit", label: "Submit", tone: "multi", count: keys.length, act: { t: "submit", id, keys } }];
    }
    case "fork":
      return [{ key: "next", label: "Next →", tone: "accent", act: { t: "proceed", id } }];
    case "terminal":
      if (step.continuations?.length) {
        return step.continuations.map((opt) => ({
          key: opt.key,
          label: opt.label,
          tone: "outline",
          act: { t: "choose", id, opt },
        }));
      }
      if (!alone) return [{ key: "dismiss", label: "Continue", tone: "accent", act: { t: "dismiss", id } }];
      return [{ key: "restart", label: "Restart ↺", tone: "accent", act: { t: "reset" } }];
    default:
      return [];
  }
}

// The one action Enter triggers, if the step has an obvious default.
export const primaryAction = (actions) =>
  actions.length === 1 && ["submit", "next", "dismiss"].includes(actions[0].key) ? actions[0] : null;

// The action a Y / N key press picks: the only option starting with that word.
export function answerAction(actions, word) {
  const hits = actions.filter((a) => a.act.t === "choose" && a.tone === word);
  return hits.length === 1 ? hits[0] : null;
}

// Questions offering more than Yes/No ("Do you: ...") list their options inside
// the chart node: node id -> [{ key, label }]. Yes/No and if-condition nodes
// are left out - their branches are drawn as nodes or edges of their own.
const DRAWN_AS_BRANCHES = new Set([T.YES, T.NO, T.IF_COND]);

export function nodeChoices(g) {
  const m = new Map();
  for (const n of g.data.nodes) {
    if (DRAWN_AS_BRANCHES.has(n.reverse_engineering_type)) continue;
    const step = resolveStep(n.id, g);
    if (step.kind !== "choice") continue;
    if (step.options.every((o) => toneOf(o.label) !== "accent")) continue;
    m.set(n.id, step.options.map(({ key, label }) => ({ key, label })));
  }
  return m;
}
