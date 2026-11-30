import { apiTive, obtenerHeadersTive } from './tive-api.ts';

type Coordenadas = { latitude: number; longitude: number };
type UbicacionTive = { id: number; name: string; coordinates?: Coordenadas };
type TramoTive = {
    mode?: string;
    fromLocationId?: number;
    toLocationId?: number;
    fromCoordinates?: Coordenadas;
    toCoordinates?: Coordenadas;
};
type PlantillaTive = { shipmentTemplateId: string | number | null; name: string; shipmentLegs?: TramoTive[] };

async function listar<T>(recurso: 'Locations' | 'ShipmentTemplates', headers: HeadersInit): Promise<T[]> {
    const registros: T[] = [];
    const pageSize = 50;
    const signal = AbortSignal.timeout(20000);
    for (let page = 1; ; page++) {
        const query = new URLSearchParams({ PageSize: String(pageSize), PageNumber: String(page) });
        if (recurso === 'Locations') query.set('OnlySavedLocations', 'true');
        const response = await fetch(`${apiTive}/${recurso}?${query}`, { headers, signal });
        if (!response.ok) throw new Error(`${recurso}_${response.status}`);
        const { data, totalRecords, pageNumber } = await response.json();
        if (!Array.isArray(data) || (pageNumber != null && pageNumber !== page)) throw new Error(`${recurso}_respuesta_invalida`);
        registros.push(...data);
        if (!data.length || (typeof totalRecords === 'number' ? registros.length >= totalRecords : data.length < pageSize)) {
            return registros;
        }
    }
}

function idUbicacion(ubicaciones: UbicacionTive[], id: number | undefined, punto?: Coordenadas) {
    if (id != null) return ubicaciones.some(ubicacion => ubicacion.id === id) ? id : null;
    if (!punto || !Number.isFinite(punto.latitude) || !Number.isFinite(punto.longitude)) return null;
    const coincidencias = ubicaciones.filter(({ coordinates }) =>
        coordinates?.latitude === punto.latitude && coordinates.longitude === punto.longitude);
    return coincidencias.length === 1 ? coincidencias[0].id : null;
}

export async function cargarCatalogosTive() {
    const headers = await obtenerHeadersTive();
    const [resultadoUbicaciones, resultadoPlantillas] = await Promise.allSettled([
        listar<UbicacionTive>('Locations', headers),
        listar<PlantillaTive>('ShipmentTemplates', headers),
    ]);
    if (resultadoUbicaciones.status === 'rejected' && resultadoPlantillas.status === 'rejected') {
        throw new Error('catalogos_tive_no_disponibles');
    }
    const ubicaciones = resultadoUbicaciones.status === 'fulfilled'
        ? resultadoUbicaciones.value.filter(item => Number.isInteger(item?.id) && item.id > 0 && typeof item.name === 'string')
        : null;
    return {
        ubicaciones: ubicaciones?.map(({ id, name }) => ({ id, nombre: name })) ?? null,
        plantillas: resultadoPlantillas.status === 'fulfilled' ? resultadoPlantillas.value.flatMap(item => {
            const idTive = item?.shipmentTemplateId;
            const id = typeof idTive === 'string' ? idTive.trim()
                : typeof idTive === 'number' && Number.isSafeInteger(idTive) && idTive > 0 ? String(idTive) : '';
            if (!id || typeof item.name !== 'string' || !item.name.trim()) return [];
            const { name, shipmentLegs } = item;
            const tramo = shipmentLegs?.length === 1 ? shipmentLegs[0] : null;
            const modo = tramo?.mode === 'Road' || tramo?.mode === 'Ocean' || tramo?.mode === 'Air' ? tramo.mode : null;
            return [{
                id,
                nombre: name,
                modo,
                origen: tramo && ubicaciones ? idUbicacion(ubicaciones, tramo.fromLocationId, tramo.fromCoordinates) : null,
                destino: tramo && ubicaciones ? idUbicacion(ubicaciones, tramo.toLocationId, tramo.toCoordinates) : null,
            }];
        }) : null,
    };
}
