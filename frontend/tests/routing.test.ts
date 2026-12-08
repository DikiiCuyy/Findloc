import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchRoute, parseRouteResponse } from '../src/routing.ts';

const sampleRoute = {
  code: 'Ok',
  routes: [{
    distance: 1250,
    duration: 420,
    geometry: { coordinates: [[106.1, -2.07], [106.102, -2.072]] },
  }],
};

test('parses OSRM GeoJSON coordinates into Leaflet latitude-longitude order', () => {
  assert.deepEqual(parseRouteResponse(sampleRoute), {
    coordinates: [[-2.07, 106.1], [-2.072, 106.102]],
    distanceMeters: 1250,
    durationSeconds: 420,
  });
});

test('reports no-route and malformed geometry responses explicitly', () => {
  assert.throws(() => parseRouteResponse({ code: 'NoRoute', routes: [] }), /Rute tidak ditemukan/);
  assert.throws(() => parseRouteResponse({
    code: 'Ok',
    routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[106, -2], [181, -2]] } }],
  }), /di luar jangkauan/);
});

test('requests the selected public OSRM-compatible driving or foot profile', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input) => {
    requestedUrls.push(String(input));
    return new Response(JSON.stringify(sampleRoute), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const origin = { latitude: -2.07, longitude: 106.1 };
    const destination = { latitude: -2.072, longitude: 106.102 };
    await fetchRoute(origin, destination, 'driving');
    await fetchRoute(origin, destination, 'walking');
    assert.match(requestedUrls[0] ?? '', /routed-car\/route\/v1\/driving/);
    assert.match(requestedUrls[1] ?? '', /routed-foot\/route\/v1\/driving/);
    assert.match(requestedUrls[0] ?? '', /106\.1,-2\.07;106\.102,-2\.072/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
