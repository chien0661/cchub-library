import { MemoryDatabase } from './database.js';
export declare class SDKAgent {
    private client;
    private db;
    private processing;
    constructor(db: MemoryDatabase, apiKey?: string);
    /**
     * Start the compression queue processor
     */
    start(): Promise<void>;
    /**
     * Stop the compression queue processor
     */
    stop(): void;
    /**
     * Process pending observations
     */
    private processQueue;
    /**
     * Generate compression prompt for an observation
     */
    private generateCompressionPrompt;
    /**
     * Extract compressed observation from XML response
     */
    private extractCompressedObservation;
    private sleep;
}
//# sourceMappingURL=sdk-agent.d.ts.map