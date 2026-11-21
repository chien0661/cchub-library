export declare enum ErrorCode {
    UNAUTHORIZED = "UNAUTHORIZED",
    FORBIDDEN = "FORBIDDEN",
    NOT_FOUND = "NOT_FOUND",
    CONFLICT = "CONFLICT",
    VALIDATION_ERROR = "VALIDATION_ERROR",
    INVALID_INPUT = "INVALID_INPUT",
    SERVER_ERROR = "SERVER_ERROR",
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE",
    TIMEOUT = "TIMEOUT",
    NETWORK_ERROR = "NETWORK_ERROR",
    CONNECTION_REFUSED = "CONNECTION_REFUSED"
}
export declare class AtlassianApiError extends Error {
    readonly code: ErrorCode;
    readonly statusCode?: number | undefined;
    readonly details?: unknown | undefined;
    constructor(message: string, code: ErrorCode, statusCode?: number | undefined, details?: unknown | undefined);
}
export declare function handleApiError(error: unknown, context: string): never;
export declare function handleResponse<T>(response: Response, context: string): Promise<T>;
export declare function formatErrorResponse(error: AtlassianApiError): {
    content: Array<{
        type: 'text';
        text: string;
    }>;
    isError: true;
};
//# sourceMappingURL=error-handler.d.ts.map