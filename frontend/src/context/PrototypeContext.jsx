
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  allInitialOutreach,
  initialActivities
} from "../data/mockData";
import { api } from "../api";

export const PrototypeContext = createContext(null);
const STORAGE_KEY = "aiSalesCopilotPrototypeV1";

const DEFAULT_FOUNDER_NAME = "";
const SALES_OBJECTIVE = "Book Qualified Discovery Conversations";

// Normalize current and legacy ICP shapes so custom criteria survive refreshes
// and remain available to the Step 3 review screen.
const normalizeIcpRecord = record => {
  if (!record || typeof record !== "object") return null;
  const nested = record.discoveryCriteria || {};
  const industries = Array.isArray(record.industries) && record.industries.length
    ? record.industries
    : (Array.isArray(nested.industry) ? nested.industry : Array.isArray(nested.industries) ? nested.industries : []);
  const roles = Array.isArray(record.roles) && record.roles.length
    ? record.roles
    : (Array.isArray(nested.decisionMakerRoles) ? nested.decisionMakerRoles : Array.isArray(nested.roles) ? nested.roles : []);
  return {
    ...record,
    industries: [...new Set(industries.map(value => String(value).trim()).filter(Boolean))],
    roles: [...new Set(roles.map(value => String(value).trim()).filter(Boolean))],
    objective: SALES_OBJECTIVE,
    discoveryCriteria: {
      ...nested,
      industry: [...new Set(industries.map(value => String(value).trim()).filter(Boolean))],
      decisionMakerRoles: [...new Set(roles.map(value => String(value).trim()).filter(Boolean))]
    }
  };
};

const defaultState = {
  account: {
    name: DEFAULT_FOUNDER_NAME,
    email: "founder@example.com"
  },
  startup: {
    companyName: "",
    website: "",
    product: "",
    problemSolved: "",
    geography: "India",
    documents: [],
    objective: SALES_OBJECTIVE,

    // Demo access for reports
    trialCompleted: true,
    completedBillingMonths: 1
  },
  icp: null,
  icpDraft: null,
  prospects: [],
  outreach: allInitialOutreach,
  activities: initialActivities,
  bookingUrl: "",
  selectedPlan: "Starter",
  notificationPreferences: {},
  accountCreated: false,
  selectedProspectId: "p1",
  setupComplete: false,
  icpApproved: false
};

const addActivity = (activities, title, detail, kind = "mail") => [
  {
    id: Date.now(),
    title,
    detail,
    time: "Just now",
    kind
  },
  ...activities
];

// Convert the old username-style display name to the founder's name.
const normalizeFounderName = (name, email = "") => {
  const trimmedName = typeof name === "string" ? name.trim().replace(/\\s+/g, " ") : "";
  const emailLocalPart = String(email || "").split("@")[0].trim().toLowerCase();
  const looksLikeUsername =
    /\\d/.test(trimmedName) ||
    /[._-]/.test(trimmedName) ||
    (emailLocalPart && trimmedName.toLowerCase() === emailLocalPart);

  if (!trimmedName || looksLikeUsername) {
    return DEFAULT_FOUNDER_NAME;
  }

  return trimmedName;
};

const personalizeFounderName = (body, founderName) => {
  if (typeof body !== "string") return body;

  const safeName = normalizeFounderName(founderName);

  return body
    .replace(/\[Founder name\]/gi, safeName);
};


async function loadProspects() {
  const rows = [];
  let page = 1;
  while (true) {
    const result = await api(`/prospects?view=ui&limit=100&page=${page}`);
    rows.push(...result.data);
    if (!result.data.length || rows.length >= result.total) return rows;
    page += 1;
  }
}

