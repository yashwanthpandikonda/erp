export async function persistCancellation(
  send: () => Promise<{ success: boolean; request_id: number }>,
): Promise<string> {
  const response = await send();
  if (response?.success !== true || !Number.isSafeInteger(response.request_id) || response.request_id < 1) {
    throw new Error('The server did not confirm the cancellation request.');
  }
  return String(response.request_id);
}
