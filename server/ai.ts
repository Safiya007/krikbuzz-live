import { GoogleGenAI } from '@google/genai';
import type { BallEvent, InningsSummary, MatchMeta, ScorecardSnapshot } from '../src/shared/types.ts';
import { buildGroundedFactSheet, computeInningsSummaryStats } from './cricket.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getAI(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

const AI_MODEL = 'gemini-helium';

// Fast deterministic pre-filter for obvious abuse, threats, or slurs.
// Ensures instant HTTP 422 blocking even before the LLM round-trip.
const HARD_ABUSE_PATTERNS: RegExp[] = [
  /\b(kill\s+yourself|kys|go\s+die|i\s+will\s+kill|bomb\s+threat)\b/i,
  /\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|motherfuck\w*|cunt\w*|slut\w*|whore\w*|rape\w*)\b/i,
  /\b(madarchod|behenchod|bhenchod|chutiya|bhosdike|harami|gaandu|randi)\b/i,
  /\b(nigger|faggot|retard\w*)\b/i,
];

function extractNumericTokens(text: string): string[] {
  return text.match(/\d+(?:\.\d+)?/g) ?? [];
}

function isGeminiConfigError(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return 'Gemini API key is invalid or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'Gemini API quota reached. Please try again shortly.';
  }
  return null;
}

/**
 * Generates ONE punchy line of live cricket commentary strictly from the ball payload.
 * Never throws or blocks the live feed.
 */
export async function generateBallCommentary(ball: BallEvent): Promise<string | null> {
  const ai = getAI();
  if (!ai) return null;

  const ballData = {
    over: ball.overLabel,
    innings: ball.innings,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    shotZone: ball.shotZone,
    speedKph: ball.bowlingSpeedKph,
    length: ball.pitchLength,
    line: ball.pitchLine,
    scoreAfter: `${ball.scoreAfter.runs}/${ball.scoreAfter.wickets}`,
  };

  try {
    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      system_instruction:
        'You are a crisp T20 cricket television commentator. Write EXACTLY one lively sentence (max 22 words) describing ONLY the delivery data provided. Never invent crowd details, records, weather, match history, or unprovided numbers.',
      input: `Delivery data JSON:\n${JSON.stringify(ballData)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const text = interaction.output_text?.trim().replace(/\s+/g, ' ');
    if (!text) return null;
    return text.slice(0, 220);
  } catch (err) {
    // Non-blocking: live ball already carries its deterministic fallback commentary.
    console.warn('[ai:commentary] fallback kept:', err instanceof Error ? err.message : err);
    return null;
  }
}

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Moderates fan chat using a fast rule check followed by Gemini classification.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const cleaned = text.trim();
  for (const rx of HARD_ABUSE_PATTERNS) {
    if (rx.test(cleaned)) {
      return {
        allowed: false,
        reason: 'Message contains abusive or profane language.',
      };
    }
  }

  const ai = getAI();
  if (!ai) {
    return { allowed: true };
  }

  try {
    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      system_instruction:
        'You are a strict live sports fan chat moderator. Decide whether the message is safe for an all-ages cricket fan chat. Block hate speech, slurs, harassment, threats, sexual content, severe profanity, doxxing, or spam scams. Allow normal cricket banter, cheering, criticism of shots, team rivalry, and excitement. Respond strictly in JSON.',
      input: `Message to moderate: ${JSON.stringify(cleaned)}`,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            allowed: { type: 'boolean' },
            reason: { type: 'string' },
          },
          required: ['allowed', 'reason'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return { allowed: true };
    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message flagged by moderation policy.',
      };
    }
    return { allowed: true };
  } catch (err) {
    console.warn('[ai:moderation] LLM check skipped:', err instanceof Error ? err.message : err);
    return { allowed: true };
  }
}

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  sources: string[];
  error?: string;
}

/**
 * Grounded Q&A over persisted match balls only.
 * Enforces numeric verification against the match fact sheet so numbers cannot be invented.
 */
export async function askTheMatch(
  question: string,
  match: MatchMeta,
  balls: BallEvent[],
  scorecard: ScorecardSnapshot
): Promise<AskResult> {
  if (balls.length === 0) {
    return {
      answer: "No deliveries have been recorded in this match yet, so I can't answer match stats questions yet.",
      grounded: true,
      refused: true,
      sources: ['live_scorecard'],
    };
  }

  const { factSheet, allowedNumbers } = buildGroundedFactSheet(match, balls, scorecard);

  // Detect clearly out-of-scope questions upfront
  const outOfScope = /\b(weather|rain\s+forecast|temperature|pitch\s+report|ticket\s+price|world\s+cup\s+19|2011|2019|2023|career|biography|wife|salary|net\s+worth|who\s+will\s+win|predict\s+the\s+next\s+ball|next\s+ball\s+outcome|tomorrow)\b/i;
  if (outOfScope.test(question)) {
    return {
      answer:
        "I can only answer questions from this match's recorded ball-by-ball data (scores, batters, bowlers, overs, partnerships, wickets, and run rate). I don't have data for that question.",
      grounded: true,
      refused: true,
      sources: ['guardrail_scope_check'],
    };
  }

  const ai = getAI();
  if (!ai) {
    return answerFromFactSheetFallback(question, factSheet);
  }

  try {
    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      system_instruction: [
        'You are Krikbuzz Live Match Analyst.',
        'STRICT GROUNDING RULES:',
        '1. Answer ONLY using the exact JSON Match Fact Sheet provided.',
        '2. NEVER invent, estimate, round differently, or bring in outside cricket knowledge.',
        '3. If the question cannot be answered strictly from the JSON fact sheet, reply clearly: "I cannot answer that from the recorded match data."',
        '4. Keep answers concise (1 to 3 sentences), factual, and crisp.',
        '5. Use exact numbers exactly as shown in the JSON.',
      ].join('\n'),
      input: `MATCH FACT SHEET:\n${JSON.stringify(factSheet)}\n\nFAN QUESTION: ${question}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const candidate = interaction.output_text?.trim();
    if (!candidate) {
      return answerFromFactSheetFallback(question, factSheet);
    }

    // Numeric Hallucination Guardrail: verify every number in the AI answer exists in the fact sheet!
    const numsInAnswer = extractNumericTokens(candidate);
    const ungroundedNums = numsInAnswer.filter((num) => {
      if (allowedNumbers.has(num)) return false;
      const normalized = String(Number(num));
      return !allowedNumbers.has(normalized);
    });

    if (ungroundedNums.length > 0) {
      console.warn('[ai:ask] Blocked potentially ungrounded numbers:', ungroundedNums, 'in:', candidate);
      return answerFromFactSheetFallback(question, factSheet, true);
    }

    const refused = /cannot answer|don't have|not in the recorded|no data/i.test(candidate);
    return {
      answer: candidate,
      grounded: true,
      refused,
      sources: [`balls:1..${balls[balls.length - 1].seq}`, 'scorecard_snapshot'],
    };
  } catch (err) {
    const configErr = isGeminiConfigError(err);
    if (configErr) {
      return {
        answer: configErr,
        grounded: false,
        refused: true,
        sources: [],
        error: configErr,
      };
    }
    console.warn('[ai:ask] falling back to deterministic fact sheet:', err instanceof Error ? err.message : err);
    return answerFromFactSheetFallback(question, factSheet);
  }
}

