import { useState } from "react";
import { Collapse, Empty, Flex, Tree, Typography } from "antd";

const { Text, Link } = Typography;

const toTree = (details) => details.map((d) => ({ key: d.id, title: d.label, children: toTree(d.children) }));

const countLeaves = (d) =>
  d.children.length === 0 ? 1 : d.children.reduce((n, c) => n + countLeaves(c), 0);

// Obligations grouped under their heading. Each obligation carries its own
// substance - the control it maps to and the elements that control breaks down
// into - collapsed by default so a long requirements list doesn't bury the rest
// of the panel.
export default function ObligationList({ groups, visited, onShow }) {
  if (groups.length === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="None yet" />;

  return (
    <Flex vertical gap={12}>
      {groups.map((grp) => (
        <Flex key={grp.mainId} vertical gap={6}>
          {grp.items.length > 1 && <Text strong>{grp.mainLabel}</Text>}
          {grp.items.map((item) => {
            const seen = visited.has(item.id);
            const leaves = item.details.reduce((n, d) => n + countLeaves(d), 0);
            return (
              <div key={item.id}>
                {seen ? <Link onClick={() => onShow(item.id)}>{item.label || item.id}</Link> : <Text type="secondary">{item.label || item.id}</Text>}
                {item.details.length > 0 && (
                  <Collapse
                    ghost
                    size="small"
                    items={[
                      {
                        key: "details",
                        label: <Text style={{ fontWeight: 500 }}>Requirements ({leaves})</Text>,
                        children: <RequirementsTree details={item.details} />,
                      },
                    ]}
                  />
                )}
              </div>
            );
          })}
        </Flex>
      ))}
    </Flex>
  );
}

// An obligation's requirements as a tree. Not `selectable={false}`: antd draws
// unselectable nodes in its disabled grey. Instead nothing ever shows as
// selected, and clicking a node's text opens or closes it.
export function RequirementsTree({ details }) {
  const [expanded, setExpanded] = useState([]);
  return (
    <Tree
      showLine
      blockNode
      treeData={toTree(details)}
      selectedKeys={[]}
      expandedKeys={expanded}
      onExpand={setExpanded}
      onSelect={(_, { node }) => {
        if (node.isLeaf || !node.children?.length) return;
        setExpanded((keys) => (keys.includes(node.key) ? keys.filter((k) => k !== node.key) : [...keys, node.key]));
      }}
      style={{ background: "transparent" }}
    />
  );
}
