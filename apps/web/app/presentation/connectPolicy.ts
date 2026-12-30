import { PROVIDER_API_ORIGINS } from "./bot/providers/apiOrigins";

const POLICY = `connect-src 'self' ${Object.values(PROVIDER_API_ORIGINS).join(" ")}`;

/**
 * Holds the pages of fog to talking with fog and the model providers, so an
 * API key kept in the browser has nowhere else to be sent. Every document
 * carries it, not only the bot's: a page keeps the policy it was loaded with
 * through every navigation the client makes afterwards.
 */
export function withConnectPolicy(response: Response): Response {
  if (!response.headers.get("content-type")?.startsWith("text/html")) {
    return response;
  }
  const held = new Response(response.body, response);
  held.headers.append("content-security-policy", POLICY);
  return held;
}
