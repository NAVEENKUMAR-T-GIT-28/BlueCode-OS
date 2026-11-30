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
  if (!source || layer.regexp.fast_slash) return '';
  const suffix = String.raw`\/?(?=\/|$)`;
  if (!source.startsWith('^') || !source.endsWith(suffix)) return '';
  const path = source.slice(1, -suffix.length).replaceAll('\\/', '/');
  return /^\/[\w/-]+$/.test(path) ? path : '';
}

function collect(router, basePath, endpoints) {
  for (const layer of router.stack) {
    if (layer.route) {
      const paths = joinPath(basePath, layer.route.path);
      for (const method of Object.keys(layer.route.methods || {}).filter((name) => layer.route.methods[name])) {
        for (const path of paths) {
          const verb = method === '_all' ? 'ALL' : method.toUpperCase();
          endpoints.set(`${verb} ${path}`, { method: verb, path });
        }
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      collect(layer.handle, joinPath(basePath, mountPath(layer)), endpoints);
    }
  }
}

export function registeredEndpoints(app) {
  const endpoints = new Map();
  if (app._router) collect(app._router, '', endpoints);
  return [...endpoints.values()];
}
