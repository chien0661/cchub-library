import { BaseAtlassianClient } from './base-client.js';
export class JiraClient extends BaseAtlassianClient {
    apiBase = '/rest/api/2';
    constructor(config) {
        super(config);
    }
    // ============ READ OPERATIONS (use admin token) ============
    async getIssue(issueIdOrKey, fields, expand) {
        const params = {};
        if (fields?.length)
            params.fields = fields.join(',');
        if (expand?.length)
            params.expand = expand.join(',');
        return this.get(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}`, params, `get issue ${issueIdOrKey}`);
    }
    async searchIssues(jql, startAt = 0, maxResults = 50, fields) {
        return this.post(`${this.apiBase}/search`, {
            jql,
            startAt,
            maxResults,
            fields: fields || [
                'summary',
                'status',
                'assignee',
                'priority',
                'issuetype',
                'project',
                'created',
                'updated',
                'labels',
            ],
        }, 'search issues');
    }
    async listProjects(startAt = 0, maxResults = 50) {
        return this.get(`${this.apiBase}/project`, { startAt, maxResults }, 'list projects');
    }
    async getWorklogs(issueIdOrKey, startAt = 0, maxResults = 100) {
        return this.get(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}/worklog`, { startAt, maxResults }, `get worklogs for ${issueIdOrKey}`);
    }
    // ============ WRITE OPERATIONS ============
    async createIssue(request) {
        return this.post(`${this.apiBase}/issue`, request, 'create issue');
    }
    async updateIssue(issueIdOrKey, request) {
        return this.put(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}`, request, `update issue ${issueIdOrKey}`);
    }
    async deleteIssue(issueIdOrKey, deleteSubtasks = false) {
        const params = {};
        if (deleteSubtasks)
            params.deleteSubtasks = 'true';
        return this.delete(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}`, params, `delete issue ${issueIdOrKey}`);
    }
    async addWorklog(issueIdOrKey, worklog) {
        return this.post(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}/worklog`, worklog, `add worklog to ${issueIdOrKey}`);
    }
    async updateWorklog(issueIdOrKey, worklogId, worklog) {
        return this.put(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}/worklog/${worklogId}`, worklog, `update worklog ${worklogId}`);
    }
    async deleteWorklog(issueIdOrKey, worklogId) {
        return this.delete(`${this.apiBase}/issue/${encodeURIComponent(issueIdOrKey)}/worklog/${worklogId}`, undefined, `delete worklog ${worklogId}`);
    }
}
//# sourceMappingURL=jira-client.js.map