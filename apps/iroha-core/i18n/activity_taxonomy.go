package i18n

import (
	"strings"
)

// Canonical activity keys identify one catalog entry. A key is stable domain
// vocabulary: it is never localized and never derived from a provider label.
const (
	ActivityKeyRunOutdoor       = "run.outdoor"
	ActivityKeyRunIndoor        = "run.indoor"
	ActivityKeyRunFamily        = "run.family"
	ActivityKeyWalkOutdoor      = "walk.outdoor"
	ActivityKeyWalkIndoor       = "walk.indoor"
	ActivityKeyWalkFamily       = "walk.family"
	ActivityKeyRideOutdoor      = "ride.outdoor"
	ActivityKeyRideIndoor       = "ride.indoor"
	ActivityKeyRideFamily       = "ride.family"
	ActivityKeySwimPool         = "swim.pool"
	ActivityKeySwimOpenWater    = "swim.open_water"
	ActivityKeyHike             = "hike"
	ActivityKeyStrengthTraining = "traditional_strength_training"
	ActivityKeyHIIT             = "hiit"
	ActivityKeyYoga             = "yoga"
	ActivityKeyFitnessGaming    = "fitness_gaming"
	ActivityKeyWorkoutGeneric   = "workout.generic"
	ActivityKeyCustom           = "custom"

	// Gym, cardio-machine and snow sports. Each slug matches its ActivityKey
	// above because each is one sport with a single canonical entry.
	ActivityKeyElliptical             = "elliptical"
	ActivityKeyRowing                 = "rowing"
	ActivityKeyCardioDance            = "cardio_dance"
	ActivityKeySnowSports             = "snow_sports"
	ActivityKeySnowboarding           = "snowboarding"
	ActivityKeyStairClimbing          = "stair_climbing"
	ActivityKeyStepTraining           = "step_training"
	ActivityKeyMixedCardio            = "mixed_cardio"
	ActivityKeyCoreTraining           = "core_training"
	ActivityKeyCrossTraining          = "cross_training"
	ActivityKeyFlexibility            = "flexibility"
	ActivityKeyCooldown               = "cooldown"
	ActivityKeyPilates                = "pilates"
	ActivityKeyJumpRope               = "jump_rope"
	ActivityKeyKickboxing             = "kickboxing"
	ActivityKeyBoxing                 = "boxing"
	ActivityKeyPreparationAndRecovery = "preparation_and_recovery"
)

// Canonical sport slugs. These are the only values activity persistence and
// dedupe may treat as sport identities; observations.NormalizeSport derives
// from this vocabulary instead of keeping a parallel list.
const (
	SportRun                         = "run"
	SportWalk                        = "walk"
	SportRide                        = "ride"
	SportSwim                        = "swim"
	SportHike                        = "hike"
	SportTraditionalStrengthTraining = "traditional_strength_training"
	SportHIIT                        = "hiit"
	SportYoga                        = "yoga"
	SportFitnessGaming               = "fitness_gaming"
	SportOther                       = "other"

	// Gym, cardio-machine and snow sports. Each is one honest, location-unknown
	// sport with no indoor or outdoor sibling to promote into, and each slug
	// keeps the value the provider label already produced, so rows stored before
	// the taxonomy owned them classify without a data migration.
	SportElliptical             = "elliptical"
	SportRowing                 = "rowing"
	SportCardioDance            = "cardio_dance"
	SportSnowSports             = "snow_sports"
	SportSnowboarding           = "snowboarding"
	SportStairClimbing          = "stair_climbing"
	SportStepTraining           = "step_training"
	SportMixedCardio            = "mixed_cardio"
	SportCoreTraining           = "core_training"
	SportCrossTraining          = "cross_training"
	SportFlexibility            = "flexibility"
	SportCooldown               = "cooldown"
	SportPilates                = "pilates"
	SportJumpRope               = "jump_rope"
	SportKickboxing             = "kickboxing"
	SportBoxing                 = "boxing"
	SportPreparationAndRecovery = "preparation_and_recovery"
)

