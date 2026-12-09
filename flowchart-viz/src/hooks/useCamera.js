import { useCallback, useEffect, useRef } from "react";
import { freeArea } from "../theme.js";

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const PAN_ZOOM = { min: 0.6, max: 1 };

const px = (n) => `${n}px`;

// Camera moves for the chart. Keeps the nodes of interest inside the part of
// the chart the floating tools leave free:
//   - once the layout is ready it fits the active steps;
//   - each navigation step slides the camera to the path being followed
//     (`current`, an index into the frontier);
//   - `panTo(ids)` is available for search hits / "go to node".
export function useCamera({ rf, box, chart, frontier, current = 0, narrow }) {
  const free = freeArea({ narrow });
  const fitPadding = { top: px(free.top), bottom: px(free.bottom), left: px(free.left), right: px(free.right) };

  // Effects and callbacks read the latest values from here.
  const latest = useRef(null);
  latest.current = { chart, frontier, current, narrow, fitPadding };

  // Animated pan at a steady zoom (only clamped into a readable range).
  // Longer trips take longer.
  const panTo = useCallback(
    (ids) => {
      const { chart, narrow } = latest.current;
      const inst = rf.current;
      const boxes = [...new Set(ids.map(chart.anchor))].map((id) => chart.byId.get(id)).filter(Boolean);
      if (!inst || boxes.length === 0) return;

      const x0 = Math.min(...boxes.map((n) => n.position.x));
      const x1 = Math.max(...boxes.map((n) => n.position.x + n.style.width));
      const y0 = Math.min(...boxes.map((n) => n.position.y));
      const y1 = Math.max(...boxes.map((n) => n.position.y + n.style.height));

      const { x: vx, y: vy, zoom: cur } = inst.getViewport();
      const zoom = Math.min(PAN_ZOOM.max, Math.max(PAN_ZOOM.min, cur));
      // Size of the chart area (the sidebar takes the rest of the window).
      const W = box.current?.clientWidth ?? window.innerWidth;
      const H = box.current?.clientHeight ?? window.innerHeight;
      const free = freeArea({ narrow });
      const cx = (x0 + x1) / 2 + (W / 2 - (free.left + (W - free.right)) / 2) / zoom;
      const cy = (y0 + y1) / 2 + (H / 2 - (free.top + (H - free.bottom)) / 2) / zoom;

      const fromX = (W / 2 - vx) / cur;
      const fromY = (H / 2 - vy) / cur;
      const travel = Math.hypot(cx - fromX, cy - fromY) * zoom; // screen pixels
      inst.setCenter(cx, cy, {
        zoom,
        duration: Math.min(1800, Math.max(700, 500 + travel * 0.6)),
        ease: easeInOut,
        interpolate: "linear",
      });
    },
    [rf, box],
  );

  const activeNodes = () => latest.current.frontier.map((f) => ({ id: latest.current.chart.anchor(f.id) }));

  // A new layout starts from the active step again.
  useEffect(() => {
    if (chart.nodes.length === 0) return;
    const t = setTimeout(
      () => rf.current?.fitView({ nodes: activeNodes(), maxZoom: 1, padding: latest.current.fitPadding }),
      50,
    );
    return () => clearTimeout(t);
  }, [chart.nodes, rf]);

  // Follow the path being worked on as navigation progresses.
  useEffect(() => {
    const entry = frontier[Math.min(latest.current.current, frontier.length - 1)];
    if (entry) panTo([entry.id]);
  }, [frontier, panTo]);

  return { panTo, fitPadding, initialFit: { nodes: activeNodes(), maxZoom: 1, padding: fitPadding } };
}
