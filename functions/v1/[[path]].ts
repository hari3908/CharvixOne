interface PagesBindings {
  API_ORIGIN?: string;
}

interface PagesRequestContext {
  request: Request;
  env: PagesBindings;
}

export async function onRequest({ request, env }: PagesRequestContext): Promise<Response> {
  if (!env.API_ORIGIN) {
    return Response.json({ error: 'The API origin is not configured.' }, { status: 503 });
  }

  let apiOrigin: URL;
  try {
    apiOrigin = new URL(env.API_ORIGIN);
  } catch {
    return Response.json({ error: 'The API origin is invalid.' }, { status: 503 });
  }

  if (
    apiOrigin.protocol !== 'https:'
    || apiOrigin.username
    || apiOrigin.password
    || apiOrigin.pathname !== '/'
    || apiOrigin.search
    || apiOrigin.hash
  ) {
    return Response.json({ error: 'The API origin must be a public HTTPS origin.' }, { status: 503 });
  }

  const incomingUrl = new URL(request.url);
  const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, apiOrigin.origin);
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('origin');

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  try {
    const upstream = await fetch(upstreamUrl, init);
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  } catch (error) {
    console.error('API proxy request failed:', error);
    return Response.json({ error: 'The API service is temporarily unavailable.' }, { status: 502 });
  }
}
