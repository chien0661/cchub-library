export var ErrorCode;
(function (ErrorCode) {
    // Authentication Errors
    ErrorCode["UNAUTHORIZED"] = "UNAUTHORIZED";
    ErrorCode["FORBIDDEN"] = "FORBIDDEN";
    // Resource Errors
    ErrorCode["NOT_FOUND"] = "NOT_FOUND";
    ErrorCode["CONFLICT"] = "CONFLICT";
    // Validation Errors
    ErrorCode["VALIDATION_ERROR"] = "VALIDATION_ERROR";
    ErrorCode["INVALID_INPUT"] = "INVALID_INPUT";
    // Server Errors
    ErrorCode["SERVER_ERROR"] = "SERVER_ERROR";
    ErrorCode["SERVICE_UNAVAILABLE"] = "SERVICE_UNAVAILABLE";
    ErrorCode["TIMEOUT"] = "TIMEOUT";
    // Network Errors
    ErrorCode["NETWORK_ERROR"] = "NETWORK_ERROR";
    ErrorCode["CONNECTION_REFUSED"] = "CONNECTION_REFUSED";
})(ErrorCode || (ErrorCode = {}));
export class AtlassianApiError extends Error {
    code;
    statusCode;
    details;
    constructor(message, code, statusCode, details) {
        super(message);
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
        this.name = 'AtlassianApiError';
    }
}
export function handleApiError(error, context) {
    if (error instanceof AtlassianApiError) {
        throw error;
    }
    if (error instanceof TypeError && error.message.includes('fetch')) {
        throw new AtlassianApiError(`Network error during ${context}: Unable to connect to server`, ErrorCode.NETWORK_ERROR);
    }
    if (error instanceof Error) {
        if (error.name === 'AbortError') {
            throw new AtlassianApiError(`Request timed out during ${context}`, ErrorCode.TIMEOUT);
        }
        throw new AtlassianApiError(`Error during ${context}: ${error.message}`, ErrorCode.SERVER_ERROR, undefined, { originalError: error.name });
    }
    throw new AtlassianApiError(`Unknown error during ${context}`, ErrorCode.SERVER_ERROR);
}
function extractErrorMessage(body) {
    if (typeof body === 'string')
        return body;
    if (typeof body === 'object' && body !== null) {
        const obj = body;
        // Jira error format
        if (obj.errorMessages && Array.isArray(obj.errorMessages)) {
            return obj.errorMessages.join(', ');
        }
        // Confluence error format
        if (obj.message) {
            return obj.message;
        }
        return JSON.stringify(body);
    }
    return 'Unknown error';
}
export async function handleResponse(response, context) {
    if (response.ok) {
        // Handle 204 No Content
        if (response.status === 204) {
            return undefined;
        }
        const text = await response.text();
        if (!text) {
            return undefined;
        }
        return JSON.parse(text);
    }
    let errorBody;
    try {
        errorBody = await response.json();
    }
    catch {
        errorBody = await response.text().catch(() => 'Unable to read error body');
    }
    const errorMessage = extractErrorMessage(errorBody);
    switch (response.status) {
        case 400:
            throw new AtlassianApiError(`Bad request for ${context}: ${errorMessage}`, ErrorCode.VALIDATION_ERROR, 400, errorBody);
        case 401:
            throw new AtlassianApiError(`Authentication failed for ${context}: ${errorMessage}`, ErrorCode.UNAUTHORIZED, 401, errorBody);
        case 403:
            throw new AtlassianApiError(`Permission denied for ${context}: ${errorMessage}`, ErrorCode.FORBIDDEN, 403, errorBody);
        case 404:
            throw new AtlassianApiError(`Resource not found for ${context}: ${errorMessage}`, ErrorCode.NOT_FOUND, 404, errorBody);
        case 409:
            throw new AtlassianApiError(`Conflict during ${context}: ${errorMessage}`, ErrorCode.CONFLICT, 409, errorBody);
        case 422:
            throw new AtlassianApiError(`Validation error for ${context}: ${errorMessage}`, ErrorCode.VALIDATION_ERROR, 422, errorBody);
        case 503:
            throw new AtlassianApiError(`Service unavailable for ${context}`, ErrorCode.SERVICE_UNAVAILABLE, 503, errorBody);
        default:
            throw new AtlassianApiError(`API error during ${context}: ${errorMessage}`, ErrorCode.SERVER_ERROR, response.status, errorBody);
    }
}
export function formatErrorResponse(error) {
    return {
        content: [
            {
                type: 'text',
                text: JSON.stringify({
                    error: true,
                    code: error.code,
                    message: error.message,
                    statusCode: error.statusCode,
                    details: error.details,
                }, null, 2),
            },
        ],
        isError: true,
    };
}
//# sourceMappingURL=error-handler.js.map