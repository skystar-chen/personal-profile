/**
 * EdgeOne Makers Cloud Function：把同源 /api/* 请求反向代理到自建后端（轻量应用服务器）。
 *
 * 路由：仓库根 cloud-functions/api/[[default]].js → 匹配 /api、/api/xxx 多级路径
 * 配置：EdgeOne Makers 控制台 → 项目设置 → 环境变量，新增 API_ORIGIN
 *       （如 https://api.example.com，不要带末尾斜杠）
 * 本地：edgeone makers link 会把控制台环境变量同步到根目录 .env，edgeone makers dev 调试
 *
 * 只放行 GET / HEAD / OPTIONS：当前后端只提供只读查询接口；新增写接口时再放开对应方法。
 */

const ALLOWED_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** 与后端 AllExceptionsFilter 保持同构的错误响应 */
function jsonError(status, message, path) {
  return new Response(
    JSON.stringify({
      statusCode: status,
      message,
      path,
      timestamp: new Date().toISOString(),
    }),
    { status, headers: { 'Content-Type': 'application/json; charset=UTF-8' } }
  );
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = String((env && env.API_ORIGIN) || '')
    .trim()
    .replace(/\/+$/, '');

  if (!origin) {
    return jsonError(500, 'API_ORIGIN is not configured', url.pathname);
  }

  if (!ALLOWED_METHODS.includes(request.method)) {
    const response = jsonError(405, 'Method Not Allowed', url.pathname);
    response.headers.set('Allow', ALLOWED_METHODS.join(', '));
    return response;
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const target = `${origin}${url.pathname}${url.search}`;

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers: { Accept: request.headers.get('Accept') || 'application/json' },
      redirect: 'manual',
    });

    const headers = new Headers();
    const contentType = upstream.headers.get('Content-Type');
    if (contentType) {
      headers.set('Content-Type', contentType);
    }
    const cacheControl = upstream.headers.get('Cache-Control');
    if (cacheControl) {
      headers.set('Cache-Control', cacheControl);
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return jsonError(502, 'Bad Gateway: upstream request failed', url.pathname);
  }
}
