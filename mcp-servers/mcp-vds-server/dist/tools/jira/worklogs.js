import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerJiraWorklogTools(server, client) {
    // ============ READ OPERATIONS (use admin token) ============
    // Get Worklogs
    server.tool('jira_get_worklogs', 'Get all worklogs (time entries) for a Jira issue.', {
        issueIdOrKey: z
            .string()
            .describe('The issue key (e.g., PROJ-123) or ID'),
        startAt: z
            .number()
            .optional()
            .default(0)
            .describe('Index of the first worklog to return'),
        maxResults: z
            .number()
            .optional()
            .default(100)
            .describe('Maximum number of worklogs to return'),
    }, async ({ issueIdOrKey, startAt, maxResults }) => {
        try {
            const worklogs = await client.getWorklogs(issueIdOrKey, startAt, maxResults);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            total: worklogs.total,
                            startAt: worklogs.startAt,
                            maxResults: worklogs.maxResults,
                            worklogs: worklogs.worklogs.map((w) => ({
                                id: w.id,
                                author: w.author.displayName,
                                timeSpent: w.timeSpent,
                                timeSpentSeconds: w.timeSpentSeconds,
                                started: w.started,
                                created: w.created,
                                updated: w.updated,
                                comment: w.comment,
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
    // ============ WRITE OPERATIONS ============
    // Add Worklog
    server.tool('jira_add_worklog', 'Add a worklog (time entry) to a Jira issue.', {
        issueIdOrKey: z
            .string()
            .describe('The issue key (e.g., PROJ-123) or ID'),
        timeSpent: z
            .string()
            .describe('Time spent in Jira duration format (e.g., "2h 30m", "1d", "30m")'),
        started: z
            .string()
            .optional()
            .describe('When the work started (ISO 8601 format, defaults to now)'),
        comment: z.string().optional().describe('Comment describing the work'),
    }, async ({ issueIdOrKey, timeSpent, started, comment }) => {
        try {
            const worklog = await client.addWorklog(issueIdOrKey, { timeSpent, started, comment });
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            worklog: {
                                id: worklog.id,
                                timeSpent: worklog.timeSpent,
                                timeSpentSeconds: worklog.timeSpentSeconds,
                                started: worklog.started,
                                author: worklog.author.displayName,
                            },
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
    // Update Worklog
    server.tool('jira_update_worklog', 'Update an existing worklog entry on a Jira issue.', {
        issueIdOrKey: z
            .string()
            .describe('The issue key (e.g., PROJ-123) or ID'),
        worklogId: z.string().describe('The worklog ID to update'),
        timeSpent: z
            .string()
            .optional()
            .describe('New time spent (e.g., "2h 30m")'),
        started: z.string().optional().describe('New start time (ISO 8601)'),
        comment: z.string().optional().describe('New comment'),
    }, async ({ issueIdOrKey, worklogId, timeSpent, started, comment }) => {
        try {
            const updates = {};
            if (timeSpent)
                updates.timeSpent = timeSpent;
            if (started)
                updates.started = started;
            if (comment)
                updates.comment = comment;
            const worklog = await client.updateWorklog(issueIdOrKey, worklogId, updates);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            worklog: {
                                id: worklog.id,
                                timeSpent: worklog.timeSpent,
                                timeSpentSeconds: worklog.timeSpentSeconds,
                                started: worklog.started,
                            },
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
    // Delete Worklog
    server.tool('jira_delete_worklog', 'Delete a worklog entry from a Jira issue.', {
        issueIdOrKey: z
            .string()
            .describe('The issue key (e.g., PROJ-123) or ID'),
        worklogId: z.string().describe('The worklog ID to delete'),
    }, async ({ issueIdOrKey, worklogId }) => {
        try {
            await client.deleteWorklog(issueIdOrKey, worklogId);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            message: `Worklog ${worklogId} deleted from issue ${issueIdOrKey}`,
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
//# sourceMappingURL=worklogs.js.map