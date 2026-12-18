type BrowserCryptoLike = {
  randomUUID?: () => string;
};

type ClientRecordIdFallbackOptions = {
  random?: () => number;
  now?: () => number;
};

export function createClientRecordId(
  cryptoSource: BrowserCryptoLike | undefined = globalThis.crypto,
  fallbackOptions: ClientRecordIdFallbackOptions = {}
) {
  try {
    const randomUUID = cryptoSource?.randomUUID;
    if (typeof randomUUID === 'function') {
      return randomUUID.call(cryptoSource);
    }
  } catch {
    // Older or restricted browsers may expose crypto but throw when calling randomUUID.
  }

  const now = fallbackOptions.now ?? Date.now;
  const random = fallbackOptions.random ?? Math.random;
  return `client-${now()}-${random().toString(36).slice(2, 10)}`;
}
