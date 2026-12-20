export const STATIC_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export const HTML_CACHE_CONTROL = 'no-cache, no-store, must-revalidate';
export const ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const FILE_EXTENSION_REGEX = /\.[a-zA-Z0-9]{1,10}$/;

export function isStaticAssetPath(pathname: string): boolean {
  if (pathname.startsWith('/assets/')) {
    return true;
  }
  const lastSegment = pathname.split('/').pop() ?? '';
  return FILE_EXTENSION_REGEX.test(lastSegment);
}
