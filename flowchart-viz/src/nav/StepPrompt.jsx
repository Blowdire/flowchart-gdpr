import { Alert, Button, Checkbox, Flex, Typography } from "antd";
import { stepActions } from "./actions.js";
import ActionButton from "../ui/ActionButton.jsx";
import ActionButtons from "../ui/ActionButtons.jsx";

const { Text } = Typography;

// The side-panel rendering of one active step: its options, a multi-select
// checklist (if-condition group), a fork's branch list, or where the path ended.
// `alone`: this is the only open path (an ended path then offers Restart
// instead of Continue).
export default function StepPrompt({ id, step, picks, onTogglePick, run, alone = true }) {
  const actions = stepActions(id, step, picks, { alone });
  const buttons = <ActionButtons actions={actions} run={run} />;

  if (step.kind === "fork") {
    const many = step.branches.length > 1;
    return (
      <Flex vertical gap={8}>
        {many && (
          <>
            <Text type="secondary">{step.branches.length} parallel branches continue from here:</Text>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {step.branches.map((b) => <li key={b.key}><Text>{b.label}</Text></li>)}
            </ul>
          </>
        )}
        {buttons}
      </Flex>
    );
  }

  if (step.kind === "choice") {
    return (
      <Flex vertical gap={8}>
        {buttons}
        {step.unhandled && <Alert type="info" showIcon title="Not a yes/no question — showing raw branches for now." />}
      </Flex>
    );
  }

  if (step.kind === "multi") {
    // Selection is shared with the chart: clicking a condition node toggles the
    // same checkbox as the one listed here.
    const [submit] = actions;
    return (
      <Flex vertical gap={10}>
        <Text type="secondary">
          Select all that apply (combined with <Text strong>{step.connective}</Text>) — tick them here or click
          the nodes in the chart.
        </Text>
        <Flex vertical gap={6}>
          {step.options.map((o) => (
            <Checkbox key={o.key} checked={picks.has(o.key)} onChange={() => onTogglePick(o.key)}>
              {o.label}
            </Checkbox>
          ))}
        </Flex>
        <ActionButton action={submit} run={run} block>
          {submit.count === 0 ? "None apply — continue" : `Continue with ${submit.count} selected`}
        </ActionButton>
      </Flex>
    );
  }

  if (step.continuations?.length) {
    return (
      <Flex vertical gap={8}>
        <Text type="secondary">{step.reason ? `${step.reason} — continue:` : "Continue:"}</Text>
        {buttons}
      </Flex>
    );
  }

  if (!alone) {
    return (
      <Flex vertical gap={8}>
        <Alert
          type="warning"
          showIcon
          title="This path has ended"
          description={`${step.reason ? `${step.reason[0].toUpperCase()}${step.reason.slice(1)}. ` : ""}Other paths are still open — continue with them.`}
        />
        {buttons}
      </Flex>
    );
  }

  return (
    <Alert
      type="success"
      showIcon
      title={`End of path${step.reason ? ` — ${step.reason}` : ""}.`}
      action={<Button size="small" onClick={() => run({ t: "reset" })}>Restart</Button>}
    />
  );
}
