import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileBarChart2,
  FileText,
  History,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminApi, downloadCsv } from "./api-service.js";
import { filterSearchRecords } from "../../src/utils/search.js";

function numberFormat(value) {
  return new Intl.NumberFormat("en-US").format(Number(value || 0));
}

function StatusPill({ children }) {
  const tone = String(children).toLowerCase().replaceAll(" ", "-").replaceAll("·", "");
  return <span className={`admin-status status-${tone}`}>{children}</span>;
}

export function DocumentAcceptancePage({ common, isReportView = false, onNavigate, onAuditAction }) {
  const documents = useMemo(() => adminApi.listLegalDocuments(), []);
  const logs = useMemo(() => adminApi.listDocumentAcceptanceLogs(), []);
  const summary = useMemo(() => adminApi.getLegalComplianceSummary(), []);
  const dataMode = adminApi.getDataSourceMode();

  const [activeView, setActiveView] = useState("logs"); // "logs" | "matrix"
  const [statusFilter, setStatusFilter] = useState("All");
  const [documentFilter, setDocumentFilter] = useState("All");
  const [versionFilter, setVersionFilter] = useState("All");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [inlineSearch, setInlineSearch] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [sortDirection, setSortDirection] = useState("asc");
  const [page, setPage] = useState(1);

  const [selectedLogId, setSelectedLogId] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("id") || null;
    }
    return null;
  });
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [versionPreview, setVersionPreview] = useState(null);

  const versions = useMemo(
    () => [...new Set(logs.map((log) => log.documentVersion).filter(Boolean))],
    [logs],
  );
  const documentIds = useMemo(
    () => [...new Set(logs.map((log) => log.documentId).filter(Boolean))],
    [logs],
  );

  const combinedSearch = [common?.search, inlineSearch].filter(Boolean).join(" ").trim();

  const filteredLogs = useMemo(() => {
    const filtered = filterSearchRecords(
      logs,
      combinedSearch,
      (row) => [
        row.userId,
        row.fullName,
        row.email,
        row.startupId,
        row.startupName,
        row.documentId,
        row.documentTitle,
        row.documentVersion,
        row.status,
      ],
      (row) => {
        if (statusFilter !== "All" && row.status !== statusFilter) return false;
        if (documentFilter !== "All" && row.documentId !== documentFilter) return false;
        if (versionFilter !== "All" && row.documentVersion !== versionFilter) return false;
        if (fromDate && row.recordDate < fromDate) return false;
        if (toDate && row.recordDate > toDate) return false;
        return true;
      },
    );

    if (!sortBy) return filtered;
    return [...filtered].sort((a, b) => {
      const first = a[sortBy] ?? "";
      const second = b[sortBy] ?? "";
      const cmp = String(first).localeCompare(String(second), undefined, {
        numeric: true,
        sensitivity: "base",
      });
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [logs, combinedSearch, statusFilter, documentFilter, versionFilter, fromDate, toDate, sortBy, sortDirection]);

  const filteredMatrix = useMemo(() => {
    return filterSearchRecords(
      summary.founderMatrix,
      combinedSearch,
      (row) => [row.userId, row.fullName, row.email, row.startupId, row.startupName],
    );
  }, [summary.founderMatrix, combinedSearch]);

  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginatedLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const selectedLog = useMemo(() => {
    const queryId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("id")
        : null;
    const targetId = selectedLogId || queryId;
    const match = logs.find((l) => l.id === targetId) || null;
    if (isReportView && !match) {
      return logs[0] || null;
    }
    return match;
  }, [logs, selectedLogId, isReportView]);

  const openReportPage = (recordId) => {
    setSelectedLogId(recordId);
    setRevealSensitive(false);
    setCopiedHash(false);
    setVersionPreview(null);
    if (typeof onNavigate === "function") {
      onNavigate(`/document-acceptance/report?id=${encodeURIComponent(recordId)}`);
    }
  };

  const handleBackToDocumentAcceptance = () => {
    setVersionPreview(null);
    setRevealSensitive(false);
    setCopiedHash(false);
    if (typeof onNavigate === "function") {
      onNavigate("/document-acceptance");
    } else {
      setSelectedLogId(null);
    }
  };

  const selectedFounderHistory = useMemo(() => {
    if (!selectedLog) return [];
    return logs.filter((item) => item.userId === selectedLog.userId);
  }, [logs, selectedLog]);

  const toggleSort = (key) => {
    if (sortBy === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDirection("asc");
    }
    setPage(1);
  };

  const resetFilters = () => {
    setInlineSearch("");
    setStatusFilter("All");
    setDocumentFilter("All");
    setVersionFilter("All");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const handleOpenVersionPreview = async (documentId, version) => {
    const res = await adminApi.fetchDocumentVersion(documentId, version);
    setVersionPreview(res.data);
    if (typeof onAuditAction === "function") {
      onAuditAction(
        `Previewed legal document ${documentId} (${version})`,
        "Document Acceptance",
        "Info",
      );
    }
  };

  const handleToggleRevealSensitive = () => {
    const next = !revealSensitive;
    setRevealSensitive(next);
    if (next && selectedLog && typeof onAuditAction === "function") {
      onAuditAction(
        `Revealed masked session/IP fields on record ${selectedLog.id} (${selectedLog.fullName})`,
        "Document Acceptance",
        "Notice",
      );
    }
  };

  const handleCopyHash = async (hash) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(hash);
      }
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      setCopiedHash(false);
    }
  };

  const handleExportRecords = () => {
    const exportRows = filteredLogs.map((row) => ({
      "Record ID": row.id,
      "User ID": row.userId,
      "Full Name": row.fullName,
      "Email Address": row.email,
      "Startup ID": row.startupId,
      "Startup Name": row.startupName || row.startupId,
      "Document ID": row.documentId,
      "Document Title": row.documentTitle,
      "Document Version": row.documentVersion,
      "Document Hash (SHA-256)": row.documentHash,
      "Acceptance Status": row.status,
      "Acceptance Method": row.acceptanceMethod,
      "User Agent": row.userAgent,
      "Session ID": row.maskedSessionId,
      "IP Address": row.maskedIpAddress,
      "Acceptance Timestamp": row.timestamp,
    }));
    downloadCsv(exportRows, "bluecode-document-acceptance-logs.csv");
    if (typeof onAuditAction === "function") {
      onAuditAction(
        `Exported ${exportRows.length} document acceptance records (IP/Session masked)`,
        "Document Acceptance",
        "Info",
      );
    }
  };

  const hasActiveFilters = Boolean(
    inlineSearch || statusFilter !== "All" || documentFilter !== "All" || versionFilter !== "All" || fromDate || toDate,
  );

  if (isReportView) {
    return (
      <>
        <div className="admin-profile-topbar">
          <Button variant="outline" size="sm" onClick={handleBackToDocumentAcceptance}>
            <ArrowLeft aria-hidden="true" /> Back to Document Acceptance
          </Button>
          <span className="admin-demo-badge">{dataMode === "live" ? "LIVE API" : "DEMO DATA"}</span>
        </div>

        {selectedLog ? (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Acceptance record · {selectedLog.fullName}</h2>
                <p>Read-only audit record detail · all 13 required compliance fields · Record <code>{selectedLog.id}</code></p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button variant="outline" size="sm" onClick={handleToggleRevealSensitive}>
                  {revealSensitive ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  {revealSensitive ? "Mask IP & Session" : "Reveal IP & Session"}
                </Button>
              </div>
            </div>

            <div className="admin-subscription-snapshot admin-acceptance-details-grid">
              <div><span>1. User ID</span><strong>{selectedLog.userId}</strong></div>
              <div><span>2. Full Name</span><strong>{selectedLog.fullName}</strong></div>
              <div><span>3. Email Address</span><strong>{selectedLog.email}</strong></div>
              <div><span>4. Startup ID</span><strong>{selectedLog.startupId}</strong></div>
              <div><span>5. Document ID</span><strong>{selectedLog.documentId}</strong></div>
              <div>
                <span>6. Document Version</span>
                <strong>
                  {selectedLog.documentVersion}{" "}
                  {!selectedLog.isLatestVersion ? `(Latest: ${selectedLog.latestVersion})` : "(Current)"}
                </strong>
              </div>
              <div>
                <span>7. Document Hash (SHA-256)</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ wordBreak: "break-all" }}>{selectedLog.documentHash}</strong>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopyHash(selectedLog.documentHash)}
                    aria-label="Copy SHA-256 hash"
                  >
                    {copiedHash ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  </Button>
                </div>
              </div>
              <div><span>8. Acceptance Status</span><strong><StatusPill>{selectedLog.status}</StatusPill></strong></div>
              <div><span>9. Acceptance Method</span><strong>{selectedLog.acceptanceMethod}</strong></div>
              <div><span>10. User Agent</span><strong style={{ wordBreak: "break-word" }}>{selectedLog.userAgent}</strong></div>
              <div>
                <span>11. Session ID</span>
                <strong>{revealSensitive ? selectedLog.sessionId : `${selectedLog.maskedSessionId} (masked)`}</strong>
              </div>
              <div>
                <span>12. IP Address</span>
                <strong>{revealSensitive ? selectedLog.ipAddress : `${selectedLog.maskedIpAddress} (masked)`}</strong>
              </div>
              <div><span>13. Acceptance Timestamp</span><strong>{selectedLog.timestamp}</strong></div>
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 16 }}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleOpenVersionPreview(selectedLog.documentId, selectedLog.documentVersion)}
              >
                <FileText aria-hidden="true" /> View accepted document version ({selectedLog.documentVersion})
              </Button>
              <span className="admin-metric-detail">
                Sensitive IP/session values are masked by default; revealing them in production requires backend RBAC authorization.
              </span>
            </div>

            <div style={{ marginTop: 22 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>
                Founder acceptance history · {selectedLog.fullName} ({selectedFounderHistory.length} records)
              </h3>
              <div className="admin-table-frame">
                <div className="admin-table-scroll">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>Record ID</th>
                        <th>Document ID</th>
                        <th>Version</th>
                        <th>Status</th>
                        <th>Method</th>
                        <th>Timestamp</th>
                        <th>Document</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedFounderHistory.map((item) => (
                        <tr key={item.id}>
                          <td><code>{item.id}</code></td>
                          <td><code>{item.documentId}</code></td>
                          <td>
                            <strong>{item.documentVersion}</strong>
                            {!item.isLatestVersion ? (
                              <small style={{ display: "block", color: "var(--admin-amber)" }}>Latest: {item.latestVersion}</small>
                            ) : null}
                          </td>
                          <td><StatusPill>{item.status}</StatusPill></td>
                          <td>{item.acceptanceMethod}</td>
                          <td>{item.timestamp}</td>
                          <td>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenVersionPreview(item.documentId, item.documentVersion)}
                            >
                              <FileText aria-hidden="true" /> View version
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="admin-panel">
            <p className="admin-empty-cell">Acceptance record not found.</p>
          </section>
        )}

        {versionPreview ? (
          <section className="admin-panel" aria-label="Document version preview">
            <div className="admin-panel-heading">
              <div>
                <h2>
                  {versionPreview.title} · {versionPreview.version}
                </h2>
                <p>
                  Document ID <code>{versionPreview.documentId}</code> · Effective {versionPreview.effectiveDate || "N/A"} · Published{" "}
                  {versionPreview.publishedAt || "N/A"}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="admin-demo-badge">
                  {versionPreview.isSamplePreview ? "SAMPLE SNAPSHOT" : "IMMUTABLE VERSION"}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setVersionPreview(null)}>
                  <X aria-hidden="true" /> Close
                </Button>
              </div>
            </div>
            <p className="admin-page-description" style={{ marginTop: 0, marginBottom: 14 }}>
              {versionPreview.summary}
            </p>
            <div className="admin-doc-hash-bar">
              <span>SHA-256 Digest:</span>
              <code>{versionPreview.sha256}</code>
            </div>
            <div className="admin-doc-sections">
              {versionPreview.sections.map((section) => (
                <div className="admin-doc-section" key={section.heading}>
                  <strong>{section.heading}</strong>
                  <p>{section.body}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <p className="admin-scoring-note">
          <ShieldCheck aria-hidden="true" /> Read-only DEMO DATA preview. Backend dependencies: immutable append-only acceptance storage, server-side SHA-256 verification, server-captured IP/User-Agent/session/timestamp, and role-authorized disclosure.
        </p>
      </>
    );
  }

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">LEGAL & COMPLIANCE AUDIT</p>
          <h1>Document acceptance</h1>
          <p className="admin-page-description">
            Founder click-through acceptance records, four-document compliance coverage, immutable version inspection, and 13-field audit trails.
          </p>
        </div>
        <div className="admin-heading-action">
          <Button variant="outline" onClick={handleExportRecords} disabled={!filteredLogs.length}>
            <Download aria-hidden="true" /> Export records
          </Button>
        </div>
      </div>

      <div className="admin-demo-banner" style={{ marginBottom: 4 }}>
        <span className="admin-demo-indicator" />
        <p>
          <strong>{dataMode === "live" ? "LIVE LEGAL AUDIT RECORDS" : "DEMO DATA – ILLUSTRATIVE LEGAL ACCEPTANCE PREVIEW"}</strong>
          <span>
            {dataMode === "live"
              ? "Connected to append-only backend document acceptance and compliance APIs."
              : "Current acceptance events and document snapshots are illustrative demo records. Production legal compliance requires append-only backend storage and server-captured IP/Session/SHA-256 verification."}
          </span>
        </p>
        <span className="admin-demo-badge">{dataMode === "live" ? "LIVE API" : "DEMO DATA"}</span>
      </div>

      <div className="admin-metric-grid">
        <article className="admin-metric">
          <div className="admin-metric-icon"><Users aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Registered founders</p>
            <strong>{numberFormat(summary.registeredFounders)}</strong>
            <span>Tracked across {documents.length} required documents</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-green"><ShieldCheck aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Accepted all four</p>
            <strong>{numberFormat(summary.acceptedAllFour)}</strong>
            <span>Current published versions accepted</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-amber"><Clock3 aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Pending / outdated</p>
            <strong>{numberFormat(summary.pendingOrOutdated)}</strong>
            <span>Founders missing 1+ current documents</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-teal"><FileBarChart2 aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Acceptance records</p>
            <strong>{numberFormat(summary.totalRecords)}</strong>
            <span>
              {summary.acceptedRecords} accepted · {summary.outdatedRecords} outdated · {summary.notAcceptedRecords} not accepted
            </span>
          </div>
        </article>
      </div>

      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <h2>Official BlueCode-OS documents ({documents.length})</h2>
            <p>All four mandatory legal agreements, latest published versions, SHA-256 checksums, and current founder coverage.</p>
          </div>
          <span className="admin-demo-badge">4 CATEGORIES</span>
        </div>
        <div className="admin-doc-grid">
          {documents.map((doc) => {
            const acceptedFounders = summary.founderMatrix.filter((f) =>
              f.documentStates.some((s) => s.documentId === doc.id && s.state === "Accepted"),
            ).length;
            const matchingCount = logs.filter(
              (log) => log.documentId === doc.id || (doc.aliases && doc.aliases.includes(log.documentId)),
            ).length;

            return (
              <article className="admin-doc-card" key={doc.id}>
                <div className="admin-doc-card-head">
                  <span className="admin-doc-badge">Document {doc.categoryOrder} · {doc.latestVersion}</span>
                  <code>{doc.id}</code>
                </div>
                <h3>{doc.title}</h3>
                <p className="admin-doc-summary">{doc.summary}</p>
                <div className="admin-doc-meta">
                  <span>SHA-256: <code>{doc.sha256.slice(0, 14)}…</code></span>
                  <span>
                    {acceptedFounders}/{summary.registeredFounders} founders current · {matchingCount} logs
                  </span>
                </div>
                <div className="admin-doc-actions">
                  <Button
                    variant={documentFilter === doc.id ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setActiveView("logs");
                      setDocumentFilter(documentFilter === doc.id ? "All" : doc.id);
                      setPage(1);
                    }}
                  >
                    {documentFilter === doc.id ? "Showing filtered" : "Filter logs"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenVersionPreview(doc.id, doc.latestVersion)}
                  >
                    <FileText aria-hidden="true" /> Preview {doc.latestVersion}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="admin-profile-tabs" role="tablist" aria-label="Document acceptance views">
        <Button
          variant={activeView === "logs" ? "default" : "outline"}
          size="sm"
          role="tab"
          aria-selected={activeView === "logs"}
          onClick={() => setActiveView("logs")}
        >
          <History aria-hidden="true" /> Acceptance Audit Logs ({filteredLogs.length})
        </Button>
        <Button
          variant={activeView === "matrix" ? "default" : "outline"}
          size="sm"
          role="tab"
          aria-selected={activeView === "matrix"}
          onClick={() => setActiveView("matrix")}
        >
          <ShieldCheck aria-hidden="true" /> Founder Compliance Matrix ({filteredMatrix.length})
        </Button>
      </div>

      {activeView === "logs" ? (
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Acceptance record search</h2>
              <p>Filter by founder, email, startup ID, document, version, status, or acceptance date.</p>
            </div>
            <span className="admin-table-count">{filteredLogs.length} records shown</span>
          </div>

          <div className="admin-doc-filters">
            <input
              type="search"
              aria-label="Search founder, email or startup"
              placeholder="Founder, email, startup or doc ID"
              value={inlineSearch}
              onChange={(e) => {
                setInlineSearch(e.target.value);
                setPage(1);
              }}
              className="admin-select"
            />
            <span className="admin-select-wrap">
              <select
                aria-label="Filter by document"
                value={documentFilter}
                onChange={(e) => {
                  setDocumentFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All document IDs</option>
                {documentIds.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className="admin-select-wrap">
              <select
                aria-label="Filter by version"
                value={versionFilter}
                onChange={(e) => {
                  setVersionFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All versions</option>
                {versions.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className="admin-select-wrap">
              <select
                aria-label="Filter by acceptance status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All statuses</option>
                <option value="Accepted">Accepted</option>
                <option value="Outdated">Outdated</option>
                <option value="Not Accepted">Not Accepted</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <label className="admin-filter-date">
              From{" "}
              <input
                type="date"
                aria-label="Filter acceptance from date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="admin-select"
              />
            </label>
            <label className="admin-filter-date">
              To{" "}
              <input
                type="date"
                aria-label="Filter acceptance to date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="admin-select"
              />
            </label>
            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Reset filters
              </Button>
            ) : null}
          </div>

          <div className="admin-table-frame">
            <div className="admin-table-scroll">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("userId")}>
                        User ID
                      </Button>
                    </th>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("fullName")}>
                        Founder
                      </Button>
                    </th>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("startupId")}>
                        Startup
                      </Button>
                    </th>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("documentId")}>
                        Document
                      </Button>
                    </th>
                    <th>Version</th>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("status")}>
                        Status
                      </Button>
                    </th>
                    <th>
                      <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("timestamp")}>
                        Acceptance timestamp
                      </Button>
                    </th>
                    <th>Record</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.length ? (
                    paginatedLogs.map((row) => (
                      <tr key={row.id}>
                        <td><code>{row.userId}</code></td>
                        <td>
                          <strong>{row.fullName}</strong>
                          <small style={{ display: "block", color: "var(--admin-soft-muted)" }}>{row.email}</small>
                        </td>
                        <td>
                          <strong>{row.startupName || row.startupId}</strong>
                          <small style={{ display: "block", color: "var(--admin-soft-muted)" }}><code>{row.startupId}</code></small>
                        </td>
                        <td>
                          <code>{row.documentId}</code>
                          <small style={{ display: "block", color: "var(--admin-soft-muted)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }}>
                            {row.documentTitle}
                          </small>
                        </td>
                        <td>
                          <strong>{row.documentVersion}</strong>
                          {!row.isLatestVersion ? (
                            <small style={{ display: "block", color: "var(--admin-amber)" }}>Latest: {row.latestVersion}</small>
                          ) : null}
                        </td>
                        <td><StatusPill>{row.status}</StatusPill></td>
                        <td>{row.timestamp}</td>
                        <td>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openReportPage(row.id)}
                          >
                            <Eye aria-hidden="true" /> View Report
                          </Button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="admin-empty-cell">No acceptance records match the selected filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="admin-pagination">
              <span>
                {filteredLogs.length
                  ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredLogs.length)} of ${filteredLogs.length}`
                  : "0 results"}
              </span>
              <div>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Previous page"
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <span>Page {currentPage} of {pageCount}</span>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Next page"
                  onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
                  disabled={currentPage >= pageCount}
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Founder 4-document compliance matrix</h2>
              <p>Cross-check every founder against all four official BlueCode-OS legal documents. Click any recorded badge to inspect its audit record.</p>
            </div>
            <span className="admin-table-count">{filteredMatrix.length} founders</span>
          </div>
          <div className="admin-table-frame">
            <div className="admin-table-scroll">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>Founder</th>
                    <th>Startup</th>
                    {documents.map((doc) => (
                      <th key={doc.id}>{doc.code} ({doc.latestVersion})</th>
                    ))}
                    <th>Coverage</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMatrix.length ? (
                    filteredMatrix.map((row) => (
                      <tr key={row.userId}>
                        <td>
                          <strong>{row.fullName}</strong>
                          <small style={{ display: "block", color: "var(--admin-soft-muted)" }}>{row.email}</small>
                        </td>
                        <td>
                          <strong>{row.startupName}</strong>
                          <small style={{ display: "block", color: "var(--admin-soft-muted)" }}><code>{row.startupId}</code></small>
                        </td>
                        {row.documentStates.map((cell) => (
                          <td key={cell.documentId}>
                            {cell.recordId ? (
                              <button
                                type="button"
                                className="admin-matrix-cell-btn"
                                onClick={() => openReportPage(cell.recordId)}
                                title="Click to inspect acceptance report"
                              >
                                <StatusPill>{cell.state}</StatusPill>
                                <small>{cell.acceptedVersion}</small>
                              </button>
                            ) : (
                              <StatusPill>{cell.state}</StatusPill>
                            )}
                          </td>
                        ))}
                        <td>
                          <strong>{row.acceptedCurrentCount} / {row.totalRequired}</strong>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3 + documents.length} className="admin-empty-cell">No founders match your search.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {versionPreview ? (
        <section className="admin-panel" aria-label="Document version preview">
          <div className="admin-panel-heading">
            <div>
              <h2>
                {versionPreview.title} · {versionPreview.version}
              </h2>
              <p>
                Document ID <code>{versionPreview.documentId}</code> · Effective {versionPreview.effectiveDate || "N/A"} · Published{" "}
                {versionPreview.publishedAt || "N/A"}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="admin-demo-badge">
                {versionPreview.isSamplePreview ? "SAMPLE SNAPSHOT" : "IMMUTABLE VERSION"}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setVersionPreview(null)}>
                <X aria-hidden="true" /> Close
              </Button>
            </div>
          </div>
          <p className="admin-page-description" style={{ marginTop: 0, marginBottom: 14 }}>
            {versionPreview.summary}
          </p>
          <div className="admin-doc-hash-bar">
            <span>SHA-256 Digest:</span>
            <code>{versionPreview.sha256}</code>
          </div>
          <div className="admin-doc-sections">
            {versionPreview.sections.map((section) => (
              <div className="admin-doc-section" key={section.heading}>
                <strong>{section.heading}</strong>
                <p>{section.body}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <p className="admin-scoring-note">
        <ShieldCheck aria-hidden="true" /> Backend dependencies: immutable append-only acceptance storage, server-side SHA-256 verification, server-captured IP/User-Agent/session/timestamp, and role-authorized disclosure.
      </p>
    </>
  );
}
