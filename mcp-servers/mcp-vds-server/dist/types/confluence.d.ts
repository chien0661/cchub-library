export interface ConfluenceUser {
    type: string;
    username?: string;
    userKey?: string;
    displayName: string;
}
export interface ConfluenceContent {
    value: string;
    representation: 'storage' | 'view' | 'wiki';
}
export interface ConfluenceVersion {
    number: number;
    when: string;
    by: ConfluenceUser;
    message?: string;
}
export interface ConfluenceLinks {
    self: string;
    webui?: string;
    tinyui?: string;
    base?: string;
    context?: string;
}
export interface ConfluencePageReference {
    id: string;
    type: string;
    status: string;
    title: string;
}
export interface ConfluenceSpace {
    id: number;
    key: string;
    name: string;
    type: 'global' | 'personal';
    description?: {
        plain?: ConfluenceContent;
        view?: ConfluenceContent;
    };
    _links: ConfluenceLinks;
}
export interface ConfluencePage {
    id: string;
    type: 'page' | 'blogpost';
    status: string;
    title: string;
    space?: ConfluenceSpace;
    version?: ConfluenceVersion;
    body?: {
        storage?: ConfluenceContent;
        view?: ConfluenceContent;
    };
    ancestors?: ConfluencePageReference[];
    _links: ConfluenceLinks;
}
export interface ConfluenceSearchResponse {
    results: ConfluencePage[];
    start: number;
    limit: number;
    size: number;
    _links: ConfluenceLinks & {
        next?: string;
        prev?: string;
    };
}
export interface ConfluenceSpaceListResponse {
    results: ConfluenceSpace[];
    start: number;
    limit: number;
    size: number;
    _links: ConfluenceLinks;
}
export interface CreatePageRequest {
    type: 'page';
    title: string;
    space: {
        key: string;
    };
    ancestors?: Array<{
        id: string;
    }>;
    body: {
        storage: {
            value: string;
            representation: 'storage';
        };
    };
}
export interface UpdatePageRequest {
    type: 'page';
    title: string;
    version: {
        number: number;
    };
    body: {
        storage: {
            value: string;
            representation: 'storage';
        };
    };
}
//# sourceMappingURL=confluence.d.ts.map