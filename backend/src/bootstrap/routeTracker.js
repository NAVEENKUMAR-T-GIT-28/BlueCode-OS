/** Capture Express route metadata for the startup summary. */
export const endpoints = [];

const tracked = new WeakMap();
const methods = ['get', 'post', 'put', 'patch', 'delete', 'all'];

function joinPath(basePath, routePath) {
  const bases = Array.isArray(basePath) ? basePath : [basePath];
  const paths = Array.isArray(routePath) ? routePath : [routePath];
  return bases.flatMap((base) => paths.map((path) => {
    const joined = `${String(base || '').replace(/\/$/, '')}/${String(path === '/' ? '' : path || '').replace(/^\//, '')}`;
    return joined.replace(/\/{2,}/g, '/') || '/';
  }));
}

function mountPath(layer) {
  // Express 4 stores a compiled RegExp for router mounts. Decode its common
  // literal path form while leaving parameterized mounts represented safely.
  const source = layer.regexp?.source;
  if (!source) return '';
  let path = source.replace(/^\^/, '').replace(/\\\/?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
  path = path.replace(/\\d\+|\[\^/g, (match) => match);
  if (path.includes('(?=') || path.includes('(?:')) return '';
  return path.replace(/\/?\$$/, '').replace(/\/$/, '');
}

function collect(router, basePath, seen) {
  if (!router?.stack) return;
  const key = `${basePath}`;
  const knownBases = seen.get(router) || new Set();
  if (knownBases.has(key)) return;
  knownBases.add(key);
  seen.set(router, knownBases);

  for (const layer of router.stack) {
    if (layer.route) {
      const paths = joinPath(basePath, layer.route.path);
      const handler = layer.route.stack?.at(-1)?.handle;
      for (const method of Object.keys(layer.route.methods || {}).filter((name) => layer.route.methods[name])) {
        for (const path of paths) {
          if (!endpoints.some((item) => item.method === method.toUpperCase() && item.path === path)) {
            endpoints.push({ method: method.toUpperCase(), path, action: handler?.name || 'anonymous' });
          }
        }
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      collect(layer.handle, joinPath(basePath, mountPath(layer)), seen);
    }
  }
}

export function trackRouter(router, basePath = '') {
  collect(router, basePath, new WeakMap());
  for (const method of methods) {
    const original = router?.[method];
    if (typeof original !== 'function' || original.__routeTrackerWrapped) continue;
    const wrapped = function (path, ...handlers) {
      const handler = handlers.at(-1);
      for (const fullPath of joinPath(basePath, path)) {
        endpoints.push({ method: method.toUpperCase(), path: fullPath, action: handler?.name || 'anonymous' });
      }
      return original.call(this, path, ...handlers);
    };
    wrapped.__routeTrackerWrapped = true;
    router[method] = wrapped;
  }
  return router;
}
