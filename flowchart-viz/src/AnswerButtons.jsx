// Answer buttons drawn inside a question node. They are live only while the
// question is the active step (`actions` given); afterwards the chosen answer
// stays highlighted.
import { CHOICE_MAX_LINES } from "./layout.js";
import { answerWord } from "./graph/text.js";
import { COLORS, toneColor } from "./theme.js";

const stop = (fn) => (ev) => {
  ev.stopPropagation();
  fn();
};

// Yes / No (and "No, but…") answers. `chosen` is the stored answer's key.
export default function AnswerButtons({ answers, actions, chosen, run }) {
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
      {answers.map((label) => {
        const word = answerWord(label);
        const color = toneColor(word);
        const action = actions?.find((a) => answerWord(a.label) === word);
        const isChosen = chosen === word;
        const on = !!action || isChosen;
        return (
          <button
            key={label}
            className="nodrag nopan"
            disabled={!action}
            onClick={stop(() => run(action.act))}
            style={{
              flex: 1,
              padding: "5px 0",
              borderRadius: 6,
              border: `2px solid ${color}`,
              background: on ? color : "#fff",
              color: on ? "#fff" : color,
              opacity: on ? 1 : 0.45,
              fontWeight: 700,
              fontSize: 13,
              cursor: action ? "pointer" : "default",
            }}
          >
            {isChosen ? "✓ " : ""}
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Option buttons for questions with more than Yes/No ("Do you: ..."). Each
// option is a full-width button so long answers can wrap. `chosen` is the
// stored answer's key.
export function ChoiceList({ options, actions, chosen, run }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
      {options.map(({ key, label }) => {
        const action = actions?.find((a) => a.key === key);
        const isChosen = chosen === key;
        const on = !!action || isChosen;
        return (
          <button
            key={key}
            className="nodrag nopan"
            disabled={!action}
            title={label}
            onClick={stop(() => run(action.act))}
            style={{
              boxSizing: "border-box",
              width: "100%",
              padding: "5px 8px",
              borderRadius: 6,
              border: `2px solid ${COLORS.accent}`,
              background: on ? COLORS.accent : "#fff",
              color: on ? "#fff" : COLORS.accent,
              opacity: on ? 1 : 0.55,
              textAlign: "left",
              fontSize: 12,
              lineHeight: "16px",
              fontWeight: 600,
              cursor: action ? "pointer" : "default",
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: CHOICE_MAX_LINES,
              overflow: "hidden",
            }}
          >
            {isChosen ? "✓ " : ""}
            {label}
          </button>
        );
      })}
    </div>
  );
}
