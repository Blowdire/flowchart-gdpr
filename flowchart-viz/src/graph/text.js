// Text helpers for Visio labels.

// Visio labels carry non-breaking spaces and stray newlines; keeps line breaks.
export function cleanText(s) {
  return (s || "")
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

// Single-line form: every whitespace run collapsed to one space.
export const norm = (s) => (s || "").replace(/\s+/g, " ").trim();

// "OR" / "AND" written on an edge: says how sibling conditions combine.
export const connectiveOf = (label) => {
  const w = norm(label).toUpperCase();
  return w === "OR" || w === "AND" ? w : null;
};
export const isConnective = (label) => connectiveOf(label) != null;

// "Yes, but..." -> "yes", "No" -> "no"; anything else is returned lowercased.
export const answerWord = (s) => {
  const t = (s ?? "").trim().toLowerCase();
  return t.startsWith("yes") ? "yes" : t.startsWith("no") ? "no" : t;
};

// "A long sentence" -> "A long sen…" (at most n characters).
export const truncate = (s, n = 64) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
