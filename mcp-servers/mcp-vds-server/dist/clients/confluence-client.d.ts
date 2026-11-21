import { BaseAtlassianClient, ClientConfig } from './base-client.js';
import type { ConfluencePage, ConfluenceSpace, ConfluenceSearchResponse, ConfluenceSpaceListResponse } from '../types/confluence.js';
export declare class ConfluenceClient extends BaseAtlassianClient {
    private readonly apiBase;
    constructor(config: ClientConfig);
    getPage(pageId: string, expand?: string[]): Promise<ConfluencePage>;
    getPageByTitle(spaceKey: string, title: string): Promise<ConfluencePage | null>;
    searchPages(cql: string, start?: number, limit?: number, expand?: string[]): Promise<ConfluenceSearchResponse>;
    listSpaces(start?: number, limit?: number, type?: 'global' | 'personal'): Promise<ConfluenceSpaceListResponse>;
    getSpace(spaceKey: string, expand?: string[]): Promise<ConfluenceSpace>;
    createPage(spaceKey: string, title: string, body: string, parentId?: string): Promise<ConfluencePage>;
    updatePage(pageId: string, title: string, body: string, currentVersion: number): Promise<ConfluencePage>;
    deletePage(pageId: string): Promise<void>;
}
//# sourceMappingURL=confluence-client.d.ts.map