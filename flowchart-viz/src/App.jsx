import { useCallback, useMemo, useRef, useState } from "react";
import { ReactFlow, Background, Controls, MiniMap } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useNavigator } from "./nav/useNavigator.js";
import { useKeyboard } from "./nav/useKeyboard.js";
import { nodeChoices } from "./nav/actions.js";
import NavPanel from "./nav/NavPanel.jsx";
import RoutedEdge from "./RoutedEdge.jsx";
import FlowNode from "./chart/FlowNode.jsx";
import { Legend, SearchBox, NodeDetail, ViewSwitches } from "./ViewTools.jsx";
import { useNarrow } from "./hooks/useNarrow.js";
import { useChartLayout } from "./hooks/useChartLayout.js";
import { useHighlight } from "./hooks/useHighlight.js";
import { useCamera } from "./hooks/useCamera.js";
import { App as AntApp, Button } from "antd";
import { MenuFoldOutlined } from "@ant-design/icons";
import { COLORS, GEOMETRY, typeColor } from "./theme.js";
import { useChartSource } from "./chartSource.js";
import ChartSource from "./ChartSource.jsx";

const nodeTypes = { flow: FlowNode };
const edgeTypes = { routed: RoutedEdge };

// Picks the chart (built-in or an uploaded .vsdx). A new chart remounts the
// whole view, so navigation, layout and camera all start fresh.
export default function App() {
  const { source, applyUpload, resetToBuiltIn } = useChartSource();
  return (
    <ChartView
      key={source.id}
      data={source.data}
      storageKey={source.storageKey}
      chartName={source.name}
      sourceCard={<ChartSource source={source} onUpload={applyUpload} onReset={resetToBuiltIn} />}
    />
  );
}

// `data` is already retyped (normalizeTypes) so the navigator and the drawing
// agree on what each node is.
function ChartView({ data, storageKey, sourceCard, chartName }) {
  const [pathOnly, setPathOnly] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selected, setSelected] = useState(null);
  const narrow = useNarrow();
  const rf = useRef(null);
  const chartBox = useRef(null);

  const nav = useNavigator(data, storageKey);

  // Multi-option questions ("Do you: ...") show their options inside the node.
  const choicesOf = useMemo(() => nodeChoices(nav.g), [nav.g]);
  const chart = useChartLayout(data, choicesOf);
  const { nodes, edges, visited, frontier, pickable } = useHighlight(chart, nav, { selected, pathOnly });
  // Which of several parallel paths the panel shows (and the keys act on).
  // Kept by position, so acting on path 2 stays on whatever replaces it.
  const [pathIdx, setPathIdx] = useState(0);
  const current = Math.min(pathIdx, Math.max(0, nav.frontier.length - 1));
  const { panTo, initialFit } = useCamera({ rf, box: chartBox, chart, frontier: nav.frontier, current, narrow });

  const switchTo = useCallback(
    (i) => {
      setPathIdx(i);
      const entry = nav.frontier[i];
      if (entry) panTo([entry.id]);
    },
    [nav.frontier, panTo],
  );
  useKeyboard(nav, { current, switchTo });

  const legendTypes = useMemo(() => [...new Set(chart.nodes.map((n) => n.data.type))], [chart.nodes]);

  const focusNode = (raw) => {
    // A Yes/No step folded into an edge is shown as the question it hangs off.
    const id = chart.anchor(raw);
    setSelected(id);
    // A node hidden by "path only" must be shown before the camera can go there.
    const hidden = pathOnly && !visited.has(id) && !frontier.has(id);
    if (hidden) setPathOnly(false);
    setTimeout(() => panTo([id]), hidden ? 80 : 0);
  };
  // Rewinding drops every other open path, so say so before doing it.
  const { modal } = AntApp.useApp();
  const rewindTo = (id) => {
    const others = nav.frontier.length - 1;
    if (others < 1) return nav.jumpTo(id);
    modal.confirm({
      title: "Go back to this step?",
      content: `This closes the ${others} other open path${others > 1 ? "s" : ""}. You can undo with Back.`,
      okText: "Go back",
      onOk: () => nav.jumpTo(id),
    });
  };
  const selectedNode = chart.byId.get(selected);
  const selectedState = frontier.has(selected) ? "active" : visited.has(selected) ? "visited" : "not reached";

  return (
    <div
      style={{
        width: "100vw", height: "100vh", fontFamily: "system-ui, sans-serif",
        display: "flex", flexDirection: narrow ? "column" : "row",
      }}
    >
      {/* Chart area: the graph plus the tools floating over it. */}
      <div ref={chartBox} style={{ position: "relative", flex: 1, minWidth: 0, minHeight: 0 }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={(i) => {
            rf.current = i;
          }}
          onNodeClick={(_, n) => {
            setSelected(n.id);
            if (pickable.has(n.id)) nav.togglePick(n.id);
          }}
          onPaneClick={() => setSelected(null)}
          fitView
          fitViewOptions={initialFit}
          minZoom={0.05}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => typeColor(n.data.type)}
            nodeStrokeColor={(n) => (frontier.has(n.id) ? COLORS.accent : visited.has(n.id) ? COLORS.visited : "rgba(0,0,0,0.25)")}
            nodeStrokeWidth={6}
          />
        </ReactFlow>
        <div
          style={{
            position: "absolute", top: GEOMETRY.margin, left: GEOMETRY.margin, width: GEOMETRY.toolsWidth,
            zIndex: 10, display: "flex", flexDirection: "column", gap: 8,
            maxHeight: `calc(100% - ${2 * GEOMETRY.margin}px)`, overflowY: "auto",
          }}
        >
          <SearchBox nodes={chart.nodes} onPick={focusNode} />
          <ViewSwitches
            switches={[
                { label: "Path so far only", checked: pathOnly, onChange: setPathOnly },
            ]}
          />
          <NodeDetail
            node={selectedNode}
            state={selectedState}
            onJump={() => rewindTo(selected)}
            onClose={() => setSelected(null)}
          />
          {!narrow && sourceCard}
          {!narrow && <Legend types={legendTypes} />}
        </div>
        {!panelOpen && (
          <Button
            icon={<MenuFoldOutlined />}
            onClick={() => setPanelOpen(true)}
            style={{ position: "absolute", top: GEOMETRY.margin, right: GEOMETRY.margin, zIndex: 10 }}
          >
            Navigation
          </Button>
        )}
      </div>
      {panelOpen && (
        <aside
          style={
            narrow
              ? { height: "45vh", flex: "none", borderTop: "1px solid #f0f0f0" }
              : { width: GEOMETRY.panelWidth, flex: "none", borderLeft: "1px solid #f0f0f0" }
          }
        >
          <NavPanel nav={nav} current={current} onSwitch={switchTo} onHide={() => setPanelOpen(false)} onShow={focusNode} chartName={chartName} />
        </aside>
      )}
    </div>
  );
}
