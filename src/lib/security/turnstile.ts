/**
 * Optional Cloudflare Turnstile verification helper.
 * When `TURNSTILE_SECRET_KEY` is configured, tokens are verified server-side.
 * When unset (e.g. local development), verification cleanly passes as skipped.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string
): Promise<{ ok: boolean; skipped?: boolean; reason?: string }> {
  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return { ok: true, skipped: true };
  }

  const trimmedToken = (token || '').trim();
  if (!trimmedToken) {
    return { ok: false, reason: 'Verification challenge token is required.' };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: trimmedToken,
    });
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      return { ok: false, reason: 'Unable to verify anti-bot challenge right now.' };
    }

    const payload = (await response.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (!payload.success) {
      return {
        ok: false,
        reason: 'Anti-bot verification failed. Please retry the challenge.',
      };
    }

    return { ok: true };
  } catch (err) {
    console.error(
      '[turnstile] Verification request failed:',
      err instanceof Error ? err.message : 'unknown'
    );
    return { ok: false, reason: 'Anti-bot verification service is temporarily unavailable.' };
  }
}
