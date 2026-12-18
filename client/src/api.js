// Единая обёртка над fetch. Сессия — httpOnly-cookie с JWT, поэтому токен в JS не хранится.
let onUnauthorized = () => {};
export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };

export async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  // Сессия кончилась (или её отозвали): вернуть на экран входа. Для /auth/* 401 — обычный ответ формы.
  if (r.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
  if (!r.ok) {
    const err = new Error(data.error || 'Ошибка ' + r.status);
    err.code = data.code;
    throw err;
  }
  return data;
}
