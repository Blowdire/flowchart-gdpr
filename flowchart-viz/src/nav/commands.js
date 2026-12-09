import * as F from "./frontier.js";

// One navigator command applied to a state (pure). Shared by the React hook
// (useNavigator), headless sessions (session.js, the MCP server) and tests.
//
//   { t: "choose",  id, opt }    pick an option / continuation
//   { t: "submit",  id, keys }   submit ticked conditions
//   { t: "proceed", id }         "Next" at a fork
//   { t: "dismiss", id }         acknowledge an ended path
//   { t: "jump",    id }         rewind to a visited node
//
// Returns the same state object when the command does not apply.
export function applyCommand(state, g, a) {
  switch (a.t) {
    case "choose": return F.choose(state, g, a.id, a.opt);
    case "submit": return F.submit(state, g, a.id, a.keys);
    case "proceed": return F.proceed(state, g, a.id);
    case "dismiss": return F.dismiss(state, g, a.id);
    case "jump": return F.jumpTo(state, g, a.id);
    default: return state;
  }
}
