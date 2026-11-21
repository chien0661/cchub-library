import { JiraClient } from './jira-client.js';
import { ConfluenceClient } from './confluence-client.js';
import type { Config } from '../config/index.js';
export interface ClientParams {
    baseUrl?: string;
    token?: string;
}
export declare class ClientFactory {
    private readonly defaultConfig;
    private readonly timeout;
    constructor(config: Config);
    createJiraClient(params?: ClientParams): JiraClient;
    createConfluenceClient(params?: ClientParams): ConfluenceClient;
    hasDefaultJiraConfig(): boolean;
    hasDefaultConfluenceConfig(): boolean;
}
//# sourceMappingURL=client-factory.d.ts.map