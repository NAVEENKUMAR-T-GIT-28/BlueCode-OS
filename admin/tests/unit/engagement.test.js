import { describe, expect, it } from "vitest";
import {
  calculateEngagementScore,
  deriveEngagementBehaviors,
  getEngagementBreakdown,
  getEngagementTier,
  getUpgradeOpportunity,
  isInactiveStartup,
} from "../../src/utils/engagement.js";

describe("engagement scoring from the requirements PDF", () => {
  it("awards 10 points for creating an ICP", () => {
    expect(calculateEngagementScore({ createdIcp: true })).toBe(10);
  });

  it("awards 15 points for researching prospects", () => {
    expect(calculateEngagementScore({ researchedProspects: true })).toBe(15);
  });

  it("awards 15 points for decision-maker discovery", () => {
    expect(calculateEngagementScore({ discoveredDecisionMakers: true })).toBe(15);
  });

  it("awards 15 points for generating email drafts", () => {
    expect(calculateEngagementScore({ generatedEmailDrafts: true })).toBe(15);
  });

  it("awards 20 points for approved and sent emails", () => {
    expect(calculateEngagementScore({ approvedAndSentEmails: true })).toBe(20);
  });

  it("awards 15 points for recording prospect replies", () => {
    expect(calculateEngagementScore({ recordedReplies: true })).toBe(15);
  });

  it("awards 10 points for returning to use the platform", () => {
    expect(calculateEngagementScore({ returnedToPlatform: true })).toBe(10);
  });

  it("caps the score at the required maximum of 100", () => {
    expect(calculateEngagementScore({
      createdIcp: true,
      researchedProspects: true,
      discoveredDecisionMakers: true,
      generatedEmailDrafts: true,
      approvedAndSentEmails: true,
      recordedReplies: true,
      returnedToPlatform: true,
    })).toBe(100);
  });

  it("uses configurable customer engagement bands", () => {
    expect(getEngagementTier(39)).toBe("At risk");
    expect(getEngagementTier(40)).toBe("Developing");
    expect(getEngagementTier(69)).toBe("Developing");
    expect(getEngagementTier(70)).toBe("Engaged");
  });
});
