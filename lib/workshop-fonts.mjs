// Only versioned, bundled font assets are public; application routes remain private.
export const isWorkshopFontAsset=path=>/^\/fonts\/misans-v4\.003\/(?:misans\.css|NOTICE\.txt|LICENSE\.pdf|(?:regular|medium|demibold|bold)-\d+\.woff2)$/.test(path);
export function cacheWorkshopFont(headers){
  headers.set('Cache-Control','public, max-age=31536000, immutable');
  headers.set('CDN-Cache-Control','public, max-age=31536000');
  headers.delete('Vary');
}
