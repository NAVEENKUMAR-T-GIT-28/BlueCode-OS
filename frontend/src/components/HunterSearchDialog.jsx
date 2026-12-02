import { useEffect, useRef, useState } from "react";
import "./HunterSearchDialog.css";

const pair = (key,label,example) => [
  [key+".include","Include "+label,"list",example],
  [key+".exclude","Exclude "+label,"list"],
];
const bounds = (key,label,type="number") => [[key+".from",label+" from",type],[key+".to",label+" to",type]];
const sections = [
  ["Company", [
    ["organization.name","Company names","list","Acme"],["organization.domain","Domains","list","example.com"],
    ["organization.exclude.name","Exclude names","list"],["organization.exclude.domain","Exclude domains","list"],
    ...pair("industry","industries","Software Development"),...pair("company_type","company types","privately held"),
    ["headcount","Employee ranges","list","1-10, 11-50, 51-200"],
    ...pair("keywords","keywords","analytics, software"),["keywords.match","Keyword matching",["all","any"]],
  ]],
  ["Headquarters", [["headquarters_location.include","Include locations","locations"],["headquarters_location.exclude","Exclude locations","locations"]]],
  ["Hiring and saved lists", [
    ["job_openings.hiring","Currently hiring",["true","false"]],["job_openings.department","Departments","list","engineering, sales"],
    ...pair("job_openings.job_title","job titles"),["job_openings.posted_date","Posting age",["last7d","last30d","last90d"]],
    ...bounds("job_openings.open_roles","Open positions"),["job_openings.include_closed_roles","Include closed roles",["true","false"]],
    ["company_lists.exclude","Exclude saved list IDs","numbers","12, 34"],
  ]],
  ["Similar companies, technology and funding", [
    ["similar_to.domain","Similar to domain","text"],["similar_to.name","Similar to company name","text"],
    ...pair("technology","technologies","php, stripe"),["technology.match","Technology matching",["any","all"]],
    ["year_founded.include","Include founding years","numbers"],["year_founded.exclude","Exclude founding years","numbers"],
    ...bounds("year_founded","Founding year"),["funding.series","Funding stages","list","seed, series_a"],
    ...bounds("funding.amount","Funding amount"),...bounds("funding.date","Funding date","date"),
  ],true],
];

function valueOf(raw,type) {
  if (type === "locations") {
    return raw.split("\n").filter(line=>line.trim()).map(line=>{
      const location = {};
      for (const field of line.split(",")) {
        const [key,value] = field.split("=").map(s=>s.trim());
        if (!["country","city","state","county","continent","business_region"].includes(key) || !value)
          throw new Error("Use location entries such as country=IN, city=Chennai.");
        location[key] = key === "country" ? value.toUpperCase() : value;
      }
      return location;
    });
  }
  if (type === "number") return Number(raw);
  if (type === "list" || type === "numbers") {
    const items = raw.split(",").map(s=>s.trim()).filter(Boolean);
    return type === "numbers" ? items.map(Number) : items;
  }
  if (Array.isArray(type) && type.includes("true")) return raw === "true";
  return raw;
}

function criteria(data) {
  const filters = {};
  for (const [,fields] of sections) for (const [path,,type] of fields) {
    const raw = data.get(path)?.trim();
    if (!raw) continue;
    const keys = path.split(".");
    const leaf = keys.pop();
    let obj = filters;
    for (const key of keys) obj = obj[key] ??= {};
    obj[leaf] = valueOf(raw,type);
  }
  if (!Object.keys(filters).length) throw new Error("Enter at least one company search filter.");
  for (const key of ["keywords","technology"]) {
    if (filters[key] && !filters[key].include && !filters[key].exclude) throw new Error("Enter terms for "+key+".");
  }
  return filters;
}

// Temporary form for testing Hunter filters. Once the ICP fields are finalized,
// remove these inputs and keep the founder's button as the explicit search trigger.
export default function HunterSearchDialog({hunter,busy,disabled,error,reason,onSearch,onClose}) {
  const dialog = useRef(null);
  const [mode,setMode] = useState("icp");
  const [invalid,setInvalid] = useState("");
  useEffect(() => {const el=dialog.current; el.showModal(); return ()=>el.close();},[]);
  function submit(event) {
    event.preventDefault();
    if (disabled) return;
    const data = new FormData(event.currentTarget);
    try {
      const input = mode === "domain" ? {domain:data.get("domain").trim()} : {
        ...(mode !== "icp" && {filters:mode === "query" ? {query:data.get("query").trim()} : criteria(data)}),
        limit:Number(data.get("limit")),offset:Number(data.get("offset") || 0)
      };
      setInvalid(""); onSearch(input);
    } catch (e) {setInvalid(e.message);}
  }
  return <dialog ref={dialog} className="hunter-dialog" aria-labelledby="hunter-search-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <form onSubmit={submit}>
      <header><h2 id="hunter-search-title">Search Hunter</h2><button type="button" aria-label="Close search" disabled={busy} onClick={onClose}>×</button></header>
      <main>
        <label>Search by<select className="input" value={mode} onChange={e=>{setMode(e.target.value);setInvalid("");}}>
          <option value="icp">Approved ICP</option><option value="filters">Company filters</option><option value="query">Search description</option><option value="domain">One company domain</option>
        </select></label>
        {mode === "domain" && <label>Company domain<input className="input" name="domain" required placeholder="example.com" /></label>}
        {mode === "query" && <label>Describe your target companies<textarea className="input" name="query" required maxLength={2000} placeholder="Software companies in Chennai with 11–50 employees" /></label>}
        {mode === "filters" && <><p>Use commas for multiple values. Leave unused filters blank.</p>
          {sections.map(([title,fields,paid],i)=><details key={title} open={i===0 || undefined}>
            <summary>{title}{paid && " · Paid plan"}</summary>
            {title==="Headquarters" && <p>Enter one location per line using country, city, state, county, continent, or business_region. Example: country=US, state=CA, city=Oakland.</p>}
            <fieldset disabled={paid && !hunter.paid}>{fields.map(([name,label,type,hint])=><label key={name}>{label}
              {Array.isArray(type) ? <select className="input" name={name}><option value="">Any</option>{type.map(x=><option key={x}>{x}</option>)}</select>
               : type==="locations" ? <textarea className="input" name={name} placeholder="country=IN, city=Chennai" />
               : <input className="input" name={name} type={["number","date"].includes(type)?type:"text"} min={type==="number"?0:undefined} placeholder={hint} />}
            </label>)}</fieldset>
          </details>)}</>}
        {mode !== "domain" && <fieldset><label>Results to request<input className="input" name="limit" type="number" min="1" max={hunter.maxCandidates || 3} defaultValue={hunter.maxCandidates || 3} required /></label>
          <label>Results to skip{!hunter.paid && " · Paid plan"}<input className="input" name="offset" type="number" min="0" max="10000" defaultValue="0" disabled={!hunter.paid}/></label></fieldset>}
      </main>
      <footer>{(invalid || error || reason) && <p role="status">{invalid || error || reason}</p>}
        <button type="submit" className="button button-primary" disabled={disabled}>{busy?"Fetching…":"Fetch and save prospects"}</button>
      </footer>
    </form>
  </dialog>;
}
