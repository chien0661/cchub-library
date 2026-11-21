import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerConfluenceSpaceTools(server, client) {
    // List Spaces
    server.tool('confluence_list_spaces', 'List all Confluence spaces accessible to the authenticated user.', {
        start: z
            .number()
            .optional()
            .default(0)
            .describe('Index of the first space to return'),
        limit: z
            .number()
            .optional()
            .default(25)
            .describe('Maximum number of spaces to return'),
        type: z
            .enum(['global', 'personal'])
            .optional()
            .describe('Filter by space type (global or personal)'),
    }, async ({ start, limit, type }) => {
        try {
            const result = await client.listSpaces(start, limit, type);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            size: result.size,
                            start: result.start,
                            limit: result.limit,
                            spaces: result.results.map((space) => ({
                                id: space.id,
                                key: space.key,
                                name: space.name,
                                type: space.type,
                                webUrl: space._links.webui,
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
    // Get Space
    server.tool('confluence_get_space', 'Get details about a specific Confluence space.', {
        spaceKey: z.string().describe('The space key (e.g., DOCS, TEAM)'),
        expand: z
            .array(z.string())
            .optional()
            .describe('Additional data to expand (e.g., description.view, homepage)'),
    }, async ({ spaceKey, expand }) => {
        try {
            const space = await client.getSpace(spaceKey, expand);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            id: space.id,
                            key: space.key,
                            name: space.name,
                            type: space.type,
                            description: space.description?.plain?.value,
                            webUrl: space._links.webui,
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
//# sourceMappingURL=spaces.js.map