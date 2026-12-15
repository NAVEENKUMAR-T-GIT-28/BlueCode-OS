import {browserMode} from './src/config/restricted-browser.js';
browserMode({restricted:process.env.NEXT_PUBLIC_BLUECODE_RESTRICTED,
 fixture:process.env.NEXT_PUBLIC_BLUECODE_FIXTURE,live:process.env.NEXT_PUBLIC_BLUECODE_LIVE,development:process.env.NODE_ENV==='development'});
export default { poweredByHeader: false, output: 'export', images: { unoptimized: true } };
