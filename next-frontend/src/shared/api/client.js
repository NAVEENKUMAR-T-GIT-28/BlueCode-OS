export {API_BASE} from '../../config/ports.js';
import {liveApiEnabled} from '../../config/passive.js';
import {liveBrowserOptions} from '../../config/restricted-browser.js';
import {createIntegrationClient} from './integration.js';
export async function api(path,options) {
 if(!liveApiEnabled||typeof window==='undefined')throw new Error('Live API access is disabled');
 return createIntegrationClient(liveBrowserOptions(window.location.origin,window.fetch.bind(window))).api(path,options);
}
