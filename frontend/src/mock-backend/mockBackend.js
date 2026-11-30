import demoJson from "./demoData.json";
import { allInitialOutreach, initialActivities } from "../data/mockData";

const STORAGE_KEY = "bluecode_demo_db";
const SESSION_KEY = "bluecode_demo_session";

function getStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn("Failed to load demo store from localStorage:", err);
  }

  // Initial fresh state
  const initial = {
    user: demoJson.user,
    workspace: {
      ...demoJson.workspace,
      prospects: [],
      outreach: allInitialOutreach,
      activities: initialActivities,
    },
    subscription: demoJson.subscription,
  };
  saveStore(initial);
  return initial;
}

function saveStore(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn("Failed to save demo store to localStorage:", err);
  }
}

export function handleMockApi(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? (typeof options.body === "string" ? JSON.parse(options.body) : options.body) : {};
  const cleanPath = path.split("?")[0];
  const store = getStore();

  // 1. Auth check: /auth/me
  if (cleanPath === "/auth/me") {
    const session = localStorage.getItem(SESSION_KEY);
    if (!session && !store.user) {
      const err = new Error("Sign in required");
      err.status = 401;
      return Promise.reject(err);
    }
    const currentUser = session ? JSON.parse(session) : store.user;
    return Promise.resolve({ user: currentUser });
  }

  // 2. Auth register: /auth/register
  if (cleanPath === "/auth/register" && method === "POST") {
    const newUser = {
      id: "user-" + Date.now(),
      name: body.name || "Founder",
      email: body.email || "founder@example.com",
    };
    store.user = newUser;
    store.workspace.account = { name: newUser.name, email: newUser.email };
    store.workspace.accountCreated = true;
    store.workspace.setupComplete = false;
    saveStore(store);
    localStorage.setItem(SESSION_KEY, JSON.stringify(newUser));
    return Promise.resolve({ user: newUser });
  }

  // 3. Auth login: /auth/login
  if (cleanPath === "/auth/login" && method === "POST") {
    const user = {
      id: store.user?.id || "demo-founder-1",
      name: store.user?.name || (body.email ? body.email.split("@")[0] : "Founder"),
      email: body.email || store.user?.email || "founder@example.com",
    };
    store.user = user;
    saveStore(store);
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    return Promise.resolve({ user });
  }

  // 4. Auth logout: /auth/logout
  if (cleanPath === "/auth/logout") {
    localStorage.removeItem(SESSION_KEY);
    return Promise.resolve({ ok: true });
  }

  if (cleanPath === "/prospects" && method === "GET") {
    return Promise.resolve({ data: [], total: 0, page: 1, limit: 100 });
  }

  if (cleanPath === "/outreach" && method === "GET") return { outreach: [], total: 0 };
  if (cleanPath === "/integrations/status") return { email: { mode: "GMAIL_API", configured: false, connected: false }, hunter: { configured: false }, connections: [] };
  if (/^\/(mail\/auth|outreach\/messages)(\/|$)/.test(cleanPath)) throw new Error("Live Gmail requires the BlueCode backend.");

  // 5. Get workspace: /workspace
  if (cleanPath === "/workspace" && method === "GET") {
    const { prospects, ...workspace } = store.workspace;
    if (new URLSearchParams(path.split("?")[1]).get("includeProspects") === "true") workspace.prospects = [];
    return Promise.resolve({ data: workspace });
  }

  // 6. Update workspace: /workspace
  if (cleanPath === "/workspace" && method === "PUT") {
    if (body.data) {
      store.workspace = { ...store.workspace, ...body.data };
      saveStore(store);
    }
    return Promise.resolve({ ok: true });
  }

  // 7. Subscription: /subscription
  if (cleanPath === "/subscription") {
    return Promise.resolve(store.subscription);
  }

  // 8. Health check: /health
  if (cleanPath === "/health") {
    return Promise.resolve({ ok: true, demo: true });
  }

  // Default fallback for any other requests in demo mode
  return Promise.resolve({ ok: true });
}
