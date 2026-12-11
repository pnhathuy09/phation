# Installing the Phation MCP server (for AI agents)

Phation is a local stdio MCP server published on npm as `phation`. It needs Node 18 or newer. No key is needed to search, use the motion standard, or read and add the free components. A Phation Pro license (https://phation.app/pricing) in `PHATION_KEY` unlocks the rest: ask for one only if the user has it.

## 1. Add the server

Add this entry to the MCP settings file (for Cline: `cline_mcp_settings.json`):

```json
{
  "mcpServers": {
    "phation": {
      "command": "npx",
      "args": ["-y", "phation", "mcp"]
    }
  }
}
```

There is nothing to clone or build: `npx` downloads and runs the package.

## 2. Check that it works

Call the `get_standard` tool with no arguments. It returns the core Phation motion rules (springs, curves, durations, reduced motion). Then try `search_motions` with `{"query": "price counter"}`.

## 3. Optional

- `install_standard` writes the rules into the current project for the agent in use. Run it only if the user asks.
- With a Pro license, add `"env": { "PHATION_KEY": "<license-key>" }` to the entry above.
