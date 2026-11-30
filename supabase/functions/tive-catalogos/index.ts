import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createJsonResponse, createOptionsResponse } from '../_shared/cors.ts';
import { cargarCatalogosTive } from '../_shared/tive-catalogos.ts';

const rolesCaptura = new Set([
    'ADMINISTRADOR', 'GERENCIA', 'DIRECCION', 'SUBDIRECCION', 'COORDINADOR', 'SUBGERENCIA', 'ADMINISTRATIVO',
]);
type Catalogos = Awaited<ReturnType<typeof cargarCatalogosTive>>;
let cache: { data: Catalogos; vence: number } | undefined;
let consulta: Promise<Catalogos> | undefined;

Deno.serve(async req => {
    if (req.method === 'OPTIONS') return createOptionsResponse(req);
    const responder = (body: unknown, status = 200) => createJsonResponse(req, body, {
        status, headers: { 'Cache-Control': 'no-store' },
    });
    if (req.method !== 'GET') return responder({ error: 'Método no permitido.' }, 405);

    const jwt = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!jwt) return responder({ error: 'Inicia sesión para consultar Tive.' }, 401);

    try {
        const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
        const { data: { user }, error } = await supabase.auth.getUser(jwt);
        if (error || !user) return responder({ error: 'Inicia sesión para consultar Tive.' }, 401);
        const rol = user.app_metadata.role;
        if (typeof rol !== 'string' || !rolesCaptura.has(rol.trim().toUpperCase())) {
            return responder({ error: 'Tu cuenta no tiene permiso para consultar Tive.' }, 403);
        }

        if (cache && cache.vence > Date.now()) return responder(cache.data);
        consulta ??= cargarCatalogosTive().then(data => {
            cache = { data, vence: Date.now() + (data.ubicaciones && data.plantillas ? 60_000 : 10_000) };
            return data;
        }).finally(() => { consulta = undefined; });
        return responder(await consulta);
    } catch (error) {
        console.error('tive-catalogos', error instanceof Error && /^[a-z_0-9]+$/i.test(error.message) ? error.message : 'consulta_fallida');
        return responder({ error: 'No se pudo consultar el catálogo de Tive.' }, 502);
    }
});
