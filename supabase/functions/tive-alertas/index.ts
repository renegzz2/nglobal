import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { tieneSecreto } from '../_shared/tive-endpoint.ts';

function texto(valor: unknown, maximo: number) {
    return typeof valor === 'string' ? valor.trim().slice(0, maximo) || null : null;
}

Deno.serve(async (req) => {
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    if (!await tieneSecreto(req.headers.get('x-ng-tive-alertas'), Deno.env.get('TIVE_ALERT_WEBHOOK_SECRET'))) {
        return new Response(null, { status: 401 });
    }
    let payload;
    try {
        payload = await req.json();
    } catch {
        return new Response(null, { status: 400 });
    }
    const alerta = payload?.Alert;
    const id = texto(alerta?.AlertId, 128);
    const tipo = texto(alerta?.AlertType ?? payload?.AlertType, 100);
    if (!id || !tipo) return new Response(null, { status: 400 });
    const cuenta = Deno.env.get('TIVE_ACCOUNT_ID');
    if (!cuenta || String(alerta.AccountId ?? payload.AccountId) !== cuenta) return new Response(null, { status: 403 });
    const envio = texto(payload.PublicShipmentId, 128);
    const referencia = texto(alerta.ShipmentId ?? payload.ShipmentId, 128);
    const folio = /^EMB-\d{6}$/.test(referencia ?? '') ? referencia : null;
    if (!envio && !referencia) return Response.json({ guardada: false });
    const cierre = texto(payload.RecoveredAlertDate, 64);
    const tiempo = alerta.IsClosed === true && cierre && /^\d{4}-/.test(cierre) && Number(cierre.slice(0, 4)) > 2000
        ? cierre : texto(payload.AlertDate ?? alerta.Details?.[0]?.DateTime, 64);
    if (!tiempo || !Number.isFinite(Date.parse(tiempo))) return new Response(null, { status: 400 });
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await supabase.rpc('ng_guardar_alerta_tive', {
        p_envio_id: envio ?? referencia, p_folio: folio, p_alerta_id: id, p_tipo: tipo,
        p_detalle: texto(payload.AlertDisplayValue, 300), p_fecha: new Date(tiempo).toISOString(),
        p_resuelta: alerta.IsClosed === true,
    });
    if (error) return Response.json({ error: 'No se pudo guardar la alerta.' }, { status: 503 });
    return Response.json({ guardada: data });
});
