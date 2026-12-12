import { describe, expect, it } from "vitest";
import {
  mapDocumentAcceptanceLog,
  mapEmailCampaign,
  mapEmailCampaignBatch,
  mapEmailCampaignStats,
  mapLegalComplianceSummary,
  mapLegalDocument,
  maskIpAddress,
  maskSessionId,
  normalizeCampaignStatus,
  normalizeDocumentStatus,
} from "../../src/services/api-mappers.js";
import { adminApi, getApiConfig } from "../fixtures/api-service.js";

describe("Demo vs API service separation", () => {
  it("runs in demo mode by default without requiring backend env vars", () => {
    const config = getApiConfig();
    expect(config.mode).toBe("demo");
    expect(config.liveEnabled).toBe(false);
    expect(adminApi.getDataSourceMode()).toBe("demo");
  });

  it("provides mapped email campaigns, batches, and legal compliance summaries in demo mode", async () => {
    const campaignsRes = await adminApi.fetchEmailCampaigns();
    expect(campaignsRes.source).toBe("demo");
    expect(campaignsRes.data.length).toBeGreaterThanOrEqual(8);
    expect(campaignsRes.data[0].batches.length).toBeGreaterThan(0);

    const detailRes = await adminApi.fetchEmailCampaignDetail("cmp-01");
    expect(detailRes.data.id).toBe("cmp-01");
    expect(detailRes.data.stats.deliveryRate).toBeGreaterThan(0);

    const pauseRes = await adminApi.pauseEmailCampaign("cmp-01", "Audit check");
    expect(pauseRes.ok).toBe(true);
    expect(pauseRes.status).toBe("Paused");
    expect(pauseRes.persistedToBackend).toBe(false);

    const legalSummary = await adminApi.fetchLegalComplianceSummary();
    expect(legalSummary.source).toBe("demo");
    expect(legalSummary.data.acceptedAllFour).toBeGreaterThan(0);
    expect(legalSummary.data.founderMatrix.length).toBeGreaterThan(0);

    const versionRes = await adminApi.fetchDocumentVersion("DOC-TOS-2026", "v2.4");
    expect(versionRes.data.documentId).toBe("DOC-TOS-2026");
    expect(versionRes.data.sections.length).toBeGreaterThan(0);
  });

  it("computes legal compliance summary across all 4 official documents", () => {
    const summary = mapLegalComplianceSummary(null, {
      documents: adminApi.listLegalDocuments(),
      founders: adminApi.listUsers(),
      logs: adminApi.listDocumentAcceptanceLogs(),
    });
    expect(summary.totalRecords).toBe(adminApi.listDocumentAcceptanceLogs().length);
    expect(summary.acceptedAllFour).toBe(2); // usr-101 and usr-103 in demo data
  });
});
