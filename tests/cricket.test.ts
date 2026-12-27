import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketForRuns,
  buildGroundedFactSheet,
  buildNextBall,
  calculateRunRate,
  computeScorecard,
  formatOvers,
  scorePrediction,
} from '../server/cricket.ts';
import type { BallEvent, MatchMeta } from '../src/shared/types.ts';

function makeMatch(): MatchMeta {
  return {
    id: 'demo',
    title: 'Test Match',
    format: 'T20',
    venue: 'Wankhede',
    city: 'Mumbai',
    teamA: { name: 'Mumbai Strikers', shortName: 'MST', color: '#3B82F6' },
    teamB: { name: 'Chennai Kings', shortName: 'CKG', color: '#F59E0B' },
    oversLimit: 20,
    status: 'live',
    simulatorRunning: false,
    simulatorIntervalMs: 3000,
    lastSeq: 0,
    toss: 'Mumbai Strikers won the toss',
  };
}

describe('Cricket scoring engine', () => {
  it('formats overs using legal deliveries only', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(15), '2.3');
  });

  it('calculates run rate accurately', () => {
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(12, 6), 12);
    assert.equal(calculateRunRate(45, 30), 9);
  });

  it('classifies over run buckets and scores predictions correctly', () => {
    assert.equal(bucketForRuns(0), '0-5');
    assert.equal(bucketForRuns(5), '0-5');
    assert.equal(bucketForRuns(6), '6-10');
    assert.equal(bucketForRuns(10), '6-10');
    assert.equal(bucketForRuns(11), '11+');

    assert.equal(scorePrediction('0-5', 4).points, 10);
    assert.equal(scorePrediction('0-5', 7).points, 3);
    assert.equal(scorePrediction('0-5', 14).points, 0);
    assert.equal(scorePrediction('6-10', 12).points, 3);
    assert.equal(scorePrediction('11+', 18).points, 10);
  });

  it('does not count wides or no-balls as legal deliveries in overs', () => {
    const match = makeMatch();
    const balls: BallEvent[] = [];
    const b1 = buildNextBall(match, balls, { extraType: 'wide', runs: 1 }).ball;
    match.lastSeq = b1.seq;
    balls.push(b1);

    const b2 = buildNextBall(match, balls, { extraType: 'no_ball', runs: 4 }).ball;
    match.lastSeq = b2.seq;
    balls.push(b2);

    const b3 = buildNextBall(match, balls, { runs: 6 }).ball;
    match.lastSeq = b3.seq;
    balls.push(b3);

    const sc = computeScorecard(match, balls);
    assert.equal(sc.legalBalls, 1);
    assert.equal(sc.overs, '0.1');
    assert.equal(sc.runs, 1 + 5 + 6);
    assert.equal(sc.extras.wides, 1);
    assert.equal(sc.extras.noBalls, 1);
  });

  it('tracks wickets, partnerships, and grounded fact sheet numeric tokens', () => {
    const match = makeMatch();
    const balls: BallEvent[] = [];
    const b1 = buildNextBall(match, balls, { runs: 4 }).ball;
    match.lastSeq = b1.seq;
    balls.push(b1);

    const b2 = buildNextBall(match, balls, { isWicket: true, wicketType: 'bowled' }).ball;
    match.lastSeq = b2.seq;
    balls.push(b2);

    const sc = computeScorecard(match, balls);
    assert.equal(sc.wickets, 1);
    assert.equal(sc.fallOfWickets.length, 1);
    assert.equal(sc.partnership.runs, 0);

    const { factSheet, allowedNumbers } = buildGroundedFactSheet(match, balls, sc);
    assert.equal(factSheet.topScorer?.runs, 4);
    assert.ok(allowedNumbers.has('4'));
    assert.ok(allowedNumbers.has('1'));
  });
});
