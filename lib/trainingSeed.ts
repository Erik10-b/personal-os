import type { NormalizedSet } from "@/lib/trainingUtils";

export interface TrainingSeed {
  name: string;
  sets: number;
  reps: number;
  weight_kg: number;
}

/**
 * Start values for a template exercise. The template sets the number of sets;
 * the last completed performance fills each set's weight and repetitions.
 */
export function plannedSets(
  seed: Pick<TrainingSeed, "sets" | "reps" | "weight_kg">,
  previous?: readonly NormalizedSet[]
): { position: number; reps: number; weight_kg: number }[] {
  const count = Math.max(1, Math.round(seed.sets));
  return Array.from({ length: count }, (_, index) => {
    const last = previous?.length ? previous[Math.min(index, previous.length - 1)] : undefined;
    return {
      position: index + 1,
      reps: last?.reps ?? seed.reps,
      weight_kg: last?.weight_kg ?? seed.weight_kg,
    };
  });
}
