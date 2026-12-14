const PHONE_LIKE_REGEX = /(?:\+91[\s-]?)?[6-9]\d{9}\b/g;

function maskPhoneStrings(val: string): string {
  return val.replace(PHONE_LIKE_REGEX, '[PHONE_REDACTED]');
}

/**
 * Strips potentially identifying PII (emails, IP addresses, HTTP headers/cookies,
 * member names/phones, and extra payloads) from Sentry events before transmission.
 */
export function scrubSentryEvent<T extends Record<string, any>>(event: T): T {
  if (!event || typeof event !== 'object') return event;

  const cleaned: Record<string, any> = { ...event };

  if (typeof cleaned.message === 'string') {
    cleaned.message = maskPhoneStrings(cleaned.message);
  }

  if (cleaned.user && typeof cleaned.user === 'object') {
    const safeUser: Record<string, any> = { ...cleaned.user };
    delete safeUser.email;
    delete safeUser.ip_address;
    delete safeUser.username;
    delete safeUser.name;
    cleaned.user = safeUser;
  }

  if (cleaned.request && typeof cleaned.request === 'object') {
    const safeReq: Record<string, any> = { ...cleaned.request };
    delete safeReq.headers;
    delete safeReq.cookies;
    delete safeReq.data;
    cleaned.request = safeReq;
  }

  if (cleaned.extra && typeof cleaned.extra === 'object') {
    const safeExtra: Record<string, any> = {};
    for (const [k, v] of Object.entries(cleaned.extra)) {
      if (/(member|payment|phone|name|backup|raw)/i.test(k)) {
        safeExtra[k] = '[REDACTED]';
      } else if (typeof v === 'string') {
        safeExtra[k] = maskPhoneStrings(v);
      } else {
        safeExtra[k] = v;
      }
    }
    cleaned.extra = safeExtra;
  }

  return cleaned as T;
}
