package observations

import (
	"testing"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
)

func TestNormalizeSport(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"HKWorkoutActivityTypeRunning", "run"},
		{"running", "run"},
		{"run", "run"},
		{"Run", "run"},
		{"HKWorkoutActivityTypeWalking", "walk"},
		{"walking", "walk"},
		{"walk", "walk"},
		{"HKWorkoutActivityTypeCycling", "ride"},
		{"cycling", "ride"},
		{"ride", "ride"},
		{"bike", "ride"},
		{"HKWorkoutActivityTypeHiking", "hike"},
		{"hiking", "hike"},
		{"hike", "hike"},
		{"HKWorkoutActivityTypeSwimming", "swim"},
		{"swimming", "swim"},
		{"swim", "swim"},
		{"HKWorkoutActivityTypeFitnessGaming", "fitness_gaming"},
		{"FitnessGaming", "fitness_gaming"},
		{"Fitness Gaming", "fitness_gaming"},
		{"fitness_gaming", "fitness_gaming"},
		{"Outdoor Run", "run"},
		{"Indoor Run", "run"},
		{"outdoor_run", "run"},
		{"Outdoor Walk", "walk"},
		{"Outdoor Cycling", "ride"},
		{"Pool Swim", "swim"},
		{"HKWorkoutActivityTypeYoga", "yoga"},
		{"Yoga", "yoga"},
		{"TraditionalStrengthTraining", "traditional_strength_training"},
		{"屋外 ラン", "run"},
		{"屋外ラン", "run"},
		{"屋内ラン", "run"},
		{"屋外ウォーキング", "walk"},
		{"屋外サイクリング", "ride"},
		{"ハイキング", "hike"},
		{"水泳", "swim"},
		{"ヨガ", "yoga"},

		// Japanese localized labels that previously fell through to a slug.
		{"ラン", "run"},
		{"ランニング", "run"},
		{"室内ラン", "run"},
		{"トレッドミル", "run"},
		{"屋内 ラン", "run"},
		{"徒歩", "walk"},
		{"屋内ウォーキング", "walk"},
		{"屋内サイクリング", "ride"},
		{"スピンバイク", "ride"},
		{"自転車", "ride"},
		{"スイム", "swim"},
		{"プールスイミング", "swim"},
		{"登山", "hike"},
		{"筋トレ", "traditional_strength_training"},
		{"筋力トレーニング", "traditional_strength_training"},
		{"機能的筋力トレーニング", "traditional_strength_training"},
		{"高強度インターバルトレーニング", "hiit"},
		{"フィットネスゲーム", "fitness_gaming"},

		// Chinese localized labels; these used to normalize to an empty slug.
		{"户外跑步", "run"},
		{"户外跑", "run"},
		{"跑步", "run"},
		{"室内跑步", "run"},
		{"室内跑", "run"},
		{"跑步机", "run"},
		{"路跑", "run"},
		{"户外步行", "walk"},
		{"室内步行", "walk"},
		{"步行", "walk"},
		{"散步", "walk"},
		{"健走", "walk"},
		{"户外骑行", "ride"},
		{"室内骑行", "ride"},
		{"室内单车", "ride"},
		{"动感单车", "ride"},
		{"骑行", "ride"},
		{"自行车", "ride"},
		{"泳池游泳", "swim"},
		{"游泳", "swim"},
		{"公开水域游泳", "swim"},
		{"徒步", "hike"},
		{"远足", "hike"},
		{"爬山", "hike"},
		{"力量训练", "traditional_strength_training"},
		{"功能性力量训练", "traditional_strength_training"},
		{"高强度间歇训练", "hiit"},
		{"瑜伽", "yoga"},
		{"健身游戏", "fitness_gaming"},

		// Sport slugs shared across localized labels and enum aliases.
		{"HIIT", "hiit"},
		{"HighIntensityIntervalTraining", "hiit"},
		{"HKWorkoutActivityTypeHighIntensityIntervalTraining", "hiit"},
		{"Functional Strength Training", "traditional_strength_training"},
		{"HKWorkoutActivityTypeFunctionalStrengthTraining", "traditional_strength_training"},
		{"HKWorkoutActivityTypeTraditionalStrengthTraining", "traditional_strength_training"},

		// Sports outside the taxonomy keep a stable, provider-specific slug.
		{"Rowing Machine", "rowing_machine"},
		{"Rowing", "rowing"},
		{"HKWorkoutActivityTypeRowing", "rowing"},
		{"HKWorkoutActivityTypeElliptical", "elliptical"},
		{"hkworkoutactivitytyperowing", "rowing"},
		{"Other", "other"},
		{"", ""},
		{"   ", ""},
	}

	for _, tt := range tests {
		got := NormalizeSport(tt.input)
		if got != tt.want {
			t.Errorf("NormalizeSport(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

// TestNormalizeSportMatchesActivityTaxonomy asserts that every HAE label and
// every native Apple Health enum declared by the shared taxonomy normalizes to
// that taxonomy entry's sport slug. A split here means the two import paths
// would write different sport_type values for the same workout.
func TestNormalizeSportMatchesActivityTaxonomy(t *testing.T) {
	entries := i18n.ActivityEntries()
	if len(entries) == 0 {
		t.Fatal("activity taxonomy is empty")
	}

	for _, entry := range entries {
		t.Run(entry.CanonicalKey, func(t *testing.T) {
			if got := NormalizeSport(entry.CanonicalTitle); got != entry.SportType {
				t.Errorf("NormalizeSport(%q) = %q, want %q", entry.CanonicalTitle, got, entry.SportType)
			}
			for _, lang := range []i18n.Language{i18n.LangEN, i18n.LangZH, i18n.LangJA} {
				for _, synonym := range entry.Synonyms[lang] {
					if synonym == "" {
						continue
					}
					if got := NormalizeSport(synonym); got != entry.SportType {
						t.Errorf("NormalizeSport(%q) = %q, want %q", synonym, got, entry.SportType)
					}
				}
			}
		})
	}
}

// TestNormalizeSportHAELabelsMatchNativeExportEnums pairs representative
// Health Auto Export labels with the native export's HKWorkoutActivityType enum
// for each standard category.
func TestNormalizeSportHAELabelsMatchNativeExportEnums(t *testing.T) {
	tests := []struct {
		category  string
		enum      string
		haeLabels []string
		want      string
	}{
		{
			category:  "run",
			enum:      "HKWorkoutActivityTypeRunning",
			haeLabels: []string{"Running", "Run", "Outdoor Run", "Indoor Run", "Treadmill", "ラン", "屋外ラン", "屋内ラン", "跑步", "户外跑步", "室内跑步"},
			want:      "run",
		},
		{
			category:  "walk",
			enum:      "HKWorkoutActivityTypeWalking",
			haeLabels: []string{"Walking", "Walk", "Outdoor Walk", "Indoor Walk", "ウォーキング", "屋外ウォーキング", "屋内ウォーキング", "步行", "户外步行", "室内步行"},
			want:      "walk",
		},
		{
			category:  "ride",
			enum:      "HKWorkoutActivityTypeCycling",
			haeLabels: []string{"Cycling", "Ride", "Indoor Cycling", "Spinning", "サイクリング", "屋外サイクリング", "屋内サイクリング", "骑行", "户外骑行", "室内骑行"},
			want:      "ride",
		},
		{
			category:  "swim",
			enum:      "HKWorkoutActivityTypeSwimming",
			haeLabels: []string{"Swimming", "Pool Swim", "Open Water Swim", "水泳", "プールスイミング", "游泳", "泳池游泳"},
			want:      "swim",
		},
		{
			category:  "hike",
			enum:      "HKWorkoutActivityTypeHiking",
			haeLabels: []string{"Hiking", "Hike", "ハイキング", "登山", "徒步", "爬山"},
			want:      "hike",
		},
		{
			category:  "strength training",
			enum:      "HKWorkoutActivityTypeTraditionalStrengthTraining",
			haeLabels: []string{"Traditional Strength Training", "Functional Strength Training", "筋力トレーニング", "機能的筋力トレーニング", "力量训练", "功能性力量训练"},
			want:      "traditional_strength_training",
		},
		{
			category:  "hiit",
			enum:      "HKWorkoutActivityTypeHighIntensityIntervalTraining",
			haeLabels: []string{"High Intensity Interval Training", "HIIT", "高強度インターバルトレーニング", "高强度间歇训练"},
			want:      "hiit",
		},
		{
			category:  "yoga",
			enum:      "HKWorkoutActivityTypeYoga",
			haeLabels: []string{"Yoga", "ヨガ", "瑜伽"},
			want:      "yoga",
		},
		{
			category:  "fitness gaming",
			enum:      "HKWorkoutActivityTypeFitnessGaming",
			haeLabels: []string{"Fitness Gaming", "FitnessGaming", "フィットネスゲーム", "健身游戏"},
			want:      "fitness_gaming",
		},
		{
			category:  "other",
			enum:      "HKWorkoutActivityTypeOther",
			haeLabels: []string{"Other"},
			want:      "other",
		},
	}

	for _, tt := range tests {
		t.Run(tt.category, func(t *testing.T) {
			if got := NormalizeSport(tt.enum); got != tt.want {
				t.Fatalf("NormalizeSport(%q) = %q, want %q", tt.enum, got, tt.want)
			}
			for _, label := range tt.haeLabels {
				if got := NormalizeSport(label); got != tt.want {
					t.Errorf("NormalizeSport(%q) = %q, want %q", label, got, tt.want)
				}
			}
		})
	}
}

// TestNormalizeSportIsIdempotent asserts that canonical slugs and titles are
// fixed points, so normalizing an already-canonical stored value is a no-op.
func TestNormalizeSportIsIdempotent(t *testing.T) {
	for _, entry := range i18n.ActivityEntries() {
		for _, value := range []string{entry.SportType, entry.CanonicalTitle} {
			once := NormalizeSport(value)
			if twice := NormalizeSport(once); twice != once {
				t.Errorf("NormalizeSport(%q) = %q then %q, want a fixed point", value, once, twice)
			}
		}
	}
}

func TestSportAliases(t *testing.T) {
	runAliases := SportAliases("running")
	if len(runAliases) != 2 || runAliases[0] != "run" || runAliases[1] != "running" {
		t.Errorf("SportAliases('running') = %v, want ['run', 'running']", runAliases)
	}

	gamingAliases := SportAliases("FitnessGaming")
	if len(gamingAliases) != 2 || gamingAliases[0] != "fitness_gaming" || gamingAliases[1] != "FitnessGaming" {
		t.Errorf("SportAliases('FitnessGaming') = %v, want ['fitness_gaming', 'FitnessGaming']", gamingAliases)
	}

	localizedAliases := SportAliases("户外跑步")
	if len(localizedAliases) != 2 || localizedAliases[0] != "run" || localizedAliases[1] != "running" {
		t.Errorf("SportAliases('户外跑步') = %v, want ['run', 'running']", localizedAliases)
	}
}

// TestGymWorkoutTypesResolveFromEveryProviderLabel pins the gym and snow sports
// the owner records, plus the HealthKit workout types they are likely to record
// next, to one canonical key and one sport slug. Every label the two Apple
// ingestion paths can send must land on the same row: the native export's
// HKWorkoutActivityType enum, its bare PascalCase name, and the Health Auto
// Export label as the device localizes it.
//
// The slug column is the identity already stored in production, so it is the
// value that must not move.
func TestGymWorkoutTypesResolveFromEveryProviderLabel(t *testing.T) {
	tests := []struct {
		enum      string
		pascal    string
		wantKey   string
		wantSport string
		// Health Auto Export labels, in the order en, zh, ja. A language the
		// catalog does not declare yet is an empty column, not a guessed label.
		en []string
		zh []string
		ja []string
	}{
		{
			enum:      "HKWorkoutActivityTypeElliptical",
			pascal:    "Elliptical",
			wantKey:   i18n.ActivityKeyElliptical,
			wantSport: "elliptical",
			en:        []string{"Elliptical"},
			zh:        []string{"椭圆机"},
			ja:        []string{"エリプティカル"},
		},
		{
			enum:      "HKWorkoutActivityTypeRowing",
			pascal:    "Rowing",
			wantKey:   i18n.ActivityKeyRowing,
			wantSport: "rowing",
			en:        []string{"Rowing"},
			zh:        []string{"划船"},
			ja:        []string{"ローイング"},
		},
		{
			enum:      "HKWorkoutActivityTypeCardioDance",
			pascal:    "CardioDance",
			wantKey:   i18n.ActivityKeyCardioDance,
			wantSport: "cardio_dance",
			en:        []string{"Cardio Dance"},
		},
		{
			enum:      "HKWorkoutActivityTypeSnowSports",
			pascal:    "SnowSports",
			wantKey:   i18n.ActivityKeySnowSports,
			wantSport: "snow_sports",
			en:        []string{"Snow Sports"},
			zh:        []string{"雪上运动"},
			ja:        []string{"スノースポーツ"},
		},
		{
			enum:      "HKWorkoutActivityTypeSnowboarding",
			pascal:    "Snowboarding",
			wantKey:   i18n.ActivityKeySnowboarding,
			wantSport: "snowboarding",
			en:        []string{"Snowboarding"},
			zh:        []string{"单板滑雪"},
			ja:        []string{"スノーボード"},
		},
		{
			enum:      "HKWorkoutActivityTypeStairClimbing",
			pascal:    "StairClimbing",
			wantKey:   i18n.ActivityKeyStairClimbing,
			wantSport: "stair_climbing",
			en:        []string{"Stair Climbing"},
		},
		{
			enum:      "HKWorkoutActivityTypeStepTraining",
			pascal:    "StepTraining",
			wantKey:   i18n.ActivityKeyStepTraining,
			wantSport: "step_training",
			en:        []string{"Step Training"},
		},
		{
			enum:      "HKWorkoutActivityTypeMixedCardio",
			pascal:    "MixedCardio",
			wantKey:   i18n.ActivityKeyMixedCardio,
			wantSport: "mixed_cardio",
			en:        []string{"Mixed Cardio"},
		},
		{
			enum:      "HKWorkoutActivityTypeCoreTraining",
			pascal:    "CoreTraining",
			wantKey:   i18n.ActivityKeyCoreTraining,
			wantSport: "core_training",
			en:        []string{"Core Training"},
			zh:        []string{"核心训练"},
			ja:        []string{"コアトレーニング"},
		},
		{
			enum:      "HKWorkoutActivityTypeCrossTraining",
			pascal:    "CrossTraining",
			wantKey:   i18n.ActivityKeyCrossTraining,
			wantSport: "cross_training",
			en:        []string{"Cross Training"},
			zh:        []string{"交叉训练"},
			ja:        []string{"クロストレーニング"},
		},
		{
			enum:      "HKWorkoutActivityTypeFlexibility",
			pascal:    "Flexibility",
			wantKey:   i18n.ActivityKeyFlexibility,
			wantSport: "flexibility",
			en:        []string{"Flexibility"},
			zh:        []string{"柔韧度"},
			ja:        []string{"柔軟性"},
		},
		{
			enum:      "HKWorkoutActivityTypeCooldown",
			pascal:    "Cooldown",
			wantKey:   i18n.ActivityKeyCooldown,
			wantSport: "cooldown",
			en:        []string{"Cooldown"},
			zh:        []string{"放松"},
			ja:        []string{"クールダウン"},
		},
		{
			enum:      "HKWorkoutActivityTypePilates",
			pascal:    "Pilates",
			wantKey:   i18n.ActivityKeyPilates,
			wantSport: "pilates",
			en:        []string{"Pilates"},
			zh:        []string{"普拉提"},
			ja:        []string{"ピラティス"},
		},
		{
			enum:      "HKWorkoutActivityTypeJumpRope",
			pascal:    "JumpRope",
			wantKey:   i18n.ActivityKeyJumpRope,
			wantSport: "jump_rope",
			en:        []string{"Jump Rope"},
			zh:        []string{"跳绳"},
			ja:        []string{"なわとび"},
		},
		{
			enum:      "HKWorkoutActivityTypeKickboxing",
			pascal:    "Kickboxing",
			wantKey:   i18n.ActivityKeyKickboxing,
			wantSport: "kickboxing",
			en:        []string{"Kickboxing"},
			zh:        []string{"踢拳"},
			ja:        []string{"キックボクシング"},
		},
		{
			enum:      "HKWorkoutActivityTypeBoxing",
			pascal:    "Boxing",
			wantKey:   i18n.ActivityKeyBoxing,
			wantSport: "boxing",
			en:        []string{"Boxing"},
			zh:        []string{"拳击"},
			ja:        []string{"ボクシング"},
		},
		{
			enum:      "HKWorkoutActivityTypePreparationAndRecovery",
			pascal:    "PreparationAndRecovery",
			wantKey:   i18n.ActivityKeyPreparationAndRecovery,
			wantSport: "preparation_and_recovery",
			en:        []string{"Preparation and Recovery"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.wantSport, func(t *testing.T) {
			labels := append([]string{tt.enum, tt.pascal}, tt.en...)
			labels = append(labels, tt.zh...)
			labels = append(labels, tt.ja...)
			for _, label := range labels {
				got := i18n.ResolveActivity(label, i18n.ActivityContext{})
				if got.CanonicalKey != tt.wantKey {
					t.Errorf("ResolveActivity(%q).CanonicalKey = %q, want %q", label, got.CanonicalKey, tt.wantKey)
				}
				if !got.IsSystemLabel {
					t.Errorf("ResolveActivity(%q).IsSystemLabel = false, want true", label)
				}
				if sport := NormalizeSport(label); sport != tt.wantSport {
					t.Errorf("NormalizeSport(%q) = %q, want %q", label, sport, tt.wantSport)
				}
			}
		})
	}
}
