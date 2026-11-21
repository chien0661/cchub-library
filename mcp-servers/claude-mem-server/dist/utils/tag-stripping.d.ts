/**
 * Strip <private>...</private> tags from text
 *
 * Users can wrap sensitive data in <private> tags to prevent it from being stored.
 * This function removes those tags and their content, replacing with [REDACTED].
 */
export declare function stripPrivateTags(text: string | null | undefined): string | null;
/**
 * Strip <claude-mem-context>...</claude-mem-context> tags
 *
 * This prevents the plugin from re-ingesting its own injected context,
 * which would create an infinite loop.
 */
export declare function stripContextTags(text: string | null | undefined): string | null;
/**
 * Strip all memory-related tags
 */
export declare function stripAllMemoryTags(text: string | null | undefined): string | null;
//# sourceMappingURL=tag-stripping.d.ts.map