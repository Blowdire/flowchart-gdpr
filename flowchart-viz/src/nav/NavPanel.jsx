import { useMemo } from "react";
import { App, Badge, Button, Card, Collapse, Dropdown, Empty, Flex, Space, Tag, Timeline, Tooltip, Typography } from "antd";
import {
  CopyOutlined, ExportOutlined, FileMarkdownOutlined, FilePdfOutlined, FileTextOutlined, LeftOutlined,
  MenuUnfoldOutlined, RightOutlined, RollbackOutlined, UndoOutlined,
} from "@ant-design/icons";
import { isEnded } from "./frontier.js";
import { norm, truncate } from "../graph/text.js";
import { collectStatuses, collectObligations, collectControls } from "./resolvers.js";
import StepPrompt from "./StepPrompt.jsx";
import ObligationList from "./ObligationList.jsx";
import ControlList from "./ControlList.jsx";
import { buildReport, download, printReport, reportBasename, toJson, toMarkdown } from "./report.js";
import { typeColor, typeLabel } from "../theme.js";

const { Text, Link, Paragraph } = Typography;

const Keys = () => (
  <Text type="secondary" style={{ fontSize: 12 }}>
    <Text keyboard>Y</Text>/<Text keyboard>N</Text> answer · <Text keyboard>Enter</Text> continue · <Text keyboard>←</Text><Text keyboard>→</Text> switch path · <Text keyboard>B</Text> back
  </Text>
);