// Canonical activity titles. System taxonomy titles are universal English:
// they are stored as-is and localized only at render time.
const (
	ActivityTitleOutdoorRun       = "Outdoor Run"
	ActivityTitleIndoorRun        = "Indoor Run"
	ActivityTitleRun              = "Run"
	ActivityTitleOutdoorWalk      = "Outdoor Walk"
	ActivityTitleIndoorWalk       = "Indoor Walk"
	ActivityTitleWalk             = "Walk"
	ActivityTitleOutdoorCycling   = "Outdoor Cycling"
	ActivityTitleIndoorCycling    = "Indoor Cycling"
	ActivityTitleRide             = "Ride"
	ActivityTitlePoolSwim         = "Pool Swim"
	ActivityTitleOpenWaterSwim    = "Open Water Swim"
	ActivityTitleHiking           = "Hiking"
	ActivityTitleStrengthTraining = "Functional Strength Training"
	ActivityTitleHIIT             = "High Intensity Interval Training"
	ActivityTitleYoga             = "Yoga"
	ActivityTitleFitnessGaming    = "Fitness Gaming"
	ActivityTitleWorkout          = "Workout"

	// Apple's own Fitness and Health app titles for the gym, cardio-machine and
	// snow workout types.
	ActivityTitleElliptical             = "Elliptical"
	ActivityTitleRowing                 = "Rowing"
	ActivityTitleCardioDance            = "Cardio Dance"
	ActivityTitleSnowSports             = "Snow Sports"
	ActivityTitleSnowboarding           = "Snowboarding"
	ActivityTitleStairClimbing          = "Stair Climbing"
	ActivityTitleStepTraining           = "Step Training"
	ActivityTitleMixedCardio            = "Mixed Cardio"
	ActivityTitleCoreTraining           = "Core Training"
	ActivityTitleCrossTraining          = "Cross Training"
	ActivityTitleFlexibility            = "Flexibility"
	ActivityTitleCooldown               = "Cooldown"
	ActivityTitlePilates                = "Pilates"
	ActivityTitleJumpRope               = "Jump Rope"
	ActivityTitleKickboxing             = "Kickboxing"
	ActivityTitleBoxing                 = "Boxing"
	ActivityTitlePreparationAndRecovery = "Preparation and Recovery"
)

// Activity locations describe where an entry sits in the taxonomy. A family
// entry is the honest, location-unknown canonical for one sport; its indoor and
// outdoor siblings are reachable only through ActivityContext evidence.
const (
	ActivityLocationFamily    = "family"
	ActivityLocationIndoor    = "indoor"
	ActivityLocationOutdoor   = "outdoor"
	ActivityLocationPool      = "pool"
	ActivityLocationOpenWater = "open_water"
	ActivityLocationGeneric   = "generic"
)

// AppleHealthActivityTypePrefix is the HealthKit enum prefix carried by native
// Apple Health export titles (for example "HKWorkoutActivityTypeRunning").
const AppleHealthActivityTypePrefix = "HKWorkoutActivityType"

// TrimAppleHealthActivityTypePrefix removes a leading HealthKit enum prefix and
// returns the remaining label verbatim. The comparison is case-insensitive so a
// provider that lower-cases the enum still yields a readable label.
func TrimAppleHealthActivityTypePrefix(label string) string {
	if len(label) >= len(AppleHealthActivityTypePrefix) &&
		strings.EqualFold(label[:len(AppleHealthActivityTypePrefix)], AppleHealthActivityTypePrefix) {
		return label[len(AppleHealthActivityTypePrefix):]
	}
	return label
}

// supportedLanguageOrder is the deterministic order synonyms are indexed and
// documented in.
var supportedLanguageOrder = []Language{LangEN, LangZH, LangJA}

// ActivityContext carries the workout evidence that disambiguates a bare
// activity label. Location is never present in HealthKit's activity enum: it is
// carried by HKMetadataKeyIndoorWorkout (Indoor) and GPS route presence
// (HasRoute), so both stay pointers/booleans. SourceKind and Provider describe
// where the evidence came from; DistanceM is available for callers that need
// distance-aware presentation.
type ActivityContext struct {
	Provider   string
	SourceKind string
	Indoor     *bool
	HasRoute   bool
	DistanceM  *float64
}

// ActivityClassification is the resolved, evidence-backed reading of one raw
// activity label. CanonicalTitle is universal English for system labels and the
// caller's verbatim text for custom titles.
type ActivityClassification struct {
	CanonicalKey   string
	SportType      string
	IsIndoor       bool
	CanonicalTitle string
	IsSystemLabel  bool
	MatchedLang    Language
}

// ActivityEntry is one catalog row: a canonical key, its canonical sport and
// title, its taxonomy location, and every known provider label per language.
type ActivityEntry struct {
	CanonicalKey   string
	SportType      string
	Location       string
	IsIndoor       bool
	CanonicalTitle string
	Synonyms       map[Language][]string
}
