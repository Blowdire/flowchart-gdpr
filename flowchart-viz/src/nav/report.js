import { isEnded } from "./frontier.js";
import { collectControls, collectObligations, collectStatuses } from "./resolvers.js";
import { norm } from "../graph/text.js";
import { typeLabel } from "../theme.js";

// The outcome of a walk-through as plain data, and its JSON / Markdown / HTML
// renderings. One source, so every export says the same thing.
//
//   { chart, generated_at, status, open_paths, statuses, obligations, controls, path }
//
// Nested items (an obligation's requirements, a control's elements) are
// { text, items } trees, `items` empty for a leaf.

const tree = (nodes, textOf = (n) => n.label) =>
  nodes.map((n) => ({ text: textOf(n) || n.id, items: tree(n.children, textOf) }));

const elementText = (el) => (el.via ? `${el.via}: ${el.label}` : el.label);

export function buildReport({ g, visited, frontier, answers }, { chart = "Built-in GDPR chart", now = new Date() } = {}) {
  const complete = frontier.length === 1 && isEnded(frontier[0]);
  return {
    chart,
    generated_at: now.toISOString(),
    status: complete ? "complete" : "in_progress",
    open_paths: complete ? 0 : frontier.filter((f) => !isEnded(f)).length,
    statuses: collectStatuses(visited, g).map((s) => ({ node_id: s.id, text: s.label })),
    obligations: collectObligations(visited, g).map((grp) => ({
      heading: grp.mainLabel,
      obligations: grp.items.map((it) => ({ node_id: it.id, text: it.label, requirements: tree(it.details) })),
    })),
    controls: collectControls(visited, g).map((c) => ({
      node_id: c.id,
      text: c.label,
      elements: tree(c.elements, elementText),
    })),
    path: visited.map((id, i) => ({
      step: i + 1,
      node_id: id,
      type: typeLabel(g.type(id)),
      text: norm(g.node(id)?.label),
      ...(answers[id] && { answer: answers[id].label }),
    })),
  };
}

export const toJson = (report) => JSON.stringify(report, null, 2);

// ---- Markdown -----------------------------------------------------------

// Keeps Visio text from being read as Markdown syntax.
const md = (s) => (s ?? "").replace(/([\\`*_[\]<>#|])/g, "\\$1");

const mdTree = (items, depth) =>
  items.flatMap((it) => [`${"  ".repeat(depth)}- ${md(it.text)}`, ...mdTree(it.items, depth + 1)]);

const when = (iso) => new Date(iso).toLocaleString();
const statusLine = (r) =>
  r.status === "complete" ? "Complete" : `In progress (${r.open_paths} open path${r.open_paths === 1 ? "" : "s"})`;

export function toMarkdown(r) {
  const out = [
    "# GDPR assessment",
    "",
    `- **Chart:** ${md(r.chart)}`,
    `- **Generated:** ${when(r.generated_at)}`,
    `- **Status:** ${statusLine(r)}`,
    "",
    "## Statuses reached",
    "",
    ...(r.statuses.length ? r.statuses.map((s) => `- ${md(s.text)}`) : ["_None_"]),
    "",
    "## Obligations",
    "",
  ];
  if (!r.obligations.length) out.push("_None_", "");
  for (const grp of r.obligations) {
    out.push(`### ${md(grp.heading)}`, "");
    for (const o of grp.obligations) out.push(`- **${md(o.text)}**`, ...mdTree(o.requirements, 1));
    out.push("");
  }
  out.push("## Controls", "");
  if (!r.controls.length) out.push("_None_", "");
  for (const c of r.controls) out.push(`### ${md(c.text)}`, "", ...(c.elements.length ? mdTree(c.elements, 0) : ["_No elements listed_"]), "");
  out.push("## Path taken", "");
  for (const p of r.path) out.push(`${p.step}. *${md(p.type)}* — ${md(p.text)}${p.answer ? ` → **${md(p.answer)}**` : ""}`);
  return out.join("\n") + "\n";
}

// ---- HTML (printed to PDF) -----------------------------------------------

const esc = (s) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const htmlTree = (items) =>
  items.length ? `<ul>${items.map((it) => `<li>${esc(it.text)}${htmlTree(it.items)}</li>`).join("")}</ul>` : "";

const none = '<p class="none">None</p>';

export function toHtml(r) {
  const obligations = r.obligations
    .map(
      (grp) =>
        `<h3>${esc(grp.heading)}</h3><ul>${grp.obligations
          .map((o) => `<li><strong>${esc(o.text)}</strong>${htmlTree(o.requirements)}</li>`)
          .join("")}</ul>`,
    )
    .join("");
  const controls = r.controls
    .map((c) => `<h3>${esc(c.text)}</h3>${c.elements.length ? htmlTree(c.elements) : '<p class="none">No elements listed</p>'}`)
    .join("");
  const path = r.path
    .map(
      (p) =>
        `<li><span class="type">${esc(p.type)}</span> ${esc(p.text)}${p.answer ? ` <span class="answer">→ ${esc(p.answer)}</span>` : ""}</li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>GDPR assessment</title>
<style>
  @page { margin: 18mm 16mm; }
  body { font: 11pt/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f1f1f; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 6pt; }
  h2 { font-size: 14pt; margin: 18pt 0 6pt; padding-bottom: 3pt; border-bottom: 1px solid #d9d9d9; break-after: avoid; }
  h3 { font-size: 11.5pt; margin: 10pt 0 4pt; break-after: avoid; }
  ul, ol { margin: 0 0 6pt; padding-left: 18pt; }
  li { margin: 2pt 0; break-inside: avoid; }
  .meta { color: #595959; margin: 0 0 4pt; }
  .none { color: #8c8c8c; font-style: italic; }
  .type { color: #8c8c8c; font-size: 9pt; text-transform: uppercase; letter-spacing: .03em; }
  .answer { font-weight: 600; color: #237804; }
</style></head><body>
<h1>GDPR assessment</h1>
<p class="meta">Chart: ${esc(r.chart)} · Generated ${esc(when(r.generated_at))} · ${esc(statusLine(r))}</p>
<h2>Statuses reached</h2>
${r.statuses.length ? `<ul>${r.statuses.map((s) => `<li>${esc(s.text)}</li>`).join("")}</ul>` : none}
<h2>Obligations</h2>
${obligations || none}
<h2>Controls</h2>
${controls || none}
<h2>Path taken</h2>
<ol>${path}</ol>
</body></html>`;
}

// ---- browser helpers ------------------------------------------------------

export function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Opens the browser's print dialog on the report; "Save as PDF" makes the PDF.
export function printReport(r) {
  const frame = Object.assign(document.createElement("iframe"), { title: "GDPR assessment" });
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(toHtml(r));
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  frame.contentWindow.addEventListener("afterprint", cleanup, { once: true });
  // Let the frame lay out before printing.
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(cleanup, 60_000); // fallback if afterprint never fires
  }, 50);
}

// "gdpr-assessment-2026-12-01"
export const reportBasename = (r) => `gdpr-assessment-${r.generated_at.slice(0, 10)}`;
