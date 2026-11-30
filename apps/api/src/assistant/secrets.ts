/**
 * Secret values in what the app hands back (an http-push connection's token, an edge agent's
 * token, an invite link's token), taken out before the assistant reads it: the assistant never
 * needs them, and anything it reads could end up in its answer or in a chat saved for later.
 */
const SECRET_KEY = /(token|secret|password|api_?key)$/i;

export const SECRET_PLACEHOLDER = '(secret, not shown to the assistant)';

/** The value with every secret-named string replaced */
export function withoutSecrets(value: unknown, depth = 0): unknown {
  if (!value || typeof value !== 'object' || depth > 8) return value;
  if (Array.isArray(value)) return value.map((v) => withoutSecrets(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) && typeof v === 'string' && v ? SECRET_PLACEHOLDER : withoutSecrets(v, depth + 1)])
  );
}
