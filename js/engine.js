// Strong RNG: use crypto if available; fallback to Math.random.
function randInt(min, max) {
  if (window.crypto && window.crypto.getRandomValues) {
    const range = max - min + 1;
    const maxUint32 = 0xFFFFFFFF;
    const threshold = Math.floor(maxUint32 / range) * range;
    let x;
    do {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= threshold);
    return min + (x % range);
  }
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function rollD6() { return randInt(1, 6); }

function toHit(attackerWS, defenderWS) {
  if (attackerWS >= defenderWS * 2) return 2;
  if (attackerWS > defenderWS) return 3;
  if (attackerWS === defenderWS) return 4;
  if (attackerWS * 2 <= defenderWS) return 6;
  return 5;
}

function toWound(S, T) {
  if (S >= T * 2) return 2;
  if (S > T) return 3;
  if (S === T) return 4;
  if (S + 1 === T) return 5;
  if (S + 2 <= T) return 6;
  return 5;
}

function applyTempMods(stats, mods) {
  const s = { ...stats };
  (mods || []).forEach(m => s[m.stat] = (s[m.stat] ?? 0) + m.delta);
  return s;
}

function resolveAttack(attacker, defender, baseCtx, rulesRuntime, logFn) {
  const ctx = { ...baseCtx, tempMods: [], flags: {} };

  rulesRuntime.runPhase("roundStart", attacker, defender, ctx);

  const aStats = applyTempMods(attacker.stats, ctx.tempMods);
  const dStats = defender.stats;

  for (let i = 0; i < aStats.A; i++) {
    const needHit = toHit(aStats.WS, dStats.WS);
    const hit = rollD6();
    ctx.lastHitRoll = hit;
    logFn(`${attacker.name} rolls to hit: ${hit} (needs ${needHit}+).`);
    if (hit < needHit) continue;

    const needWound = toWound(aStats.S, dStats.T);
    const wound = rollD6();
    ctx.lastWoundRoll = wound;
    rulesRuntime.runPhase("woundRoll", attacker, defender, ctx);
    logFn(`${attacker.name} rolls to wound: ${wound} (needs ${needWound}+).`);
    if (wound < needWound) continue;

    const ap = ctx.flags.ap ?? null;
    let saveTarget = dStats.Sv;
    const saveCtx = { ...ctx, save: saveTarget, flags: { ...ctx.flags } };
    rulesRuntime.runPhase("savingThrow", defender, attacker, saveCtx);
    saveTarget = saveCtx.save;
    if (saveCtx.flags?.noWorseThanSixPlus) saveTarget = Math.min(saveTarget, 6);
    if (ap && saveTarget <= 2) saveTarget = 2;

    const saveRoll = rollD6();
    logFn(`${defender.name} attempts save: ${saveRoll} (needs ${saveTarget}+).`);
    const saved = saveRoll >= saveTarget;

    const postCtx = { ...ctx, woundApplied: !saved, woundNegated: false };
    rulesRuntime.runPhase("postSave", defender, attacker, postCtx);

    if (!saved && !postCtx.woundNegated) {
      defender.stats.W -= 1;
      logFn(`${defender.name} suffers a wound! Remaining W: ${defender.stats.W}.`);
      if (defender.stats.W <= 0) {
        logFn(`${defender.name} is down!`);
        return "defenderDown";
      }
    } else if (!saved && postCtx.woundNegated) {
      logFn(`${defender.name} shrugs off the wound.`);
    }
  }
  return "continue";
}

function fight(a, b, maxRounds, rulesRuntime, logFn) {
  const ctx = { round: 0, actorCharged: true };
  while (ctx.round < maxRounds && a.stats.W > 0 && b.stats.W > 0) {
    ctx.round++;
    logFn(`— Round ${ctx.round} —`);

    const aI = a.stats.I, bI = b.stats.I;
    const first = aI >= bI ? a : b;
    const second = first === a ? b : a;

    resolveAttack(first, second, { ...ctx }, rulesRuntime, logFn);
    if (second.stats.W <= 0) break;
    resolveAttack(second, first, { ...ctx, actorCharged: false }, rulesRuntime, logFn);
    if (first.stats.W <= 0) break;
  }
  const winner = a.stats.W > 0 && (a.stats.W > b.stats.W) ? a : (b.stats.W > 0 ? b : null);
  if (!winner) logFn("Both fighters collapse—draw.");
  else logFn(`${winner.name} wins!`);
  return winner;
}
