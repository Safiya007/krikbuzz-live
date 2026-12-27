import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Compass, Activity } from 'lucide-react';
import type { BallEvent } from '../shared/types.ts';

interface LivePitchStageProps {
  ball: BallEvent | null;
  inningsBalls: BallEvent[];
  replayNonce: number;
  onReplay: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

interface FlyingStump {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  len: number;
  color: string;
}

export function LivePitchStage({ ball, inningsBalls, replayNonce, onReplay }: LivePitchStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewMode, setViewMode] = useState<'pitch' | 'wagon'>('pitch');
  const [burstLabel, setBurstLabel] = useState<{ text: string; sub: string; tone: 'six' | 'four' | 'wicket' | 'normal'; key: number } | null>(null);
  const animRef = useRef<number | null>(null);

  // Trigger dramatic event overlay badge when a boundary or wicket lands
  useEffect(() => {
    if (!ball) return;
    if (ball.isWicket) {
      setBurstLabel({
        text: 'WICKET!',
        sub: `${ball.batter} ${ball.wicketType || 'out'}`,
        tone: 'wicket',
        key: ball.seq * 100 + replayNonce,
      });
    } else if (ball.runsOffBat === 6) {
      setBurstLabel({
        text: 'SIX!',
        sub: `Over ${ball.shotZone} · ${ball.batter}`,
        tone: 'six',
        key: ball.seq * 100 + replayNonce,
      });
    } else if (ball.runsOffBat === 4) {
      setBurstLabel({
        text: 'FOUR!',
        sub: `Crisp through ${ball.shotZone}`,
        tone: 'four',
        key: ball.seq * 100 + replayNonce,
      });
    } else if (ball.extraType === 'wide') {
      setBurstLabel({
        text: 'WIDE',
        sub: `${ball.extraRuns} extra run`,
        tone: 'normal',
        key: ball.seq * 100 + replayNonce,
      });
    } else if (ball.extraType === 'no_ball') {
      setBurstLabel({
        text: 'NO BALL',
        sub: 'Free hit energy',
        tone: 'normal',
        key: ball.seq * 100 + replayNonce,
      });
    } else {
      setBurstLabel(null);
    }
  }, [ball?.seq, replayNonce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(300, rect.width);
      height = Math.max(210, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    if (viewMode === 'wagon') {
      const drawWagon = () => {
        ctx.clearRect(0, 0, width, height);
        const cx = width / 2;
        const cy = height / 2 + 4;
        const rx = Math.min(width * 0.43, height * 0.62);
        const ry = height * 0.42;

        // Stadium outfield gradient
        const grad = ctx.createRadialGradient(cx, cy, ry * 0.1, cx, cy, Math.max(rx, ry) * 1.15);
        grad.addColorStop(0, '#12402B');
        grad.addColorStop(0.55, '#0B2B1E');
        grad.addColorStop(1, '#071713');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Outfield mower bands
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.clip();
        for (let i = -8; i <= 8; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
          ctx.fillRect(cx + i * (rx / 6), cy - ry, rx / 6, ry * 2);
        }
        ctx.restore();

        // Boundary rope
        ctx.strokeStyle = 'rgba(248,250,252,0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // 30-yard inner circle
        ctx.strokeStyle = 'rgba(248,250,252,0.32)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 0.52, ry * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Central pitch strip
        ctx.fillStyle = '#C9A875';
        ctx.fillRect(cx - 5, cy - 18, 10, 36);

        // Zone compass labels
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(226,232,240,0.6)';
        ctx.textAlign = 'center';
        ctx.fillText('Straight', cx, cy - ry + 13);
        ctx.fillText('Keeper', cx, cy + ry - 6);
        ctx.textAlign = 'left';
        ctx.fillText('Off', cx - rx + 10, cy + 3);
        ctx.textAlign = 'right';
        ctx.fillText('Leg', cx + rx - 10, cy + 3);

        // Plot shots
        const shots = inningsBalls.filter((b) => b.runsOffBat > 0 || b.isWicket).slice(-45);
        for (const s of shots) {
          const rad = ((s.shotAngleDeg - 90) * Math.PI) / 180;
          const dist = Math.min(1, Math.max(0.18, s.shotDistance));
          const tx = cx + Math.cos(rad) * rx * dist;
          const ty = cy + Math.sin(rad) * ry * dist;
          const isLatest = ball && s.seq === ball.seq;
          const stroke = s.isWicket
            ? '#EF4444'
            : s.runsOffBat === 6
            ? '#F59E0B'
            : s.runsOffBat === 4
            ? '#38BDF8'
            : 'rgba(16,185,129,0.75)';

          ctx.strokeStyle = stroke;
          ctx.globalAlpha = isLatest ? 1 : 0.62;
          ctx.lineWidth = isLatest ? 3 : s.runsOffBat >= 4 ? 2 : 1.25;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          ctx.fillStyle = stroke;
          ctx.beginPath();
          ctx.arc(tx, ty, isLatest ? 4.5 : 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      };
      drawWagon();
      return () => ro.disconnect();
    }

    // ==================== PITCH BAT & BALL LIVE ANIMATION ====================
    const startTime = performance.now();
    const duration = prefersReduced ? 1 : 2150;
    const particles: Particle[] = [];
    const flyingStumps: FlyingStump[] = [];
    const trail: Array<{ x: number; y: number; alpha: number }> = [];
    let impactSpawned = false;
    let bounceSpawned = false;

    const lineOffsetMap = { off: -0.22, middle: 0, leg: 0.22 };
    const lengthMap = { yorker: 0.9, full: 0.77, good: 0.63, short: 0.45 };

    const activeBall = ball;
    const pitchLineFactor = activeBall ? lineOffsetMap[activeBall.pitchLine] : 0;
    const pitchLengthFactor = activeBall ? lengthMap[activeBall.pitchLength] : 0.64;

    const drawStumps = (x: number, y: number, scale: number, hideBroken = false) => {
      const gap = 5 * scale;
      const h = 28 * scale;
      ctx.save();
      if (!hideBroken) {
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = Math.max(1.8, 2.8 * scale);
        ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(x + i * gap, y);
          ctx.lineTo(x + i * gap, y - h);
          ctx.stroke();
        }
        // Bails
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = Math.max(1.8, 2.4 * scale);
        ctx.beginPath();
        ctx.moveTo(x - gap - 1, y - h);
        ctx.lineTo(x + gap + 1, y - h);
        ctx.stroke();
      } else {
        // Just the stumps base marks on wicket shatter
        ctx.fillStyle = 'rgba(239,68,68,0.4)';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.arc(x + i * gap, y, 2.2 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    };

    const drawBat = (bx: number, by: number, swingAngle: number, hitFlash: number) => {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(swingAngle);

      // Handle
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-3.2, -48, 6.4, 24);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      for (let gy = -44; gy < -25; gy += 4) {
        ctx.beginPath();
        ctx.moveTo(-3.2, gy);
        ctx.lineTo(3.2, gy);
        ctx.stroke();
      }

      // English willow blade
      const bladeGrad = ctx.createLinearGradient(-8, -24, 8, 18);
      bladeGrad.addColorStop(0, hitFlash > 0 ? '#FEF08A' : '#F3DFB4');
      bladeGrad.addColorStop(0.55, hitFlash > 0 ? '#FDE047' : '#DFBC7E');
      bladeGrad.addColorStop(1, '#B8894B');
      ctx.fillStyle = bladeGrad;
      ctx.beginPath();
      ctx.roundRect(-8.5, -24, 17, 42, [3, 3, 5, 5]);
      ctx.fill();

      ctx.strokeStyle = '#7C5A2C';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Brand sticker stripe
      ctx.fillStyle = '#0F766E';
      ctx.fillRect(-6, -18, 12, 8);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(-6, -10, 12, 2.5);

      ctx.restore();
    };

    const drawCricketBall = (x: number, y: number, r: number, spin: number) => {
      ctx.save();
      ctx.translate(x, y);
      const ballGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.12, 0, 0, r);
      ballGrad.addColorStop(0, '#F87171');
      ballGrad.addColorStop(0.45, '#DC2626');
      ballGrad.addColorStop(1, '#7F1D1D');
      ctx.fillStyle = ballGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Rotating stitched seam
      ctx.rotate(spin);
      ctx.strokeStyle = 'rgba(248,250,252,0.92)';
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.setLineDash([Math.max(1.5, r * 0.25), Math.max(1.2, r * 0.16)]);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(0, r * 0.85);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    const spawnBurst = (x: number, y: number, color: string, count: number, speed: number, gravity = 0.08) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const mag = speed * (0.4 + Math.random() * 0.9);
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * mag,
          vy: Math.sin(ang) * mag - 0.6,
          radius: 1.8 + Math.random() * 2.8,
          life: 1,
          maxLife: 24 + Math.random() * 22,
          color,
          gravity,
        });
      }
    };

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);

