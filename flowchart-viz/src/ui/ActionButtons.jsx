import ActionButton from "./ActionButton.jsx";

// Buttons fill their grid cell and wrap long text; cells in a row share a height.
const CELL = {
  width: "100%", height: "100%", minHeight: 32, paddingBlock: 5,
  whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35,
};

// A step's buttons as one aligned grid: up to three short options get a column
// each; long or many options go two per row.
// `labelOf(action)` can override a button's text.
export default function ActionButtons({ actions, run, labelOf = (a) => a.label }) {
  const short = actions.length <= 3 && actions.every((a) => labelOf(a).length <= 24);
  const cols = short ? actions.length : Math.min(2, actions.length);
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 8 }}>
      {actions.map((a) => (
        <ActionButton key={a.key} action={a} run={run} title={a.label} style={CELL}>
          {labelOf(a)}
        </ActionButton>
      ))}
    </div>
  );
}