export function PrototypeProvider({ children, previewMode = false, noWorkspace = false }) {
  const empty = () => ({ ...defaultState, account: {name:'',email:''}, startup: {...defaultState.startup, trialCompleted:false, completedBillingMonths:0}, prospects:[], outreach:[], activities:[], selectedProspectId:null });
  const [state, setState] = useState(() => previewMode ? defaultState : empty());
  const [hydrated, setHydrated] = useState(previewMode || noWorkspace);
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const savedWorkspace = useRef(null);
  const savedProspects = useRef(new WeakSet());
  useEffect(() => {
    if (previewMode || noWorkspace) return undefined;
    let active = true;
    Promise.all([api('/workspace'), loadProspects()]).then(([{data}, prospects]) => {
      if (!active) return;
      const base = empty();
      const initial = {...base,...data, prospects, startup:{...base.startup,...data.startup}, icp:normalizeIcpRecord(data.icp), icpDraft:normalizeIcpRecord(data.icpDraft)};
      savedWorkspace.current = initial;
      savedProspects.current = new WeakSet(prospects);
      setState(initial);
      setSaveStatus('Saved');
      setHydrated(true);
    }).catch(err => { if(active) setLoadError(err.message); });
    return () => {active=false;};
  }, [previewMode, noWorkspace]);
  useEffect(() => {
    if (!hydrated || previewMode || noWorkspace) return;
    const { prospects, ...workspace } = state;
    const edited = prospects.filter(p => !savedProspects.current.has(p));
    if (!edited.length && Object.keys(workspace).every(key => workspace[key] === savedWorkspace.current?.[key])) return;
    setSaveStatus('Saving…');
    const timeout = setTimeout(() => {
      api('/workspace',{method:'PUT',body:JSON.stringify({data:{...workspace, outreach: workspace.outreach === savedWorkspace.current?.outreach ? undefined : workspace.outreach.filter(o => !savedWorkspace.current?.outreach?.includes(o)), ...(edited.length && { prospects: edited })}})}).then(()=>{
        savedWorkspace.current = state;
        edited.forEach(p => savedProspects.current.add(p));
        setSaveStatus('Saved');
      }).catch(err=>setSaveStatus('Save failed: '+err.message));
    }, 500);
    return ()=>clearTimeout(timeout);
  }, [state,hydrated,previewMode,noWorkspace]);

  const actions = useMemo(
    () => ({
      updateAccount: account =>
        setState(s => {
          const updatedAccount = {
            ...s.account,
            ...account
          };

          const founderName = import.meta.env.VITE_USE_MOCK === "true" ? String(updatedAccount.name || "Founder").trim() : normalizeFounderName(
            updatedAccount.name,
            updatedAccount.email
          );

          updatedAccount.name = founderName;

          return {
            ...s,
            account: updatedAccount,
            outreach: s.outreach.map(item => ({
              ...item,
              body: personalizeFounderName(
                item.body,
                founderName
              )
            }))
          };
        }),

      markAccountCreated: () =>
        setState(s => ({
          ...s,
          accountCreated: true
        })),
      startOnboarding: () =>
  setState(s => ({
    ...s,
    accountCreated: true,
    startup: { ...defaultState.startup, objective: SALES_OBJECTIVE, documents: [] },
    setupComplete: false,
    icp: null,
    icpDraft: null,
    icpApproved: false,
    bookingUrl: ""
  })),

      updateNotificationPreferences: notificationPreferences => setState(s=>({...s,notificationPreferences})),
      selectPlan: selectedPlan =>
        setState(s => ({
          ...s,
          selectedPlan
        })),

      updateStartup: startup =>
        setState(s => ({
          ...s,
          startup: {
            ...s.startup,
            ...startup,
            objective: SALES_OBJECTIVE,
            documents: Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []
          },
          icp: s.icp ? {
            ...s.icp,
            companyDocuments: (Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          } : s.icp,
          icpDraft: s.icpDraft ? {
            ...s.icpDraft,
            companyDocuments: (Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          } : s.icpDraft
        })),

      saveStartup: startup =>
        setState(s => ({
          ...s,
          startup: {
            ...s.startup,
            ...startup,
            objective: SALES_OBJECTIVE,
            documents: Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []
          },
          icp: s.icp ? {
            ...s.icp,
            companyDocuments: (Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          } : s.icp,
          icpDraft: s.icpDraft ? {
            ...s.icpDraft,
            companyDocuments: (Array.isArray(startup.documents)
              ? startup.documents
              : s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          } : s.icpDraft,
          setupComplete: true
        })),

      updateIcpDraft: icpDraft =>
        setState(s => ({
          ...s,
          icpDraft: {
            ...normalizeIcpRecord({ ...(s.icpDraft || {}), ...icpDraft }),
            companyDocuments: (s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          }
        })),

      saveIcp: icp =>
        setState(s => ({
          ...s,
          icp: {
            ...normalizeIcpRecord(icp),
            companyDocuments: (s.startup.documents || []).map(({ id, name, type, size, category }) => ({ id, name, type, size, category }))
          },
          icpDraft: null,
          icpApproved: false
        })),

      approveIcp: () =>
        setState(s => ({
          ...s,
          icpDraft: null,
          icpApproved: true,
          activities: addActivity(
            s.activities,
            "ICP approved",
            "Your approved ICP is now used for this demo workflow.",
            "check"
          )
        })),

      refreshProspects: async () => {
        const records = await loadProspects();
        records.forEach(p => savedProspects.current.add(p));
        setState(s => {
          const local = new Map(s.prospects.filter(p => !savedProspects.current.has(p)).map(p => [p.id, p]));
          const ids = new Set(records.map(p => p.id));
          return {...s, prospects: [...records.map(p => local.get(p.id) || p), ...[...local.values()].filter(p => !ids.has(p.id))]};
        });
      },
      updateProspectContact: (id, contact) => setState(s=>({...s,prospects:s.prospects.map(p=>p.id===id?{...p,person:contact.name,role:contact.position,email:contact.email,contactConfidence:contact.confidence,contactRetrievedAt:new Date().toISOString()}:p)})),
      selectProspect: id =>
        setState(s => ({
          ...s,
          selectedProspectId: id
        })),

      updateProspectStatus: (id, status) =>
        setState(s => ({
          ...s,
          prospects: s.prospects.map(p =>
            p.id === id
              ? {
                  ...p,
                  status,
                  stageAgeDays: 0
                }
              : p
          )
        })),

      updateBookingUrl: bookingUrl =>
        setState(s => ({
          ...s,
          bookingUrl
        })),

      markBookingLinkSentDemo: id =>
        setState(s => {
          const item = s.outreach.find(
            o => o.id === id
          );

          if (!item) return s;

          const sentAt = new Date().toISOString();

          return {
            ...s,
            outreach: s.outreach.map(o =>
              o.id === id
                ? {
                    ...o,
                    bookingLinkSent: true,
                    bookingLinkSentAt: sentAt,
                    status: "Booking link sent (demo)"
                  }
                : o
            ),
            prospects: s.prospects.map(p =>
              p.id === item.prospectId
                ? {
                    ...p,
                    bookingLinkSent: true,
                    bookingLinkSentAt: sentAt,
                    status: "Booking link sent"
                  }
                : p
            ),
            activities: addActivity(
              s.activities,
              "Booking link recorded (demo)",
              `Booking link action recorded for ${item.company}. No real email was sent.`,
              "mail"
            )
          };
        }),

      markFollowUpSentDemo: prospectId =>
        setState(s => {
          const prospect = s.prospects.find(
            p => p.id === prospectId
          );

          if (!prospect) return s;

          const existing = Array.isArray(prospect.followUps)
            ? prospect.followUps
            : [];

          const count = Math.max(
            existing.length,
            Number(prospect.followUpCount) || 0,
            prospect.followUp2Sent
              ? 2
              : prospect.followUp1Sent
                ? 1
                : 0
          );

          const status = String(
            prospect.status || ""
          ).toLowerCase();

          const intent = String(
            prospect.replyIntent || prospect.intent || ""
          ).toLowerCase();

          const stopped =
            prospect.meetingBooked === true ||
            prospect.bookingLinkSent === true ||
            [
              "not interested",
              "rejected",
              "do not contact"
            ].includes(status) ||
            ["negative", "unsubscribe"].includes(intent) || prospect.replyReceived === true;

          if (stopped || count >= 2) return s;

          const number = count + 1;

          const followUp = {
            number,
            sentAt: new Date().toISOString(),
            demo: true
          };

          return {
            ...s,
            prospects: s.prospects.map(p =>
              p.id === prospectId
                ? {
                    ...p,
                    followUps: [...existing, followUp],
                    followUpCount: number,
                    followUp1Sent: number >= 1,
                    followUp2Sent: number >= 2,
                    status: `Follow-up ${number} recorded (demo)`
                  }
                : p
            ),
            outreach: s.outreach.map(o =>
              o.prospectId === prospectId
                ? {
                    ...o,
                    followUps: [
                      ...(Array.isArray(o.followUps)
                        ? o.followUps
                        : []),
                      followUp
                    ],
                    status: `Follow-up ${number} recorded (demo)`
                  }
                : o
            ),
            activities: addActivity(
              s.activities,
              `Follow-up ${number} recorded (demo)`,
              `Follow-up ${number} recorded for ${prospect.company}. No real email was sent.`,
              "mail"
            )
          };
        }),

      resetDemo: () => {
        return; // Disabled for connected workspaces.
        
        localStorage.removeItem(STORAGE_KEY);
        setState({
          ...defaultState,
          account: {
            ...defaultState.account
          },
          startup: {
            ...defaultState.startup
          },
          prospects: [],
          outreach: allInitialOutreach.map(item => ({
            ...item,
            body: personalizeFounderName(
              item.body,
              DEFAULT_FOUNDER_NAME
            )
          })),
          activities: [...initialActivities]
        });
      }
    }),
    []
  );

  return (
    <PrototypeContext.Provider value={{ ...state, ...actions, hydrated, loadError, saveStatus }}>
      {children}
    </PrototypeContext.Provider>
  );
}

export function usePrototype() {
  const context = useContext(PrototypeContext);

  if (!context) {
    throw new Error(
      "usePrototype must be used inside PrototypeProvider"
    );
  }

  return context;
}
