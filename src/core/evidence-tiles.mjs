import { regionTileUrl, squareTileSources, wikiRegionTileUrl } from './coordinates.mjs';
import { mapContext } from './pr-evidence.mjs';

export async function evidenceTile(region, value, proxy, fetcher=fetch) {
  const context=mapContext(value);
  // The same order the editor's maps use: the world map, then the location's own map.
  const contexts=context.tiles?squareTileSources(context.tiles).map(tiles=>({...context,tiles})):[context];
  const urlFor=c=>c.tiles?wikiRegionTileUrl(region,c.tiles,c.plane):regionTileUrl(region,c.plane);
  async function image(response) {
    if(!response.ok)throw new Error(`HTTP ${response.status}`);
    if(!/^image\/(png|webp)(;|$)/i.test(response.headers.get('content-type')||''))throw new Error('Invalid map image type');
    if(Number(response.headers.get('content-length'))>2000000)throw new Error('Map image too large');
    const blob=await response.blob();
    if(!blob.size||blob.size>2000000)throw new Error('Invalid map image size');
    return blob;
  }
  let directError,proxyError;
  // Public tiles explicitly permit CORS. Never send editor or GitHub credentials.
  for(const c of contexts){
    try{return await image(await fetcher(urlFor(c),{mode:'cors',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)}));}
    catch(error){directError??=error;}
  }
  for(const c of contexts){
    try{return await image(await proxy(region,c));}
    catch(error){proxyError??=error;}
  }
  throw new Error(`Map tile ${region} on plane ${context.plane} could not be downloaded. Browser: ${directError.message}. Backend: ${proxyError.message}. Retry before submitting.`);
}
