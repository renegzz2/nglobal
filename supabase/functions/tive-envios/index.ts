import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { tieneSecreto } from '../_shared/tive-endpoint.ts';
import { apiTive as api, obtenerHeadersTive } from '../_shared/tive-api.ts';
type Fila = {
    despacho_id: string;
    folio: string;
    modo: 'Road' | 'Air' | 'Ocean';
    origen_id: number;
    destino_id: number;
    referencia: string | null;
    termografo: string;
    salida: string;
    estado: string;
    intento_creacion: boolean;
    intento_en: string | null;
};

async function buscarEnvio(folio: string, headers: HeadersInit) {
    const parametros = new URLSearchParams({ ShipmentIds: folio });
    const resp = await fetch(`${api}/Shipments?${parametros}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!resp.ok) throw new Error(`tive_busqueda_${resp.status}`);
    const json = await resp.json();
    const lista = Array.isArray(json) ? json : json?.shipments ?? json?.data ?? json?.items;
    if (!Array.isArray(lista)) throw new Error('tive_respuesta_busqueda_invalida');
    const hallados = lista.filter(item => item?.shipmentId === folio);
    if (hallados.length > 1) throw new Error('tive_folio_duplicado');
    if (!hallados.length) return null;
    const id = hallados[0].publicShipmentId;
    if (typeof id !== 'string' || !id) throw new Error('tive_folio_sin_id');
    return id;
}

function crearPayload(fila: Fila) {
    const presets = (Deno.env.get(`TIVE_ALERT_PRESET_IDS_${fila.modo.toUpperCase()}`) ?? '').trim();
    const alertPresetIds = presets ? presets.split(',').map(id => Number(id.trim())) : [];
    if (alertPresetIds.some(id => !Number.isInteger(id) || id <= 0 || id > 2147483647)) {
        throw new Error('tive_perfiles_invalidos');
    }
    return {
        shipmentId: fila.folio,
        devices: [fila.termografo],
        startNow: Date.parse(fila.salida) <= Date.now(),
        shipmentLegs: [{
            mode: fila.modo,
            fromLocationId: fila.origen_id,
            toLocationId: fila.destino_id,
            shipFromDate: new Date(fila.salida).toISOString(),
            ...(fila.modo === 'Ocean' ? { containerId: fila.referencia } : {}),
            ...(fila.modo === 'Air' ? { airWaybill: fila.referencia } : {}),
            ...(alertPresetIds.length ? { alertPresetIds } : {}),
        }],
    };
}

Deno.serve(async (req) => {
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    if (!await tieneSecreto(req.headers.get('x-ng-tive-worker'), Deno.env.get('TIVE_WORKER_SECRET'))) {
        return new Response(null, { status: 401 });
    }
    try {
        const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
        const vencimiento = new Date(Date.now() - 10 * 60_000).toISOString();
        const { data, error } = await db.from('usa_tive_envios').select('*')
            .in('estado', ['pendiente', 'procesando', 'por_confirmar'])
            .or(`intento_en.is.null,intento_en.lt.${vencimiento}`).order('intento_en', { nullsFirst: true }).limit(4);
        if (error) throw new Error('no_se_pudo_leer_la_cola');
        if (!data.length) return Response.json({ procesados: 0 });
        const headers = await obtenerHeadersTive();
        let procesados = 0;
        for (const fila of data as Fila[]) {
            const intento = new Date().toISOString();
            let query = db.from('usa_tive_envios').update({ estado: 'procesando', intento_en: intento })
                .eq('despacho_id', fila.despacho_id).eq('estado', fila.estado);
            query = fila.intento_en ? query.eq('intento_en', fila.intento_en) : query.is('intento_en', null);
            const reclamo = await query.select('despacho_id').maybeSingle();
            if (reclamo.error) throw new Error('no_se_pudo_reclamar_envio');
            if (!reclamo.data) continue;
            const actualizar = async (cambios: Record<string, unknown>) => {
                const resultado = await db.from('usa_tive_envios').update(cambios)
                    .eq('despacho_id', fila.despacho_id).eq('intento_en', intento)
                    .select('despacho_id').maybeSingle();
                if (resultado.error || !resultado.data) throw new Error('no_se_pudo_actualizar_envio');
            };
            let seIntentoCrear = fila.intento_creacion;
            try {
                let envioId = await buscarEnvio(fila.folio, headers);
                if (!envioId && !seIntentoCrear) {
                    const payload = crearPayload(fila);
                    await actualizar({ intento_creacion: true });
                    seIntentoCrear = true;
                    const resp = await fetch(`${api}/Shipments`, {
                        method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
                    });
                    if ([400, 401, 403, 422].includes(resp.status)) {
                        await actualizar({ estado: 'error', error_codigo: `tive_creacion_${resp.status}`, intento_creacion: false });
                        procesados++;
                        continue;
                    }
                    if (!resp.ok) throw new Error(`tive_creacion_${resp.status}`);
                    const texto = (await resp.text()).trim();
                    try {
                        const json = JSON.parse(texto);
                        envioId = typeof json === 'string' ? json : json?.publicShipmentId ?? null;
                    } catch {
                        envioId = /^[\w-]+$/.test(texto) ? texto : null;
                    }
                }
                await actualizar(envioId
                    ? { estado: 'creado', envio_id_tive: envioId, error_codigo: null }
                    : { estado: 'por_confirmar', error_codigo: 'tive_id_pendiente' });
            } catch (error) {
                const codigo = error instanceof Error && /^[a-z_0-9]+$/.test(error.message) ? error.message : 'tive_comunicacion';
                await actualizar({ estado: seIntentoCrear ? 'por_confirmar' : 'pendiente', error_codigo: codigo });
            }
            procesados++;
        }
        return Response.json({ procesados });
    } catch (error) {
        console.error('tive-envios', error instanceof Error && /^[a-z_0-9]+$/.test(error.message) ? error.message : 'error_de_comunicacion');
        return Response.json({ error: 'No se pudo procesar la cola de Tive.' }, { status: 502 });
    }
});
