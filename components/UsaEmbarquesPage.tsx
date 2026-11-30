import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import * as XLSX from 'xlsx';
import { buscarCatalogoPorNombre, crearPartidasDesdeExcel, leerLayoutEmbarque } from '../lib/usaEmbarquesImport';
import type { FilaExcel, PartidaCarga, ProductoCatalog } from '../lib/usaEmbarquesImport';
import { extensionFotoEmbarque, finalizarEmbarqueUsa } from '../lib/usaEmbarquesFinalize';
import type { FotosEmbarque, IntentoEmbarque } from '../lib/usaEmbarquesFinalize';

interface Cliente {
    id: string;
    nombre_cliente?: string;
    nombre?: string;
    razon_social?: string;
    cliente?: string;
}

interface Transportista {
    id: string;
    nombre_linea?: string;
    nombre?: string;
    razon_social?: string;
    linea?: string;
}

const nombreCliente = (cliente: Cliente) =>
    cliente.nombre_cliente || cliente.nombre || cliente.razon_social || cliente.cliente || cliente.id;
const nombreTransportista = (linea: Transportista) =>
    linea.nombre_linea || linea.nombre || linea.razon_social || linea.linea || linea.id;
const campo = 'block w-full rounded-lg border border-border bg-white p-2 text-sm text-[#002D62] placeholder:text-slate-500 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600 disabled:bg-slate-100 disabled:text-slate-500';
type ModoTive = 'Road' | 'Ocean' | 'Air';
type CatalogosTive = {
    ubicaciones: { id: number; nombre: string }[] | null;
    plantillas: { id: string; nombre: string; modo: ModoTive | null; origen: number | null; destino: number | null }[] | null;
};

