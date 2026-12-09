// Colours, type names and screen geometry shared by the chart and the panels.

export const COLORS = {
  yes: "#16a34a",
  no: "#dc2626",
  accent: "#2563eb",
  multi: "#7c3aed",
  visited: "#16a34a",
  idleEdge: "#b1b1b7",
  selectedGlow: "rgba(245,158,11,0.5)",
  activeGlow: "rgba(37,99,235,0.25)",
  pickedGlow: "rgba(124,58,237,0.3)",
  nodeBorder: "1px solid rgba(0,0,0,0.25)",
};

// Button colour for an answer word ("yes" / "no"); anything else is accent.
export const TONE = { yes: COLORS.yes, no: COLORS.no };
export const toneColor = (word) => TONE[word] ?? COLORS.accent;

// Fill per reverse_engineering_type.
export const TYPE_COLORS = {
  "Question Node": "#fff2cc",
  "Yes Node": "#9dbb61",
  "No Node": "#c05046",
  "status node": "#b7dde8",
  "condition": "#f9d9b0",
  "obligation": "#e5b9b5",
  "Obligations Node": "#d9a7a1",
  "if condition": "#ddd6e5",
  "IF collector node": "#ab9ac0",
  "Explanatory Node": "#f2f2f2",
  "control": "#fcebdd",
  "Elements of control/obligation": "#ffffff",
  "Intermediate Conclusion": "#e2f0d9",
  unknown: "#eeeaf2",
};
export const typeColor = (t) => TYPE_COLORS[t] ?? TYPE_COLORS.unknown;

// Plain-language names for the Visio type strings.
export const TYPE_LABELS = {
  "Question Node": "Question",
  "Yes Node": "Yes branch",
  "No Node": "No branch",
  "status node": "Status",
  condition: "Condition",
  obligation: "Obligation",
  "Obligations Node": "Obligations",
  "if condition": "Condition (all/any of)",
  "IF collector node": "Condition group",
  "Explanatory Node": "Note",
  control: "Control",
  "Elements of control/obligation": "Elements of a control",
  "Intermediate Conclusion": "Intermediate conclusion",
  unknown: "Other",
};
export const typeLabel = (t) => TYPE_LABELS[t] ?? t ?? "";

// Panel sizes. The camera keeps nodes inside what the floating tools leave free.
export const GEOMETRY = {
  margin: 12,
  toolsWidth: 260, // search / toggles / detail column, top-left
  panelWidth: 380, // navigation sidebar, docked right
  narrowQuery: "(max-width: 700px)",
};

// Part of the chart area (px from each of its edges) that the floating tools
// leave uncovered. The navigation sidebar sits beside the chart, not over it.
export function freeArea({ narrow }) {
  if (narrow) return { left: 20, right: 20, top: 80, bottom: 60 };
  const { margin, toolsWidth } = GEOMETRY;
  return { left: margin + toolsWidth + 28, right: 60, top: 60, bottom: 60 };
}