function answerFromFactSheetFallback(
  question: string,
  factSheet: ReturnType<typeof buildGroundedFactSheet>['factSheet'],
  guardrailTriggered = false
): AskResult {
  const q = question.toLowerCase();
  const sources = [`balls:1..${factSheet.totalBallsRecorded}`, 'deterministic_fact_sheet'];

  if (/top\s*scor|highest\s*scor|most\s*runs|leading\s*run/.test(q) && factSheet.topScorer) {
    const b = factSheet.topScorer;
    return {
      answer: `${b.name} is the top scorer with ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, strike rate ${b.strikeRate}).`,
      grounded: true,
      refused: false,
      sources,
    };
  }
  if (/wicket|bowler|best\s*bowl|most\s*wick/.test(q) && factSheet.topWicketTaker) {
    const bw = factSheet.topWicketTaker;
    return {
      answer: `${bw.name} leads the bowling with ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runs} runs in ${bw.overs} overs (economy ${bw.economy}).`,
      grounded: true,
      refused: false,
      sources,
    };
  }
  if (/score|status|run\s*rate|target|need|require/.test(q)) {
    const extra =
      factSheet.target !== null && factSheet.requiredRuns !== null
        ? ` Target is ${factSheet.target}; ${factSheet.requiredRuns} runs needed from ${factSheet.requiredBalls} balls (RRR ${factSheet.requiredRunRate}).`
        : '';
    return {
      answer: `${factSheet.currentScore}.${extra}`,
      grounded: true,
      refused: false,
      sources,
    };
  }
  if (/partner/.test(q)) {
    return {
      answer: `The current partnership is ${factSheet.partnership.runs} runs off ${factSheet.partnership.balls} legal balls.`,
      grounded: true,
      refused: false,
      sources,
    };
  }
  if (/extra|wide|no\s*ball/.test(q)) {
    return {
      answer: `Extras so far total ${factSheet.extras.total} (wides ${factSheet.extras.wides}, no-balls ${factSheet.extras.noBalls}, byes ${factSheet.extras.byes}, leg-byes ${factSheet.extras.legByes}).`,
      grounded: true,
      refused: false,
      sources,
    };
  }

  return {
    answer: guardrailTriggered
      ? `Based strictly on the recorded data: ${factSheet.currentScore}. Top scorer is ${factSheet.topScorer?.name ?? 'N/A'} (${factSheet.topScorer?.runs ?? 0} runs).`
      : `I can only answer from the recorded match data. Currently ${factSheet.currentScore}. Try asking about the top scorer, best bowler, partnership, extras, or target.`,
    grounded: true,
    refused: !guardrailTriggered,
    sources,
  };
}