export const UsaEmbarquesPage: React.FC<{ onDispatchCreated?: () => void }> = ({ onDispatchCreated }) => {
    const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1);

    // --- CATÁLOGOS DESDE SUPABASE ---
    const [clientesList, setClientesList] = useState<Cliente[]>([]);
    const [transportistasList, setTransportistasList] = useState<Transportista[]>([]);
    const [productosCatalogo, setProductosCatalogo] = useState<ProductoCatalog[]>([]);
    const [proyectos, setProyectos] = useState<{ id: string; nombre: string }[]>([]);
    const [sucursales, setSucursales] = useState<{ id: string; proyecto_id: string; nombre_sucursal: string }[]>([]);
    const [errorCatalogos, setErrorCatalogos] = useState('');
    const [cargandoCatalogos, setCargandoCatalogos] = useState(true);
    const [importando, setImportando] = useState(false);
    const [estadoImportacion, setEstadoImportacion] = useState('');

    // --- ESTADOS GENERALES (Pestaña 1) ---
    const [clienteId, setClienteId] = useState('');
    const [proyectoId, setProyectoId] = useState('');
    const [sucursalId, setSucursalId] = useState('');
    const [lineaTransporteId, setLineaTransporteId] = useState('');
    const [lineaTransporte, setLineaTransporte] = useState('');
    const [fechaSalida, setFechaSalida] = useState('');
    const [modoTive, setModoTive] = useState<ModoTive>('Road');
    const [origenTive, setOrigenTive] = useState('');
    const [destinoTive, setDestinoTive] = useState('');
    const [referenciaTive, setReferenciaTive] = useState('');
    const [catalogosTive, setCatalogosTive] = useState<CatalogosTive>();
    const [cargandoTive, setCargandoTive] = useState(true);
    const [intentoCatalogosTive, setIntentoCatalogosTive] = useState(0);
    const [plantillaTive, setPlantillaTive] = useState('');
    const [nombreOperador, setNombreOperador] = useState('');
    const [celularOperador, setCelularOperador] = useState('');
    const [placasTractor, setPlacasTractor] = useState('');
    const [placasCaja, setPlacasCaja] = useState('');
    const [economico, setEconomico] = useState('');
    const [pies, setPies] = useState('');
    const [termografo, setTermografo] = useState('');
    const [temperaturaViaje, setTemperaturaViaje] = useState<number | ''>('');
    const [termoContinuo, setTermoContinuo] = useState('Sí');

    // --- ESTADOS DE CARGA (Pestaña 2) ---
    const [cargaPartidas, setCargaPartidas] = useState<PartidaCarga[]>([]);
    const [datosExcel, setDatosExcel] = useState<FilaExcel[]>([]);

    // --- ESTADOS DE FOTOS (Pestaña 3) ---
    const [fotos, setFotos] = useState<FotosEmbarque>({
        remision: null,
        termografo: null,
        diesel: null,
        refacciones: null,
        temperatura: null,
    });

    const [discrepancias, setDiscrepancias] = useState<string[]>([]);
    const [mostrarModalAuditoria, setMostrarModalAuditoria] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const intento = useRef<IntentoEmbarque>();
    const envioEnCurso = useRef(false);

    // 1. Carga de Catálogos al montar
    useEffect(() => {
        const cargarCatalogos = async () => {
            // Clientes
            const { data: dataClientes } = await supabase
                .from('usa_clientes')
                .select('*')
                .order('nombre', { ascending: true });
            if (dataClientes && dataClientes.length > 0) {
                setClientesList(dataClientes);
                setClienteId(dataClientes[0].id);
            }

            // Transportistas
            const { data: dataTrans } = await supabase
                .from('usa_lineas_transporte')
                .select('*');
            if (dataTrans && dataTrans.length > 0) {
                setTransportistasList(dataTrans);
                setLineaTransporteId(dataTrans[0].id);
            }

            // Productos consolidando: nombre_del_producto, alias_usa (calidad) y config_usa (lbs)
            const { data: dataProd } = await supabase
                .from('usa_productos')
                .select('id, nombre_del_producto, alias_usa, config_usa')
                .order('nombre_del_producto', { ascending: true });

            if (dataProd) {
                const formateados: ProductoCatalog[] = dataProd.map(p => {
                    const partes = [p.nombre_del_producto];
                    if (p.alias_usa && p.alias_usa.trim() !== '') partes.push(`Cal: ${p.alias_usa.trim()}`);
                    if (p.config_usa && p.config_usa.trim() !== '') partes.push(`${p.config_usa.trim()}`);
                    return {
                        ...p,
                        display_label: partes.join(' | ')
                    };
                });
                setProductosCatalogo(formateados);
            }

            const [origenes, sedes] = await Promise.all([
                supabase.from('usa_proyectos').select('id,nombre').order('nombre'),
                supabase.from('usa_sucursales').select('id,proyecto_id,nombre_sucursal').order('nombre_sucursal'),
            ]);
            if (origenes.error || sedes.error) {
                setErrorCatalogos('No se pudieron cargar los proyectos o sucursales. Recarga la pantalla antes de registrar el embarque.');
                return;
            }
            setProyectos(origenes.data || []);
            setSucursales(sedes.data || []);
        };

        void cargarCatalogos()
            .catch(() => setErrorCatalogos('No se pudieron cargar los catálogos. Recarga la pantalla.'))
            .finally(() => setCargandoCatalogos(false));
    }, []);

    useEffect(() => {
        let vigente = true;
        setCargandoTive(true);
        const cargar = async () => {
            try {
                const { data, error } = await supabase.functions.invoke<CatalogosTive>('tive-catalogos', { method: 'GET' });
                if (!vigente) return;
                setCatalogosTive(error || !data ? { ubicaciones: null, plantillas: null } : {
                    ubicaciones: data.ubicaciones?.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) ?? null,
                    plantillas: data.plantillas?.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) ?? null,
                });
            } catch {
                if (vigente) setCatalogosTive({ ubicaciones: null, plantillas: null });
            } finally {
                if (vigente) setCargandoTive(false);
            }
        };
        void cargar();
        return () => { vigente = false; };
    }, [intentoCatalogosTive]);

    const plantillaSeleccionada = catalogosTive?.plantillas?.find(item => String(item.id) === plantillaTive);
    const seleccionarPlantilla = (id: string) => {
        setPlantillaTive(id);
        const plantilla = catalogosTive?.plantillas?.find(item => String(item.id) === id);
        if (!plantilla?.modo) return;
        if (modoTive !== plantilla.modo) setReferenciaTive('');
        setModoTive(plantilla.modo);
        setOrigenTive(plantilla.origen == null ? '' : String(plantilla.origen));
        setDestinoTive(plantilla.destino == null ? '' : String(plantilla.destino));
    };

    // Validación de campos completos en Pestaña 1
    const validarPaso1 = () => {
        if (importando) return false;
        if (!clienteId) { alert("Por favor selecciona un Cliente."); return false; }
        if (!proyectoId) { alert('Selecciona el proyecto de origen.'); return false; }
        if (!fechaSalida || Number.isNaN(new Date(fechaSalida).getTime())) { alert("Por favor ingresa la Fecha y hora de salida."); return false; }
        const ubicacionValida = (id: string) => /^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647;
        if (!ubicacionValida(origenTive) || !ubicacionValida(destinoTive) || Number(origenTive) === Number(destinoTive)) {
            alert('Indica un origen y un destino distintos guardados en Tive.');
            return false;
        }
        if (modoTive !== 'Road' && !referenciaTive.trim()) {
            alert(modoTive === 'Ocean' ? 'Captura el ID del contenedor.' : 'Captura el número de guía aérea (AWB).');
            return false;
        }
        if (!lineaTransporteId && !lineaTransporte.trim()) { alert("Por favor selecciona o escribe la Línea transportista."); return false; }
        if (!nombreOperador.trim()) { alert("Por favor indica el Nombre del operador."); return false; }
        if (!placasTractor.trim()) { alert("Por favor escribe las Placas del tractor."); return false; }
        if (!placasCaja.trim()) { alert("Por favor escribe las Placas de la caja."); return false; }
        if (!economico.trim()) { alert("Por favor indica el No. Económico."); return false; }
        if (!pies.trim()) { alert("Por favor indica la medida en Pies del remolque."); return false; }
        if (!termografo.trim()) { alert("Por favor escribe el Identificador del termógrafo."); return false; }
        if (temperaturaViaje === '' || isNaN(Number(temperaturaViaje))) { 
            alert("Por favor captura la Temperatura programada."); 
            return false; 
        }
        return true;
    };

    const avanzarAPaso2 = () => {
        if (validarPaso1()) {
            setActiveTab(2);
        }
    };

    const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.currentTarget.files?.[0];
        if (!file) return;

        e.currentTarget.value = '';
        setImportando(true);
        setEstadoImportacion('');
        try {
            const { datos, filas, variosTermografos } = leerLayoutEmbarque(XLSX.read(await file.arrayBuffer(), { type: 'array' }));
            const avisos: string[] = [];
            if (datos.cliente) {
                const cliente = buscarCatalogoPorNombre(datos.cliente, clientesList, nombreCliente);
                setClienteId(cliente?.id ?? '');
                if (!cliente) avisos.push(`Selecciona el cliente del Excel: ${datos.cliente}.`);
            }
            if (datos.transportista) {
                const linea = buscarCatalogoPorNombre(datos.transportista, transportistasList, nombreTransportista);
                setLineaTransporteId(linea?.id ?? '');
                setLineaTransporte(linea ? '' : datos.transportista);
                if (!linea) avisos.push('Revisa la línea transportista capturada desde el Excel.');
            }
            if (datos.salida) setFechaSalida(datos.salida);
            if (datos.operador) setNombreOperador(datos.operador);
            if (datos.celular) setCelularOperador(datos.celular);
            if (datos.placasTractor) setPlacasTractor(datos.placasTractor);
            if (datos.placasCaja) setPlacasCaja(datos.placasCaja);
            if (datos.economico) setEconomico(datos.economico);
            if (datos.pies) setPies(datos.pies);
            if (datos.temperatura !== undefined) setTemperaturaViaje(datos.temperatura);
            if (datos.termografo) setTermografo(datos.termografo);
            if (variosTermografos) {
                setTermografo('');
                avisos.push('El Excel trae varios termógrafos. Indica cuál corresponde a la salida.');
            }

            const partidas = crearPartidasDesdeExcel(filas, productosCatalogo);
            setDatosExcel(filas);
            setCargaPartidas(partidas);
            const tarimas = new Set(partidas.map(p => p.numero_pallet)).size;
            const pendientes = partidas.filter(p => !p.producto_id).length;
            if (pendientes) avisos.push(`Selecciona el producto de ${pendientes} partida(s) en Tarimas.`);
            setEstadoImportacion([`Excel cargado. ${partidas.length} partidas en ${tarimas} tarimas.`, ...avisos].join(' '));
        } catch (error) {
            setEstadoImportacion(error instanceof Error ? error.message : 'No se pudo leer el Excel.');
        } finally {
            setImportando(false);
        }
    };

    const agregarPartidaManual = () => {
        const ultimoPallet = cargaPartidas.length > 0 ? cargaPartidas[cargaPartidas.length - 1].numero_pallet : 1;
        setCargaPartidas(prev => [
            ...prev,
            {
                id: Date.now().toString(),
                numero_pallet: ultimoPallet,
                producto_id: '',
                remision: '',
                mid: '',
                lote_pt: '',
                cantidad_cajas: 0
            }
        ]);
    };

    const actualizarPartida = (id: string, campo: keyof PartidaCarga, valor: any) => {
        setCargaPartidas(prev => prev.map(p => p.id === id ? { ...p, [campo]: valor } : p));
    };

    const eliminarPartida = (id: string) => {
        setCargaPartidas(prev => prev.filter(p => p.id !== id));
    };

    const handleFotoChange = (tipo: keyof typeof fotos, file: File | null) => {
        try {
            if (file) extensionFotoEmbarque(file);
        } catch (error) {
            if (error instanceof Error) alert(error.message);
            setFotos(prev => ({ ...prev, [tipo]: null }));
            return;
        }
        setFotos(prev => ({ ...prev, [tipo]: file }));
    };

    const countFotosCargadas = () => Object.values(fotos).filter(f => f !== null).length;

    const validarProductosAsignados = () => {
        const pendientes = cargaPartidas.filter(partida =>
            !productosCatalogo.some(producto => producto.id === partida.producto_id)
        );
        if (pendientes.length > 0) {
            alert(`Selecciona un producto válido para las ${pendientes.length} partida(s) pendientes antes de guardar.`);
            setMostrarModalAuditoria(false);
            setActiveTab(2);
            return false;
        }
        return true;
    };

    // Validación y auditoría cruzada contra el Excel
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (countFotosCargadas() < 5) {
            alert("Es obligatorio subir las 5 fotografías para continuar.");
            return;
        }

        if (cargaPartidas.length === 0) {
            alert("Debes capturar al menos un pallet.");
            return;
        }

        if (!validarProductosAsignados()) return;
        if (cargaPartidas.some(partida => !partida.remision.trim() || !partida.mid.trim() ||
            !String(partida.numero_pallet).trim() || !Number.isInteger(partida.cantidad_cajas) || partida.cantidad_cajas <= 0)) {
            alert('Revisa pallet, remisión, MID y cantidad de cajas de cada partida.');
            setActiveTab(2);
            return;
        }

        const nuevasDiscrepancias: string[] = [];

        cargaPartidas.forEach((partida, index) => {
            const coincidenciaExcel = datosExcel.find(fila => 
                String(fila.REMISION || '').trim().toUpperCase() === partida.remision.toUpperCase() &&
                String(fila.MID || '').trim().toUpperCase() === partida.mid.toUpperCase() &&
                String(fila.PALLET || '').trim() === String(partida.numero_pallet).trim()
            );

            if (!coincidenciaExcel) {
                nuevasDiscrepancias.push(`Pallet #${partida.numero_pallet} (Partida ${index + 1}): La Remisión ${partida.remision} y MID ${partida.mid} no coinciden con este pallet en el Excel.`);
            } else {
                const cajasExcel = parseFloat(String(coincidenciaExcel.CAJAS || 0));
                if (cajasExcel !== partida.cantidad_cajas) {
                    nuevasDiscrepancias.push(`Pallet #${partida.numero_pallet}: Cajas no coinciden. Físico: ${partida.cantidad_cajas} vs Excel: ${cajasExcel}.`);
                }
            }
        });

        const faltaPT = cargaPartidas.some(p => !p.lote_pt || p.lote_pt.trim() === '');
        if (faltaPT) {
            nuevasDiscrepancias.push("CRÍTICO: Existen partidas sin Lote PT registrado. Inspección de Calidad no verificada.");
        }

        setDiscrepancias(nuevasDiscrepancias);
        setMostrarModalAuditoria(true);
    };

    const confirmarYGuardar = async () => {
        if (envioEnCurso.current || !validarProductosAsignados() || !validarPaso1()) return;
        envioEnCurso.current = true;
        setGuardando(true);
        try {
            intento.current ??= { id: crypto.randomUUID(), cargas: {} };
            const { folio } = await finalizarEmbarqueUsa(intento.current, {
                cliente_id: clienteId,
                proyecto_id: proyectoId,
                sucursal_id: sucursalId || null,
                transportista_id: lineaTransporteId || null,
                transportista_manual: lineaTransporte.trim(),
                fecha_salida: new Date(fechaSalida).toISOString(),
                operador: nombreOperador.trim(),
                celular_operador: celularOperador.trim(),
                placas_caja: placasCaja.trim(),
                placas_tractor: placasTractor.trim(),
                economico: economico.trim(),
                pies: pies.trim(),
                termografo: termografo.trim(),
                temperatura: Number(temperaturaViaje),
                termo_continuo: termoContinuo,
                discrepancias,
                tive: {
                    modo: modoTive,
                    origen_id: Number(origenTive),
                    destino_id: Number(destinoTive),
                    referencia: modoTive === 'Road' ? null : referenciaTive.trim(),
                },
            }, cargaPartidas, fotos);

            alert('El despacho ' + folio + ' está disponible en Operaciones USA. Consulta el estado de Tive en su detalle.');
            setMostrarModalAuditoria(false);
            if (onDispatchCreated) onDispatchCreated();
            else window.location.reload();
        } catch (error: unknown) {
            const mensaje = error && typeof error === 'object' && 'message' in error
                ? String(error.message) : 'Error al registrar el embarque.';
            alert(mensaje + ' Puedes reintentar esta captura.');
        } finally {
            envioEnCurso.current = false;
            setGuardando(false);
        }
    };

    const totalPalletsUnicos = new Set(cargaPartidas.map(p => p.numero_pallet)).size;
    const totalCajas = cargaPartidas.reduce((acc, p) => acc + (Number(p.cantidad_cajas) || 0), 0);

    return (
        <div className="max-w-xl mx-auto bg-[#f8f9fa] text-[#002D62] border border-white/10 rounded-3xl shadow-2xl overflow-hidden my-6">
            {/* ENCABEZADO DE PESTAÑAS */}
            <div className="flex p-3 gap-2 bg-[#001D40] border-b border-white/10">
                <button
                    type="button"
                    onClick={() => setActiveTab(1)}
                    className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all ${
                        activeTab === 1 
                            ? 'bg-emerald-500 text-white shadow-md' 
                            : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`}
                >
                    1. Datos
                </button>
                <button
                    type="button"
                    onClick={() => { if (validarPaso1()) setActiveTab(2); }}
                    className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all ${
                        activeTab === 2 
                            ? 'bg-emerald-500 text-white shadow-md' 
                            : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`}
                >
                    2. Tarimas
                </button>
                <button
                    type="button"
                    onClick={() => { if (validarPaso1() && cargaPartidas.length > 0) setActiveTab(3); }}
                    className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all ${
                        activeTab === 3 
                            ? 'bg-emerald-500 text-white shadow-md' 
                            : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`}
                >
                    3. Fotos
                </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
                {/* PESTAÑA 1: DATOS */}
                {activeTab === 1 && (
                    <div className="space-y-4">
                        <div className="border-b border-white/10 pb-3">
                            <h2 className="text-lg font-black uppercase tracking-wide text-[#002D62]">Datos de Salida</h2>
                            <p className="text-[11px] text-[#002D62]">Completa los campos marcados con *.</p>
                        </div>

                        <div>
                            <label className="block w-full border-2 border-dashed border-sky-400/40 bg-sky-950 text-sky-300 text-center p-3.5 rounded-2xl cursor-pointer focus-within:ring-2 focus-within:ring-sky-500">
                                <span className="text-xs font-black uppercase tracking-wider">
                                    {cargandoCatalogos ? 'Cargando catálogos…' : importando ? 'Leyendo Excel…' : 'Cargar layout de Excel'}
                                </span>
                                <input type="file" accept=".xlsx,.xls" onChange={handleExcelUpload}
                                    disabled={cargandoCatalogos || importando} className="sr-only" />
                            </label>
                            {estadoImportacion && <p role="status" className="mt-2 text-xs text-[#002D62]">{estadoImportacion}</p>}
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Cliente *</label>
                            <select
                                value={clienteId}
                                onChange={e => setClienteId(e.target.value)}
                                className={campo}
                                required
                            >
                                <option value="">Selecciona un cliente...</option>
                                {clientesList.map(c => (
                                    <option key={c.id} value={c.id}>
                                        {nombreCliente(c)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {errorCatalogos && <p role="alert" className="text-xs text-danger">{errorCatalogos}</p>}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider">
                                Proyecto de origen *
                                <select value={proyectoId} onChange={e => { setProyectoId(e.target.value); setSucursalId(''); }}
                                    className={`mt-1 ${campo}`} required>
                                    <option value="">Selecciona un proyecto...</option>
                                    {proyectos.map(proyecto => <option key={proyecto.id} value={proyecto.id}>{proyecto.nombre}</option>)}
                                </select>
                            </label>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider">
                                Sucursal de origen
                                <select value={sucursalId} onChange={e => setSucursalId(e.target.value)} disabled={!proyectoId}
                                    className={`mt-1 ${campo}`}>
                                    <option value="">Selecciona una sucursal...</option>
                                    {sucursales.filter(sucursal => sucursal.proyecto_id === proyectoId).map(sucursal => (
                                        <option key={sucursal.id} value={sucursal.id}>{sucursal.nombre_sucursal}</option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-border rounded-xl p-3">
                            <legend className="px-1 text-xs font-semibold">Envío Tive</legend>
                            <label className="sm:col-span-2 text-xs font-semibold">
                                Plantilla de envío
                                <select value={plantillaTive} onChange={e => seleccionarPlantilla(e.target.value)}
                                    disabled={!catalogosTive?.plantillas?.length} className={`mt-1 ${campo}`}>
                                    <option value="">{cargandoTive ? 'Cargando plantillas…' : catalogosTive?.plantillas?.length
                                        ? 'Sin plantilla' : catalogosTive?.plantillas ? 'Sin plantillas guardadas' : 'Plantillas no disponibles'}</option>
                                    {catalogosTive?.plantillas?.map(item =>
                                        <option key={item.id} value={item.id}>{item.nombre}</option>
                                    )}
                                </select>
                            </label>
                            {plantillaSeleccionada && !plantillaSeleccionada.modo && (
                                <p role="status" className="sm:col-span-2 text-xs">
                                    Esta plantilla no se puede aplicar a una captura de un solo tramo. Selecciona la modalidad y las ubicaciones.
                                </p>
                            )}
                            <label className="sm:col-span-2 text-xs font-semibold">
                                Modalidad
                                <select value={modoTive} onChange={e => {
                                    const modo = e.target.value;
                                    if (modo === 'Road' || modo === 'Ocean' || modo === 'Air') setModoTive(modo);
                                    setReferenciaTive('');
                                }} className={`mt-1 ${campo}`}>
                                    <option value="Road">Terrestre</option>
                                    <option value="Ocean">Marítimo</option>
                                    <option value="Air">Aéreo</option>
                                </select>
                            </label>
                            {[
                                { etiqueta: 'Origen en Tive', valor: origenTive, actualizar: setOrigenTive },
                                { etiqueta: 'Destino en Tive', valor: destinoTive, actualizar: setDestinoTive },
                            ].map(({ etiqueta, valor, actualizar }) => (
                                <label key={etiqueta} className="text-xs font-semibold">
                                    {etiqueta} *
                                    {catalogosTive?.ubicaciones?.length || cargandoTive ? (
                                        <select value={valor} onChange={e => actualizar(e.target.value)}
                                            disabled={!catalogosTive?.ubicaciones?.length} required className={`mt-1 ${campo}`}>
                                            <option value="">{cargandoTive && !catalogosTive?.ubicaciones?.length
                                                ? 'Cargando ubicaciones…' : 'Selecciona una ubicación'}</option>
                                            {valor && !catalogosTive?.ubicaciones?.some(item => String(item.id) === valor) && (
                                                <option value={valor}>ID {valor} (capturado manualmente)</option>
                                            )}
                                            {catalogosTive?.ubicaciones?.map(item =>
                                                <option key={item.id} value={item.id}>{item.nombre} · {item.id}</option>
                                            )}
                                        </select>
                                    ) : (
                                        <input inputMode="numeric" value={valor} onChange={e => actualizar(e.target.value)}
                                            placeholder="ID de ubicación" required className={`mt-1 ${campo}`} />
                                    )}
                                </label>
                            ))}
                            {!cargandoTive && !catalogosTive?.ubicaciones?.length && (
                                <p role="status" className="sm:col-span-2 text-xs">
                                    {catalogosTive?.ubicaciones ? 'Tive no devolvió ubicaciones guardadas.' : 'No se pudieron cargar las ubicaciones de Tive.'} Puedes escribir los IDs manualmente.
                                </p>
                            )}
                            {!cargandoTive && (catalogosTive?.ubicaciones === null || catalogosTive?.plantillas === null) && (
                                <button type="button" onClick={() => setIntentoCatalogosTive(intento => intento + 1)}
                                    className="sm:col-span-2 justify-self-start text-xs font-semibold underline">
                                    Reintentar consulta a Tive
                                </button>
                            )}
                            {modoTive !== 'Road' && <label className="sm:col-span-2 text-xs font-semibold">
                                {modoTive === 'Ocean' ? 'ID del contenedor *' : 'Guía aérea (AWB) *'}
                                <input value={referenciaTive} onChange={e => setReferenciaTive(e.target.value)}
                                    required maxLength={64} className={`mt-1 ${campo} uppercase`} />
                            </label>}
                        </fieldset>

                        <div>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Fecha y hora de salida *</label>
                            <input
                                type="datetime-local"
                                value={fechaSalida}
                                onChange={e => setFechaSalida(e.target.value)}
                                step={1}
                                className={campo}
                                required
                            />
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Línea transportista *</label>
                            {transportistasList.length > 0 && (
                                <select
                                    value={lineaTransporteId}
                                    onChange={e => setLineaTransporteId(e.target.value)}
                                    className={campo}
                                >
                                    <option value="">Escribir transportista</option>
                                    {transportistasList.map(t => <option key={t.id} value={t.id}>{nombreTransportista(t)}</option>)}
                                </select>
                            )}
                            {!lineaTransporteId && (
                                <input
                                    type="text"
                                    aria-label="Nombre de la línea de transporte"
                                    placeholder="Nombre de la línea de transporte"
                                    value={lineaTransporte}
                                    onChange={e => setLineaTransporte(e.target.value)}
                                    className={`mt-2 ${campo}`}
                                    required
                                />
                            )}
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Operador *</label>
                            <input
                                type="text"
                                placeholder="Nombre completo del chofer"
                                value={nombreOperador}
                                onChange={e => setNombreOperador(e.target.value)}
                                className={campo}
                                required
                            />
                        </div>

                        <div>
                            <label htmlFor="usa-embarque-celular" className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Celular del operador</label>
                            <input
                                id="usa-embarque-celular"
                                type="tel"
                                value={celularOperador}
                                onChange={e => setCelularOperador(e.target.value)}
                                maxLength={40}
                                className={campo}
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Placas tractor *</label>
                                <input
                                    type="text"
                                    placeholder="Ej. TR-8821"
                                    value={placasTractor}
                                    onChange={e => setPlacasTractor(e.target.value)}
                                    className={campo}
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Placas caja *</label>
                                <input
                                    type="text"
                                    placeholder="Ej. CJ-4011"
                                    value={placasCaja}
                                    onChange={e => setPlacasCaja(e.target.value)}
                                    className={campo}
                                    required
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Económico *</label>
                                <input
                                    type="text"
                                    placeholder="No. económico"
                                    value={economico}
                                    onChange={e => setEconomico(e.target.value)}
                                    className={campo}
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Pies *</label>
                                <input
                                    type="text"
                                    placeholder="Ej. 53"
                                    value={pies}
                                    onChange={e => setPies(e.target.value)}
                                    className={campo}
                                    required
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Termógrafo *</label>
                                <input
                                    type="text"
                                    placeholder="ID Termógrafo"
                                    value={termografo}
                                    onChange={e => setTermografo(e.target.value)}
                                    className={campo}
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Temp. programada (°F) *</label>
                                <input
                                    type="number"
                                    step="any"
                                    placeholder="Ej. 45"
                                    value={temperaturaViaje}
                                    onChange={e => setTemperaturaViaje(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                    className={campo}
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-[#002D62] uppercase tracking-wider mb-1">Termo en continuo *</label>
                            <select
                                value={termoContinuo}
                                onChange={e => setTermoContinuo(e.target.value)}
                                className={campo}
                            >
                                <option>Sí</option>
                                <option>No</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={avanzarAPaso2}
                            className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase tracking-wider py-3.5 rounded-xl transition-all shadow-lg active:scale-98 mt-2"
                        >
                            Siguiente: Capturar Tarimas
                        </button>
                    </div>
                )}

                {/* PESTAÑA 2: TARIMAS / PALLETS */}
                {activeTab === 2 && (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between border-b border-white/10 pb-3">
                            <div>
                                <h2 className="text-lg font-black uppercase tracking-wide text-[#002D62]">Detalle de Carga</h2>
                                <p className="text-[11px] text-[#002D62]">Pallets con conciliación de Producto, Calidad y Lbs.</p>
                            </div>
                            <button
                                type="button"
                                onClick={agregarPartidaManual}
                                className="bg-sky-950 text-sky-300 hover:bg-sky-500 hover:text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all border border-sky-500/30"
                            >
                                + Agregar Partida
                            </button>
                        </div>

                        <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                            {cargaPartidas.map((partida, idx) => (
                                <div key={partida.id} className="bg-[#001D40] border border-white/10 p-3.5 rounded-2xl relative shadow-md">
                                    <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-white/5">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                                                Partida #{idx + 1}
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-[10px] font-bold text-white/60 uppercase">Pallet:</span>
                                                <input
                                                    type="text"
                                                    value={partida.numero_pallet}
                                                    onChange={e => actualizarPartida(partida.id, 'numero_pallet', e.target.value)}
                                                    className={`${campo} max-w-16 text-center`}
                                                    title="Número de Pallet asignado en el remolque"
                                                />
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => eliminarPartida(partida.id)}
                                            className="text-rose-400 hover:text-rose-300 text-xs font-black p-1"
                                            title="Eliminar partida"
                                        >
                                            ✕
                                        </button>
                                    </div>

                                    {/* Fila 1: Producto consolidado y Cajas */}
                                    <div className="grid grid-cols-3 gap-2 mb-2">
                                        <div className="col-span-2">
                                            <span className="block text-[9px] font-bold text-white/50 uppercase tracking-widest mb-0.5">Producto (Calidad | Lbs)</span>
                                            <select
                                                value={partida.producto_id}
                                                onChange={e => actualizarPartida(partida.id, 'producto_id', e.target.value)}
                                                className={campo}
                                            >
                                                <option value="">Selecciona producto...</option>
                                                {productosCatalogo.map(p => (
                                                    <option key={p.id} value={p.id}>{p.display_label}</option>
                                                ))}
                                            </select>
                                            {!partida.producto_id && partida.incidencia_importacion && (
                                                <p role="alert" className="mt-1 text-[11px] text-amber-300">
                                                    {partida.incidencia_importacion}
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <span className="block text-[9px] font-bold text-white/50 uppercase tracking-widest mb-0.5">Cajas</span>
                                            <input
                                                type="number"
                                                placeholder="Cant."
                                                value={partida.cantidad_cajas || ''}
                                                onChange={e => actualizarPartida(partida.id, 'cantidad_cajas', parseFloat(e.target.value) || 0)}
                                                className={`${campo} text-center`}
                                            />
                                        </div>
                                    </div>

                                    {/* Fila 2: Lote PT, Remisión y MID */}
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <span className="block text-[9px] font-bold text-white/50 uppercase tracking-widest mb-0.5">Lote PT</span>
                                            <input
                                                type="text"
                                                placeholder="Ej. CH294V261"
                                                value={partida.lote_pt}
                                                onChange={e => actualizarPartida(partida.id, 'lote_pt', e.target.value.toUpperCase())}
                                                className={`${campo} uppercase`}
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[9px] font-bold text-white/50 uppercase tracking-widest mb-0.5">Remisión</span>
                                            <input
                                                type="text"
                                                placeholder="Ej. 132"
                                                value={partida.remision}
                                                onChange={e => actualizarPartida(partida.id, 'remision', e.target.value.toUpperCase())}
                                                className={`${campo} uppercase`}
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[9px] font-bold text-white/50 uppercase tracking-widest mb-0.5">MID</span>
                                            <input
                                                type="text"
                                                placeholder="MID Huerto"
                                                value={partida.mid}
                                                onChange={e => actualizarPartida(partida.id, 'mid', e.target.value.toUpperCase())}
                                                className={`${campo} uppercase`}
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* RESUMEN TOTALES */}
                        <div className="bg-[#001D40] p-3.5 rounded-2xl border border-white/10 flex justify-between items-center text-xs">
                            <div>
                                <span className="text-white/50 uppercase tracking-wider block text-[10px]">Total Pallets</span>
                                <span className="font-black text-white text-sm">{totalPalletsUnicos} pallets</span>
                            </div>
                            <div className="text-right">
                                <span className="text-white/50 uppercase tracking-wider block text-[10px]">Total Cajas Físicas</span>
                                <span className="font-black text-emerald-400 text-sm">{totalCajas} cajas</span>
                            </div>
                        </div>

                        <div className="flex gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setActiveTab(1)}
                                className="w-1/3 bg-olive-600 hover:bg-olive-300/15 text-[#002D62] font-bold py-3 rounded-xl text-xs uppercase tracking-wider transition-all"
                            >
                                Atrás
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (cargaPartidas.length === 0) {
                                        alert("Captura al menos un pallet antes de continuar.");
                                        return;
                                    }
                                    setActiveTab(3);
                                }}
                                className="w-2/3 bg-emerald-500 hover:bg-emerald-600 text-white font-black py-3 rounded-xl text-xs uppercase tracking-wider transition-all shadow-lg"
                            >
                                Siguiente: Fotos
                            </button>
                        </div>
                    </div>
                )}

                {/* PESTAÑA 3: FOTOS */}
                {activeTab === 3 && (
                    <div className="space-y-4">
                        <div className="border-b border-white/10 pb-3">
                            <h2 className="text-lg font-black uppercase tracking-wide text-[#002D62]">Fotografías Obligatorias</h2>
                            <p className="text-[11px] text-[#002D62]">Debes adjuntar las 5 evidencias para activar el envío.</p>
                        </div>

                        <div className="space-y-2.5">
                            {[
                                { key: 'remision', label: '1. Remisión firmada', desc: 'Evidencia en físico legible' },
                                { key: 'termografo', label: '2. Track del chismógrafo', desc: termografo ? `ID: ${termografo}` : 'Sin ID registrado' },
                                { key: 'diesel', label: '3. Nivel de diésel', desc: 'Marcador del tanque' },
                                { key: 'refacciones', label: '4. Refacciones', desc: 'Condición visual' },
                                { key: 'temperatura', label: '5. Display del termo', desc: temperaturaViaje !== '' ? `${temperaturaViaje} °F - ${termoContinuo}` : 'Sin temp' }
                            ].map(item => (
                                <label
                                    key={item.key}
                                    className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition-all ${
                                        fotos[item.key as keyof typeof fotos]
                                            ? 'bg-emerald-500/10 border-emerald-500/40'
                                            : 'bg-[#001D40] border-white/15 hover:border-white/30'
                                    }`}
                                >
                                    <div>
                                        <div className="font-bold text-xs text-white">{item.label}</div>
                                        <div className="text-[10px] text-white/50">{item.desc}</div>
                                    </div>
                                    <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg ${
                                        fotos[item.key as keyof typeof fotos]
                                            ? 'bg-emerald-500 text-white shadow-sm'
                                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                    }`}>
                                        {fotos[item.key as keyof typeof fotos] ? 'Lista ✓' : 'Pendiente'}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                                        className="hidden"
                                        onChange={e => handleFotoChange(item.key as keyof typeof fotos, e.target.files?.[0] || null)}
                                    />
                                </label>
                            ))}
                        </div>

                        <div className="flex gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setActiveTab(2)}
                                className="w-1/3 bg-olive-600 hover:bg-olive-300/15 text-[#002D62] font-bold py-3.5 rounded-xl text-xs uppercase tracking-wider transition-all"
                            >
                                Atrás
                            </button>
                            <button
                                type="submit"
                                disabled={countFotosCargadas() < 5}
                                className={`w-2/3 font-black py-3.5 rounded-xl text-xs uppercase tracking-wider transition-all shadow-xl ${
                                    countFotosCargadas() === 5
                                        ? 'bg-emerald-500 hover:bg-emerald-600 text-[#002D62] shadow-emerald-500/20 cursor-pointer active:scale-98'
                                        : 'bg-[#002D62]/10 text-[#002D62]/30 border border-[#002D62]/5 cursor-not-allowed'
                                }`}
                            >
                                {countFotosCargadas() === 5 ? 'Enviar a Logística' : `Faltan ${5 - countFotosCargadas()} foto(s)`}
                            </button>
                        </div>
                    </div>
                )}
            </form>

            {/* MODAL DE AUDITORÍA CRUZADA */}
            {mostrarModalAuditoria && (
                <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
                    <div className="bg-[#001D40] border border-white/20 rounded-3xl w-full max-w-md p-6 shadow-2xl text-white">
                        <h3 className="text-base font-black uppercase tracking-wide mb-1">Auditoría Cruzada</h3>
                        <p className="text-[11px] text-white/60 mb-4">Resultado del cotejo físico vs archivo Excel.</p>

                        {discrepancias.length === 0 ? (
                            <div className="bg-emerald-500/20 border border-emerald-500/40 p-4 rounded-2xl mb-6">
                                <p className="text-emerald-300 font-bold text-xs leading-relaxed">
                                    ✓ Match Confirmado: Todas las partidas y cajas coinciden con el Layout cargado.
                                </p>
                            </div>
                        ) : (
                            <div className="bg-rose-500/15 border border-rose-500/40 p-4 rounded-2xl mb-6 max-h-56 overflow-y-auto space-y-2">
                                <p className="text-rose-300 font-black text-xs uppercase tracking-wider">Discrepancias Detectadas:</p>
                                <ul className="space-y-1.5">
                                    {discrepancias.map((disc, i) => (
                                        <li key={i} className="text-[11px] text-rose-200 border-b border-rose-500/20 pb-1.5 last:border-0">
                                            • {disc}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setMostrarModalAuditoria(false)}
                                disabled={guardando}
                                className="flex-1 py-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-all"
                            >
                                Regresar
                            </button>
                            <button
                                type="button"
                                onClick={confirmarYGuardar}
                                disabled={guardando}
                                className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-black rounded-xl text-xs uppercase tracking-wider transition-all shadow-lg active:scale-98"
                            >
                                {guardando ? 'Guardando...' : 'Confirmar Envío'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UsaEmbarquesPage;
