import { BaseEdge, EdgeLabelRenderer } from "@xyflow/react";

const RADIUS = 10;

// Polyline through the orthogonal route ELK computed, with rounded corners.
function roundedPath(pts) {
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    const r = Math.min(RADIUS, dist(prev, cur) / 2, dist(cur, next) / 2);
    const a = toward(cur, prev, r);
    const b = toward(cur, next, r);
    d += ` L${a.x},${a.y} Q${cur.x},${cur.y} ${b.x},${b.y}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${last.x},${last.y}`;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const toward = (from, to, r) => {
  const d = dist(from, to) || 1;
  return { x: from.x + ((to.x - from.x) * r) / d, y: from.y + ((to.y - from.y) * r) / d };
};

// Labels sit just before the arrowhead, where the answer leads into the next
// node. Short last segments use their midpoint.
function labelSpot(pts) {
  const end = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const len = dist(prev, end);
  return len <= 64 ? { x: (prev.x + end.x) / 2, y: (prev.y + end.y) / 2 } : toward(end, prev, 34);
}

export default function RoutedEdge({ data, label, style, markerEnd }) {
  const spot = data.labelPos ?? labelSpot(data.points);
  const tone = data.tone;
  return (
    <>
      <BaseEdge path={roundedPath(data.points)} style={style} markerEnd={markerEnd} />
      {label && (
        // HTML layer so the pill is never hidden behind a node.
        <EdgeLabelRenderer>
          <div
            title={data.note || undefined}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${spot.x}px, ${spot.y}px)`,
              padding: "1px 8px",
              borderRadius: 12,
              fontSize: 12,
              fontWeight: 700,
              color: tone ? "#fff" : "#333",
              background: tone ?? "#fff",
              border: tone ? "none" : "1px solid #ccc",
              opacity: data.faded ? 0.7 : 1,
              zIndex: 5,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
