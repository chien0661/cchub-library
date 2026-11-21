export interface Session {
    id: number;
    claude_session_id: string;
    project_name: string;
    first_prompt: string | null;
    prompt_count: number;
    status: 'initialized' | 'active' | 'completed';
    created_at: string;
    completed_at: string | null;
}
export interface UserPrompt {
    id: number;
    session_id: number;
    prompt_number: number;
    prompt_text: string;
    created_at: string;
}
export interface Observation {
    id: number;
    session_id: number;
    tool_name: string;
    tool_input: string | null;
    tool_response: string | null;
    compressed_observation: string | null;
    created_at: string;
    project_name: string | null;
}
export interface SessionSummary {
    id: number;
    session_id: number;
    request: string | null;
    investigated: string | null;
    learned: string | null;
    completed: string | null;
    next_steps: string | null;
    created_at: string;
}
export declare class MemoryDatabase {
    private db;
    private dbPath;
    private initialized;
    private initPromise;
    constructor(dbPath?: string);
    private initialize;
    /**
     * Wait for database to be initialized
     */
    ready(): Promise<void>;
    private initSchema;
    private migrateObservationsProjectName;
    private setupFTS;
    /**
     * Save database to disk
     */
    private save;
    createSession(claudeSessionId: string, projectName: string, firstPrompt?: string): Session;
    getSessionByClaudeId(claudeSessionId: string): Session | undefined;
    getSessionById(sessionId: number): Session | undefined;
    updateSessionStatus(sessionId: number, status: 'active' | 'completed'): void;
    incrementPromptCount(sessionId: number): void;
    getRecentSessions(projectName: string, limit?: number): Session[];
    saveUserPrompt(sessionId: number, promptNumber: number, promptText: string): UserPrompt;
    saveObservation(sessionId: number, toolName: string, toolInput?: string, toolResponse?: string, projectName?: string): Observation;
    updateObservationCompression(observationId: number, compressedObservation: string): void;
    getObservationById(observationId: number): Observation | undefined;
    getObservationsBySession(sessionId: number): Observation[];
    getPendingObservations(limit?: number): Observation[];
    saveSummary(sessionId: number, request?: string, investigated?: string[], learned?: string[], completed?: string[], nextSteps?: string[]): void;
    getSummary(sessionId: number): SessionSummary | undefined;
    searchObservations(query: string, projectName?: string, toolName?: string, limit?: number): Observation[];
    clearObservations(projectName: string): number;
    close(): void;
    private rowToSession;
    private rowsToSessions;
    private rowToUserPrompt;
    private rowToObservation;
    private rowsToObservations;
    private rowToSummary;
}
//# sourceMappingURL=database.d.ts.map