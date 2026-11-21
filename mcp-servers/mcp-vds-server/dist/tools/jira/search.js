import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerJiraSearchTools(server, client) {
    server.tool('jira_search_issues', 'Search for Jira issues using JQL (Jira Query Language). Returns a list of matching issues with pagination support.', {
        jql: z
            .string()
            .describe('JQL query string (e.g., "project = PROJ AND status = Open")'),
        startAt: z
            .number()
            .optional()
            .default(0)
            .describe('Index of the first result to return (for pagination)'),
        maxResults: z
            .number()
            .optional()
            .default(50)
            .describe('Maximum number of results to return (max 100)'),
        fields: z
            .array(z.string())
            .optional()
            .describe('Specific fields to include in the response'),
    }, async ({ jql, startAt, maxResults, fields }) => {
        try {
            const results = await client.searchIssues(jql, startAt, Math.min(maxResults, 100), fields);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            total: results.total,
                            startAt: results.startAt,
                            maxResults: results.maxResults,
                            issues: results.issues.map((issue) => ({
                                key: issue.key,
                                id: issue.id,
                                summary: issue.fields.summary,
                                status: issue.fields.status?.name,
                                assignee: issue.fields.assignee?.displayName,
                                priority: issue.fields.priority?.name,
                                issueType: issue.fields.issuetype?.name,
                                project: issue.fields.project?.key,
                                created: issue.fields.created,
                                updated: issue.fields.updated,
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