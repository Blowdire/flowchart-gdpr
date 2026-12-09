import { useEffect } from "react";
import { answerAction, primaryAction, stepActions } from "./actions.js";

const isTyping = (t) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

// Keyboard shortcuts for the walk-through:
//   Y / N    answer a yes/no question
//   Enter    "Next" at a fork, or confirm a "select all that apply" step
//   ← / →    switch between parallel paths
//   B        back
// Y / N / Enter act on the path being shown (`current`, an index into the frontier).
export function useKeyboard(nav, { current = 0, switchTo } = {}) {
  const { frontier, picks, run } = nav;
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "b") return run({ t: "back" });
      if ((k === "arrowleft" || k === "arrowright") && frontier.length > 1 && switchTo) {
        e.preventDefault();
        const n = frontier.length;
        return switchTo((current + (k === "arrowright" ? 1 : n - 1)) % n);
      }
      const entry = frontier[current];
      if (!entry) return;
      const actions = stepActions(entry.id, entry.step, picks, { alone: frontier.length === 1 });
      let action = null;
      // A focused button handles Enter itself.
      if (k === "enter" && e.target?.tagName !== "BUTTON") action = primaryAction(actions);
      else if ((k === "y" || k === "n") && entry.step.kind === "choice") action = answerAction(actions, k === "y" ? "yes" : "no");
      if (action) run(action.act);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [frontier, picks, run, current, switchTo]);
}
