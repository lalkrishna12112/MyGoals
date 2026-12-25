import { isWeekendDate } from "../../lib/local-date";
import type {
  DailyMission,
  MissionCandidate,
  MissionDraft,
  PlannerProfile,
  RecentActivity,
} from "./types";

const starterCandidates: MissionCandidate[] = [
  {
    id: "starter-wealth",
    goalId: null,
    milestoneId: null,
    title: "Review one recent expense",
    description:
      "Notice one spending choice and decide if it still supports your priorities.",
    pillar: "Wealth",
    estimatedMinutes: 8,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-career",
    goalId: null,
    milestoneId: null,
    title: "Practice one useful skill",
    description:
      "Spend a focused block learning or applying a skill you choose.",
    pillar: "Career",
    estimatedMinutes: 12,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-business",
    goalId: null,
    milestoneId: null,
    title: "Write one customer question",
    description:
      "Capture a question that could help you understand a real customer problem.",
    pillar: "Business",
    estimatedMinutes: 10,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-health",
    goalId: null,
    milestoneId: null,
    title: "Take a short movement break",
    description:
      "Choose a comfortable walk or mobility break that fits your day.",
    pillar: "Health",
    estimatedMinutes: 12,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-communication",
    goalId: null,
    milestoneId: null,
    title: "Practice speaking for five minutes",
    description: "Choose a topic and explain it aloud in your own words.",
    pillar: "Communication",
    estimatedMinutes: 8,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-relationships",
    goalId: null,
    milestoneId: null,
    title: "Reach out to someone important",
    description:
      "Send a thoughtful message or make space for a brief conversation.",
    pillar: "Relationships",
    estimatedMinutes: 8,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
  {
    id: "starter-travel",
    goalId: null,
    milestoneId: null,
    title: "Research one travel detail",
    description: "Save one useful note about a place you may want to visit.",
    pillar: "Travel",
    estimatedMinutes: 8,
    difficulty: 1,
    priority: 1,
    dueDate: null,
  },
];

type GenerateMissionsInput = {
  userId: string;
  planId: string;
  localDate: string;
  profile: PlannerProfile;
  recentActivity: RecentActivity;
  activeGoalCandidates?: MissionCandidate[];
  existingTasks?: Array<Pick<DailyMission, "templateId" | "pillar" | "title">>;
  idFactory?: () => string;
};

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `mission-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function candidateScore(
  candidate: MissionCandidate,
  localDate: string,
  activity: RecentActivity,
): number {
  let dueScore = 0;
  if (candidate.dueDate) {
    const daysUntilDue = Math.ceil(
      (Date.parse(`${candidate.dueDate}T12:00:00Z`) -
        Date.parse(`${localDate}T12:00:00Z`)) /
        86_400_000,
    );
    if (daysUntilDue >= 0) dueScore = Math.max(0, 10 - daysUntilDue) * 0.8;
    else dueScore = 0.5;
  }
  const recentCompletion = activity.completedByPillar[candidate.pillar] ?? 0;
  const missed = activity.missedByPillar[candidate.pillar] ?? 0;
  return (
    candidate.priority * 4 +
    dueScore -
    recentCompletion * 1.5 +
    Math.min(missed, 3) * 0.25
  );
}

export function generateMissions(input: GenerateMissionsInput): MissionDraft[] {
  const availableMinutes = isWeekendDate(input.localDate)
    ? input.profile.availableMinutesWeekend
    : input.profile.availableMinutesWorkday;
  const templates = input.activeGoalCandidates?.length
    ? input.activeGoalCandidates
    : starterCandidates;
  const existingKeys = new Set(
    (input.existingTasks ?? []).map(
      (task) => task.templateId ?? `${task.pillar}:${task.title.toLowerCase()}`,
    ),
  );
  const candidates = templates
    .filter(
      (candidate) =>
        !existingKeys.has(candidate.id) &&
        !existingKeys.has(
          `${candidate.pillar}:${candidate.title.toLowerCase()}`,
        ),
    )
    .sort(
      (a, b) =>
        candidateScore(b, input.localDate, input.recentActivity) -
        candidateScore(a, input.localDate, input.recentActivity),
    );

  const desiredCount = clamp(Math.floor(availableMinutes / 10), 1, 6);
  const targetCount =
    input.recentActivity.completionRate !== null &&
    input.recentActivity.completionRate < 0.4
      ? Math.max(1, desiredCount - 1)
      : desiredCount;
  const selected: MissionCandidate[] = [];
  let remainingMinutes = availableMinutes;
  const selectedPillars = new Set<string>();

  for (const candidate of candidates) {
    if (selected.length >= targetCount) break;
    if (selectedPillars.has(candidate.pillar)) continue;
    const missed = input.recentActivity.missedByPillar[candidate.pillar] ?? 0;
    const reducedMinutes =
      missed >= 2
        ? Math.max(5, candidate.estimatedMinutes - 3)
        : candidate.estimatedMinutes;
    if (reducedMinutes > remainingMinutes) continue;
    selected.push({
      ...candidate,
      estimatedMinutes: reducedMinutes,
      difficulty:
        missed >= 2
          ? (Math.max(
              1,
              candidate.difficulty - 1,
            ) as MissionCandidate["difficulty"])
          : candidate.difficulty,
    });
    selectedPillars.add(candidate.pillar);
    remainingMinutes -= reducedMinutes;
  }

  const idFactory = input.idFactory ?? makeId;
  return selected.map((candidate) => ({
    id: idFactory(),
    userId: input.userId,
    planId: input.planId,
    goalId: candidate.goalId,
    milestoneId: candidate.milestoneId,
    templateId: candidate.id,
    title: candidate.title,
    description: candidate.description,
    pillar: candidate.pillar,
    estimatedMinutes: candidate.estimatedMinutes,
    difficulty: Math.max(
      1,
      input.profile.developmentLevel -
        ((input.recentActivity.missedByPillar[candidate.pillar] ?? 0) >= 2
          ? 1
          : 0),
    ) as MissionCandidate["difficulty"],
    scheduledDate: input.localDate,
    source: "rule_engine",
  }));
}
