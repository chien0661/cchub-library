import { z } from 'zod';
declare const ConfigSchema: z.ZodObject<{
    jira: z.ZodObject<{
        baseUrl: z.ZodString;
        pat: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        baseUrl: string;
        pat: string;
    }, {
        baseUrl: string;
        pat: string;
    }>;
    confluence: z.ZodObject<{
        baseUrl: z.ZodString;
        pat: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        baseUrl: string;
        pat: string;
    }, {
        baseUrl: string;
        pat: string;
    }>;
    requestTimeout: z.ZodDefault<z.ZodNumber>;
    logLevel: z.ZodDefault<z.ZodEnum<["debug", "info", "warn", "error"]>>;
    transport: z.ZodDefault<z.ZodEnum<["stdio", "http"]>>;
    httpPort: z.ZodDefault<z.ZodNumber>;
    httpHost: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    jira: {
        baseUrl: string;
        pat: string;
    };
    confluence: {
        baseUrl: string;
        pat: string;
    };
    requestTimeout: number;
    logLevel: "debug" | "info" | "warn" | "error";
    transport: "stdio" | "http";
    httpPort: number;
    httpHost: string;
}, {
    jira: {
        baseUrl: string;
        pat: string;
    };
    confluence: {
        baseUrl: string;
        pat: string;
    };
    requestTimeout?: number | undefined;
    logLevel?: "debug" | "info" | "warn" | "error" | undefined;
    transport?: "stdio" | "http" | undefined;
    httpPort?: number | undefined;
    httpHost?: string | undefined;
}>;
declare const HttpConfigSchema: z.ZodObject<{
    transport: z.ZodDefault<z.ZodEnum<["stdio", "http"]>>;
    httpPort: z.ZodDefault<z.ZodNumber>;
    httpHost: z.ZodDefault<z.ZodString>;
    logLevel: z.ZodDefault<z.ZodEnum<["debug", "info", "warn", "error"]>>;
}, "strip", z.ZodTypeAny, {
    logLevel: "debug" | "info" | "warn" | "error";
    transport: "stdio" | "http";
    httpPort: number;
    httpHost: string;
}, {
    logLevel?: "debug" | "info" | "warn" | "error" | undefined;
    transport?: "stdio" | "http" | undefined;
    httpPort?: number | undefined;
    httpHost?: string | undefined;
}>;
export type Config = z.infer<typeof ConfigSchema>;
export type HttpConfig = z.infer<typeof HttpConfigSchema>;
export declare function loadConfig(): Config;
export declare function loadHttpConfig(): HttpConfig;
export {};
//# sourceMappingURL=index.d.ts.map