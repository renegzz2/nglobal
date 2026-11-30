export async function tieneSecreto(recibido: string | null, esperado: string | undefined) {
    if (!recibido || !esperado) return false;
    const bytes = new TextEncoder();
    const clave = await crypto.subtle.importKey('raw', bytes.encode(esperado), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    const firma = await crypto.subtle.sign('HMAC', clave, bytes.encode(recibido));
    return crypto.subtle.verify('HMAC', clave, firma, bytes.encode(esperado));
}
