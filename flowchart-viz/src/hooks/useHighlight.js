import { useMemo, useRef } from "react";
import { answerWord } from "../graph/text.js";
import { stepActions } from "../nav/actions.js";
import { COLORS } from "../theme.js";

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Per-id memo: returns the previous object while its inputs are unchanged, so
// React Flow (and the memoised FlowNode) skip everything that did not change.
function useKeep() {
  const ref = useRef(new Map());
  return (id, deps, build) => {
    const prev = ref.current.get(id);
    if (prev && same(prev.deps, deps)) return prev.value;
    const value = build();
    ref.current.set(id, { deps, value });
    return value;
  };
}

function nodeStyle(n, { isActive, isVisited, canPick, picked, isSelected }) {
  return {
    ...n.style,
    opacity: isVisited || isActive || canPick || isSelected ? 1 : 0.5,
    cursor: canPick ? "pointer" : undefined,
    transition: "opacity .5s, box-shadow .5s, border-color .5s",
    border: picked
      ? `3px solid ${COLORS.multi}`
      : canPick
        ? `2px dashed ${COLORS.multi}`
        : isActive
          ? `3px solid ${COLORS.accent}`
          : isVisited
            ? `2px solid ${COLORS.visited}`
            : n.style.border,
    boxShadow: picked
      ? `0 0 0 5px ${COLORS.pickedGlow}`
      : isActive
        ? `0 0 0 5px ${COLORS.activeGlow}`
        : isSelected
          ? `0 0 0 4px ${COLORS.selectedGlow}`
          : undefined,
  };
}

function edgeView(e, { on, direct, viaVisited }) {
  // Edges that replaced Yes/No nodes keep their answer colour.
  const word = e.data.via.length > 0 ? answerWord(e.label) : null;
  const answer = word === "yes" ? COLORS.yes : word === "no" ? COLORS.no : null;
  const stroke = answer ?? (on ? COLORS.visited : COLORS.idleEdge);
  return {
    ...e,
    animated: direct || viaVisited,
    markerEnd: { ...e.markerEnd, color: stroke },
    // Drawn by RoutedEdge as an HTML pill above the nodes.
    data: { ...e.data, tone: answer, faded: !!answer && !on },
    style: {
      ...e.style,
      transition: "stroke .5s, stroke-width .5s, opacity .5s",
      stroke,
      strokeWidth: on ? 2.5 : answer ? 1.5 : 1,
      opacity: on ? 1 : answer ? 0.65 : 0.4,
    },
  };
}

// Paints navigation progress onto the laid-out chart: active / visited / pickable
// nodes, the path taken, answer buttons wired to the navigator.
export function useHighlight(chart, nav, { selected, pathOnly }) {
  const keepNode = useKeep();
  const keepEdge = useKeep();
  const { frontier: entries, visited: visitedList, answers, picks, run } = nav;

  const visited = useMemo(() => new Set(visitedList), [visitedList]);
  // Raw frontier ids (a hidden Yes/No node lights its edge) and their drawn stand-ins.
  const activeRaw = useMemo(() => new Set(entries.map((f) => f.id)), [entries]);
  const frontier = useMemo(() => new Set(entries.map((f) => chart.anchor(f.id))), [entries, chart]);
  // Every condition node the user can currently tick.
  const pickable = useMemo(() => {
    const s = new Set();
    for (const f of entries) if (f.step.kind === "multi") f.step.options.forEach((o) => s.add(o.key));
    return s;
  }, [entries]);
  const choiceAt = useMemo(
    () => new Map(entries.filter((f) => f.step.kind === "choice").map((f) => [f.id, f.step])),
    [entries],
  );
  const traversed = useMemo(() => {
    const s = new Set();
    for (let i = 0; i < visitedList.length - 1; i++) s.add(`${visitedList[i]}->${visitedList[i + 1]}`);
    return s;
  }, [visitedList]);

  const nodes = useMemo(
    () =>
      chart.nodes
        .filter((n) => !pathOnly || visited.has(n.id) || frontier.has(n.id))
        .map((n) => {
          const flags = {
            isActive: frontier.has(n.id),
            isVisited: visited.has(n.id),
            canPick: pickable.has(n.id),
            picked: picks.has(n.id),
            isSelected: n.id === selected,
          };
          const interactive = !!(n.data.answers || n.data.choices);
          const step = interactive ? choiceAt.get(n.id) : undefined;
          const chosen = interactive ? answers[n.id]?.key : undefined;
          return keepNode(n.id, [n, ...Object.values(flags), step, chosen, run], () => ({
            ...n,
            data: interactive
              ? { ...n.data, actions: step && stepActions(n.id, step), chosen, run }
              : n.data,
            style: nodeStyle(n, flags),
          }));
        }),
    [chart, visited, frontier, pickable, picks, selected, pathOnly, choiceAt, answers, run],
  );

  const edges = useMemo(() => {
    const shown = new Set(nodes.map((n) => n.id));
    return chart.edges
      .filter((e) => !pathOnly || (shown.has(e.source) && shown.has(e.target)))
      .map((e) => {
        // An edge that replaced Yes/No nodes lights up when one of them is visited.
        const viaVisited = e.data.via.some((id) => visited.has(id));
        const viaHit = viaVisited || e.data.via.some((id) => activeRaw.has(id));
        const direct = traversed.has(`${e.source}->${e.target}`);
        const on = viaHit || direct || (visited.has(e.source) && visited.has(e.target));
        return keepEdge(e.id, [e, on, direct, viaVisited], () => edgeView(e, { on, direct, viaVisited }));
      });
  }, [chart, nodes, pathOnly, visited, activeRaw, traversed]);

  return { nodes, edges, visited, frontier, pickable };
}
