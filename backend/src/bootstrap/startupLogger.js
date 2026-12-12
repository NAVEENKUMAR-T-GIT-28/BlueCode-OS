import { registeredEndpoints } from './routeTracker.js';

const ansi = {
  reset: '\x1b[0m', bold: '\x1b[1m', cyan: '\x1b[36m', magenta: '\x1b[35m', blue: '\x1b[34m',
  brightBlue: '\x1b[94m', green: '\x1b[32m', yellow: '\x1b[33m', orange: '\x1b[38;5;214m',
  red: '\x1b[31m', gray: '\x1b[90m', white: '\x1b[37m', bgBlue: '\x1b[44m', bgGreen: '\x1b[42m', black: '\x1b[30m',
};

function controllerFor(path) {
  const routes = [
    ['/api/health', 'Health'], ['/api/ready', 'Health'], ['/api/auth', 'Auth'],
    ['/api/workspace', 'Workspace'], ['/api/startup', 'Startup'], ['/api/icp', 'ICP'],
    ['/api/prospects', 'Prospects'], ['/api/outreach/track/', 'Mail tracking'], ['/api/mail/track/', 'Mail tracking'], ['/api/mail/auth/', 'Mail auth'], ['/api/outreach', 'Outreach'], ['/api/admin', 'Admin'],
    ['/api/dashboard', 'Analytics'], ['/api/activities', 'Analytics'], ['/api/follow-ups', 'Follow-ups'],
    ['/api/', 'Integrations'],
  ];
  return routes.find(([prefix]) => path.startsWith(prefix))?.[1] || 'App';
}

const color = (enabled, code, value) => enabled ? `${code}${value}${ansi.reset}` : value;
const trim = (value, width) => value.length > width ? `${value.slice(0, width - 3)}...` : value;

export function printStartupSummary(app, config = {}) {
  const env = config.nodeEnv || process.env.NODE_ENV || 'development';
  const port = config.port || process.env.PORT || 4000;
  const dev = env === 'development';
  const useColor = dev && process.env.NO_COLOR === undefined;
  const paint = (code, value) => color(useColor, code, value);
  const widths = [4, 13, 7, 15, 51, 12];
  const segments = widths.map(width => '─'.repeat(width + 2));
  const line = '├' + segments.join('┼') + '┤';
  const top = '┌' + segments.join('┬') + '┐';
  const bottom = '└' + segments.join('┴') + '┘';
  const row = (number, controller, method, resource, path, audience) => {
    const cells = [number, controller, method, resource, path, audience];
    const values = cells.map((cell, index) => trim(String(cell), widths[index]).padEnd(widths[index]));
    values[0] = paint(ansi.gray, values[0]);
    values[1] = paint(ansi.magenta, values[1]);
    values[3] = paint(ansi.cyan, values[3]);
    values[4] = paint(ansi.brightBlue, values[4]);
    const methodColor = { GET: ansi.green, POST: ansi.blue, PUT: ansi.yellow, PATCH: ansi.orange, DELETE: ansi.red }[method] || ansi.white;
    values[2] = paint(methodColor, values[2]);
    console.log(`│ ${values.join(' │ ')} │`);
  };

  console.log(`\n${paint(`${ansi.bgBlue}${ansi.white}${ansi.bold}`, ' 🚀 BlueCode OS REST API Startup Summary ')}`);
  console.log(`${paint(ansi.cyan, 'Environment:     ')}${env}`);
  console.log(`${paint(ansi.cyan, 'Port:            ')}${port}`);
  console.log(`${paint(ansi.cyan, 'App URL:         ')}http://localhost:${port}`);
  console.log(`${paint(ansi.cyan, 'Docs URL:        ')}http://localhost:${port}/openapi.json`);
  console.log(`${paint(ansi.cyan, 'Allowed Origins: ')}${config.corsOrigins?.join(', ') || '(none)'}`);
  if (process.env.SUPABASE_URL) {
    const masked = process.env.SUPABASE_URL.replace(/^(https?:\/\/)[^.]+/, '$1***');
    console.log(`${paint(ansi.cyan, 'Database:        ')}${dev ? paint(ansi.gray, masked) : '<configured>'}`);
  }

  const routes = registeredEndpoints(app)
    .map((route) => ({ ...route, controller: controllerFor(route.path) }))
    .sort((a, b) => a.controller.localeCompare(b.controller) || a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  console.log(`\n${paint(`${ansi.bgGreen}${ansi.black}${ansi.bold}`, ' Registered Routes ')}`);
  console.log(top);
  row('No.', 'Controller', 'Method', 'Resource', 'Path', 'Frontend API');
  console.log(line);
  let previousController = '';
  routes.forEach((route, index) => {
    if (previousController && previousController !== route.controller) console.log(line);
    previousController = route.controller;
    const parts = route.path.split('/').filter(Boolean);
    const resource = parts[1] === 'admin' ? parts[2] || 'admin' : parts[1] || parts[0] || '';
    const internal = route.controller === 'Mail tracking' || route.path === '/api/ready' ||
      ['/api/hunter/*', '/api/email/*', '/api/payments/*'].includes(route.path);
    row(`${index + 1}.`, route.controller, route.method, resource, route.path, internal ? 'Private' : 'Public');
  });
  console.log(bottom);
  console.log('  Public = frontend-facing. Private = background, operational or retired route. Authentication is separate.');
  console.log(paint(ansi.gray, `\n  Total: ${routes.length} endpoints`));
  console.log(`${paint(ansi.yellow, `  Visit API docs at http://localhost:${port}/openapi.json`)}\n`);
}
