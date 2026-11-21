import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerJiraIssueTools(server, client) {
    // ============ READ OPERATIONS (use admin token) ============
    // Get Issue
    server.tool('jira_get_issue', 'Get a Jira issue by its key (e.g., PROJ-123) or ID. Returns issue details including summary, status, assignee, and custom fields.', {
        issueIdOrKey: z
            .string()
            .describe('The issue key (e.g., PROJ-123) or numeric ID'),
        fields: z
            .array(z.string())
            .optional()
            .describe('Specific fields to return (default: all)'),
        expand: z
            .array(z.string())
            .optional()
            .describe('Additional data to expand (e.g., changelog, renderedFields)'),
    }, async ({ issueIdOrKey, fields, expand }) => {
        try {
            const issue = await client.getIssue(issueIdOrKey, fields, expand);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(issue, null, 2),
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
    // Create Issue
    server.tool('jira_create_issue', 'Create a new Jira issue in a project.', {
        projectKey: z.string().describe('The project key (e.g., PROJ)'),
        issueType: z
            .string()
            .describe('Issue type name (e.g., Bug, Story, Task)'),
        summary: z.string().describe('Issue title/summary'),
        description: z
            .string()
            .optional()
            .describe('Issue description (plain text or Jira wiki markup)'),
        assignee: z
            .string()
            .optional()
            .describe('Username to assign the issue to'),
        priority: z
            .string()
            .optional()
            .describe('Priority name (e.g., High, Medium, Low)'),
        labels: z
            .array(z.string())
            .optional()
            .describe('Labels to apply to the issue'),
        customFields: z
            .record(z.unknown())
            .optional()
            .describe('Custom field values as key-value pairs'),
    }, async ({ projectKey, issueType, summary, description, assignee, priority, labels, customFields, }) => {
        try {
            const fields = {
                project: { key: projectKey },
                issuetype: { name: issueType },
                summary,
            };
            if (description)
                fields.description = description;
            if (assignee)
                fields.assignee = { name: assignee };
            if (priority)
                fields.priority = { name: priority };
            if (labels)
                fields.labels = labels;
            if (customFields)
                Object.assign(fields, customFields);
            const issue = await client.createIssue({ fields });
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            issue: {
                                id: issue.id,
                                key: issue.key,
                                self: issue.self,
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
    // Update Issue
    server.tool('jira_update_issue', 'Update an existing Jira issue.', {
        issueIdOrKey: z.string().describe('The issue key or ID to update'),
        summary: z.string().optional().describe('New summary/title'),
        description: z.string().optional().describe('New description'),
        assignee: z
            .string()
            .nullable()
            .optional()
            .describe('New assignee username, or null to unassign'),
        priority: z.string().optional().describe('New priority name'),
        labels: z
            .array(z.string())
            .optional()
            .describe('New labels (replaces existing)'),
        customFields: z
            .record(z.unknown())
            .optional()
            .describe('Custom field updates'),
    }, async ({ issueIdOrKey, summary, description, assignee, priority, labels, customFields, }) => {
        try {
            const fields = {};
            if (summary !== undefined)
                fields.summary = summary;
            if (description !== undefined)
                fields.description = description;
            if (assignee !== undefined)
                fields.assignee = assignee === null ? null : { name: assignee };
            if (priority !== undefined)
                fields.priority = { name: priority };
            if (labels !== undefined)
                fields.labels = labels;
            if (customFields)
                Object.assign(fields, customFields);
            await client.updateIssue(issueIdOrKey, { fields });
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            message: `Issue ${issueIdOrKey} updated successfully`,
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
    // Delete Issue
    server.tool('jira_delete_issue', 'Delete a Jira issue. This action is permanent and cannot be undone.', {
        issueIdOrKey: z.string().describe('The issue key or ID to delete'),
        deleteSubtasks: z
            .boolean()
            .optional()
            .default(false)
            .describe('Also delete subtasks if this is a parent issue'),
    }, async ({ issueIdOrKey, deleteSubtasks }) => {
        try {
            await client.deleteIssue(issueIdOrKey, deleteSubtasks);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            message: `Issue ${issueIdOrKey} deleted successfully`,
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
//# sourceMappingURL=issues.js.map