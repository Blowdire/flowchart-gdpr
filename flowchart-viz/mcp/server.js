#!/usr/bin/env node
// MCP server that lets an LLM walk the GDPR flowchart with the same navigator
// engine as the web app. One walk-through per server process, kept in memory.
//
//   node mcp/server.js                      (stdio)
//   FLOWCHART_JSON=path/to/other.json node mcp/server.js
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { normalizeTypes } from "../src/normalize.js";
import { createSession } from "../src/nav/session.js";
import { isEnded } from "../src/nav/frontier.js";
import {
  describeNode, describePath, describeResults, describeState, findOption, searchNodes,
} from "./describe.js";

const INSTRUCTIONS = `Walks the user through a GDPR compliance decision flowchart.

Loop: call get_current_step, act on every open step with the tool it names, repeat until status is "complete", then call get_results.
- "question" steps: answer with one of the listed option keys (or labels).
- "select_conditions" steps: pass the ids of every condition that applies (empty list = none apply).
- "fork" steps: continue_path opens all the parallel branches.
- "ended" steps while other paths are open: continue_path acknowledges them.
Several steps can be open at once (parallel paths); act on each by its node_id.
Ask the user rather than guessing when an answer depends on facts you do not have.
Every action returns the updated state. Use go_back or jump_to_step to revise an answer.`;

const json = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });
const fail = (message, extra = {}) => ({ isError: true, ...json({ error: message, ...extra }) });

export function loadFlowchart(path = process.env.FLOWCHART_JSON) {
  const file = path ?? fileURLToPath(new URL("../src/flowchart.json", import.meta.url));
  return normalizeTypes(JSON.parse(readFileSync(file, "utf8")));
}

export function createFlowchartServer(data = loadFlowchart()) {
  const session = createSession(data);
  const { g } = session;
  const server = new McpServer({ name: "gdpr-flowchart", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  const state = () => json(describeState(session));

  // The open step at `node_id`, or an error result naming the open ones.
  const openStep = (nodeId) => {
    const entry = session.state.frontier.find((f) => f.id === String(nodeId));
    if (entry) return { entry };
    return {
      error: fail(`No open step at node ${nodeId}.`, {
        open_node_ids: session.state.frontier.map((f) => f.id),
      }),
    };
  };

  const nodeId = z.string().describe("node_id of an open step, as returned by get_current_step");
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "get_current_step",
    {
      title: "Current step",
      description: "The open step(s) of the walk-through and how to act on each, plus progress so far.",
      annotations: readOnly,
    },
    async () => state(),
  );

  server.registerTool(
    "answer",
    {
      title: "Answer a question",
      description: "Answer an open question (kind \"question\" or \"continue_choice\") with one of its options.",
      inputSchema: {
        node_id: nodeId,
        option: z.string().describe("The option's key or its label (\"yes\" / \"no\" also work for yes/no questions)"),
      },
      annotations: { openWorldHint: false },
    },
    async ({ node_id, option }) => {
      const { entry, error } = openStep(node_id);
      if (error) return error;
      const options = entry.step.kind === "choice" ? entry.step.options : entry.step.continuations;
      if (!options?.length) return fail(`Step ${node_id} is not a question; use the tool it names.`);
      const opt = findOption(options, option);
      if (!opt) {
        return fail(`"${option}" is not an option of step ${node_id}.`, {
          options: options.map((o) => ({ key: o.key, label: o.label })),
        });
      }
      session.run({ t: "choose", id: entry.id, opt });
      return state();
    },
  );

  server.registerTool(
    "select_conditions",
    {
      title: "Select applying conditions",
      description: "Submit the conditions that apply at an open \"select_conditions\" step. An empty list means none apply.",
      inputSchema: {
        node_id: nodeId,
        condition_ids: z.array(z.string()).describe("ids of the conditions that apply"),
      },
      annotations: { openWorldHint: false },
    },
    async ({ node_id, condition_ids }) => {
      const { entry, error } = openStep(node_id);
      if (error) return error;
      if (entry.step.kind !== "multi") return fail(`Step ${node_id} is not a select_conditions step.`);
      const valid = new Set(entry.step.options.map((o) => o.key));
      const unknown = condition_ids.filter((id) => !valid.has(id));
      if (unknown.length) {
        return fail(`Unknown condition ids: ${unknown.join(", ")}.`, {
          conditions: entry.step.options.map((o) => ({ id: o.key, label: o.label })),
        });
      }
      session.run({ t: "submit", id: entry.id, keys: condition_ids });
      return state();
    },
  );

  server.registerTool(
    "continue_path",
    {
      title: "Continue",
      description: "At a \"fork\" step, open all its parallel branches. At an \"ended\" step, acknowledge it so the other open paths carry on.",
      inputSchema: { node_id: nodeId },
      annotations: { openWorldHint: false },
    },
    async ({ node_id }) => {
      const { entry, error } = openStep(node_id);
      if (error) return error;
      if (entry.step.kind === "fork") session.run({ t: "proceed", id: entry.id });
      else if (isEnded(entry)) {
        if (session.state.frontier.length === 1) {
          return fail("This is the last open path and it has ended: the walk-through is complete. Call get_results.");
        }
        session.run({ t: "dismiss", id: entry.id });
      } else return fail(`Step ${node_id} is not a fork or an ended path; use the tool it names.`);
      return state();
    },
  );

  server.registerTool(
    "go_back",
    {
      title: "Undo last action",
      description: "Undo the last action.",
      annotations: { openWorldHint: false },
    },
    async () => (session.run({ t: "back" }) ? state() : fail("Nothing to undo: already at the start.")),
  );

  server.registerTool(
    "jump_to_step",
    {
      title: "Return to a visited step",
      description: "Rewind to an already visited node (see get_path) and answer again from there. Later answers are discarded.",
      inputSchema: { node_id: z.string().describe("node_id of a visited step") },
      annotations: { openWorldHint: false },
    },
    async ({ node_id }) =>
      session.run({ t: "jump", id: String(node_id) }) ? state() : fail(`Node ${node_id} has not been visited.`),
  );

  server.registerTool(
    "restart",
    {
      title: "Restart",
      description: "Start the walk-through over from the first question, discarding all answers.",
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    async () => {
      session.run({ t: "reset" });
      return state();
    },
  );

  server.registerTool(
    "get_results",
    {
      title: "Results",
      description: "Statuses reached, obligations collected (each with its requirements) and controls reached (each with its elements of control) so far.",
      annotations: readOnly,
    },
    async () => json(describeResults(session)),
  );

  server.registerTool(
    "get_path",
    {
      title: "Path so far",
      description: "Every step visited so far, in order, with the answer given at each.",
      annotations: readOnly,
    },
    async () => json(describePath(session)),
  );

  server.registerTool(
    "get_node",
    {
      title: "Node details",
      description: "Full text of any chart node plus its parent and child nodes, to explain where a question leads.",
      inputSchema: { node_id: z.string() },
      annotations: readOnly,
    },
    async ({ node_id }) => {
      const node = describeNode(String(node_id), g);
      return node ? json(node) : fail(`No node ${node_id}.`);
    },
  );

  server.registerTool(
    "search_nodes",
    {
      title: "Search the chart",
      description: "Find chart nodes whose text or type contains the query.",
      inputSchema: {
        query: z.string(),
        limit: z.number().int().min(1).max(50).optional().describe("Max results (default 10)"),
      },
      annotations: readOnly,
    },
    async ({ query, limit }) => json(searchNodes(query, g, limit)),
  );

  return server;
}

// Run over stdio when started directly.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createFlowchartServer();
  await server.connect(new StdioServerTransport());
}
