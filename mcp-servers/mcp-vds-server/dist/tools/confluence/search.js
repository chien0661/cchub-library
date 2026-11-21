import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerConfluenceSearchTools(server, client) {
    server.tool('confluence_search_pages', 'Search for Confluence pages using CQL (Confluence Query Language).', {
        cql: z
            .string()
            .describe('CQL query string (e.g., "space = DOCS AND title ~ \\"meeting\\"", "type = page AND text ~ \\"project\\"")'),
        start: z
            .number()
            .optional()
            .default(0)
            .describe('Index of the first result to return'),
        limit: z
            .number()
            .optional()
            .default(25)
            .describe('Maximum number of results to return (max 100)'),
        expand: z
            .array(z.string())
            .optional()
            .describe('Additional data to expand in results'),
    }, async ({ cql, start, limit, expand }) => {
        try {
            const results = await client.searchPages(cql, start, Math.min(limit, 100), expand);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            size: results.size,
                            start: results.start,
                            limit: results.limit,
                            pages: results.results.map((page) => ({
                                id: page.id,
                                title: page.title,
                                type: page.type,
                                status: page.status,
                                space: page.space
                                    ? {
                                        key: page.space.key,
                                        name: page.space.name,
                                    }
                                    : undefined,
                                version: page.version?.number,
                                webUrl: page._links.webui,
                            })),
                        }, null, 2),
                    },
                ],
            };
        }
        catch (error) {
            if (error instanceof AtlassianApiError) {
                return formatErrorResponse(error);
            }
            throw error;
        }
    });
}
//# sourceMappingURL=search.js.map