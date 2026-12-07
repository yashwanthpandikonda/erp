export async function saveReferral<T extends { app_no?: unknown; id?: unknown }>(
  persist: () => Promise<T>,
): Promise<T & { app_no: string }> {
  const created = await persist();
  if (!created || typeof created.app_no !== 'string' || !created.app_no.trim() ||
      !['number', 'string'].includes(typeof created.id) || !String(created.id).trim()) {
    throw new Error('The server did not confirm the referral ID. Check your referrals before retrying.');
  }
  return created as T & { app_no: string };
}
