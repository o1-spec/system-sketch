import type { CurriculumChallenge } from "@/types/curriculum";
import { FOUNDATIONS_CURRICULUM } from "./curriculum-foundations";
import { CORE_FLAGSHIP_CURRICULUM } from "./curriculum-core-flagship";
import { CORE_REST_CURRICULUM } from "./curriculum-core-rest";
import { ADVANCED_A_CURRICULUM } from "./curriculum-advanced-a";
import { ADVANCED_B_CURRICULUM } from "./curriculum-advanced-b";

export const ALL_CURRICULUM_CHALLENGES: CurriculumChallenge[] = [
  ...FOUNDATIONS_CURRICULUM,
  ...CORE_FLAGSHIP_CURRICULUM,
  ...CORE_REST_CURRICULUM,
  ...ADVANCED_A_CURRICULUM,
  ...ADVANCED_B_CURRICULUM,
].sort((a, b) => a.number - b.number);

export function getCurriculumChallenge(
  id: string
): CurriculumChallenge | undefined {
  return ALL_CURRICULUM_CHALLENGES.find((c) => c.id === id);
}
