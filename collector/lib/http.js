// Skonsam HTTP-klient: ärlig User-Agent, paus mellan anrop, och tydlig
// signal när en källa blockerar oss (så att modulen kan stängas av).

const CONTACT = process.env.CONTACT_EMAIL ? ` (kontakt: ${process.env.CONTACT_EMAIL})` : '';
export const USER_AGENT = `Lagenhetsbevakning/1.0 (privat, icke-kommersiell bevakning for nagra vanner${CONTACT})`;

const DELAY_MS = Number(process.env.REQUEST_DELAY_MS ?? 3000);
let last = 0;

export class BlockedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BlockedError';
  }
}

async function pace() {
  const wait = last + DELAY_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

const BLOCK_MARKERS = [/security checkpoint/i, /captcha/i, /verifying (you are|your browser)/i, /access denied/i, /cf-challenge/i];

// withHeaders: returnera { text, headers } (t.ex. när en sida sätter en cookie som behövs i nästa anrop).
export async function request(url, { method = 'GET', headers = {}, body, json = false, withHeaders = false } = {}) {
  await pace();
  const res = await fetch(url, {
    method,
    body,
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'sv-SE,sv;q=0.9', ...headers },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  if (res.status === 403 || res.status === 429 || res.status === 451) {
    throw new BlockedError(`HTTP ${res.status} från ${new URL(url).host}`);
  }
  if (res.status >= 400) throw new Error(`HTTP ${res.status} från ${url}`);
  if (BLOCK_MARKERS.some((re) => re.test(text.slice(0, 5000))) && !json) {
    throw new BlockedError(`Spärrsida (bot-kontroll) från ${new URL(url).host}`);
  }
  if (withHeaders) return { text, headers: res.headers };
  if (!json) return text;
  try {
    return JSON.parse(text);
  } catch {
    if (BLOCK_MARKERS.some((re) => re.test(text.slice(0, 5000)))) throw new BlockedError(`Spärrsida från ${new URL(url).host}`);
    throw new Error(`Ogiltig JSON från ${url}`);
  }
}
