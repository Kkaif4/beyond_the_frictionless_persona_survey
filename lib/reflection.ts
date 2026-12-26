export interface ParticipantReflection {
  archetype: string;
  headline: string;
  summary: string;
  takeawayTip: string;
  highlights: Array<{ label: string; value: string }>;
}

function meanOfKeys(answers: Record<string, any>, keys: string[]): number {
  const nums = keys.map((k) => Number(answers[k])).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function formatDurationLabel(durationSeconds?: number | null): string {
  if (!durationSeconds || durationSeconds <= 0) return "Completed";
  const mins = Math.floor(durationSeconds / 60);
  const secs = durationSeconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

/**
 * Generates an engaging, strictly non-clinical end-of-survey reflection snapshot
 * to reward participants without exposing psychometric scores or study hypotheses.
 */
export function buildParticipantReflection(
  answers: Record<string, any>,
  durationSeconds?: number | null
): ParticipantReflection {
  const platform = String(answers.demo_platform || "AI chatbots");
  const purpose = String(answers.demo_purpose || "Everyday tasks");
  const freq = String(answers.demo_freq || "Regular");

  const aiHabitMean = meanOfKeys(
    answers,
    [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `aicds_${i}`)
  );
  const aiComfortMean = meanOfKeys(
    answers,
    [1, 2, 3, 4].map((i) => `mspss_${i}`)
  );
  const calmSpaceMean = meanOfKeys(
    answers,
    [1, 2, 3, 4].map((i) => `dutch_${i}`)
  );
  const collaborativeMean = meanOfKeys(
    answers,
    [5, 6, 7, 8].map((i) => `dutch_${i}`)
  );

  // Pick a constructive, non-diagnostic archetype from interaction patterns
  let archetype = "Balanced Digital Navigator";
  if (collaborativeMean >= 3.6 && aiHabitMean < 4.2) {
    archetype = "Human-First Collaborator";
  } else if (aiComfortMean >= 4.8 && collaborativeMean >= 3.5) {
    archetype = "Connected Communicator";
  } else if (aiComfortMean >= 4.8 || aiHabitMean >= 4.5) {
    archetype = "Reflective Sounding-Board Explorer";
  } else if (calmSpaceMean > collaborativeMean) {
    archetype = "Thoughtful Peacekeeper";
  } else if (purpose.includes("Academic") || purpose.includes("Information")) {
    archetype = "Pragmatic Problem-Solver";
  }

  const aiSentence =
    aiComfortMean >= 4.8 || aiHabitMean >= 4.5
      ? `You tend to treat ${platform} as an accessible sounding board—especially around ${purpose.toLowerCase()}—blending quick digital help into your regular ${freq.toLowerCase()} routine.`
      : `You keep clear, intentional boundaries with ${platform}, leaning on it primarily as a practical utility for ${purpose.toLowerCase()} while keeping day-to-day focus grounded.`;

  const humanSentence =
    collaborativeMean >= calmSpaceMean
      ? "In real-world disagreements, your responses highlight an active, solution-seeking style that values hearing both sides out."
      : "In real-world disagreements, your responses reflect a measured preference for keeping things calm and choosing your moments thoughtfully.";

  const takeawayTip =
    aiComfortMean >= 4.8
      ? "Reflection note: Next time you brainstorm a personal situation with AI, notice one insight you can also bring into a real-life conversation."
      : "Reflection note: Your balanced approach shows how young adults today blend practical AI tools alongside authentic human connection.";

  return {
    archetype,
    headline: `Your Snapshot: ${archetype}`,
    summary: `${aiSentence} ${humanSentence}`,
    takeawayTip,
    highlights: [
      { label: "Primary Tool", value: platform },
      { label: "Main Focus", value: purpose },
      { label: "Your Pace", value: formatDurationLabel(durationSeconds) },
    ],
  };
}
