// The HTTP server: real MCP clients over real HTTP, one walk-through per session.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHttpApp } from "../../mcp/http.js";
import { data } from "./helpers.js";

let server, url, app;

beforeAll(async () => {
  app = createHttpApp({ data, host: "127.0.0.1" });
  await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
  url = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

async function connect() {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
  return client;
}
const call = async (client, name, args = {}) =>
  JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);

describe("MCP over HTTP", () => {
  it("serves the tools and a health check", async () => {
    const client = await connect();
    expect((await client.listTools()).tools.length).toBe(11);
    expect((await (await fetch(`${url}/healthz`)).json()).ok).toBe(true);
    await client.close();
  });

  it("keeps a separate walk-through per client", async () => {
    const [a, b] = [await connect(), await connect()];
    const first = (await call(a, "get_current_step")).steps[0];
    await call(a, "answer", { node_id: first.node_id, option: "yes" });

    const stateA = await call(a, "get_current_step");
    const stateB = await call(b, "get_current_step");
    expect(stateA.steps[0].node_id).not.toBe(first.node_id); // A moved on
    expect(stateB.steps[0].node_id).toBe(first.node_id); // B is untouched
    expect(app.locals.sessions.size).toBeGreaterThanOrEqual(2);
    await Promise.all([a.close(), b.close()]);
  });

  it("rejects requests without a valid session", async () => {
    const post = (headers, body) =>
      fetch(`${url}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
        body: JSON.stringify(body),
      });
    const call = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    expect((await post({}, call)).status).toBe(400); // no initialize, no session
    expect((await post({ "mcp-session-id": "nope" }, call)).status).toBe(404); // unknown session
    expect((await fetch(`${url}/mcp`)).status).toBe(400); // GET without a session
  });
});
