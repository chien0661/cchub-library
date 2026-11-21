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
import { spawn, execSync } from 'child_process';
const serverUrl = process.env.MCP_SERVER_URL;
const jiraUrl = process.env.JIRA_URL;
const jiraToken = process.env.JIRA_TOKEN;
const confluenceUrl = process.env.CONFLUENCE_URL;
const confluenceToken = process.env.CONFLUENCE_TOKEN;
// Validate required env vars
const missing = [];
if (!serverUrl)
    missing.push('MCP_SERVER_URL');
if (!jiraUrl)
    missing.push('JIRA_URL');
if (!jiraToken)
    missing.push('JIRA_TOKEN');
if (!confluenceUrl)
    missing.push('CONFLUENCE_URL');
if (!confluenceToken)
    missing.push('CONFLUENCE_TOKEN');
if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
}
// Build SSE URL with query parameters
const sseUrl = new URL('/sse', serverUrl);
sseUrl.searchParams.set('jiraUrl', jiraUrl);
sseUrl.searchParams.set('jiraToken', jiraToken);
sseUrl.searchParams.set('confluenceUrl', confluenceUrl);
sseUrl.searchParams.set('confluenceToken', confluenceToken);
// Build the full URL string
const fullUrl = sseUrl.toString();
// Log for debugging (to stderr so it doesn't interfere with MCP protocol)
console.error(`Connecting to: ${serverUrl}`);
const isWindows = process.platform === 'win32';
/**
 * Check if mcp-remote is installed globally
 */
function isMcpRemoteInstalled() {
    try {
        const cmd = isWindows ? 'where mcp-remote' : 'which mcp-remote';
        execSync(cmd, { stdio: 'ignore' });
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Install mcp-remote globally
 */
function installMcpRemote() {
    console.error('mcp-remote not found. Installing globally...');
    try {
        execSync('npm install -g mcp-remote', {
            stdio: 'inherit',
        });
        console.error('mcp-remote installed successfully.');
    }
    catch (err) {
        console.error('Failed to install mcp-remote. Please install manually: npm install -g mcp-remote');
        process.exit(1);
    }
}
/**
 * Find the mcp-remote module entry point
 */
function findMcpRemotePath() {
    try {
        // Try to find globally installed mcp-remote
        const npmRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
        // mcp-remote bin entry is dist/proxy.js (from package.json)
        const mcpRemotePath = `${npmRoot}/mcp-remote/dist/proxy.js`;
        return mcpRemotePath;
    }
    catch {
        return null;
    }
}
/**
 * Run mcp-remote with the SSE URL
 */
function runMcpRemote() {
    // Find mcp-remote module path and spawn node directly
    // This bypasses shell entirely, avoiding & interpretation issues
    const mcpRemotePath = findMcpRemotePath();
    if (!mcpRemotePath) {
        console.error('Could not find mcp-remote module path');
        process.exit(1);
    }
    console.error(`Using mcp-remote at: ${mcpRemotePath}`);
    // Spawn node directly with the mcp-remote script - no shell involved
    const child = spawn(process.execPath, [mcpRemotePath, fullUrl], {
        stdio: 'inherit',
    });
    child.on('error', (err) => {
        console.error('Failed to start mcp-remote:', err.message);
        process.exit(1);
    });
    child.on('exit', (code) => {
        process.exit(code || 0);
    });
}
// Check and install if needed, then run
if (!isMcpRemoteInstalled()) {
    installMcpRemote();
}
runMcpRemote();
//# sourceMappingURL=mcp-client.js.map