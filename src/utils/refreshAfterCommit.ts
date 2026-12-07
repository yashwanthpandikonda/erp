export async function refreshAfterCommit(refresh: () => Promise<void>): Promise<boolean> {
  try {
    await refresh();
    return true;
  } catch {
    return false;
  }
}
