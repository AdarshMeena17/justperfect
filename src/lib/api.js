export async function request(action, body, options = {}) {
  const response = await fetch('/api/studio?action=' + action, {
    credentials: 'same-origin', cache: 'no-store', ...options,
    ...(body !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-JP-Request': 'studio' },
      body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'Could not connect to the studio. Please retry.');
    error.status = response.status;
    throw error;
  }
  return result;
}
