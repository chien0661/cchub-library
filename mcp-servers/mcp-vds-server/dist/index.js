#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import express from 'express';
import cors from 'cors';
import { loadConfig, loadHttpConfig } from './config/index.js';
import { JiraClient } from './clients/jira-client.js';
import { ConfluenceClient } from './clients/confluence-client.js';
import { registerAllTools } from './tools/index.js';
import { log } from './utils/logger.js';
async function main() {
    try {
        // Check if HTTP mode (doesn't require Jira/Confluence config at startup)
        const httpConfig = loadHttpConfig();
        if (httpConfig.transport === 'http') {
            // HTTP/SSE transport - config comes from URL params per session
            log('info', 'Starting in HTTP mode');
            await startHttpServer(httpConfig.httpHost, httpConfig.httpPort);
        }
        else {
            // Stdio transport - requires config from env
            const config = loadConfig();
            log('info', 'Configuration loaded successfully');
            const jiraClient = new JiraClient({
                baseUrl: config.jira.baseUrl,
                pat: config.jira.pat,
                timeout: config.requestTimeout,
            });
            const confluenceClient = new ConfluenceClient({
                baseUrl: config.confluence.baseUrl,
                pat: config.confluence.pat,
                timeout: config.requestTimeout,
            });
            const server = new McpServer({
                name: 'vissoft-atlassian-mcp-server',
                version: '1.0.0',
            });
            registerAllTools(server, jiraClient, confluenceClient);
            log('info', 'All tools registered successfully');
            const transport = new StdioServerTransport();
            await server.connect(transport);
            log('info', 'MCP server connected via stdio transport');
        }
    }
    catch (error) {
        if (error instanceof Error) {
            console.error('Failed to start MCP server:', error.message);
        }
        else {
            console.error('Failed to start MCP server:', error);
        }
        process.exit(1);
    }
}
async function startHttpServer(host, port) {
    const app = express();
    app.use(cors({
        origin: '*',
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
    }));
    // Don't use express.json() globally - SSEServerTransport needs the raw stream
    const transports = new Map();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', server: 'vissoft-atlassian-mcp-server' });
    });
    // SSE endpoint accepts config via query parameters:
    // /sse?jiraUrl=https://jira.example.com&jiraToken=xxx&confluenceUrl=https://confluence.example.com&confluenceToken=xxx
    app.get('/sse', async (req, res) => {
        const jiraUrl = req.query.jiraUrl;
        const jiraToken = req.query.jiraToken;
        const confluenceUrl = req.query.confluenceUrl;
        const confluenceToken = req.query.confluenceToken;
        if (!jiraUrl || !jiraToken || !confluenceUrl || !confluenceToken) {
            res.status(400).json({
                error: 'Missing required parameters',
                required: ['jiraUrl', 'jiraToken', 'confluenceUrl', 'confluenceToken'],
                example: '/sse?jiraUrl=https://jira.example.com&jiraToken=xxx&confluenceUrl=https://confluence.example.com&confluenceToken=xxx'
            });
            return;
        }
        // Create clients with provided config
        const jiraClient = new JiraClient({
            baseUrl: jiraUrl,
            pat: jiraToken,
            timeout: 30000,
        });
        const confluenceClient = new ConfluenceClient({
            baseUrl: confluenceUrl,
            pat: confluenceToken,
            timeout: 30000,
        });
        // Create MCP server for this session
        const mcpServer = new McpServer({
            name: 'vissoft-atlassian-mcp-server',
            version: '1.0.0',
        });
        registerAllTools(mcpServer, jiraClient, confluenceClient);
        const transport = new SSEServerTransport('/message', res);
        const sessionId = transport.sessionId;
        transports.set(sessionId, transport);
        log('info', `New SSE connection: ${sessionId} (Jira: ${jiraUrl})`);
        res.on('close', () => {
            transports.delete(sessionId);
            log('info', `SSE connection closed: ${sessionId}`);
        });
        await mcpServer.connect(transport);
    });
    app.post('/message', async (req, res) => {
        const sessionId = req.query.sessionId;
        if (!sessionId) {
            res.status(400).json({ error: 'Missing sessionId parameter' });
            return;
        }
        const transport = transports.get(sessionId);
        if (!transport) {
            res.status(400).json({ error: 'No active SSE connection for this session' });
            return;
        }
        try {
            await transport.handlePostMessage(req, res);
        }
        catch (error) {
            log('error', `Error handling message: ${error}`);
            res.status(500).json({ error: 'Internal server error' });
        }
    });
    app.listen(port, host, () => {
        log('info', `MCP server listening on http://${host}:${port}`);
        console.log(`MCP Server running at http://${host}:${port}`);
    });
}
main();
//# sourceMappingURL=index.js.map