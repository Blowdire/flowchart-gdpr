import { useCallback, useEffect, useMemo, useState } from "react";
import { buildIndex } from "../graph/index.js";
import * as F from "./frontier.js";
import { applyCommand } from "./commands.js";

export const STORAGE_KEY = "flowchart-viz:actions:v1";
const NO_PICKS = new Set();

// Each stack entry is a state plus the command that produced it, so the whole
// session can be saved as a list of commands and replayed on reload.
const apply = applyCommand;

const fresh = (g) => [{ s: F.initState(g), a: null }];

function restore(g, storageKey) {
  const stack = fresh(g);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    for (const a of saved) {
      const prev = stack[stack.length - 1].s;
      const next = apply(prev, g, a);
      if (next !== prev) stack.push({ s: next, a });
    }
  } catch {
    return fresh(g);
  }
  return stack;
}

// Thin React wrapper around the pure frontier engine, with a full-state undo
// stack for "Back". Progress is kept in localStorage.
//
// Also holds `picks`: the conditions ticked in an active "select all that
// apply" step, shared by the chart and the panel. They belong to the frontier
// they were made on, so they clear themselves whenever the frontier changes.
//
// `storageKey` separates the progress of different charts (an uploaded chart
// must not replay the built-in chart's answers).
export function useNavigator(data, storageKey = STORAGE_KEY) {
  const g = useMemo(() => buildIndex(data), [data]);
  const [stack, setStack] = useState(() => restore(g, storageKey));
  const state = stack[stack.length - 1].s;
  const [pickState, setPickState] = useState({ frontier: null, set: NO_PICKS });
  const picks = pickState.frontier === state.frontier ? pickState.set : NO_PICKS;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(stack.slice(1).map((x) => x.a)));
    } catch {
      // storage unavailable (private mode, quota) - progress just won't persist
    }
  }, [stack, storageKey]);

  // Runs one command: an engine action (choose / submit / proceed / jump) or
  // a stack operation (back / reset).
  const run = useCallback(
    (a) => {
      if (a.t === "back") return setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
      if (a.t === "reset") return setStack(fresh(g));
      setStack((st) => {
        const prev = st[st.length - 1].s;
        const next = apply(prev, g, a);
        return next === prev ? st : [...st, { s: next, a }];
      });
    },
    [g],
  );

  const togglePick = useCallback(
    (key) => {
      const frontier = state.frontier;
      setPickState((p) => {
        const next = new Set(p.frontier === frontier ? p.set : NO_PICKS);
        next.has(key) ? next.delete(key) : next.add(key);
        return { frontier, set: next };
      });
    },
    [state.frontier],
  );

  const choose = useCallback((id, opt) => run({ t: "choose", id, opt }), [run]);
  const submit = useCallback((id, keys) => run({ t: "submit", id, keys }), [run]);
  const proceed = useCallback((id) => run({ t: "proceed", id }), [run]);
  const jumpTo = useCallback((id) => run({ t: "jump", id }), [run]);
  const back = useCallback(() => run({ t: "back" }), [run]);
  const reset = useCallback(() => run({ t: "reset" }), [run]);

  return {
    g,
    ...state,
    picks,
    togglePick,
    run,
    choose,
    submit,
    proceed,
    jumpTo,
    back,
    reset,
    canBack: stack.length > 1,
  };
}
