export declare class WorkerService {
    private app;
    private db;
    private agent;
    private search;
    private port;
    constructor(port?: number, dbPath?: string);
    private setupMiddleware;
    private setupRoutes;
    /**
     * Generate context markdown from recent sessions
     */
    private generateContextMarkdown;
    /**
     * Start the worker service
     */
    start(): Promise<void>;
    /**
     * Stop the worker service
     */
    stop(): Promise<void>;
}
//# sourceMappingURL=worker.d.ts.map