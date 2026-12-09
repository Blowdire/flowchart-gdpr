import { memo } from "react";
import { Handle, Position } from "@xyflow/react";
import AnswerButtons, { ChoiceList } from "../AnswerButtons.jsx";
import { LINE_H } from "../layout.js";

const textStyle = (lines) => ({
  fontSize: 12,
  lineHeight: `${LINE_H}px`,
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: lines,
  overflow: "hidden",
});

// One chart box. Layout data comes from layout.js (heading, text, answers,
// choices); `actions` / `chosen` / `run` are added by useHighlight while the
// node is the active step or has been answered. Memoised: React Flow only
// re-renders a node whose data object changed.
function FlowNode({ data, isConnectable }) {
  const { badge, heading, text, lines, answers, choices, actions, chosen, run } = data;

  // IF collectors are drawn as a small empty box where the conditions meet.
  const label = badge ? null : (
    <div>
      <div style={{ fontWeight: 600, fontSize: 11, opacity: 0.65 }}>{heading}</div>
      <div style={textStyle(lines)}>{text}</div>
    </div>
  );

  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} />
      {answers || choices ? (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", justifyContent: "space-between" }}>
          {label}
          {answers ? (
            <AnswerButtons answers={answers} actions={actions} chosen={chosen} run={run} />
          ) : (
            <ChoiceList options={choices} actions={actions} chosen={chosen} run={run} />
          )}
        </div>
      ) : (
        label
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={isConnectable} />
    </>
  );
}

export default memo(FlowNode);
