import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Test helper: serve public/samples/* from disk for the runtime fetch() calls
 * made by the sample data layer. Keeps jsdom tests on real M0 ELF artifacts.
 */
export function createSampleFetch() {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const cleanUrl = rawUrl.split(/[?#]/)[0];
    const marker = '/samples/';
    const markerIndex = cleanUrl.indexOf(marker);
    const relative =
      markerIndex >= 0
        ? cleanUrl.slice(markerIndex + marker.length)
        : cleanUrl.startsWith('samples/')
          ? cleanUrl.slice('samples/'.length)
          : cleanUrl.replace(/^\.?\//, '');
    const file = path.resolve(process.cwd(), 'public/samples', decodeURIComponent(relative));
    if (!existsSync(file)) {
      const notFound = {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: async () => {
          throw new Error(`sample fixture not found: ${relative}`);
        },
        arrayBuffer: async () => {
          throw new Error(`sample fixture not found: ${relative}`);
        },
      };
      return notFound as unknown as Response;
    }
    const buffer = readFileSync(file);
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => JSON.parse(buffer.toString('utf8')) as unknown,
      arrayBuffer: async () =>
        buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
      text: async () => buffer.toString('utf8'),
    } as unknown as Response;
  };
}