      // Subtle micro-shake on wicket or six impact
      let shakeX = 0;
      let shakeY = 0;
      if (activeBall && t > 0.52 && t < 0.72) {
        if (activeBall.isWicket) {
          const damp = (0.72 - t) / 0.2;
          shakeX = Math.sin(elapsed * 0.11) * 5 * damp;
          shakeY = Math.cos(elapsed * 0.14) * 3 * damp;
        } else if (activeBall.runsOffBat === 6) {
          const damp = (0.72 - t) / 0.2;
          shakeX = Math.sin(elapsed * 0.08) * 2.5 * damp;
        }
      }

      ctx.save();
      ctx.translate(shakeX, shakeY);
      ctx.clearRect(-12, -12, width + 24, height + 24);

      // Sky & floodlight stadium atmosphere
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#070C17');
      bg.addColorStop(0.32, '#0B1627');
      bg.addColorStop(0.38, '#0D2E20');
      bg.addColorStop(1, '#061B13');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Soft floodlight cones from top corners
      const glowLeft = ctx.createRadialGradient(width * 0.12, height * 0.08, 4, width * 0.12, height * 0.08, width * 0.42);
      glowLeft.addColorStop(0, 'rgba(226,232,240,0.22)');
      glowLeft.addColorStop(1, 'rgba(226,232,240,0)');
      ctx.fillStyle = glowLeft;
      ctx.fillRect(0, 0, width, height * 0.65);

