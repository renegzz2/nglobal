export const apiTive = 'https://api.tive.com/public/v3';

export async function obtenerHeadersTive() {
    const cuenta = Deno.env.get('TIVE_ACCOUNT_ID');
    const id = Deno.env.get('TIVE_CLIENT_ID');
    const secreto = Deno.env.get('TIVE_CLIENT_SECRET');
    if (!cuenta || !/^\d+$/.test(cuenta)) throw new Error('cuenta_tive_faltante');
    if (!id || !secreto) throw new Error('credenciales_tive_faltantes');

    const body = new FormData();
    body.set('client_id', id);
    body.set('client_secret', secreto);
    body.set('grant_type', 'client_credentials');
    const resp = await fetch(`${apiTive}/authenticate`, { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    if (!resp.ok) throw new Error(`tive_auth_${resp.status}`);
    const { access_token } = await resp.json();
    if (typeof access_token !== 'string' || !access_token) throw new Error('tive_token_invalido');
    return { authorization: `Bearer ${access_token}`, 'x-tive-account-id': cuenta, 'content-type': 'application/json' };
}
