const ORIGIN = 'https://vladimirpetkovic.github.io';

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', {status: 405, headers: {Allow: 'GET, HEAD'}});
    }
    const url = new URL(request.url);
    if (url.pathname !== '/audiograph' && !url.pathname.startsWith('/audiograph/')) {
      return new Response('Not found', {status: 404});
    }
    if (url.pathname === '/audiograph') {
      url.pathname += '/';
      return Response.redirect(url.toString(), 308);
    }
    const upstream = new URL(url.pathname + url.search, ORIGIN);
    upstream.searchParams.set('__audiograph_refresh', String(Date.now()));
    const headers = new Headers();
    for (const name of ['Accept', 'Range', 'If-Range']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }
    const response = await fetch(upstream, {
      method: request.method, headers, redirect: 'manual',
      cf: {cacheTtl: 0, cacheEverything: false},
    });
    const outputHeaders = new Headers(response.headers);
    outputHeaders.set('Cache-Control', 'no-store');
    outputHeaders.delete('Set-Cookie');
    const location = outputHeaders.get('Location');
    if (location) {
      const target = new URL(location, upstream);
      if (target.origin === ORIGIN && target.pathname.startsWith('/audiograph/')) {
        target.host = url.host;
        target.protocol = url.protocol;
        target.searchParams.delete('__audiograph_refresh');
        outputHeaders.set('Location', target.toString());
      }
    }
    return new Response(response.body, {
      status: response.status, statusText: response.statusText, headers: outputHeaders,
    });
  },
};
