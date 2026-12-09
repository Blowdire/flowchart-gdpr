import { useRef, useState } from "react";
import { App as AntApp, Button, Card, Flex, Typography } from "antd";
import { DownloadOutlined, RollbackOutlined, UploadOutlined } from "@ant-design/icons";
import { downloadJson, readVsdxFile } from "./chartSource.js";

const { Text } = Typography;
const shadow = { boxShadow: "0 6px 16px rgba(0,0,0,0.12)" };

// Shows which chart is loaded and lets you swap in a Visio drawing.
export default function ChartSource({ source, onUpload, onReset }) {
  const { message, modal } = AntApp.useApp();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const isUpload = source.id !== "built-in";

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // picking the same file again must fire again
    if (!file) return;
    setBusy(true);
    try {
      const result = await readVsdxFile(file);
      const persisted = onUpload(file.name, result);
      const { nodes, edges } = result.raw;
      message.success(`Loaded ${file.name}: ${nodes.length} nodes, ${edges.length} arrows.`);
      for (const w of result.warnings) message.warning(w, 8);
      if (!persisted) message.info("This chart could not be saved in the browser; it will be gone after a reload.", 8);
    } catch (err) {
      modal.error({ title: `Could not read ${file.name}`, content: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card size="small" style={shadow}>
      <Flex vertical gap={8}>
        <Flex vertical>
          <Text type="secondary" style={{ fontSize: 11 }}>CHART</Text>
          {isUpload ? (
            <Text ellipsis={{ tooltip: source.name }} strong>{source.name}</Text>
          ) : (
            <Text>Built-in GDPR chart</Text>
          )}
          {isUpload && (
            <Text type="secondary" style={{ fontSize: 11 }}>
              Uploaded {new Date(source.uploadedAt).toLocaleString()} · only in this browser
            </Text>
          )}
        </Flex>
        <input ref={input} type="file" accept=".vsdx" hidden onChange={onFile} aria-label="Visio file" />
        <Button icon={<UploadOutlined />} loading={busy} onClick={() => input.current?.click()} block>
          Upload Visio (.vsdx)
        </Button>
        {isUpload && (
          <Flex gap={8}>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              onClick={() => downloadJson(source.raw)}
              title="Save as src/flowchart.json and commit it to publish this chart for everyone"
              style={{ flex: 1 }}
            >
              JSON
            </Button>
            <Button size="small" icon={<RollbackOutlined />} onClick={onReset} style={{ flex: 1 }}>
              Built-in
            </Button>
          </Flex>
        )}
      </Flex>
    </Card>
  );
}
