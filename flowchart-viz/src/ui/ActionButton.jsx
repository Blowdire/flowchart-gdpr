import { Button } from "antd";

// antd button look per action tone (see nav/actions.js).
const TONE_PROPS = {
  yes: { color: "green", variant: "solid" },
  no: { color: "danger", variant: "solid" },
  accent: { type: "primary" },
  multi: { color: "purple", variant: "solid" },
  outline: { color: "primary", variant: "outlined" },
};

export default function ActionButton({ action, run, children, ...rest }) {
  return (
    <Button {...TONE_PROPS[action.tone]} onClick={() => run(action.act)} {...rest}>
      {children ?? action.label}
    </Button>
  );
}
