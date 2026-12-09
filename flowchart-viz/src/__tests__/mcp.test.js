// End-to-end: a real MCP client talks to the flowchart server in-process.
import { beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createFlowchartServer } from "../../mcp/server.js";
import { data } from "./helpers.js";

let client;

beforeEach(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createFlowchartServer(data).connect(a);
  client = new Client({ name: "test", version: "0" });
  await client.connect(b);
});

const call = async (name, args = {}) => {
  const res = await client.callTool({ name, arguments: args });
  return { error: !!res.isError, body: JSON.parse(res.content[0].text) };
};

// Act on the first open step the simple way: first option, no conditions,
// continue at forks and ended paths.
async function step(state) {
  const s = state.steps.find((x) => x.tool !== "restart");
  if (!s) return null;
  if (s.tool === "answer") return call("answer", { node_id: s.node_id, option: s.options[0].key });
  if (s.tool === "select_conditions") return call("select_conditions", { node_id: s.node_id, condition_ids: [] });
  return call("continue_path", { node_id: s.node_id });
}

describe("MCP server", () => {
  it("lists the navigation tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "answer", "continue_path", "get_current_step", "get_node", "get_path", "get_results",
      "go_back", "jump_to_step", "restart", "search_nodes", "select_conditions",
    ]);
  });

  it("walks the chart to completion through the tools", async () => {
    let { body: state } = await call("get_current_step");
    expect(state.status).toBe("in_progress");
    expect(state.steps[0].kind).toBe("question");
    for (let i = 0; i < 200 && state.status !== "complete"; i++) {
      const res = await step(state);
      expect(res.error).toBe(false);
      state = res.body;
    }
    expect(state.status).toBe("complete");
    const { body: results } = await call("get_results");
    expect(results).toHaveProperty("statuses_reached");
    expect(results).toHaveProperty("obligations");
    const { body: path } = await call("get_path");
    expect(path.length).toBe(state.progress.steps_visited);
    expect(path[0].answer).toBeTruthy();
  });

  it("accepts yes / no by word and undoes with go_back", async () => {
    const { body: start } = await call("get_current_step");
    const q = start.steps[0];
    const { error, body } = await call("answer", { node_id: q.node_id, option: "No" });
    expect(error).toBe(false);
    expect(body.steps[0].node_id).not.toBe(q.node_id);
    const { body: back } = await call("go_back");
    expect(back.steps[0].node_id).toBe(q.node_id);
    expect((await call("go_back")).error).toBe(true); // nothing left to undo
  });

  it("explains mistakes instead of acting", async () => {
    const { body: start } = await call("get_current_step");
    const q = start.steps[0];
    const bad = await call("answer", { node_id: q.node_id, option: "maybe" });
    expect(bad.error).toBe(true);
    expect(bad.body.options.length).toBeGreaterThan(0);
    const wrongNode = await call("answer", { node_id: "does-not-exist", option: "yes" });
    expect(wrongNode.body.open_node_ids).toEqual([q.node_id]);
    const notMulti = await call("select_conditions", { node_id: q.node_id, condition_ids: [] });
    expect(notMulti.error).toBe(true);
  });

  it("searches and describes nodes", async () => {
    const { body: hits } = await call("search_nodes", { query: "personal data", limit: 3 });
    expect(hits.length).toBeGreaterThan(0);
    const { body: node } = await call("get_node", { node_id: hits[0].node_id });
    expect(node.text).toBeTruthy();
    expect(Array.isArray(node.children)).toBe(true);
  });
});
