import { BaseAtlassianClient } from './base-client.js';
export class ConfluenceClient extends BaseAtlassianClient {
    apiBase = '/rest/api';
    constructor(config) {
        super(config);
    }
    // ============ READ OPERATIONS (use admin token) ============
    async getPage(pageId, expand) {
        const expandStr = expand?.join(',') || 'body.storage,version,space,ancestors';
        return this.get(`${this.apiBase}/content/${pageId}`, { expand: expandStr }, `get page ${pageId}`);
    }
    async getPageByTitle(spaceKey, title) {
        const response = await this.get(`${this.apiBase}/content`, {
            spaceKey,
            title,
            expand: 'body.storage,version,space,ancestors',
        }, `get page by title "${title}" in space ${spaceKey}`);
        return response.results[0] || null;
    }
    async searchPages(cql, start = 0, limit = 25, expand) {
        const expandStr = expand?.join(',') || 'space,version';
        return this.get(`${this.apiBase}/content/search`, { cql, start, limit, expand: expandStr }, 'search pages');
    }
    async listSpaces(start = 0, limit = 25, type) {
        const params = {
            start,
            limit,
        };
        if (type)
            params.type = type;
        return this.get(`${this.apiBase}/space`, params, 'list spaces');
    }
    async getSpace(spaceKey, expand) {
        const expandStr = expand?.join(',') || 'description.plain';
        return this.get(`${this.apiBase}/space/${encodeURIComponent(spaceKey)}`, { expand: expandStr }, `get space ${spaceKey}`);
    }
    // ============ WRITE OPERATIONS ============
    async createPage(spaceKey, title, body, parentId) {
        const request = {
            type: 'page',
            title,
            space: { key: spaceKey },
            body: {
                storage: {
                    value: body,
                    representation: 'storage',
                },
            },
        };
        if (parentId) {
            request.ancestors = [{ id: parentId }];
        }
        return this.post(`${this.apiBase}/content`, request, 'create page');
    }
    async updatePage(pageId, title, body, currentVersion) {
        const request = {
            type: 'page',
            title,
            version: { number: currentVersion + 1 },
            body: {
                storage: {
                    value: body,
                    representation: 'storage',
                },
            },
        };
        return this.put(`${this.apiBase}/content/${pageId}`, request, `update page ${pageId}`);
    }
    async deletePage(pageId) {
        return this.delete(`${this.apiBase}/content/${pageId}`, undefined, `delete page ${pageId}`);
    }
}
//# sourceMappingURL=confluence-client.js.map