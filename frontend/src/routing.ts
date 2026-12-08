export type TravelMode = 'driving' | 'walking';

export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface CalculatedRoute {
  coordinates: Array<[number, number]>;
  distanceMeters: number;
  durationSeconds: number;
}

const routeServices: Record<TravelMode, string> = {
  driving: 'https://routing.openstreetmap.de/routed-car',
  walking: 'https://routing.openstreetmap.de/routed-foot',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseRouteResponse(payload: unknown): CalculatedRoute {
  if (!isRecord(payload)) throw new Error('Data rute dari layanan tidak valid.');
  if (payload.code !== 'Ok') {
    if (payload.code === 'NoRoute') throw new Error('Rute tidak ditemukan untuk titik awal dan tujuan ini.');
    throw new Error('Layanan perutean tidak dapat membuat rute saat ini.');
  }
  if (!Array.isArray(payload.routes) || !isRecord(payload.routes[0])) {
    throw new Error('Layanan perutean tidak mengembalikan jalur.');
  }

  const route = payload.routes[0];
  const geometry = route.geometry;
  if (!isRecord(geometry) || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) {
    throw new Error('Jalur rute yang diterima tidak lengkap.');
  }

  const coordinates: Array<[number, number]> = [];
  for (const point of geometry.coordinates) {
    if (!Array.isArray(point) || point.length < 2) throw new Error('Koordinat jalur rute tidak valid.');
    const longitude = point[0];
    const latitude = point[1];
    if (
      typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    ) {
      throw new Error('Koordinat jalur rute berada di luar jangkauan.');
    }
    coordinates.push([latitude, longitude]);
  }

  if (
    typeof route.distance !== 'number' || !Number.isFinite(route.distance) || route.distance < 0 ||
    typeof route.duration !== 'number' || !Number.isFinite(route.duration) || route.duration < 0
  ) {
    throw new Error('Jarak atau durasi rute tidak valid.');
  }

  return { coordinates, distanceMeters: route.distance, durationSeconds: route.duration };
}

export async function fetchRoute(
  origin: RoutePoint,
  destination: RoutePoint,
  mode: TravelMode,
  signal?: AbortSignal,
): Promise<CalculatedRoute> {
  const baseUrl = routeServices[mode];
  const coordinates = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const url = `${baseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error('Layanan peta rute tidak dapat dihubungi. Periksa koneksi internet lalu coba lagi.');
  }

  if (!response.ok) {
    throw new Error(`Layanan peta rute merespons dengan status ${response.status}. Coba lagi nanti.`);
  }

  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error('Layanan peta rute mengirim data yang tidak dapat dibaca.');
  }
  return parseRouteResponse(payload);
}
