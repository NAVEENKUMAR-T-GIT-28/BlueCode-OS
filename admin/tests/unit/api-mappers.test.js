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

describe("API response mapping layer", () => {
  it("normalizes snake_case email campaign payloads into UI view models", () => {
    const mapped = mapEmailCampaign({
      campaign_id: "cmp-901",
      campaign_name: "Enterprise Launch",
      startup_id: "st-02",
      startup_name: "OrbitScale",
      founder_name: "Arjun K.",
      subscription_plan: "Pro",
      billing_cycle: "Monthly",
      status: "awaiting_approval",
      campaign_settings_approved: false,
      required_approvals: 40,
      approved_samples: 15,
      total_allowance: 1200,
      used_credits: 120,
      statistics: {
        drafts_generated: 150,
        approved_drafts: 45,
        initial_sent: 80,
        follow_up_1_sent: 40,
        follow_up_2_sent: 0,
        delivered_count: 117,
        bounced_count: 3,
        complaint_count: 1,
        unsubscribe_count: 2,
        reply_count: 14,
      },
      batches: [
        {
          batch_id: "bat-1",
          stage: "Initial Outreach",
          batch_size: 80,
          scheduled_at: "2026-11-26 10:00 IST",
          completed_count: 77,
          pending_count: 0,
          failed_count: 3,
          status: "completed",
        },
      ],
    });

    expect(mapped.id).toBe("cmp-901");
    expect(mapped.status).toBe("Awaiting Approval");
    expect(mapped.pendingSamples).toBe(25);
    expect(mapped.remainingCredits).toBe(1080);
    expect(mapped.utilizationPct).toBe(10);
    expect(mapped.stats.sent).toBe(120);
    expect(mapped.stats.deliveryRate).toBe(97.5);
    expect(mapped.stats.bounceRate).toBe(2.5);
    expect(mapped.batches).toHaveLength(1);
    expect(mapped.batches[0].status).toBe("Completed");
  });

  it("normalizes campaign and document statuses consistently", () => {
    expect(normalizeCampaignStatus("paused")).toBe("Paused");
    expect(normalizeCampaignStatus("awaiting-approval")).toBe("Awaiting Approval");
    expect(normalizeDocumentStatus("accepted")).toBe("Accepted");
    expect(normalizeDocumentStatus("superseded")).toBe("Outdated");
    expect(normalizeDocumentStatus("pending")).toBe("Not Accepted");
  });

  it("masks session IDs and IP addresses safely", () => {
    expect(maskSessionId("sess_9f8a7b6c5d4e3f2a")).toBe("sess_9f8••••3f2a");
    expect(maskIpAddress("103.21.124.18")).toBe("103.21.•••.18");
    expect(maskSessionId("")).toBe("Not recorded");
    expect(maskIpAddress("")).toBe("Not recorded");
  });

  it("maps snake_case document acceptance logs with 13 compliance fields and version currency", () => {
    const docs = {
      "DOC-TOS-2026": mapLegalDocument({
        id: "DOC-TOS-2026",
        title: "Platform Terms",
        latest_version: "v2.4",
      }),
    };
    const log = mapDocumentAcceptanceLog(
      {
        record_id: "dal-99",
        user_id: "usr-101",
        full_name: "Maya Rao",
        email_address: "maya@northstarlabs.io",
        startup_id: "st-01",
        document_id: "DOC-TOS-2026",
        document_version: "v2.2",
        document_hash: "abc123",
        acceptance_status: "accepted",
        acceptance_method: "Clickwrap – Agree & Continue",
        user_agent: "Chrome/131",
        session_id: "sess_1234567890",
        ip_address: "49.36.142.91",
        acceptance_timestamp: "2026-11-25 10:42:18 IST",
      },
      docs,
    );

    expect(log.id).toBe("dal-99");
    expect(log.documentTitle).toBe("Platform Terms");
    expect(log.isLatestVersion).toBe(false);
    expect(log.maskedIpAddress).toBe("49.36.•••.91");
    expect(log.recordDate).toBe("2026-11-25");
  });

  it("maps batch and statistics payloads cleanly", () => {
    const batch = mapEmailCampaignBatch({ batch_id: "b-1", completed_count: 10, pending_count: 5, failed_count: 2, status: "running" });
    expect(batch.batchSize).toBe(17);
    expect(batch.status).toBe("Active");

    const stats = mapEmailCampaignStats({ initial_sent: 50, follow_up_1_sent: 30, follow_up_2_sent: 20, bounced_count: 5, reply_count: 10 });
    expect(stats.sent).toBe(100);
    expect(stats.delivered).toBe(95);
    expect(stats.deliveryRate).toBe(95);
  });
});
