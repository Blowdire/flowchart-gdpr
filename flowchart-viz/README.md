# flowchart-viz

Renders the tagged GDPR decision graph (`src/flowchart.json`, a copy of the
repo-root `subtree.json` produced by `generate_subtree_json.py`) as a proper
flowchart using React Flow + ELK layered auto-layout (orthogonal edge routing).

- Nodes are laid out top-to-bottom, coloured by `reverse_engineering_type`
  (legend in the top-left tools).
- Edges keep their Visio labels (yes / no / and / or / ...).

## Run

This repo lives on a FAT filesystem, so install without symlinked bins:

```
npm install --no-bin-links
node node_modules/vite/bin/vite.js dev      # or: build / preview
```

To refresh the data: regenerate `subtree.json` at the repo root, then
`cp ../subtree.json src/flowchart.json`.

## Tests

```
node node_modules/vitest/vitest.mjs run      # or: npm test
```

## MCP server: let an LLM walk the flowchart

`mcp/server.js` is a stdio [MCP](https://modelcontextprotocol.io) server that
drives the same navigator engine as the web app, so an assistant can take a
user through the questions, tick conditions, follow parallel paths and report
the statuses and obligations reached.

Register it with Claude Code (use the absolute path on your machine):

```
claude mcp add gdpr-flowchart -- node /absolute/path/to/flowchart-viz/mcp/server.js
```

or with any MCP client that runs stdio servers:

```json
{
  "mcpServers": {
    "gdpr-flowchart": { "command": "node", "args": ["/absolute/path/to/flowchart-viz/mcp/server.js"] }
  }
}
```

Set `FLOWCHART_JSON=/path/to/file.json` to serve a different chart.

Tools: `get_current_step`, `answer`, `select_conditions`, `continue_path`,
`go_back`, `jump_to_step`, `restart`, `get_results`, `get_path`, `get_node`,
`search_nodes`. Every action returns the updated state; each open step names
the tool that acts on it. One walk-through per server process, in memory.