/**
 * G2: Generates an AI innings summary with exactly 3 grounded highlights when an innings concludes.
 */
export async function generateInningsSummary(
  innings: 1 | 2,
  match: MatchMeta,
  balls: BallEvent[]
): Promise<InningsSummary> {
  const stats = computeInningsSummaryStats(balls, innings);
  const battingTeam = innings === 1 ? match.teamA.name : match.teamB.name;
  const bowlingTeam = innings === 1 ? match.teamB.name : match.teamA.name;

  // Compute top batter & top bowler for the innings
  const batMap = new Map<string, { runs: number; balls: number; fours: number; sixes: number }>();
  const bowlMap = new Map<string, { wickets: number; runs: number; legalBalls: number }>();
  for (const b of stats.list) {
    const bt = batMap.get(b.batter) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
    bt.runs += b.runsOffBat;
    if (b.extraType !== 'wide') bt.balls += 1;
    if (b.runsOffBat === 4) bt.fours += 1;
    if (b.runsOffBat === 6) bt.sixes += 1;
    batMap.set(b.batter, bt);

    const bw = bowlMap.get(b.bowler) ?? { wickets: 0, runs: 0, legalBalls: 0 };
    bw.runs += b.extraType === 'bye' || b.extraType === 'leg_bye' ? 0 : b.totalRuns;
    if (b.isLegal) bw.legalBalls += 1;
    if (b.isWicket && b.wicketType !== 'run out') bw.wickets += 1;
    bowlMap.set(b.bowler, bw);
  }

  const topBat = Array.from(batMap.entries()).sort((a, b) => b[1].runs - a[1].runs)[0];
  const topBowl = Array.from(bowlMap.entries()).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];

  const fallbackHighlights = [
    `${battingTeam} finished on ${stats.runs}/${stats.wickets} in ${stats.overs} overs at a run rate of ${stats.runRate}.`,
    topBat
      ? `${topBat[0]} anchored the innings with ${topBat[1].runs} runs off ${topBat[1].balls} balls (${topBat[1].fours}x4, ${topBat[1].sixes}x6).`
      : `Scoring remained brisk with ${stats.extras.total} extras conceded.`,
    topBowl
      ? `${topBowl[0]} led ${bowlingTeam}'s attack with ${topBowl[1].wickets} wicket${topBowl[1].wickets === 1 ? '' : 's'} for ${topBowl[1].runs} runs.`
      : `${bowlingTeam} conceded ${stats.runs} runs across ${stats.overs} overs.`,
  ];

  const ai = getAI();
  if (!ai) {
    return {
      innings,
      battingTeam,
      bowlingTeam,
      runs: stats.runs,
      wickets: stats.wickets,
      overs: stats.overs,
      runRate: stats.runRate,
      highlights: fallbackHighlights,
      generatedAt: new Date().toISOString(),
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      system_instruction:
        'Generate exactly 3 crisp cricket innings highlights strictly from the provided JSON stats. Never invent numbers or events. Return valid JSON array of 3 strings.',
      input: JSON.stringify({
        innings,
        battingTeam,
        bowlingTeam,
        runs: stats.runs,
        wickets: stats.wickets,
        overs: stats.overs,
        runRate: stats.runRate,
        extras: stats.extras.total,
        topBatters: Array.from(batMap.entries())
          .sort((a, b) => b[1].runs - a[1].runs)
          .slice(0, 3),
        topBowlers: Array.from(bowlMap.entries())
          .sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)
          .slice(0, 3),
      }),
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      store: false,
    });
    const parsed = JSON.parse(interaction.output_text?.trim() || '[]') as string[];
    const highlights = Array.isArray(parsed) && parsed.length === 3 ? parsed : fallbackHighlights;
    return {
      innings,
      battingTeam,
      bowlingTeam,
      runs: stats.runs,
      wickets: stats.wickets,
      overs: stats.overs,
      runRate: stats.runRate,
      highlights,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      innings,
      battingTeam,
      bowlingTeam,
      runs: stats.runs,
      wickets: stats.wickets,
      overs: stats.overs,
      runRate: stats.runRate,
      highlights: fallbackHighlights,
      generatedAt: new Date().toISOString(),
    };
  }
}
