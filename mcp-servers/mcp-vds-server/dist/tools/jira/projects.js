import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerJiraProjectTools(server, client) {
    server.tool('jira_list_projects', 'List all Jira projects accessible to the authenticated user.', {
        startAt: z
            .number()
            .optional()
            .default(0)
            .describe('Index of the first project to return'),
        maxResults: z
            .number()
            .optional()
            .default(50)
            .describe('Maximum number of projects to return'),
    }, async ({ startAt, maxResults }) => {
        try {
            const projects = await client.listProjects(startAt, maxResults);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            total: projects.length,
                            projects: projects.map((p) => ({
                                id: p.id,
                                key: p.key,
                                name: p.name,
                                description: p.description,
                                lead: p.lead?.displayName,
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
//# sourceMappingURL=projects.js.map