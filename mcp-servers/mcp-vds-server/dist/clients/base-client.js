import { handleResponse, handleApiError } from '../utils/error-handler.js';
export class BaseAtlassianClient {
    baseUrl;
    pat;
    timeout;
    constructor(config) {
        this.baseUrl = config.baseUrl.replace(/\/$/, '');
        this.pat = config.pat;
        this.timeout = config.timeout || 30000;
    }
    getHeaders() {
        return {
            Authorization: `Bearer ${this.pat}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
        };
    }
    async request(method, path, options) {
        const url = new URL(path, this.baseUrl);
        if (options?.params) {
            Object.entries(options.params).forEach(([key, value]) => {
                if (value !== undefined) {
                    url.searchParams.set(key, String(value));
                }
            });
        }
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);
        try {
            const response = await fetch(url.toString(), {
                method,
                headers: this.getHeaders(),
                body: options?.body ? JSON.stringify(options.body) : undefined,
                signal: controller.signal,
            });
            return await handleResponse(response, options?.context || path);
        }
        catch (error) {
            return handleApiError(error, options?.context || path);
        }
        finally {
            clearTimeout(timeoutId);
        }
    }
    // Read operations - use admin token
    get(path, params, context) {
        return this.request('GET', path, { params, context });
    }
    // Write operations
    post(path, body, context) {
        return this.request('POST', path, { body, context });
    }
    put(path, body, context) {
        return this.request('PUT', path, { body, context });
    }
    delete(path, params, context) {
        return this.request('DELETE', path, { params, context });
    }
}
//# sourceMappingURL=base-client.js.map