export type UserRole = 'fan' | 'admin';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye' | null;

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface BallEvent {
  seq: number;
  matchId: string;
  innings: 1 | 2;
  /** 1-indexed over number (1..oversLimit) */
  over: number;
  /** 1-indexed legal ball index within the over (or current legal count for extras) */
  ballInOver: number;
  /** Display notation e.g. "14.3" */
  overLabel: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  battingTeam: string;
  bowlingTeam: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  shotZone: string;
  shotAngleDeg: number; // for pitch/wagon-wheel & bat-ball animation
  shotDistance: number; // 0..1 normalized to boundary rope
  bowlingSpeedKph: number;
  pitchLine: 'off' | 'middle' | 'leg';
  pitchLength: 'yorker' | 'full' | 'good' | 'short';
  commentary: string;
  commentaryStatus: 'pending' | 'ready';
  scoreAfter: {
    runs: number;
    wickets: number;
    overs: string;
  };
  timestamp: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  maidens: number;
  economy: number;
  dots: number;
  isCurrent: boolean;
}

export interface OverSummary {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: PredictionBucket;
  balls: string[];
  bowler: string;
}

export interface InningsSummary {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  highlights: string[];
  generatedAt: string;
}

export interface MatchMeta {
  id: string;
  title: string;
  format: string;
  venue: string;
  city: string;
  teamA: {
    name: string;
    shortName: string;
    color: string;
  };
  teamB: {
    name: string;
    shortName: string;
    color: string;
  };
  oversLimit: number;
  status: 'live' | 'innings_break' | 'completed';
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  lastSeq: number;
  toss: string;
}

export interface ScorecardSnapshot {
  matchId: string;
  innings: 1 | 2;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  oversLimit: number;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  requiredRunRate: number | null;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  firstInnings: {
    battingTeam: string;
    battingShort: string;
    runs: number;
    wickets: number;
    overs: string;
  } | null;
  currentOver: number; // 1-indexed currently active over (or last completed)
  nextOpenOver: number | null; // 1-indexed next over open for predictions
  isPredictionLocked: boolean;
  partnership: {
    runs: number;
    balls: number;
  };
  thisOver: Array<{
    seq: number;
    label: string;
    kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';
  }>;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: Array<{
    wicket: number;
    runs: number;
    over: string;
    batter: string;
  }>;
  overHistory: OverSummary[];
  lastBall: BallEvent | null;
  lastSeq: number;
  status: 'live' | 'innings_break' | 'completed';
  statusText: string;
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface MatchListItem extends MatchMeta {
  scorecard: Pick<
    ScorecardSnapshot,
    | 'innings'
    | 'battingTeam'
    | 'battingShort'
    | 'bowlingTeam'
    | 'bowlingShort'
    | 'runs'
    | 'wickets'
    | 'overs'
    | 'runRate'
    | 'target'
    | 'statusText'
    | 'firstInnings'
    | 'lastBall'
  >;
}

export interface WSMessage {
  type:
    | 'ball'
    | 'commentary'
    | 'scorecard'
    | 'chat'
    | 'leaderboard'
    | 'prediction_scored'
    | 'innings_summary'
    | 'match_reset'
    | 'viewers'
    | 'replay_complete'
    | 'pong'
    | 'error';
  [key: string]: unknown;
}
