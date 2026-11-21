import { z } from 'zod';
import { AtlassianApiError, formatErrorResponse, } from '../../utils/error-handler.js';
export function registerConfluencePageTools(server, client) {
    // ============ READ OPERATIONS (use admin token) ============
    // Get Page by ID
    server.tool('confluence_get_page', 'Get a Confluence page by its ID. Returns page content, version, and metadata.', {
        pageId: z.string().describe('The page ID'),
        expand: z
            .array(z.string())
            .optional()
            .describe('Additional data to expand (e.g., body.view, history, children)'),
    }, async ({ pageId, expand }) => {
        try {
            const page = await client.getPage(pageId, expand);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            id: page.id,
                            title: page.title,
                            type: page.type,
                            status: page.status,
                            space: page.space
                                ? {
                                    key: page.space.key,
                                    name: page.space.name,
                                }
                                : undefined,
                            version: page.version
                                ? {
                                    number: page.version.number,
                                    when: page.version.when,
                                    by: page.version.by.displayName,
                                }
                                : undefined,
                            body: page.body?.storage?.value,
                            webUrl: page._links.webui,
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
    // Get Page by Title
    server.tool('confluence_get_page_by_title', 'Get a Confluence page by its title within a space.', {
        spaceKey: z.string().describe('The space key (e.g., DOCS, TEAM)'),
        title: z.string().describe('The exact page title'),
    }, async ({ spaceKey, title }) => {
        try {
            const page = await client.getPageByTitle(spaceKey, title);
            if (!page) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify({
                                found: false,
                                message: `No page found with title "${title}" in space ${spaceKey}`,
                            }, null, 2),
                        },
                    ],
                };
            }
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            found: true,
                            id: page.id,
                            title: page.title,
                            type: page.type,
                            status: page.status,
                            space: page.space
                                ? {
                                    key: page.space.key,
                                    name: page.space.name,
                                }
                                : undefined,
                            version: page.version
                                ? {
                                    number: page.version.number,
                                    when: page.version.when,
                                    by: page.version.by.displayName,
                                }
                                : undefined,
                            body: page.body?.storage?.value,
                            webUrl: page._links.webui,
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
    // Create Page
    server.tool('confluence_create_page', 'Create a new Confluence page in a space.', {
        spaceKey: z.string().describe('The space key where the page will be created'),
        title: z.string().describe('The page title'),
        body: z
            .string()
            .describe('Page content in Confluence storage format (XHTML). Use <p> tags for paragraphs, <h1>-<h6> for headings.'),
        parentId: z
            .string()
            .optional()
            .describe('Parent page ID to create this page under (optional)'),
    }, async ({ spaceKey, title, body, parentId }) => {
        try {
            const page = await client.createPage(spaceKey, title, body, parentId);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            page: {
                                id: page.id,
                                title: page.title,
                                space: page.space?.key,
                                version: page.version?.number,
                                webUrl: page._links.webui,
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
    // Update Page
    server.tool('confluence_update_page', 'Update an existing Confluence page.', {
        pageId: z.string().describe('The page ID to update'),
        title: z.string().describe('The new page title'),
        body: z.string().describe('New page content in Confluence storage format (XHTML)'),
        version: z
            .number()
            .describe('The current version number of the page (required for conflict detection)'),
    }, async ({ pageId, title, body, version }) => {
        try {
            const page = await client.updatePage(pageId, title, body, version);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            page: {
                                id: page.id,
                                title: page.title,
                                version: page.version?.number,
                                webUrl: page._links.webui,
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
    // Delete Page
    server.tool('confluence_delete_page', 'Delete a Confluence page.', {
        pageId: z.string().describe('The page ID to delete'),
    }, async ({ pageId }) => {
        try {
            await client.deletePage(pageId);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            message: `Page ${pageId} deleted successfully`,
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
//# sourceMappingURL=pages.js.map