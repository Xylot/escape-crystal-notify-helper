// Decoded wiki map tiles, for comparing a location's chunk across maps
// (see core/layout-check.mjs). The wiki's tiles allow cross-origin reads.
const cache = new Map<string, Promise<ImageData | null>>();

/**
 * A tile's pixels, or null when the wiki has no image there (404). Any other
 * failure throws, so a network problem is never mistaken for an empty square.
 * The wiki's 404 page has no CORS header, so in a browser a missing tile
 * fails like a network error does: a failed fetch is reported as `blocked`
 * and the caller decides (see markMovedLocations).
 */
export function tilePixels(url: string): Promise<ImageData | null> {
  let pixels = cache.get(url);
  if (!pixels) {
    pixels = (async () => {
      // Public tiles: never send editor or GitHub credentials.
      let response: Response;
      try { response = await fetch(url, {mode: 'cors', credentials: 'omit', signal: AbortSignal.timeout(20000)}); }
      // A timeout isn't a 404: only an outright refusal counts as blocked.
      catch (error) { throw Object.assign(new Error(`Map tile unreadable: ${(error as Error).message}`), {blocked: (error as Error).name === 'TypeError'}); }
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Map tile: HTTP ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
      if (!context) { bitmap.close(); throw new Error('Map tile: no canvas'); }
      context.drawImage(bitmap, 0, 0); bitmap.close();
      return context.getImageData(0, 0, canvas.width, canvas.height);
    })();
    pixels.catch(() => cache.delete(url));
    cache.set(url, pixels);
  }
  return pixels;
}
