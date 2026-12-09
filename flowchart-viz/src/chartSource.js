import { useCallback, useState } from "react";
import builtIn from "./flowchart.json";
import { normalizeTypes } from "./normalize.js";
import { buildIndex } from "./graph/index.js";
import { formatFlowchartJson, vsdxToFlowchart } from "./visio/parseVsdx.js";
import { STORAGE_KEY } from "./nav/useNavigator.js";

// Which chart the app shows: the built-in one (src/flowchart.json, baked into
// the build) or one uploaded from a .vsdx. An upload lives only in this
// browser, kept in localStorage so it survives a reload; deploying it for
// everyone goes through `npm run import-visio` (see README).

const UPLOAD_KEY = "flowchart-viz:upload:v1";
// Navigator progress for the uploaded chart is kept apart from the built-in's.
const UPLOAD_PROGRESS_KEY = `${STORAGE_KEY}:upload`;

const BUILT_IN = { id: "built-in", name: null, uploadedAt: null, raw: builtIn, storageKey: STORAGE_KEY };

const prepare = (raw) => normalizeTypes(raw);

function store(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // private mode / quota: the upload still works until reload
  }
}

function uploaded({ name, uploadedAt, raw }) {
  return { id: `upload:${uploadedAt}`, name, uploadedAt, raw, storageKey: UPLOAD_PROGRESS_KEY };
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(UPLOAD_KEY) ?? "null");
    if (saved?.raw?.nodes && saved.raw.edges) {
      const src = uploaded(saved);
      return { ...src, data: prepare(src.raw) };
    }
  } catch {
    // unreadable or stale: fall back to the built-in chart
  }
  return { ...BUILT_IN, data: prepare(BUILT_IN.raw) };
}

// Parses a .vsdx File and checks the app can load the result.
// Throws with a readable message; returns { raw, data, warnings }.
export async function readVsdxFile(file) {
  if (!/\.vsdx$/i.test(file.name)) throw new Error("Choose a Visio .vsdx file (older .vsd files must be re-saved as .vsdx).");
  const { chart, warnings } = await vsdxToFlowchart(await file.arrayBuffer());
  const data = prepare(chart);
  buildIndex(data);
  return { raw: chart, data, warnings };
}

export function useChartSource() {
  const [source, setSource] = useState(restore);

  // Swaps in a chart already checked by readVsdxFile. Returns false when it
  // could not be saved for the next visit.
  const applyUpload = useCallback((name, { raw, data }) => {
    const entry = { name, uploadedAt: Date.now(), raw };
    store(UPLOAD_PROGRESS_KEY, null);
    const saved = store(UPLOAD_KEY, entry);
    setSource({ ...uploaded(entry), data });
    return saved;
  }, []);

  const resetToBuiltIn = useCallback(() => {
    store(UPLOAD_KEY, null);
    store(UPLOAD_PROGRESS_KEY, null);
    setSource({ ...BUILT_IN, data: prepare(BUILT_IN.raw) });
  }, []);

  return { source, applyUpload, resetToBuiltIn };
}

// The raw chart as a downloadable flowchart.json.
export function downloadJson(raw, filename = "flowchart.json") {
  const url = URL.createObjectURL(new Blob([formatFlowchartJson(raw)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
