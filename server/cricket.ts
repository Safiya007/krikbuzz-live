import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  ExtraType,
  MatchMeta,
  OverSummary,
  PredictionBucket,
  ScorecardSnapshot,
} from '../src/shared/types.ts';

export const TEAM_SQUADS = {
  IND: {
    name: 'Mumbai Strikers',
    shortName: 'MST',
    color: '#3B82F6',
    batters: [
      'R. Sharma',
      'S. Gill',
      'V. Kohli',
      'S. Yadav',
      'H. Pandya',
      'R. Pant',
      'R. Jadeja',
      'A. Patel',
      'J. Bumrah',
      'M. Siraj',
      'A. Singh',
    ],
    bowlers: ['J. Bumrah', 'H. Pandya', 'R. Jadeja', 'M. Siraj', 'A. Singh'],
  },
  CSK: {
    name: 'Chennai Kings',
    shortName: 'CKG',
    color: '#F59E0B',
    batters: [
      'R. Gaikwad',
      'D. Conway',
      'A. Rahane',
      'S. Dube',
      'R. Ravindra',
      'M. Dhoni',
      'M. Ali',
      'S. Thakur',
      'D. Chahar',
      'M. Pathirana',
      'M. Rahman',
    ],
    bowlers: ['D. Chahar', 'M. Pathirana', 'S. Thakur', 'M. Ali', 'M. Rahman'],
  },
};

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number
): { points: number; actualBucket: PredictionBucket } {
  const actualBucket = bucketForRuns(actualRuns);
  if (predicted === actualBucket) {
    return { points: 10, actualBucket };
  }
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const dist = Math.abs(order.indexOf(predicted) - order.indexOf(actualBucket));
  return {
    points: dist === 1 ? 3 : 0,
    actualBucket,
  };
}

export function ballNotation(ball: Pick<BallEvent, 'runsOffBat' | 'extraType' | 'extraRuns' | 'isWicket' | 'totalRuns'>): {
  label: string;
  kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';
} {
  if (ball.isWicket) return { label: 'W', kind: 'wicket' };
  if (ball.extraType === 'wide') {
    return { label: ball.extraRuns > 1 ? `${ball.extraRuns}wd` : 'Wd', kind: 'extra' };
  }
  if (ball.extraType === 'no_ball') {
    return { label: ball.runsOffBat > 0 ? `${ball.runsOffBat}nb` : 'Nb', kind: 'extra' };
  }
  if (ball.extraType === 'bye') {
    return { label: `${ball.extraRuns}b`, kind: 'extra' };
  }
  if (ball.extraType === 'leg_bye') {
    return { label: `${ball.extraRuns}lb`, kind: 'extra' };
  }
  if (ball.runsOffBat === 6) return { label: '6', kind: 'six' };
  if (ball.runsOffBat === 4) return { label: '4', kind: 'four' };
  if (ball.totalRuns === 0) return { label: '•', kind: 'dot' };
  return { label: String(ball.totalRuns), kind: 'run' };
}

