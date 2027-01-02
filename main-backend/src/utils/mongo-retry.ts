const MAX_RETRIES = 6;

function isRetryableMongoError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: number; errorLabels?: string[] };
  if (candidate.name === 'VersionError') return true;
  if (candidate.code === 112 || candidate.code === 251) return true;
  if (Array.isArray(candidate.errorLabels) && candidate.errorLabels.includes('TransientTransactionError')) return true;
  return false;
}

export async function retryOnWriteConflict<T>(work: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await work();
    } catch (error) {
      attempt += 1;
      if (attempt >= MAX_RETRIES || !isRetryableMongoError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 15 * attempt));
    }
  }
}
