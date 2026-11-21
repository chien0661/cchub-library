#!/usr/bin/env node
/**
 * MCP Client wrapper for Claude Desktop
 * Reads config from environment variables and connects to remote MCP server
 * Auto-installs mcp-remote if not present, works cross-platform (Windows, macOS, Linux)
 *
 * Usage in claude_desktop_config.json or .mcp.json:
 * {
 *   "mcpServers": {
 *     "atlassian": {
 *       "command": "node",
 *       "args": ["path/to/dist/mcp-client.js"],
 *       "env": {
 *         "MCP_SERVER_URL": "http://your-server:3000",
 *         "JIRA_URL": "https://jira.yourcompany.com",
 *         "JIRA_TOKEN": "your_jira_token",
 *         "CONFLUENCE_URL": "https://confluence.yourcompany.com",
 *         "CONFLUENCE_TOKEN": "your_confluence_token"
 *       }
 *     }
 *   }
 * }
 */
export {};
//# sourceMappingURL=mcp-client.d.ts.map