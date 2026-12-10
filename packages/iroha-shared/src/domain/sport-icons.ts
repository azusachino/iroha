import type { LucideIcon } from "@lucide/svelte";
import {
  Activity,
  Bike,
  BoxingGlove,
  ChevronsUp,
  CircleDot,
  Disc3,
  Flame,
  Footprints,
  HandHeart,
  HeartPulse,
  Mountain,
  MountainSnow,
  MoveVertical,
  PersonStanding,
  Repeat,
  Sailboat,
  Shapes,
  Snowflake,
  StretchHorizontal,
  Swords,
  WavesLadder,
  Wind,
  Zap,
} from "@lucide/svelte";
import { canonicalSport } from "./sport";

// One mark per sport identity. Every key here must equal a canonicalSport()
// value, so a new sport shows its own icon instead of the generic fallback.
const SPORT_ICONS: Record<string, LucideIcon> = {
  run: Flame,
  walk: Footprints,
  hike: Mountain,
  ride: Bike,
  swim: WavesLadder,
  elliptical: Repeat,
  rowing: Sailboat,
  cardio_dance: Disc3,
  snow_sports: Snowflake,
  snowboarding: MountainSnow,
  stair_climbing: ChevronsUp,
  step_training: MoveVertical,
  mixed_cardio: HeartPulse,
  core_training: CircleDot,
  cross_training: Shapes,
  flexibility: StretchHorizontal,
  cooldown: Wind,
  pilates: PersonStanding,
  jump_rope: Zap,
  kickboxing: Swords,
  boxing: BoxingGlove,
  preparation_and_recovery: HandHeart,
  other: Activity,
};

export function sportIcon(sport?: string | null): LucideIcon | undefined {
  return SPORT_ICONS[canonicalSport(sport)];
}