// Fills the docked sidebar; `onHide` collapses it. With parallel paths it shows
// one at a time (`current`, an index into the frontier) and `onSwitch(i)` moves.
// Clicking a step in the results or the path shows it in the chart (`onShow`);
// it does not rewind, which would close the other open paths.
// `chartName` labels exported reports.
export default function NavPanel({ nav, current = 0, onSwitch, onHide, onShow = () => {}, chartName }) {
  const { message } = App.useApp();
  const { g, frontier, visited, answers, picks, togglePick, run, back, reset, canBack } = nav;
  const statuses = useMemo(() => collectStatuses(visited, g), [visited, g]);
  const obligationGroups = useMemo(() => collectObligations(visited, g), [visited, g]);
  const obligationCount = obligationGroups.reduce((sum, grp) => sum + grp.items.length, 0);
  const controls = useMemo(() => collectControls(visited, g), [visited, g]);
  const visitedSet = useMemo(() => new Set(visited), [visited]);
  const entry = frontier[Math.min(current, frontier.length - 1)];

  const hasResults = statuses.length + obligationCount + controls.length > 0;
  const report = () => buildReport(nav, { chart: chartName ?? undefined });
  const exportAs = async ({ key }) => {
    const r = report();
    if (key === "json") return download(toJson(r), `${reportBasename(r)}.json`, "application/json");
    if (key === "md") return download(toMarkdown(r), `${reportBasename(r)}.md`, "text/markdown");
    if (key === "pdf") return printReport(r);
    try {
      await navigator.clipboard.writeText(toMarkdown(r));
      message.success("Results copied as Markdown");
    } catch {
      message.error("Could not copy to the clipboard");
    }
  };
  const exportMenu = {
    onClick: exportAs,
    items: [
      { key: "pdf", icon: <FilePdfOutlined />, label: "PDF (print / save as PDF)" },
      { key: "md", icon: <FileMarkdownOutlined />, label: "Markdown (.md)" },
      { key: "json", icon: <FileTextOutlined />, label: "JSON (.json)" },
      { type: "divider" },
      { key: "copy", icon: <CopyOutlined />, label: "Copy as Markdown" },
    ],
  };

  const sections = [
    {
      key: "statuses",
      label: <>Statuses reached <Badge count={statuses.length} showZero color="geekblue" /></>,
      children:
        statuses.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="None yet" />
        ) : (
          <Flex vertical gap={6}>
            {statuses.map((s, i) => (
              <Link key={`${s.id}-${i}`} onClick={() => onShow(s.id)}>{s.label || s.id}</Link>
            ))}
          </Flex>
        ),
    },
    {
      key: "obligations",
      label: <>Obligations <Badge count={obligationCount} showZero color="volcano" /></>,
      children: <ObligationList groups={obligationGroups} visited={visitedSet} onShow={onShow} />,
    },
    {
      key: "controls",
      label: <>Controls <Badge count={controls.length} showZero color="orange" /></>,
      children: <ControlList controls={controls} onShow={onShow} />,
    },
    {
      key: "path",
      label: <>Path so far <Badge count={visited.length} showZero color="gray" overflowCount={999} /></>,
      children: (
        <Timeline
          items={visited.map((id, i) => {
            const n = g.node(id);
            const type = n?.reverse_engineering_type;
            const text = norm(n?.label) || typeLabel(type) || id;
            return {
              key: id,
              color: typeColor(type),
              content: (
                <Flex vertical gap={2}>
                  <Text type="secondary" style={{ fontSize: 11 }}>{i + 1}. {typeLabel(type)}</Text>
                  <Link onClick={() => onShow(id)} title={text}>
                    <Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0, color: "inherit" }}>{text}</Paragraph>
                  </Link>
                  {answers[id] && <div><Tag color="green">{truncate(answers[id].label, 40)}</Tag></div>}
                </Flex>
              ),
            };
          })}
        />
      ),
    },
  ];

  return (
    <Card
      size="small"
      title="Navigation"
      variant="borderless"
      style={{ height: "100%", borderRadius: 0, display: "flex", flexDirection: "column" }}
      styles={{ body: { overflow: "auto", flex: 1, minHeight: 0 } }}
      extra={
        <Space size={4}>
          <Dropdown menu={exportMenu} trigger={["click"]} disabled={!hasResults && visited.length < 2}>
            <Button size="small" icon={<ExportOutlined />}>Export</Button>
          </Dropdown>
          <Tooltip title="Back (B)">
            <Button size="small" icon={<RollbackOutlined />} onClick={back} disabled={!canBack} />
          </Tooltip>
          <Tooltip title="Start over">
            <Button size="small" icon={<UndoOutlined />} onClick={reset} />
          </Tooltip>
          <Tooltip title="Hide panel">
            <Button size="small" icon={<MenuUnfoldOutlined />} onClick={onHide} aria-label="Hide navigation panel" />
          </Tooltip>
        </Space>
      }
    >
      <div role="status" aria-live="polite" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        {frontier.map((f) => norm(g.node(f.id)?.label)).join(". ")}
      </div>

      <Flex vertical gap={12}>
        <Keys />
        {frontier.length > 1 && (
          <PathSwitcher frontier={frontier} current={current} onSwitch={onSwitch} />
        )}
        {entry && (
          <Card key={entry.id} type="inner" size="small" title={typeLabel(g.type(entry.id)) || "Step"}>
            <Flex vertical gap={10}>
              <Text strong>{norm(g.node(entry.id)?.label) || "(no label)"}</Text>
              <StepPrompt
                id={entry.id}
                step={entry.step}
                picks={picks}
                onTogglePick={togglePick}
                run={run}
                alone={frontier.length === 1}
              />
            </Flex>
          </Card>
        )}
        <Collapse size="small" defaultActiveKey={["statuses", "obligations", "controls"]} items={sections} />
      </Flex>
    </Card>
  );
}

// "‹ Path 2 of 3 ›" plus how many of the open paths have ended.
function PathSwitcher({ frontier, current, onSwitch }) {
  const n = frontier.length;
  const ended = frontier.filter(isEnded).length;
  return (
    <Flex align="center" justify="space-between">
      <Tooltip title="Previous path (←)">
        <Button size="small" icon={<LeftOutlined />} onClick={() => onSwitch((current + n - 1) % n)} aria-label="Previous path" />
      </Tooltip>
      <Flex vertical align="center">
        <Text strong>Path {current + 1} of {n}</Text>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {ended > 0 ? `${ended} ended · ${n - ended} open` : "parallel paths"}
        </Text>
      </Flex>
      <Tooltip title="Next path (→)">
        <Button size="small" icon={<RightOutlined />} onClick={() => onSwitch((current + 1) % n)} aria-label="Next path" />
      </Tooltip>
    </Flex>
  );
}