export function computeInningsSummaryStats(balls: BallEvent[], innings: 1 | 2) {
  const list = balls.filter((b) => b.innings === innings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;

  for (const b of list) {
    runs += b.totalRuns;
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
    if (b.extraType === 'wide') wides += b.extraRuns;
    if (b.extraType === 'no_ball') noBalls += b.extraRuns;
    if (b.extraType === 'bye') byes += b.extraRuns;
    if (b.extraType === 'leg_bye') legByes += b.extraRuns;
  }

  return {
    list,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extras: {
      total: wides + noBalls + byes + legByes,
      wides,
      noBalls,
      byes,
      legByes,
    },
  };
}

export function computeScorecard(match: MatchMeta, balls: BallEvent[]): ScorecardSnapshot {
  const firstBalls = balls.filter((b) => b.innings === 1);
  const secondBalls = balls.filter((b) => b.innings === 2);
  const activeInnings: 1 | 2 = secondBalls.length > 0 || match.status === 'completed' && secondBalls.length > 0 ? 2 : 1;

  const inn1 = computeInningsSummaryStats(balls, 1);
  const inn2 = computeInningsSummaryStats(balls, 2);

  const inn1Finished =
    firstBalls.length > 0 &&
    (inn1.wickets >= 10 || inn1.legalBalls >= match.oversLimit * 6);

  const useInnings: 1 | 2 =
    secondBalls.length > 0 ? 2 : inn1Finished && match.status !== 'innings_break' ? 2 : activeInnings;

  const currentStats = useInnings === 1 ? inn1 : inn2;
  const activeBalls = currentStats.list;

  const battingTeam = useInnings === 1 ? match.teamA.name : match.teamB.name;
  const battingShort = useInnings === 1 ? match.teamA.shortName : match.teamB.shortName;
  const bowlingTeam = useInnings === 1 ? match.teamB.name : match.teamA.name;
  const bowlingShort = useInnings === 1 ? match.teamB.shortName : match.teamA.shortName;

  const target = useInnings === 2 || inn1Finished ? inn1.runs + 1 : null;
  const totalBallsAllowed = match.oversLimit * 6;
  const requiredRuns =
    useInnings === 2 && target !== null ? Math.max(0, target - inn2.runs) : null;
  const requiredBalls =
    useInnings === 2 ? Math.max(0, totalBallsAllowed - inn2.legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Number(((requiredRuns * 6) / requiredBalls).toFixed(2))
      : requiredRuns === 0
      ? 0
      : null;

  // Batters map
  const batterMap = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number; isOut: boolean; dismissal: string | null }
  >();
  // Bowlers map
  const bowlerMap = new Map<
    string,
    { legalBalls: number; runs: number; wickets: number; dots: number; overRuns: Map<number, number> }
  >();
  const fallOfWickets: ScorecardSnapshot['fallOfWickets'] = [];
  const overBuckets = new Map<number, BallEvent[]>();

  let partnershipRuns = 0;
  let partnershipBalls = 0;

  for (const b of activeBalls) {
    // Batter stats
    const bat = batterMap.get(b.batter) ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissal: null,
    };
    bat.runs += b.runsOffBat;
    if (b.extraType !== 'wide') {
      bat.balls += 1;
    }
    if (b.runsOffBat === 4) bat.fours += 1;
    if (b.runsOffBat === 6) bat.sixes += 1;
    batterMap.set(b.batter, bat);

    if (!batterMap.has(b.nonStriker)) {
      batterMap.set(b.nonStriker, {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
      });
    }

    // Bowler stats
    const bowl = bowlerMap.get(b.bowler) ?? {
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      dots: 0,
      overRuns: new Map<number, number>(),
    };
    const bowlerConceded = b.extraType === 'bye' || b.extraType === 'leg_bye' ? 0 : b.totalRuns;
    bowl.runs += bowlerConceded;
    if (b.isLegal) bowl.legalBalls += 1;
    if (b.isLegal && bowlerConceded === 0) bowl.dots += 1;
    if (b.isWicket && b.wicketType !== 'run out') bowl.wickets += 1;
    bowl.overRuns.set(b.over, (bowl.overRuns.get(b.over) ?? 0) + bowlerConceded);
    bowlerMap.set(b.bowler, bowl);

    // Partnership
    if (b.isWicket) {
      const dismissedName = b.dismissedBatter || b.batter;
      const dBat = batterMap.get(dismissedName);
      if (dBat) {
        dBat.isOut = true;
        dBat.dismissal = `${b.wicketType || 'out'} b ${b.bowler}`;
      }
      fallOfWickets.push({
        wicket: fallOfWickets.length + 1,
        runs: b.scoreAfter.runs,
        over: b.overLabel,
        batter: dismissedName,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    } else {
      partnershipRuns += b.totalRuns;
      if (b.isLegal) partnershipBalls += 1;
    }

    const list = overBuckets.get(b.over) ?? [];
    list.push(b);
    overBuckets.set(b.over, list);
  }

  const lastActiveBall = activeBalls[activeBalls.length - 1] ?? null;
  let onStrikeName = '';
  let nonStrikerName = '';
  if (lastActiveBall) {
    const nextPair = resolveNextCrease(lastActiveBall, useInnings === 1 ? TEAM_SQUADS.IND.batters : TEAM_SQUADS.CSK.batters, batterMap);
    onStrikeName = nextPair.striker;
    nonStrikerName = nextPair.nonStriker;
  }

  const batters: BatterStats[] = Array.from(batterMap.entries()).map(([name, st]) => ({
    name,
    runs: st.runs,
    balls: st.balls,
    fours: st.fours,
    sixes: st.sixes,
    strikeRate: st.balls > 0 ? Number(((st.runs / st.balls) * 100).toFixed(1)) : 0,
    isOut: st.isOut,
    dismissal: st.dismissal,
    isOnStrike: !st.isOut && name === onStrikeName,
    isAtCrease: !st.isOut && (name === onStrikeName || name === nonStrikerName),
  }));

  const currentBowlerName = lastActiveBall?.bowler ?? '';
  const bowlers: BowlerStats[] = Array.from(bowlerMap.entries()).map(([name, st]) => {
    let maidens = 0;
    for (const [ov, ovRuns] of st.overRuns.entries()) {
      const ovBalls = overBuckets.get(ov)?.filter((b) => b.isLegal).length ?? 0;
      if (ovBalls === 6 && ovRuns === 0) maidens += 1;
    }
    return {
      name,
      legalBalls: st.legalBalls,
      overs: formatOvers(st.legalBalls),
      runs: st.runs,
      wickets: st.wickets,
      maidens,
      economy: st.legalBalls > 0 ? Number(((st.runs * 6) / st.legalBalls).toFixed(2)) : 0,
      dots: st.dots,
      isCurrent: name === currentBowlerName,
    };
  });

  const overHistory: OverSummary[] = Array.from(overBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([ov, ovBalls]) => {
      const ovRuns = ovBalls.reduce((sum, x) => sum + x.totalRuns, 0);
      const ovWickets = ovBalls.filter((x) => x.isWicket).length;
      const legalCount = ovBalls.filter((x) => x.isLegal).length;
      return {
        innings: useInnings,
        over: ov,
        runs: ovRuns,
        wickets: ovWickets,
        legalBalls: legalCount,
        completed: legalCount >= 6 || ovWickets + (currentStats.wickets - ovWickets) >= 10 && ov === lastActiveBall?.over,
        bucket: bucketForRuns(ovRuns),
        balls: ovBalls.map((x) => ballNotation(x).label),
        bowler: ovBalls[0]?.bowler ?? '',
      };
    });

  // Determine current active over number & next open over for predictions
  const completedOvers = Math.floor(currentStats.legalBalls / 6);
  const inOverBalls = currentStats.legalBalls % 6;
  const currentOver =
    currentStats.legalBalls === 0
      ? 1
      : inOverBalls === 0
      ? completedOvers
      : completedOvers + 1;

  const isInningsFinished =
    currentStats.wickets >= 10 ||
    currentStats.legalBalls >= match.oversLimit * 6 ||
    (useInnings === 2 && target !== null && currentStats.runs >= target);

  const nextOpenOver =
    match.status === 'completed' || isInningsFinished
      ? null
      : completedOvers + 1 <= match.oversLimit
      ? inOverBalls === 0 && currentStats.legalBalls > 0
        ? completedOvers + 1
        : completedOvers + 2 <= match.oversLimit
        ? completedOvers + 2
        : null
      : null;

  const thisOverNumber =
    inOverBalls === 0 && currentStats.legalBalls > 0 ? completedOvers : completedOvers + 1;
  const thisOverBalls = (overBuckets.get(thisOverNumber) ?? []).map((b) => {
    const n = ballNotation(b);
    return { seq: b.seq, label: n.label, kind: n.kind };
  });

  // Status text
  let statusText = `${battingShort} ${currentStats.runs}/${currentStats.wickets} (${currentStats.overs})`;
  if (match.status === 'innings_break') {
    statusText = `Innings break · Target ${inn1.runs + 1}`;
  } else if (match.status === 'completed') {
    if (inn2.runs >= inn1.runs + 1) {
      statusText = `${match.teamB.shortName} won by ${10 - inn2.wickets} wickets`;
    } else if (inn2.runs === inn1.runs) {
      statusText = 'Match tied';
    } else {
      statusText = `${match.teamA.shortName} won by ${inn1.runs - inn2.runs} runs`;
    }
  } else if (useInnings === 2 && requiredRuns !== null && requiredBalls !== null) {
    statusText = `${battingShort} need ${requiredRuns} runs in ${requiredBalls} balls`;
  } else {
    statusText = `1st Innings · ${match.format} live`;
  }

  return {
    matchId: match.id,
    innings: useInnings,
    battingTeam,
    battingShort,
    bowlingTeam,
    bowlingShort,
    runs: currentStats.runs,
    wickets: currentStats.wickets,
    legalBalls: currentStats.legalBalls,
    overs: currentStats.overs,
    oversLimit: match.oversLimit,
    runRate: currentStats.runRate,
    target,
    requiredRuns,
    requiredBalls,
    requiredRunRate,
    extras: currentStats.extras,
    firstInnings:
      useInnings === 2 || inn1Finished
        ? {
            battingTeam: match.teamA.name,
            battingShort: match.teamA.shortName,
            runs: inn1.runs,
            wickets: inn1.wickets,
            overs: inn1.overs,
          }
        : null,
    currentOver,
    nextOpenOver,
    isPredictionLocked: nextOpenOver === null,
    partnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
    },
    thisOver: thisOverBalls,
    batters,
    bowlers,
    fallOfWickets,
    overHistory,
    lastBall: balls[balls.length - 1] ?? null,
    lastSeq: match.lastSeq,
    status: match.status,
    statusText,
    simulatorRunning: match.simulatorRunning,
    simulatorIntervalMs: match.simulatorIntervalMs,
  };
}

function resolveNextCrease(
  lastBall: BallEvent,
  squad: string[],
  batterMap: Map<string, { isOut: boolean }>
): { striker: string; nonStriker: string } {
  let striker = lastBall.batter;
  let nonStriker = lastBall.nonStriker;

  if (lastBall.isWicket) {
    const outName = lastBall.dismissedBatter || lastBall.batter;
    const nextBatter = squad.find((name) => !batterMap.has(name)) ?? squad[squad.length - 1];
    if (outName === striker) {
      striker = nextBatter;
    } else {
      nonStriker = nextBatter;
    }
  } else {
    const runningRuns = lastBall.extraType === 'wide' ? lastBall.extraRuns - 1 : lastBall.extraType === 'no_ball' ? lastBall.runsOffBat : lastBall.totalRuns;
    if (runningRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }
  }

  // Rotate strike at end of legal over
  if (lastBall.isLegal && lastBall.ballInOver === 6) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  return { striker, nonStriker };
}

export interface SimulateBallOverride {
  runs?: number;
  isWicket?: boolean;
  extraType?: ExtraType;
  wicketType?: string;
}

export function buildNextBall(
  match: MatchMeta,
  existingBalls: BallEvent[],
  override?: SimulateBallOverride
): { ball: BallEvent; inningsJustEnded: 1 | 2 | null; matchCompleted: boolean } {
  const inn1 = computeInningsSummaryStats(existingBalls, 1);
  const inn2 = computeInningsSummaryStats(existingBalls, 2);
  const inn1Done = inn1.wickets >= 10 || inn1.legalBalls >= match.oversLimit * 6;
  const activeInnings: 1 | 2 = inn1Done ? 2 : 1;
  const activeStats = activeInnings === 1 ? inn1 : inn2;
  const battingSquad = activeInnings === 1 ? TEAM_SQUADS.IND.batters : TEAM_SQUADS.CSK.batters;
  const bowlingSquad = activeInnings === 1 ? TEAM_SQUADS.CSK.bowlers : TEAM_SQUADS.IND.bowlers;
  const battingTeam = activeInnings === 1 ? match.teamA.name : match.teamB.name;
  const bowlingTeam = activeInnings === 1 ? match.teamB.name : match.teamA.name;

  // Build out set for crease resolution
  const batterMap = new Map<string, { isOut: boolean }>();
  for (const b of activeStats.list) {
    if (!batterMap.has(b.batter)) batterMap.set(b.batter, { isOut: false });
    if (!batterMap.has(b.nonStriker)) batterMap.set(b.nonStriker, { isOut: false });
    if (b.isWicket) {
      batterMap.set(b.dismissedBatter || b.batter, { isOut: true });
    }
  }

  let striker = battingSquad[0];
  let nonStriker = battingSquad[1];
  const lastInningsBall = activeStats.list[activeStats.list.length - 1];
  if (lastInningsBall) {
    const nextPair = resolveNextCrease(lastInningsBall, battingSquad, batterMap);
    striker = nextPair.striker;
    nonStriker = nextPair.nonStriker;
  }

  const completedOvers = Math.floor(activeStats.legalBalls / 6);
  const nextOver = completedOvers + 1;
  const bowler = bowlingSquad[(nextOver - 1) % bowlingSquad.length];

  // Pick realistic T20 delivery outcome unless overridden
  let runsOffBat = 0;
  let extraRuns = 0;
  let extraType: ExtraType = override?.extraType ?? null;
  let isWicket = Boolean(override?.isWicket);
  let wicketType: string | null = override?.wicketType ?? null;

  if (override && (override.runs !== undefined || override.isWicket || override.extraType)) {
    if (extraType === 'wide') {
      extraRuns = Math.max(1, override.runs ?? 1);
      runsOffBat = 0;
      isWicket = false;
    } else if (extraType === 'no_ball') {
      extraRuns = 1;
      runsOffBat = Math.max(0, override.runs ?? 0);
      isWicket = false;
    } else if (extraType === 'bye' || extraType === 'leg_bye') {
      extraRuns = Math.max(1, override.runs ?? 1);
      runsOffBat = 0;
    } else if (isWicket) {
      runsOffBat = 0;
      wicketType = wicketType ?? 'caught';
    } else {
      runsOffBat = Math.max(0, Math.min(6, override.runs ?? 0));
    }
  } else {
    // Weighted thrilling T20 probabilities
    const roll = Math.random();
    if (roll < 0.24) runsOffBat = 0;
    else if (roll < 0.56) runsOffBat = 1;
    else if (roll < 0.67) runsOffBat = 2;
    else if (roll < 0.70) runsOffBat = 3;
    else if (roll < 0.84) runsOffBat = 4;
    else if (roll < 0.91) runsOffBat = 6;
    else if (roll < 0.965) {
      isWicket = true;
      const wRoll = Math.random();
      wicketType = wRoll < 0.48 ? 'caught' : wRoll < 0.78 ? 'bowled' : wRoll < 0.92 ? 'lbw' : 'run out';
    } else if (roll < 0.985) {
      extraType = 'wide';
      extraRuns = 1;
    } else {
      extraType = 'no_ball';
      extraRuns = 1;
      runsOffBat = Math.random() < 0.4 ? 4 : Math.random() < 0.5 ? 1 : 0;
    }
  }

  const isLegal = extraType !== 'wide' && extraType !== 'no_ball';
  const totalRuns = runsOffBat + extraRuns;
  const newLegalTotal = activeStats.legalBalls + (isLegal ? 1 : 0);
  const ballInOver = isLegal ? (newLegalTotal % 6 === 0 ? 6 : newLegalTotal % 6) : (activeStats.legalBalls % 6) + 1;
  const overLabel = isLegal ? formatOvers(newLegalTotal) : `${completedOvers}.${(activeStats.legalBalls % 6) + 1}`;
  const newRunsTotal = activeStats.runs + totalRuns;
  const newWicketsTotal = activeStats.wickets + (isWicket ? 1 : 0);

  const zones = [
    { zone: 'Long-on', angle: 162 },
    { zone: 'Deep Midwicket', angle: 132 },
    { zone: 'Square Leg', angle: 95 },
    { zone: 'Fine Leg', angle: 35 },
    { zone: 'Third Man', angle: -38 },
    { zone: 'Point', angle: -92 },
    { zone: 'Extra Cover', angle: -128 },
    { zone: 'Long-off', angle: -158 },
  ];
  const pickedZone = zones[Math.floor(Math.random() * zones.length)];
  const distance =
    isWicket ? 0.12 : runsOffBat === 6 ? 1.0 : runsOffBat === 4 ? 0.92 : runsOffBat >= 2 ? 0.62 : runsOffBat === 1 ? 0.38 : 0.16;

  const pitchLines: Array<'off' | 'middle' | 'leg'> = ['off', 'middle', 'leg'];
  const pitchLengths: Array<'yorker' | 'full' | 'good' | 'short'> = ['yorker', 'full', 'good', 'short'];

  const fallbackCommentary = buildDeterministicCommentary({
    batter: striker,
    bowler,
    runsOffBat,
    extraType,
    extraRuns,
    isWicket,
    wicketType,
    zone: pickedZone.zone,
    overLabel,
  });

  const ball: BallEvent = {
    seq: match.lastSeq + 1,
    matchId: match.id,
    innings: activeInnings,
    over: nextOver,
    ballInOver,
    overLabel,
    batter: striker,
    nonStriker,
    bowler,
    battingTeam,
    bowlingTeam,
    runsOffBat,
    extraRuns,
    totalRuns,
    extraType,
    isLegal,
    isWicket,
    wicketType,
    dismissedBatter: isWicket ? striker : null,
    shotZone: pickedZone.zone,
    shotAngleDeg: pickedZone.angle,
    shotDistance: distance,
    bowlingSpeedKph: Math.round(118 + Math.random() * 29),
    pitchLine: pitchLines[Math.floor(Math.random() * pitchLines.length)],
    pitchLength: pitchLengths[Math.floor(Math.random() * pitchLengths.length)],
    commentary: fallbackCommentary,
    commentaryStatus: 'pending',
    scoreAfter: {
      runs: newRunsTotal,
      wickets: newWicketsTotal,
      overs: formatOvers(newLegalTotal),
    },
    timestamp: new Date().toISOString(),
  };

  const target = activeInnings === 2 ? inn1.runs + 1 : null;
  const innEnded =
    newWicketsTotal >= 10 ||
    newLegalTotal >= match.oversLimit * 6 ||
    (activeInnings === 2 && target !== null && newRunsTotal >= target);

  return {
    ball,
    inningsJustEnded: innEnded ? activeInnings : null,
    matchCompleted: innEnded && activeInnings === 2,
  };
}

export function buildDeterministicCommentary(ctx: {
  batter: string;
  bowler: string;
  runsOffBat: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  zone: string;
  overLabel: string;
}): string {
  if (ctx.isWicket) {
    return `${ctx.overLabel} ${ctx.bowler} strikes! ${ctx.batter} is ${ctx.wicketType || 'out'} — big breakthrough!`;
  }
  if (ctx.extraType === 'wide') {
    return `${ctx.overLabel} Wide ball from ${ctx.bowler}, ${ctx.extraRuns} extra added to the total.`;
  }
  if (ctx.extraType === 'no_ball') {
    return `${ctx.overLabel} Overstepped! No-ball from ${ctx.bowler}, ${ctx.runsOffBat > 0 ? `${ctx.runsOffBat} off the bat plus ` : ''}1 extra.`;
  }
  if (ctx.runsOffBat === 6) {
    return `${ctx.overLabel} SIX! ${ctx.batter} launches ${ctx.bowler} clean over ${ctx.zone}.`;
  }
  if (ctx.runsOffBat === 4) {
    return `${ctx.overLabel} FOUR! Crisp timing by ${ctx.batter} piercing ${ctx.zone}.`;
  }
  if (ctx.runsOffBat === 0) {
    return `${ctx.overLabel} Tight dot ball by ${ctx.bowler} to ${ctx.batter}.`;
  }
  return `${ctx.overLabel} ${ctx.batter} works ${ctx.bowler} into ${ctx.zone} for ${ctx.runsOffBat} run${ctx.runsOffBat > 1 ? 's' : ''}.`;
}

export function buildGroundedFactSheet(match: MatchMeta, balls: BallEvent[], scorecard: ScorecardSnapshot) {
  const inn1 = computeInningsSummaryStats(balls, 1);
  const inn2 = computeInningsSummaryStats(balls, 2);

  const computeTeamBatting = (innings: 1 | 2) => {
    const map = new Map<string, { runs: number; balls: number; fours: number; sixes: number; isOut: boolean }>();
    for (const b of balls) {
      if (b.innings !== innings) continue;
      const s = map.get(b.batter) ?? { runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false };
      s.runs += b.runsOffBat;
      if (b.extraType !== 'wide') s.balls += 1;
      if (b.runsOffBat === 4) s.fours += 1;
      if (b.runsOffBat === 6) s.sixes += 1;
      if (b.isWicket && (b.dismissedBatter || b.batter) === b.batter) s.isOut = true;
      map.set(b.batter, s);
    }
    return Array.from(map.entries())
      .map(([name, st]) => ({
        name,
        innings,
        ...st,
        strikeRate: st.balls > 0 ? Number(((st.runs / st.balls) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.runs - a.runs);
  };

  const computeTeamBowling = (innings: 1 | 2) => {
    const map = new Map<string, { legalBalls: number; runs: number; wickets: number }>();
    for (const b of balls) {
      if (b.innings !== innings) continue;
      const s = map.get(b.bowler) ?? { legalBalls: 0, runs: 0, wickets: 0 };
      const conceded = b.extraType === 'bye' || b.extraType === 'leg_bye' ? 0 : b.totalRuns;
      s.runs += conceded;
      if (b.isLegal) s.legalBalls += 1;
      if (b.isWicket && b.wicketType !== 'run out') s.wickets += 1;
      map.set(b.bowler, s);
    }
    return Array.from(map.entries())
      .map(([name, st]) => ({
        name,
        innings,
        overs: formatOvers(st.legalBalls),
        runs: st.runs,
        wickets: st.wickets,
        economy: st.legalBalls > 0 ? Number(((st.runs * 6) / st.legalBalls).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  };

  const allBatters = [...computeTeamBatting(1), ...computeTeamBatting(2)].sort((a, b) => b.runs - a.runs);
  const allBowlers = [...computeTeamBowling(1), ...computeTeamBowling(2)].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const factSheet = {
    matchTitle: match.title,
    venue: `${match.venue}, ${match.city}`,
    format: match.format,
    status: match.status,
    statusText: scorecard.statusText,
    totalBallsRecorded: balls.length,
    currentInnings: scorecard.innings,
    currentScore: `${scorecard.battingTeam} ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs (CRR ${scorecard.runRate})`,
    target: scorecard.target,
    requiredRuns: scorecard.requiredRuns,
    requiredBalls: scorecard.requiredBalls,
    requiredRunRate: scorecard.requiredRunRate,
    partnership: scorecard.partnership,
    extras: scorecard.extras,
    firstInningsSummary: inn1.list.length > 0 ? { team: match.teamA.name, runs: inn1.runs, wickets: inn1.wickets, overs: inn1.overs, runRate: inn1.runRate } : null,
    secondInningsSummary: inn2.list.length > 0 ? { team: match.teamB.name, runs: inn2.runs, wickets: inn2.wickets, overs: inn2.overs, runRate: inn2.runRate } : null,
    topScorer: allBatters[0] ?? null,
    topWicketTaker: allBowlers[0] ?? null,
    batters: allBatters,
    bowlers: allBowlers,
    fallOfWickets: scorecard.fallOfWickets,
    recentOvers: scorecard.overHistory.slice(-6).map((o) => ({
      over: o.over,
      runs: o.runs,
      wickets: o.wickets,
      bowler: o.bowler,
      balls: o.balls.join(' '),
    })),
    lastFiveBalls: balls.slice(-5).map((b) => ({
      seq: b.seq,
      over: b.overLabel,
      batter: b.batter,
      bowler: b.bowler,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      extraType: b.extraType,
      commentary: b.commentary,
    })),
  };

  // Extract allowed numeric tokens for post-generation hallucination verification
  const allowedNumbers = new Set<string>();
  const collect = (val: unknown) => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      allowedNumbers.add(String(val));
      allowedNumbers.add(String(Math.floor(val)));
      allowedNumbers.add(val.toFixed(1));
      allowedNumbers.add(val.toFixed(2));
    } else if (typeof val === 'string') {
      const matches = val.match(/\d+(?:\.\d+)?/g);
      if (matches) matches.forEach((m) => allowedNumbers.add(m));
    } else if (Array.isArray(val)) {
      val.forEach(collect);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(collect);
    }
  };
  collect(factSheet);
  // Common grammatical numbers allowed in cricket prose
  ['0', '1', '2', '3', '4', '6', '10', '20'].forEach((n) => allowedNumbers.add(n));

  return { factSheet, allowedNumbers };
}
