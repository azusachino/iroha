// The canonical activity catalog.
package i18n

// activityEntries is the canonical catalog. Every standard category lists the
// Health Auto Export (localized by the device's iOS locale) and native Apple
// Health (HKWorkoutActivityType enum) labels that must resolve to the same
// entry, so cross-source dedupe on (started_at, sport_type) does not split.
//
// "Ride" is listed at family level even though Strava uses it for every
// cycling workout including virtual rides: promoting it to "Outdoor Cycling"
// would fabricate location the way the ADR rejects for bare "Running".
var activityEntries = []ActivityEntry{
	{
		CanonicalKey:   ActivityKeyRunOutdoor,
		SportType:      SportRun,
		Location:       ActivityLocationOutdoor,
		CanonicalTitle: ActivityTitleOutdoorRun,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleOutdoorRun, "Outdoor Running"},
			LangJA: {"屋外ラン", "屋外 ラン", "屋外ランニング"},
			LangZH: {"户外跑步", "户外跑", "路跑"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRunIndoor,
		SportType:      SportRun,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleIndoorRun,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleIndoorRun, "Treadmill", "Treadmill Run"},
			LangJA: {"屋内ラン", "屋内 ラン", "トレッドミル", "室内ラン"},
			LangZH: {"室内跑步", "跑步机", "室内跑"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRunFamily,
		SportType:      SportRun,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleRun,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleRun, "Running", "HKWorkoutActivityTypeRunning"},
			LangJA: {"ラン"},
			LangZH: {"跑步"},
		},
	},
	{
		CanonicalKey:   ActivityKeyWalkOutdoor,
		SportType:      SportWalk,
		Location:       ActivityLocationOutdoor,
		CanonicalTitle: ActivityTitleOutdoorWalk,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleOutdoorWalk, "Outdoor Walking"},
			LangJA: {"屋外ウォーキング", "屋外 ウォーキング"},
			LangZH: {"户外步行", "户外散步", "健走"},
		},
	},
	{
		CanonicalKey:   ActivityKeyWalkIndoor,
		SportType:      SportWalk,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleIndoorWalk,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleIndoorWalk},
			LangJA: {"屋内ウォーキング", "屋内 ウォーキング"},
			LangZH: {"室内步行", "室内散步"},
		},
	},
	{
		CanonicalKey:   ActivityKeyWalkFamily,
		SportType:      SportWalk,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleWalk,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleWalk, "Walking", "HKWorkoutActivityTypeWalking"},
			LangJA: {"ウォーキング", "徒歩"},
			LangZH: {"步行", "散步"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRideOutdoor,
		SportType:      SportRide,
		Location:       ActivityLocationOutdoor,
		CanonicalTitle: ActivityTitleOutdoorCycling,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleOutdoorCycling, "Cycling", "Biking", "HKWorkoutActivityTypeCycling"},
			LangJA: {"屋外サイクリング", "屋外 サイクリング", "サイクリング", "自転車"},
			LangZH: {"户外骑行", "骑行", "自行车"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRideIndoor,
		SportType:      SportRide,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleIndoorCycling,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleIndoorCycling, "Spinning"},
			LangJA: {"屋内サイクリング", "屋内 サイクリング", "スピンバイク"},
			LangZH: {"室内骑行", "室内单车", "动感单车"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRideFamily,
		SportType:      SportRide,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleRide,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleRide},
		},
	},
	{
		CanonicalKey:   ActivityKeySwimPool,
		SportType:      SportSwim,
		Location:       ActivityLocationPool,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitlePoolSwim,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitlePoolSwim, "Swimming", "Pool Swimming", "HKWorkoutActivityTypeSwimming"},
			LangJA: {"プールスイミング", "スイム", "水泳"},
			LangZH: {"泳池游泳", "游泳"},
		},
	},
	{
		CanonicalKey:   ActivityKeySwimOpenWater,
		SportType:      SportSwim,
		Location:       ActivityLocationOpenWater,
		CanonicalTitle: ActivityTitleOpenWaterSwim,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleOpenWaterSwim},
			LangJA: {"オープンウォータースイミング"},
			LangZH: {"公开水域游泳"},
		},
	},
	{
		CanonicalKey:   ActivityKeyHike,
		SportType:      SportHike,
		Location:       ActivityLocationOutdoor,
		CanonicalTitle: ActivityTitleHiking,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleHiking, "Hike", "HKWorkoutActivityTypeHiking"},
			LangJA: {"ハイキング", "登山"},
			LangZH: {"徒步", "远足", "爬山"},
		},
	},
	{
		CanonicalKey:   ActivityKeyStrengthTraining,
		SportType:      SportTraditionalStrengthTraining,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleStrengthTraining,
		Synonyms: map[Language][]string{
			LangEN: {
				ActivityTitleStrengthTraining,
				"Traditional Strength Training",
				"Strength Training",
				"HKWorkoutActivityTypeTraditionalStrengthTraining",
				"HKWorkoutActivityTypeFunctionalStrengthTraining",
			},
			LangJA: {"機能的筋力トレーニング", "筋トレ", "筋力トレーニング"},
			LangZH: {"功能性力量训练", "力量训练", "健身"},
		},
	},
	{
		CanonicalKey:   ActivityKeyHIIT,
		SportType:      SportHIIT,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleHIIT,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleHIIT, "HIIT", "HKWorkoutActivityTypeHighIntensityIntervalTraining"},
			LangJA: {"高強度インターバルトレーニング", "HIIT"},
			LangZH: {"高强度间歇训练", "HIIT"},
		},
	},
	{
		CanonicalKey:   ActivityKeyYoga,
		SportType:      SportYoga,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleYoga,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleYoga, "HKWorkoutActivityTypeYoga"},
			LangJA: {"ヨガ"},
			LangZH: {"瑜伽"},
		},
	},
	{
		CanonicalKey:   ActivityKeyFitnessGaming,
		SportType:      SportFitnessGaming,
		Location:       ActivityLocationIndoor,
		IsIndoor:       true,
		CanonicalTitle: ActivityTitleFitnessGaming,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleFitnessGaming, "FitnessGaming", "HKWorkoutActivityTypeFitnessGaming"},
			LangJA: {"フィットネスゲーム"},
			LangZH: {"健身游戏"},
		},
	},
	{
		CanonicalKey:   ActivityKeyElliptical,
		SportType:      SportElliptical,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleElliptical,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleElliptical},
			LangZH: {"椭圆机"},
			LangJA: {"エリプティカル"},
		},
	},
	{
		CanonicalKey:   ActivityKeyRowing,
		SportType:      SportRowing,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleRowing,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleRowing},
			LangZH: {"划船"},
			LangJA: {"ローイング"},
		},
	},
	{
		CanonicalKey:   ActivityKeyCardioDance,
		SportType:      SportCardioDance,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleCardioDance,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleCardioDance},
		},
	},
	{
		CanonicalKey:   ActivityKeySnowSports,
		SportType:      SportSnowSports,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleSnowSports,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleSnowSports},
			LangZH: {"雪上运动"},
			LangJA: {"スノースポーツ"},
		},
	},
	{
		CanonicalKey:   ActivityKeySnowboarding,
		SportType:      SportSnowboarding,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleSnowboarding,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleSnowboarding},
			LangZH: {"单板滑雪"},
			LangJA: {"スノーボード"},
		},
	},
	{
		CanonicalKey:   ActivityKeyStairClimbing,
		SportType:      SportStairClimbing,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleStairClimbing,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleStairClimbing},
		},
	},
	{
		CanonicalKey:   ActivityKeyStepTraining,
		SportType:      SportStepTraining,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleStepTraining,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleStepTraining},
		},
	},
	{
		CanonicalKey:   ActivityKeyMixedCardio,
		SportType:      SportMixedCardio,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleMixedCardio,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleMixedCardio},
		},
	},
	{
		CanonicalKey:   ActivityKeyCoreTraining,
		SportType:      SportCoreTraining,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleCoreTraining,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleCoreTraining},
			LangZH: {"核心训练"},
			LangJA: {"コアトレーニング"},
		},
	},
	{
		CanonicalKey:   ActivityKeyCrossTraining,
		SportType:      SportCrossTraining,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleCrossTraining,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleCrossTraining},
			LangZH: {"交叉训练"},
			LangJA: {"クロストレーニング"},
		},
	},
	{
		CanonicalKey:   ActivityKeyFlexibility,
		SportType:      SportFlexibility,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleFlexibility,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleFlexibility},
			LangZH: {"柔韧度"},
			LangJA: {"柔軟性"},
		},
	},
	{
		CanonicalKey:   ActivityKeyCooldown,
		SportType:      SportCooldown,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleCooldown,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleCooldown},
			LangZH: {"放松"},
			LangJA: {"クールダウン"},
		},
	},
	{
		CanonicalKey:   ActivityKeyPilates,
		SportType:      SportPilates,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitlePilates,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitlePilates},
			LangZH: {"普拉提"},
			LangJA: {"ピラティス"},
		},
	},
	{
		CanonicalKey:   ActivityKeyJumpRope,
		SportType:      SportJumpRope,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleJumpRope,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleJumpRope},
			LangZH: {"跳绳"},
			LangJA: {"なわとび"},
		},
	},
	{
		CanonicalKey:   ActivityKeyKickboxing,
		SportType:      SportKickboxing,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleKickboxing,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleKickboxing},
			LangZH: {"踢拳"},
			LangJA: {"キックボクシング"},
		},
	},
	{
		CanonicalKey:   ActivityKeyBoxing,
		SportType:      SportBoxing,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitleBoxing,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitleBoxing},
			LangZH: {"拳击"},
			LangJA: {"ボクシング"},
		},
	},
	{
		CanonicalKey:   ActivityKeyPreparationAndRecovery,
		SportType:      SportPreparationAndRecovery,
		Location:       ActivityLocationFamily,
		CanonicalTitle: ActivityTitlePreparationAndRecovery,
		Synonyms: map[Language][]string{
			LangEN: {ActivityTitlePreparationAndRecovery},
		},
	},
	{
		CanonicalKey:   ActivityKeyWorkoutGeneric,
		SportType:      SportOther,
		Location:       ActivityLocationGeneric,
		CanonicalTitle: ActivityTitleWorkout,
		Synonyms: map[Language][]string{
			LangEN: {"", ActivityTitleWorkout, "Other", "HKWorkoutActivityTypeOther"},
		},
	},
}
