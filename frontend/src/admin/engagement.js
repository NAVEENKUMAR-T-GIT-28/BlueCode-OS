export const engagementWeights = {
  createdIcp: 10,
  researchedProspects: 15,
  discoveredDecisionMakers: 15,
  generatedEmailDrafts: 15,
  approvedAndSentEmails: 20,
  recordedReplies: 15,
  returnedToPlatform: 10,
};

export const engagementThresholds = {
  atRiskBelow: 40,
  engagedFrom: 70,
};

export function calculateEngagementScore(events = {}) {
  const total = Object.entries(engagementWeights).reduce(
    (score, [behavior, points]) => score + (events[behavior] ? points : 0),
    0,
  );

  return Math.min(100, total);
}

export function getEngagementTier(score, thresholds = engagementThresholds) {
  if (score < thresholds.atRiskBelow) return "At risk";
  if (score >= thresholds.engagedFrom) return "Engaged";
  return "Developing";
}