import { useMemo, useState } from "react";
import { AutoComplete, Button, Card, Collapse, Flex, Input, Switch, Tag, Typography } from "antd";
import { CloseOutlined, SearchOutlined } from "@ant-design/icons";
import { COLORS, typeColor, typeLabel } from "./theme.js";

const { Text, Paragraph } = Typography;
const shadow = { boxShadow: "0 6px 16px rgba(0,0,0,0.12)" };

const STATES = [
  { name: "Active", border: `3px solid ${COLORS.accent}` },
  { name: "Visited", border: `2px solid ${COLORS.visited}` },
  { name: "Not reached", border: "1px solid rgba(0,0,0,0.35)", opacity: 0.5 },
];

function Swatch({ bg, border = "1px solid rgba(0,0,0,0.35)", opacity = 1, name }) {
  return (
    <Flex align="center" gap={8}>
      <span style={{ width: 18, height: 12, borderRadius: 3, background: bg, border, opacity, flex: "none" }} />
      <Text style={{ fontSize: 12 }}>{name}</Text>
    </Flex>
  );
}

export function Legend({ types }) {
  return (
    <Collapse
      size="small"
      style={{ background: "#fff", ...shadow }}
      items={[
        {
          key: "legend",
          label: "Legend",
          children: (
            <Flex vertical gap={4}>
              {types.map((t) => <Swatch key={t} bg={typeColor(t)} name={typeLabel(t)} />)}
              <Text type="secondary" style={{ fontSize: 11, marginTop: 8 }}>STATE</Text>
              {STATES.map((s) => <Swatch key={s.name} bg="#fff" border={s.border} opacity={s.opacity} name={s.name} />)}
              <Text type="secondary" style={{ fontSize: 11, marginTop: 4 }}>Green arrows: path taken</Text>
            </Flex>
          ),
        },
      ]}
    />
  );
}

// Results wrap onto up to three lines instead of running off the dropdown.
const CLAMP = {
  whiteSpace: "normal", overflowWrap: "anywhere", display: "-webkit-box",
  WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden",
};

const haystack = (n) => `${n.data.text ?? ""} ${typeLabel(n.data.type)}`.replace(/\s+/g, " ").toLowerCase();

export function SearchBox({ nodes, onPick }) {
  const [q, setQ] = useState("");
  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    return nodes
      .filter((n) => haystack(n).includes(needle))
      .slice(0, 8)
      .map((n) => ({
        value: n.id,
        label: (
          <Flex vertical>
            <Text type="secondary" style={{ fontSize: 11 }}>{typeLabel(n.data.type)}</Text>
            <span style={CLAMP}>{(n.data.text || "(no label)").replace(/\s+/g, " ")}</span>
          </Flex>
        ),
      }));
  }, [q, nodes]);

  return (
    <AutoComplete
      value={q}
      options={options}
      onSearch={setQ}
      onSelect={(id) => {
        onPick(id);
        setQ("");
      }}
      notFoundContent={q.trim().length >= 2 ? "No match" : null}
      popupMatchSelectWidth
      style={{ width: "100%", ...shadow }}
    >
      <Input prefix={<SearchOutlined />} placeholder="Search the chart" allowClear aria-label="Search the chart" />
    </AutoComplete>
  );
}

const STATE_TAG = { active: "blue", visited: "green", "not reached": "default" };

export function NodeDetail({ node, state, onJump, onClose }) {
  if (!node) return null;
  return (
    <Card
      size="small"
      style={shadow}
      styles={{ body: { maxHeight: "40vh", overflow: "auto" } }}
      title={
        <Flex align="center" gap={8}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: typeColor(node.data.type), border: "1px solid rgba(0,0,0,0.25)" }} />
          {typeLabel(node.data.type)}
        </Flex>
      }
      extra={
        <Flex align="center" gap={4}>
          <Tag color={STATE_TAG[state]}>{state}</Tag>
          <Button size="small" type="text" icon={<CloseOutlined />} onClick={onClose} aria-label="Close details" />
        </Flex>
      }
    >
      <Paragraph style={{ whiteSpace: "pre-wrap", marginBottom: state === "visited" ? 8 : 0 }}>
        {node.data.text || "(no label)"}
      </Paragraph>
      {state === "visited" && <Button onClick={onJump}>Go back to this step</Button>}
    </Card>
  );
}

// The view switches, grouped in one card.
export function ViewSwitches({ switches }) {
  return (
    <Card size="small" style={shadow}>
      <Flex vertical gap={8}>
        {switches.map(({ label, checked, onChange }) => (
          <Flex key={label} justify="space-between" align="center">
            <Text>{label}</Text>
            <Switch size="small" checked={checked} onChange={onChange} />
          </Flex>
        ))}
      </Flex>
    </Card>
  );
}
