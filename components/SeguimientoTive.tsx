import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const estados: Record<string, string> = {
    pendiente: 'Pendiente de sincronizar', procesando: 'Creando en Tive', creado: 'Creado en Tive',
    error: 'Tive rechazó el envío', por_confirmar: 'Pendiente de confirmar en Tive',
};
const modalidades: Record<string, string> = { Road: 'Terrestre', Ocean: 'Marítimo', Air: 'Aéreo' };

interface Envio {
    modo: string;
    referencia: string | null;
    estado: string;
    envio_id_tive: string | null;
    error_codigo: string | null;
}
interface Alerta {
    alerta_id: string;
    tipo: string;
    detalle: string | null;
    ocurrio_en: string;
    resuelta_en: string | null;
}

function mostrarTipo(tipo: string) {
    if (/temp/i.test(tipo)) return 'Temperatura';
    if (/deviation|off.?route/i.test(tipo)) return 'Desvío de ruta';
    if (/stop/i.test(tipo)) return 'Parada prolongada';
    return tipo;
}

export function SeguimientoTive({ despachoId }: { despachoId: string }) {
    const [envio, setEnvio] = useState<Envio | null>(null);
    const [alertas, setAlertas] = useState<Alerta[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState(false);
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        let activo = true;
        setCargando(true);
        setError(false);
        void Promise.all([
            supabase.from('usa_tive_envios').select('modo,referencia,estado,envio_id_tive,error_codigo').eq('despacho_id', despachoId).maybeSingle(),
            supabase.from('usa_tive_alertas').select('alerta_id,tipo,detalle,ocurrio_en,resuelta_en')
                .eq('despacho_id', despachoId).order('ocurrio_en', { ascending: false }),
        ]).then(([envioTive, alertasTive]) => {
            if (!activo) return;
            if (envioTive.error || alertasTive.error) {
                setError(true);
                return;
            }
            setEnvio(envioTive.data);
            setAlertas(alertasTive.data ?? []);
        }).catch(() => {
            if (activo) setError(true);
        }).finally(() => {
            if (activo) setCargando(false);
        });
        return () => { activo = false; };
    }, [despachoId, revision]);

    return (
        <section className="space-y-3">
            <div className="flex items-center justify-between">
                <h3 className="font-semibold">Seguimiento Tive</h3>
                <button type="button" onClick={() => setRevision(n => n + 1)} disabled={cargando}
                    className="rounded-lg border border-border px-3 py-2 text-sm">Actualizar</button>
            </div>
            {cargando && <p role="status" className="text-sm">Consultando Tive…</p>}
            {error && <p role="alert" className="text-sm text-danger">No se pudo consultar el seguimiento.</p>}
            {!cargando && !error && !envio && <p className="text-sm">Este despacho todavía no está vinculado a Tive.</p>}
            {envio && (
                <div className="rounded-lg border border-border bg-white p-3 text-sm">
                    <strong>{estados[envio.estado] ?? envio.estado}</strong>
                    <p>{modalidades[envio.modo]}{envio.referencia && ` · ${envio.modo === 'Air' ? 'AWB' : 'Contenedor'}: ${envio.referencia}`}</p>
                    {envio.envio_id_tive && <p>ID de Tive: {envio.envio_id_tive}</p>}
                    {envio.error_codigo && <p className="text-text-secondary">Código de sincronización: {envio.error_codigo}</p>}
                </div>
            )}
            {envio && !cargando && !error && !alertas.length && <p className="text-sm">Todavía no hay alertas de Tive.</p>}
            {alertas.map(alerta => (
                <article key={alerta.alerta_id} className="rounded-lg border border-border bg-white p-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                        <strong>{mostrarTipo(alerta.tipo)}</strong>
                        <span>{alerta.resuelta_en ? 'Resuelta' : 'Detectada'}</span>
                    </div>
                    {alerta.detalle && <p>{alerta.detalle}</p>}
                    <time dateTime={alerta.ocurrio_en}>{new Date(alerta.ocurrio_en).toLocaleString('es-MX')}</time>
                </article>
            ))}
        </section>
    );
}
