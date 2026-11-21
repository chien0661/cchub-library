const LOG_LEVELS = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
};
const currentLevel = process.env.LOG_LEVEL || 'info';
export function log(level, message, data) {
    if (LOG_LEVELS[level] >= LOG_LEVELS[currentLevel]) {
        const timestamp = new Date().toISOString();
        const logMessage = data
            ? `[${timestamp}] [${level.toUpperCase()}] ${message} ${JSON.stringify(data)}`
            : `[${timestamp}] [${level.toUpperCase()}] ${message}`;
        // CRITICAL: Use stderr for stdio transport to avoid corrupting JSON-RPC messages
        console.error(logMessage);
    }
}
//# sourceMappingURL=logger.js.map