import { JiraClient } from './jira-client.js';
import { ConfluenceClient } from './confluence-client.js';
export class ClientFactory {
    defaultConfig;
    timeout;
    constructor(config) {
        this.defaultConfig = config;
        this.timeout = config.requestTimeout;
    }
    createJiraClient(params) {
        const baseUrl = params?.baseUrl || this.defaultConfig.jira.baseUrl;
        const pat = params?.token || this.defaultConfig.jira.pat;
        if (!baseUrl) {
            throw new Error('Jira base URL is required. Provide jiraBaseUrl parameter or set JIRA_BASE_URL env var.');
        }
        if (!pat) {
            throw new Error('Jira token is required. Provide jiraToken parameter or set JIRA_PAT env var.');
        }
        return new JiraClient({
            baseUrl,
            pat,
            timeout: this.timeout,
        });
    }
    createConfluenceClient(params) {
        const baseUrl = params?.baseUrl || this.defaultConfig.confluence.baseUrl;
        const pat = params?.token || this.defaultConfig.confluence.pat;
        if (!baseUrl) {
            throw new Error('Confluence base URL is required. Provide confluenceBaseUrl parameter or set CONFLUENCE_BASE_URL env var.');
        }
        if (!pat) {
            throw new Error('Confluence token is required. Provide confluenceToken parameter or set CONFLUENCE_PAT env var.');
        }
        return new ConfluenceClient({
            baseUrl,
            pat,
            timeout: this.timeout,
        });
    }
    // Check if default Jira config is available
    hasDefaultJiraConfig() {
        return !!(this.defaultConfig.jira.baseUrl && this.defaultConfig.jira.pat);
    }
    // Check if default Confluence config is available
    hasDefaultConfluenceConfig() {
        return !!(this.defaultConfig.confluence.baseUrl && this.defaultConfig.confluence.pat);
    }
}
//# sourceMappingURL=client-factory.js.map