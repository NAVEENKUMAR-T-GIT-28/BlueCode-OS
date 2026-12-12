// Only explicitly completed modules may be mounted. Legacy routers remain on disk.
export const modules = Object.freeze([]);
export function loadModules(app, limiters) {
  for (const module of modules) {
    app.use(`/api${module.path}`, ...(module.rateLimit ? [limiters[module.rateLimit]] : []), module.router);
  }
}
