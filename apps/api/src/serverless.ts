/**
 * Whether this process is a serverless function (Vercel) instead of a server that keeps running.
 * A function may be paused between requests and run as several copies at once, so nothing may
 * depend on timers or on memory shared between requests, and it can't hold a WebSocket open.
 */
export const isServerless = (env: NodeJS.ProcessEnv = process.env): boolean => env.VERCEL === '1';

const MB = 1024 * 1024;

/** The largest file accepted, in MB. Vercel refuses requests over 4.5 MB, counting the form around the file. */
export const uploadLimitMb = (env: NodeJS.ProcessEnv = process.env): number => (isServerless(env) ? 4 : 10);
export const uploadLimitBytes = (env: NodeJS.ProcessEnv = process.env): number => uploadLimitMb(env) * MB;
