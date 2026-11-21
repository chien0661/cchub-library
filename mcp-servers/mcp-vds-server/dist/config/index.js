import { z } from 'zod';
const ConfigSchema = z.object({
    jira: z.object({
        baseUrl: z.string().url(),
        pat: z.string().min(1),
    }),
    confluence: z.object({
        baseUrl: z.string().url(),
        pat: z.string().min(1),
    }),
    requestTimeout: z.number().default(30000),
    logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    transport: z.enum(['stdio', 'http']).default('stdio'),
    httpPort: z.number().default(3000),
    httpHost: z.string().default('0.0.0.0'),
});
const HttpConfigSchema = z.object({
    transport: z.enum(['stdio', 'http']).default('stdio'),
    httpPort: z.number().default(3000),
    httpHost: z.string().default('0.0.0.0'),
    logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});
// Load full config (requires Jira/Confluence settings) - for stdio mode
export function loadConfig() {
    const jiraPat = process.env.JIRA_PAT || process.env.ATLASSIAN_PAT || '';
    const confluencePat = process.env.CONFLUENCE_PAT || process.env.ATLASSIAN_PAT || '';
    const config = {
        jira: {
            baseUrl: process.env.JIRA_BASE_URL || '',
            pat: jiraPat,
        },
        confluence: {
            baseUrl: process.env.CONFLUENCE_BASE_URL || '',
            pat: confluencePat,
        },
        requestTimeout: parseInt(process.env.REQUEST_TIMEOUT || '30000', 10),
        logLevel: process.env.LOG_LEVEL || 'info',
        transport: process.env.TRANSPORT || 'stdio',
        httpPort: parseInt(process.env.HTTP_PORT || '3000', 10),
        httpHost: process.env.HTTP_HOST || '0.0.0.0',
    };
    return ConfigSchema.parse(config);
}
// Load HTTP config only (for http mode - Jira/Confluence config comes from URL params)
export function loadHttpConfig() {
    const config = {
        transport: process.env.TRANSPORT || 'stdio',
        httpPort: parseInt(process.env.HTTP_PORT || '3000', 10),
        httpHost: process.env.HTTP_HOST || '0.0.0.0',
        logLevel: process.env.LOG_LEVEL || 'info',
    };
    return HttpConfigSchema.parse(config);
}
//# sourceMappingURL=index.js.map