      const glowRight = ctx.createRadialGradient(width * 0.88, height * 0.08, 4, width * 0.88, height * 0.08, width * 0.42);
      glowRight.addColorStop(0, 'rgba(226,232,240,0.22)');
      glowRight.addColorStop(1, 'rgba(226,232,240,0)');
      ctx.fillStyle = glowRight;
      ctx.fillRect(0, 0, width, height * 0.65);

      // Perspective mowed grass stripes
      const horizonY = height * 0.3;
      const numStripes = 7;
      for (let i = 0; i < numStripes; i++) {
        const y0 = horizonY + ((height - horizonY) * i) / numStripes;
        const y1 = horizonY + ((height - horizonY) * (i + 1)) / numStripes;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(16,185,129,0.06)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, y0, width, y1 - y0);
      }

      // Boundary rope horizon line
      ctx.strokeStyle = 'rgba(248,250,252,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 8);
      ctx.quadraticCurveTo(width * 0.5, horizonY - 2, width, horizonY + 8);
      ctx.stroke();

      // Perspective 22-yard pitch strip
      const cx = width * 0.5;
      const pitchTopY = horizonY + 12;
      const pitchBotY = height - 18;
      const topHalfW = Math.min(26, width * 0.045);
      const botHalfW = Math.min(110, width * 0.19);

      const pitchGrad = ctx.createLinearGradient(0, pitchTopY, 0, pitchBotY);
      pitchGrad.addColorStop(0, '#A58355');
      pitchGrad.addColorStop(0.5, '#CBB07F');
      pitchGrad.addColorStop(1, '#DFC493');
      ctx.fillStyle = pitchGrad;
      ctx.beginPath();
      ctx.moveTo(cx - topHalfW, pitchTopY);
      ctx.lineTo(cx + topHalfW, pitchTopY);
      ctx.lineTo(cx + botHalfW, pitchBotY);
      ctx.lineTo(cx - botHalfW, pitchBotY);
      ctx.closePath();
      ctx.fill();

      // Popping creases
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 2;
      // Far crease
      ctx.beginPath();
      ctx.moveTo(cx - topHalfW - 8, pitchTopY + 12);
      ctx.lineTo(cx + topHalfW + 8, pitchTopY + 12);
      ctx.stroke();
      // Near batting crease
      const battingY = pitchBotY - 22;
      ctx.beginPath();
      ctx.moveTo(cx - botHalfW - 14, battingY);
      ctx.lineTo(cx + botHalfW + 14, battingY);
      ctx.stroke();

      // Side return creases
      ctx.beginPath();
      ctx.moveTo(cx - botHalfW * 0.65, battingY);
      ctx.lineTo(cx - botHalfW * 0.65, pitchBotY);
      ctx.moveTo(cx + botHalfW * 0.65, battingY);
      ctx.lineTo(cx + botHalfW * 0.65, pitchBotY);
      ctx.stroke();

      // Pitch length target zone marker
      const bounceY = pitchTopY + (battingY - pitchTopY) * pitchLengthFactor;
      const bounceHalfW = topHalfW + (botHalfW - topHalfW) * pitchLengthFactor;
      const bounceX = cx + pitchLineFactor * bounceHalfW;

      ctx.strokeStyle =
        activeBall?.isWicket
          ? 'rgba(239,68,68,0.55)'
          : activeBall && activeBall.runsOffBat >= 4
          ? 'rgba(245,158,11,0.5)'
          : 'rgba(16,185,129,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(bounceX, bounceY, 13, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Far bowler stumps
      drawStumps(cx, pitchTopY + 4, 0.52);

      // Delivery coordinates timeline
      const releaseX = cx - topHalfW * 0.45;
      const releaseY = pitchTopY - 6;
      const hitX = cx + pitchLineFactor * (botHalfW * 0.72) + (activeBall?.extraType === 'wide' ? 38 : 0);
      const hitY = battingY - 12;

      const tBounce = 0.34;
      const tHit = 0.53;

      let ballX = releaseX;
      let ballY = releaseY;
      let shadowY = releaseY + 12;
      let ballR = 4;
      let ballVisible = Boolean(activeBall);

      if (activeBall) {
        if (t <= tBounce) {
          const p = t / tBounce;
          const ease = p * p * 0.25 + p * 0.75;
          ballX = releaseX + (bounceX - releaseX) * ease;
          const arcLift = Math.sin(p * Math.PI) * 28;
          ballY = releaseY + (bounceY - releaseY) * ease - arcLift;
          shadowY = releaseY + 10 + (bounceY - releaseY - 10) * ease;
          ballR = 3.8 + ease * 3.6;
        } else if (t <= tHit) {
          const p = (t - tBounce) / (tHit - tBounce);
          if (!bounceSpawned) {
            bounceSpawned = true;
            spawnBurst(bounceX, bounceY, 'rgba(245,233,205,0.85)', 8, 1.4, 0.05);
          }
          ballX = bounceX + (hitX - bounceX) * p;
          const rise = Math.sin(p * Math.PI) * (activeBall.pitchLength === 'short' ? 26 : 14);
          ballY = bounceY + (hitY - bounceY) * p - rise;
          shadowY = bounceY + (battingY - bounceY) * p;
          ballR = 7.4 + p * 3.2;
        } else {
          const p = (t - tHit) / (1 - tHit);
          if (!impactSpawned) {
            impactSpawned = true;
            if (activeBall.isWicket) {
              spawnBurst(cx, battingY - 14, '#EF4444', 22, 3.8, 0.14);
              // Spawn tumbling stumps & flying bails
              for (let i = -1; i <= 1; i++) {
                flyingStumps.push({
                  x: cx + i * 9,
                  y: battingY - 2,
                  vx: (i * 1.9) + (Math.random() - 0.5) * 1.5,
                  vy: -3.2 - Math.random() * 2.2,
                  angle: 0,
                  vAngle: (i === 0 ? 0.24 : i * 0.18),
                  len: 46,
                  color: '#F8FAFC',
                });
              }
              flyingStumps.push(
                { x: cx - 8, y: battingY - 46, vx: -2.4, vy: -4.8, angle: 0, vAngle: -0.34, len: 14, color: '#F59E0B' },
                { x: cx + 8, y: battingY - 46, vx: 2.8, vy: -4.5, angle: 0, vAngle: 0.36, len: 14, color: '#F59E0B' }
              );
            } else if (activeBall.runsOffBat === 6) {
              spawnBurst(hitX, hitY, '#F59E0B', 26, 4.4, 0.08);
            } else if (activeBall.runsOffBat === 4) {
              spawnBurst(hitX, hitY, '#38BDF8', 18, 3.6, 0.07);
            } else if (activeBall.runsOffBat > 0) {
              spawnBurst(hitX, hitY, '#10B981', 10, 2.2, 0.07);
            } else {
              spawnBurst(hitX, hitY, '#CBD5E1', 6, 1.4, 0.08);
            }
          }

          if (activeBall.isWicket) {
            ballX = hitX + (cx + 12 - hitX) * p;
            ballY = hitY + (battingY - 12 - hitY) * p + p * 8;
            shadowY = battingY;
            ballR = 10.6 - p * 1.6;
          } else if (activeBall.extraType === 'wide') {
            ballX = hitX + p * 75;
            ballY = hitY + p * 14;
            shadowY = battingY + 10;
            ballR = Math.max(4, 10.2 - p * 3);
          } else {
            // Shot trajectory guided by actual shotAngleDeg!
            const shotRad = ((activeBall.shotAngleDeg - 90) * Math.PI) / 180;
            const travel =
              activeBall.runsOffBat === 6
                ? width * 0.56
                : activeBall.runsOffBat === 4
                ? width * 0.46
                : activeBall.runsOffBat >= 2
                ? width * 0.3
                : activeBall.runsOffBat === 1
                ? width * 0.19
                : 32;
            const targetX = hitX + Math.cos(shotRad) * travel;
            const targetY = Math.min(height - 16, Math.max(horizonY - 22, hitY + Math.sin(shotRad) * (height * 0.48) - (activeBall.runsOffBat === 6 ? 78 : activeBall.runsOffBat === 4 ? 18 : 6)));
            ballX = hitX + (targetX - hitX) * p;
            const loft =
              activeBall.runsOffBat === 6
                ? Math.sin(p * Math.PI) * 105
                : activeBall.runsOffBat === 4
                ? Math.sin(p * Math.PI) * 16
                : Math.sin(p * Math.PI) * 10;
            ballY = hitY + (targetY - hitY) * p - loft;
            shadowY = hitY + (targetY - hitY) * p + 6;
            ballR = Math.max(3.2, 10.5 - p * (activeBall.runsOffBat === 6 ? 5.6 : 6.2));
            if (p > 0.94 && activeBall.runsOffBat >= 4) ballVisible = false;
          }
        }
      }

      // Near stumps
      drawStumps(cx, battingY + 4, 1.48, Boolean(activeBall?.isWicket && t >= tHit));

      // Flying stumps physics on wicket
      for (const st of flyingStumps) {
        st.x += st.vx;
        st.y += st.vy;
        st.vy += 0.22;
        st.angle += st.vAngle;
        ctx.save();
        ctx.translate(st.x, st.y);
        ctx.rotate(st.angle);
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.len > 20 ? 4.2 : 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -st.len / 2);
        ctx.lineTo(0, st.len / 2);
        ctx.stroke();
        ctx.restore();
      }

      // Bat swing choreography
      const batPivotX = cx - 28;
      const batPivotY = battingY - 22;
      let swingAngle = -0.78; // Ready backlift
      let hitFlash = 0;
      if (activeBall) {
        if (t < tHit - 0.14) {
          // Draw back further during run-in
          swingAngle = -0.78 - (t / (tHit - 0.14)) * 0.42;
        } else if (t < tHit + 0.06) {
          // Explosive downswing through impact
          const sp = (t - (tHit - 0.14)) / 0.2;
          swingAngle = -1.2 + sp * (activeBall.runsOffBat >= 4 ? 2.1 : 1.45);
          if (Math.abs(t - tHit) < 0.05 && !activeBall.isWicket) {
            hitFlash = 1;
          }
        } else {
          // Follow-through hold
          const fp = Math.min(1, (t - (tHit + 0.06)) / 0.22);
          const targetFollow = activeBall.runsOffBat >= 4 ? 1.15 : 0.35;
          swingAngle = (activeBall.runsOffBat >= 4 ? 0.9 : 0.25) + fp * (targetFollow - 0.9) * (activeBall.runsOffBat >= 4 ? -0.35 : 0.2);
        }
      }
      drawBat(batPivotX, batPivotY, swingAngle, hitFlash);

      // Luminous speed trail behind ball
      if (ballVisible && activeBall) {
        trail.push({ x: ballX, y: ballY, alpha: 0.75 });
        if (trail.length > 18) trail.shift();
      }
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1];
        const curr = trail[i];
        const ratio = i / trail.length;
        ctx.strokeStyle =
          activeBall?.isWicket && t >= tHit
            ? `rgba(239,68,68,${ratio * 0.85})`
            : activeBall?.runsOffBat === 6 && t >= tHit
            ? `rgba(245,158,11,${ratio * 0.92})`
            : activeBall?.runsOffBat === 4 && t >= tHit
            ? `rgba(56,189,248,${ratio * 0.92})`
            : `rgba(248,113,113,${ratio * 0.72})`;
        ctx.lineWidth = Math.max(1.5, ratio * (t >= tHit ? 6.5 : 4.2));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }

      // Ground contact shadow
      if (ballVisible && activeBall) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(ballX, shadowY, Math.max(3, ballR * 1.1), Math.max(1.5, ballR * 0.4), 0, 0, Math.PI * 2);
        ctx.fill();

        drawCricketBall(ballX, ballY, ballR, elapsed * 0.025);
      }

      // Particles (chalk dust, willow sparks, six confetti)
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += pt.gravity;
        pt.life += 1;
        const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        if (alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      if (t < 1 || particles.length > 0 || flyingStumps.some((s) => s.y < height + 60)) {
        animRef.current = requestAnimationFrame(renderFrame);
      }
    };

    animRef.current = requestAnimationFrame(renderFrame);
    return () => {
      ro.disconnect();
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [ball?.seq, replayNonce, viewMode, inningsBalls.length]);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#070C17] border border-slate-800/80 shadow-lg">
      {/* Subtle stage top toolbar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1 bg-slate-950/75 backdrop-blur-md p-1 rounded-lg border border-white/10 pointer-events-auto">
          <button
            type="button"
            onClick={() => setViewMode('pitch')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'pitch'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
            aria-label="Live Pitch Replay"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Pitch</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('wagon')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'wagon'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
            aria-label="Wagon Wheel Shot Map"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Wagon Wheel</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onReplay}
          disabled={!ball}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-950/75 hover:bg-slate-900 text-slate-200 border border-white/10 backdrop-blur-md transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          aria-label="Replay last delivery animation"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Replay</span>
        </button>
      </div>

      {/* Live canvas viewport */}
      <canvas
        ref={canvasRef}
        className="block w-full h-[230px] sm:h-[268px]"
        aria-label={
          ball
            ? `Animated cricket pitch showing ${ball.bowler} bowling to ${ball.batter}, ${ball.isWicket ? 'wicket' : `${ball.totalRuns} runs`}`
            : 'Animated cricket pitch awaiting next delivery'
        }
      />

      {/* Moment celebration overlay */}
      {burstLabel && viewMode === 'pitch' && (
        <div
          key={burstLabel.key}
          className="pointer-events-none absolute inset-x-0 top-14 flex flex-col items-center justify-center animate-banner-burst"
        >
          <div
            className={`px-5 py-1.5 rounded-xl backdrop-blur-md shadow-xl border ${
              burstLabel.tone === 'wicket'
                ? 'bg-red-600/90 border-red-400/50 text-white'
                : burstLabel.tone === 'six'
                ? 'bg-amber-500/95 border-amber-200/60 text-slate-950'
                : burstLabel.tone === 'four'
                ? 'bg-sky-500/95 border-sky-200/60 text-slate-950'
                : 'bg-slate-900/90 border-white/20 text-white'
            }`}
          >
            <span className="font-display text-3xl sm:text-4xl font-bold tracking-wide leading-none block text-center">
              {burstLabel.text}
            </span>
          </div>
          <span className="mt-1 text-[11px] font-medium text-white/90 drop-shadow">
            {burstLabel.sub}
          </span>
        </div>
      )}

      {/* Unboxed bottom delivery readout bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 bg-slate-950/85 border-t border-white/10 text-xs text-slate-300">
        {ball ? (
          <>
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="font-mono-num text-emerald-400 font-semibold shrink-0">{ball.overLabel}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="truncate font-medium text-slate-100">
                {ball.bowler} to {ball.batter}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400 font-mono-num">
              <span>{ball.bowlingSpeedKph} kph</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="capitalize">{ball.pitchLength}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{ball.shotZone}</span>
            </div>
          </>
        ) : (
          <span className="text-slate-400">Waiting for the first delivery...</span>
        )}
      </div>
    </div>
  );
}
