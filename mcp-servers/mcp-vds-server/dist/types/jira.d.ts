export interface JiraUser {
    accountId?: string;
    name?: string;
    key?: string;
    displayName: string;
    emailAddress?: string;
    active: boolean;
}
export interface JiraIssueType {
    id: string;
    name: string;
    description?: string;
    subtask: boolean;
}
export interface JiraProject {
    id: string;
    key: string;
    name: string;
    self: string;
}
export interface JiraProjectFull extends JiraProject {
    description?: string;
    lead?: JiraUser;
    issueTypes?: JiraIssueType[];
}
export interface JiraStatus {
    id: string;
    name: string;
    description?: string;
    statusCategory: {
        id: number;
        key: string;
        name: string;
    };
}
export interface JiraPriority {
    id: string;
    name: string;
    iconUrl?: string;
}
export interface JiraWorklog {
    id: string;
    self: string;
    author: JiraUser;
    updateAuthor: JiraUser;
    created: string;
    updated: string;
    started: string;
    timeSpent: string;
    timeSpentSeconds: number;
    comment?: string;
}
export interface JiraWorklogContainer {
    startAt: number;
    maxResults: number;
    total: number;
    worklogs: JiraWorklog[];
}
export interface JiraIssueFields {
    summary: string;
    description?: string | null;
    issuetype: JiraIssueType;
    project: JiraProject;
    status: JiraStatus;
    priority?: JiraPriority;
    assignee?: JiraUser | null;
    reporter?: JiraUser;
    created: string;
    updated: string;
    labels?: string[];
    worklog?: JiraWorklogContainer;
    [key: string]: unknown;
}
export interface JiraIssue {
    id: string;
    key: string;
    self: string;
    fields: JiraIssueFields;
}
export interface JiraSearchResponse {
    startAt: number;
    maxResults: number;
    total: number;
    issues: JiraIssue[];
}
export interface CreateIssueRequest {
    fields: Record<string, unknown>;
}
export interface UpdateIssueRequest {
    fields: Record<string, unknown>;
}
export interface AddWorklogRequest {
    timeSpent: string;
    started?: string;
    comment?: string;
}
export interface CreatedIssue {
    id: string;
    key: string;
    self: string;
}
//# sourceMappingURL=jira.d.ts.map