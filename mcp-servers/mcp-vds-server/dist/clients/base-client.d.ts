export interface ClientConfig {
    baseUrl: string;
    pat: string;
    timeout?: number;
}
export interface RequestOptions {
    body?: unknown;
    params?: Record<string, string | number | boolean | undefined>;
    context?: string;
}
export declare abstract class BaseAtlassianClient {
    protected readonly baseUrl: string;
    protected readonly pat: string;
    protected readonly timeout: number;
    constructor(config: ClientConfig);
    protected getHeaders(): Record<string, string>;
    protected request<T>(method: string, path: string, options?: RequestOptions): Promise<T>;
    protected get<T>(path: string, params?: Record<string, string | number | boolean | undefined>, context?: string): Promise<T>;
    protected post<T>(path: string, body?: unknown, context?: string): Promise<T>;
    protected put<T>(path: string, body?: unknown, context?: string): Promise<T>;
    protected delete<T>(path: string, params?: Record<string, string | number | boolean | undefined>, context?: string): Promise<T>;
}
//# sourceMappingURL=base-client.d.ts.map