import { createHash, randomBytes } from 'crypto';

export function generateCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export async function exchangeJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, init);

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OAuth request failed (${response.status}): ${body}`);
  }

  return response.json() as Promise<T>;
}

export function formatCount(value?: number | null): number | null {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return null;
  }

  return value;
}
