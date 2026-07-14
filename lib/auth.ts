/** Read Reddit session cookies available to the page. */
export function getCookie(name: string): string | null {
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!match) return null;
  return decodeURIComponent(match.slice(name.length + 1));
}

/**
 * Reddit often stores a JWT in `token_v2` for oauth.reddit.com calls.
 * Also used by the modern web client.
 */
export function getOAuthToken(): string | null {
  return getCookie("token_v2") ?? getCookie("access_token");
}

export function hasRedditSession(): boolean {
  return Boolean(
    getCookie("reddit_session") ||
      getCookie("token_v2") ||
      getCookie("session_tracker"),
  );
}
