// Jira tools
import { registerJiraIssueTools } from './jira/issues.js';
import { registerJiraSearchTools } from './jira/search.js';
import { registerJiraWorklogTools } from './jira/worklogs.js';
import { registerJiraProjectTools } from './jira/projects.js';
// Confluence tools
import { registerConfluencePageTools } from './confluence/pages.js';
import { registerConfluenceSearchTools } from './confluence/search.js';
import { registerConfluenceSpaceTools } from './confluence/spaces.js';
export function registerAllTools(server, jiraClient, confluenceClient) {
    // Register Jira tools
    registerJiraIssueTools(server, jiraClient);
    registerJiraSearchTools(server, jiraClient);
    registerJiraWorklogTools(server, jiraClient);
    registerJiraProjectTools(server, jiraClient);
    // Register Confluence tools
    registerConfluencePageTools(server, confluenceClient);
    registerConfluenceSearchTools(server, confluenceClient);
    registerConfluenceSpaceTools(server, confluenceClient);
}
//# sourceMappingURL=index.js.map