import { Collapse, Empty, Flex, Typography } from "antd";
import { RequirementsTree } from "./ObligationList.jsx";

const { Link, Text } = Typography;

const toDetails = (elements) =>
  elements.map((el) => ({
    id: el.id,
    label: el.via ? `${el.via}: ${el.label}` : el.label,
    children: toDetails(el.children),
  }));

const countAll = (elements) => elements.reduce((n, el) => n + 1 + countAll(el.children), 0);

// Controls reached, each with its elements of control (collapsed by default).
export default function ControlList({ controls, onShow }) {
  if (controls.length === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="None yet" />;
  return (
    <Flex vertical gap={8}>
      {controls.map((c) => (
        <div key={c.id}>
          <Link onClick={() => onShow(c.id)}>{c.label || c.id}</Link>
          {c.elements.length > 0 ? (
            <Collapse
              ghost
              size="small"
              items={[
                {
                  key: "elements",
                  label: <Text style={{ fontWeight: 500 }}>Elements of control ({countAll(c.elements)})</Text>,
                  children: <RequirementsTree details={toDetails(c.elements)} />,
                },
              ]}
            />
          ) : null}
        </div>
      ))}
    </Flex>
  );
}
