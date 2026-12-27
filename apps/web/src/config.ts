const rawUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const API_BASE_URL = rawUrl ? (rawUrl.endsWith('/api') ? rawUrl : `${rawUrl}/api`) : '/api';

/** Built for a serverless host (Vercel): no live data link, and smaller uploads */
const serverless = import.meta.env.VITE_SERVERLESS === '1';
export const LIVE_DATA_AVAILABLE = !serverless;
/** The largest file the server takes, in MB (the API's uploadLimitMb) */
export const MAX_UPLOAD_MB = serverless ? 4 : 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
