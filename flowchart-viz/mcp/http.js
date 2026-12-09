#!/usr/bin/env node
// The flowchart MCP server over HTTP (MCP "Streamable HTTP" transport), for
// clients that cannot spawn a local process, e.g. claude.ai custom connectors.
// Every client session gets its own walk-through.
//
//   npm run mcp:http                       http://localhost:3001/mcp
//   PORT=8000 npm run mcp:http
//
// Env: PORT (3001), HOST (0.0.0.0), ALLOWED_HOSTS (comma list of Host headers
// to accept, e.g. "mcp.example.com"; unset = any), SESSION_TTL_MINUTES (60),
// FLOWCHART_JSON (alternative chart file).
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { createFlowchartServer, loadFlowchart } from "./server.js";

const rpcError = (res, status, message) =>
  res.status(status).json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });

export function createHttpApp({ data = loadFlowchart(), host = "0.0.0.0", allowedHosts, ttlMs = 60 * 60 * 1000 } = {}) {
  const app = createMcpExpressApp({ host, allowedHosts });
  const sessions = new Map(); // session id -> { transport, lastSeen }

  // Browser-based MCP clients need CORS and to read the session header.
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.get("/healthz", (_req, res) => res.json({ ok: true, sessions: sessions.size }));

  const touch = (id) => {
    const s = sessions.get(id);
    if (s) s.lastSeen = Date.now();
    return s;
  };

  app.post("/mcp", async (req, res) => {
    try {
      const id = req.headers["mcp-session-id"];
      let entry = id ? touch(id) : undefined;

      if (!entry) {
        if (id || !isInitializeRequest(req.body)) {
          return rpcError(res, id ? 404 : 400, id ? "Unknown or expired session." : "Send an initialize request first.");
        }
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: randomUUID,
          onsessioninitialized: (sid) => sessions.set(sid, { transport, lastSeen: Date.now() }),
        });
        transport.onclose = () => transport.sessionId && sessions.delete(transport.sessionId);
        await createFlowchartServer(data).connect(transport);
        entry = { transport };
      }
      await entry.transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("POST /mcp failed:", err);
      if (!res.headersSent) rpcError(res, 500, "Internal server error.");
    }
  });

  // Server-to-client stream (GET) and ending a session (DELETE).
  const bySession = async (req, res) => {
    const id = req.headers["mcp-session-id"];
    const entry = id ? touch(id) : undefined;
    if (!entry) return rpcError(res, id ? 404 : 400, id ? "Unknown or expired session." : "Missing Mcp-Session-Id header.");
    try {
      await entry.transport.handleRequest(req, res);
    } catch (err) {
      console.error(`${req.method} /mcp failed:`, err);
      if (!res.headersSent) rpcError(res, 500, "Internal server error.");
    }
  };
  app.get("/mcp", bySession);
  app.delete("/mcp", bySession);

  // Forget walk-throughs nobody has touched for a while.
  const sweep = setInterval(() => {
    for (const [sid, s] of sessions) {
      if (Date.now() - s.lastSeen > ttlMs) {
        sessions.delete(sid);
        s.transport.close().catch(() => {});
      }
    }
  }, Math.min(ttlMs, 60_000));
  sweep.unref();

  app.locals.sessions = sessions;
  return app;
}

// Run when started directly.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST ?? "0.0.0.0";
  const port = Number(process.env.PORT ?? 3001);
  // Unset or empty = accept any Host header (an empty list would reject everything).
  const hosts = (process.env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  const allowedHosts = hosts.length ? hosts : undefined;
  const ttlMs = Number(process.env.SESSION_TTL_MINUTES ?? 60) * 60_000;
  const server = createHttpApp({ host, allowedHosts, ttlMs }).listen(port, host, () =>
    console.log(`gdpr-flowchart MCP listening on http://${host}:${port}/mcp`),
  );
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.close(() => process.exit(0)));
}
