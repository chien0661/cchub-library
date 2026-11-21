import { MemoryDatabase, Observation } from './database.js';
export interface SearchResult {
    id: number;
    title: string;
    timestamp: string;
    type: string;
    project: string | null;
}
export interface TimelineResult {
    observations: SearchResult[];
    anchor_index: number;
}
export declare class SearchService {
    private db;
    constructor(db: MemoryDatabase);
    /**
     * Layer 1: Search - Get compact index of matching observations
     * Returns ~50-100 tokens per result
     */
    search(params: {
        query: string;
        limit?: number;
        project?: string;
        type?: string;
        order?: 'relevance' | 'chronological';
    }): SearchResult[];
    /**
     * Layer 2: Timeline - Get chronological context around specific observation
     * Returns ~200-300 tokens per observation
     */
    timeline(params: {
        anchor_id?: number;
        query?: string;
        before?: number;
        after?: number;
    }): TimelineResult;
    /**
     * Layer 3: Get Full Details - Fetch complete observation data
     * Returns ~500-1,000 tokens per observation
     */
    getObservations(params: {
        ids: number[];
    }): Observation[];
}
//# sourceMappingURL=search.d.ts.map