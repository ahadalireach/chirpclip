// Runs on Cloudflare for the home page and Google's ownership file only (see _routes.json); every other file is served without it.
// It gives the page as Markdown to those who ask for that (Accept: text/markdown) and points to the files for assistants.
// If it could not run, _headers still gives the page the headers it needs.
const LINKS = [
  '</.well-known/ai-catalog.json>; rel="ai-catalog"',
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</index.md>; rel="alternate"; type="text/markdown"',
  '</sitemap.xml>; rel="sitemap"',
].join(', ');

/** How much a kind of file is wanted, 0 to 1. Only an exact mention counts: a browser's wildcard is not a wish for Markdown. */
function wish(accept, type) {
  for (const part of accept.toLowerCase().split(',')) {
    const [name, ...rest] = part.split(';').map((s) => s.trim());
    if (name !== type) continue;
    const q = rest.find((s) => s.startsWith('q='));
    return q ? Number(q.slice(2)) || 0 : 1;
  }
  return 0;
}

export default {
  async fetch(request, env) {
    // The host redirects "name.html" to "name". Google wants its file at the exact address, so it is answered in place.
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('.html')) return env.ASSETS.fetch(new Request(new URL(pathname.slice(0, -5), request.url), request));

    const accept = request.headers.get('Accept') ?? '';
    const reading = request.method === 'GET' || request.method === 'HEAD';
    const markdown = wish(accept, 'text/markdown');
    const asMarkdown = reading && markdown > 0 && markdown >= wish(accept, 'text/html');
    const found = await env.ASSETS.fetch(asMarkdown ? new Request(new URL('/index.md', request.url), request) : request);
    const response = new Response(found.body, found);
    const { headers } = response;
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Vary', 'Accept');
    headers.set('Link', LINKS);
    if (asMarkdown) headers.set('Content-Type', 'text/markdown; charset=utf-8');
    return response;
  },
};
