import { BaseAtlassianClient, ClientConfig } from './base-client.js';
import type { JiraIssue, JiraSearchResponse, JiraProjectFull, JiraWorklog, JiraWorklogContainer, CreateIssueRequest, UpdateIssueRequest, AddWorklogRequest, CreatedIssue } from '../types/jira.js';
export declare class JiraClient extends BaseAtlassianClient {
    private readonly apiBase;
    constructor(config: ClientConfig);
    getIssue(issueIdOrKey: string, fields?: string[], expand?: string[]): Promise<JiraIssue>;
    searchIssues(jql: string, startAt?: number, maxResults?: number, fields?: string[]): Promise<JiraSearchResponse>;
    listProjects(startAt?: number, maxResults?: number): Promise<JiraProjectFull[]>;
    getWorklogs(issueIdOrKey: string, startAt?: number, maxResults?: number): Promise<JiraWorklogContainer>;
    createIssue(request: CreateIssueRequest): Promise<CreatedIssue>;
    updateIssue(issueIdOrKey: string, request: UpdateIssueRequest): Promise<void>;
    deleteIssue(issueIdOrKey: string, deleteSubtasks?: boolean): Promise<void>;
    addWorklog(issueIdOrKey: string, worklog: AddWorklogRequest): Promise<JiraWorklog>;
    updateWorklog(issueIdOrKey: string, worklogId: string, worklog: Partial<AddWorklogRequest>): Promise<JiraWorklog>;
    deleteWorklog(issueIdOrKey: string, worklogId: string): Promise<void>;
}
//# sourceMappingURL=jira-client.d.ts.map