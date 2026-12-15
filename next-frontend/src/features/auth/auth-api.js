import { api } from '../../shared/api/client.js';
import { session } from '../../shared/api/session.js';
export const post = (path, data) => api(path, {method:'POST', body:JSON.stringify(data)});
export const clearSession = () => session.clear();
