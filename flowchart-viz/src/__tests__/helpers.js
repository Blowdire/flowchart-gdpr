// Tests run on a frozen chart (the GDPR demo drawing), not on the live
// src/flowchart.json, so importing a new drawing does not break snapshots.
import raw from "./fixtures/gdpr_demo.json";
import { normalizeTypes } from "../normalize.js";

export { raw };
export const data = normalizeTypes(raw);

// Compact, order-preserving view of a navigator state for snapshots.
export const view = (s) => ({
  visited: s.visited.length,
  last: s.visited.slice(-3),
  frontier: s.frontier.map((f) => `${f.id}:${f.step.kind}`),
  answers: s.answers,
});

// The action a scripted policy takes on one frontier entry, or null to stop.
export function policyAction(entry, pickOption, multiKeys) {
  const { id, step } = entry;
  if (step.kind === "choice") return { t: "choose", id, opt: pickOption(step.options) };
  if (step.kind === "multi") return { t: "submit", id, keys: multiKeys(step.options) };
  if (step.kind === "fork") return { t: "proceed", id };
  if (step.kind === "terminal" && step.continuations?.length) {
    return { t: "choose", id, opt: pickOption(step.continuations) };
  }
  return null;
}
