import { buildIndex } from "../graph/index.js";
import * as F from "./frontier.js";
import { applyCommand } from "./commands.js";

// A headless walk-through: the navigator state plus an undo stack, without
// React. `run` takes the same commands as useNavigator's `run` (including
// { t: "back" } and { t: "reset" }) and reports whether anything changed.
export function createSession(data) {
  const g = buildIndex(data);
  let stack = [F.initState(g)];
  return {
    g,
    get state() {
      return stack[stack.length - 1];
    },
    get canBack() {
      return stack.length > 1;
    },
    run(a) {
      if (a.t === "reset") {
        stack = [F.initState(g)];
        return true;
      }
      if (a.t === "back") {
        if (stack.length < 2) return false;
        stack = stack.slice(0, -1);
        return true;
      }
      const prev = stack[stack.length - 1];
      const next = applyCommand(prev, g, a);
      if (next === prev) return false;
      stack = [...stack, next];
      return true;
    },
  };
}
