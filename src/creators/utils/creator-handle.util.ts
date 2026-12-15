export function defaultCreatorHandle(firstName: string): string {
  const token = firstName.trim().split(/\s+/)[0] ?? '';
  const normalized = token.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return normalized || 'creator';
}

export function resolveCreatorHandle(
  firstName: string,
  handle?: string | null,
): string {
  const value = handle?.trim().replace(/^@/, '');
  return value || defaultCreatorHandle(firstName);
}

export function normalizeProfileImageUrl(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/(\/uploads\/profile-images\/[^/?#]+)/);
  return match ? match[1] : url;
}
