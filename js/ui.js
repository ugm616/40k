// Rule runtime: convert rules.json to executable hooks
const rulesRuntime = {
  rules: {},
  set(rulesDef) { this.rules = rulesDef || {}; },
  runPhase(phase, actor, target, ctx) {
    const traits = actor.traits || [];
    for (const t of traits) {
      const r = this.rules[t];
      if (!r || r.phase !== phase) continue;

      switch (phase) {
        case "roundStart":
          if (t === "furious_charge" && ctx.round === 1 && ctx.actorCharged) {
            (ctx.tempMods ||= []).push({ stat: "S", delta: +1 }, { stat: "I", delta: +1 });
          }
          break;
        case "woundRoll":
          if (t === "rending" && ctx.lastWoundRoll === 6) {
            (ctx.flags ||= {}).ap = 2;
          }
          break;
        case "savingThrow":
          if (t === "power_armor") {
            ctx.save = Math.max(Math.min(actor.stats.Sv, 6), 2);
            (ctx.flags ||= {}).noWorseThanSixPlus = true;
          }
          break;
        case "postSave":
          if (t === "fnp6" && ctx.woundApplied === true) {
            if (rollD6() >= 6) ctx.woundNegated = true;
          }
          break;
        case "morale":
          // atsknf placeholder
          break;
      }
    }
  }
};

// DOM elements
const logEl = document.getElementById("log");
const selects = {
  A: document.getElementById("charASelect"),
  B: document.getElementById("charBSelect")
};
const elements = {
  A: {
    name: document.getElementById("aName"),
    image: document.getElementById("aImage"),
    stats: document.getElementById("aStats"),
    traits: document.getElementById("aTraits"),
    health: document.getElementById("aHealth")
  },
  B: {
    name: document.getElementById("bName"),
    image: document.getElementById("bImage"),
    stats: document.getElementById("bStats"),
    traits: document.getElementById("bTraits"),
    health: document.getElementById("bHealth")
  }
};

const state = {
  characters: {},
  current: { A: null, B: null }
};

function log(text) {
  const p = document.createElement("p");
  p.textContent = text;
  logEl.appendChild(p);
  logEl.scrollTop = logEl.scrollHeight;
}

function renderChar(slot, char) {
  const el = elements[slot];
  el.name.textContent = char.name;
  el.image.src = char.image || "";
  el.stats.innerHTML = "";
  for (const [k, v] of Object.entries(char.stats)) {
    const div = document.createElement("div");
    div.textContent = `${k}: ${v}`;
    el.stats.appendChild(div);
  }
  el.traits.innerHTML = "";
  (char.traits || []).forEach(t => {
    const badge = document.createElement("span");
    badge.className = "badge";
    const label = rulesRuntime.rules[t]?.name || t;
    badge.textContent = label;
    el.traits.appendChild(badge);
  });
  updateHealthBar(slot, char);
}

function updateHealthBar(slot, char) {
  const fill = elements[slot].health;
  const maxW = char.maxW ?? char.stats.W;
  if (!char.maxW) char.maxW = maxW;
  const percent = Math.max(0, Math.min(100, (char.stats.W / maxW) * 100));
  fill.style.width = percent + "%";
  fill.style.background = percent > 50 ? "var(--ok)" : percent > 25 ? "var(--warn)" : "var(--danger)";
}

function populateSelects() {
  const names = Object.keys(state.characters);
  for (const sel of [selects.A, selects.B]) {
    sel.innerHTML = "";
    names.forEach(n => {
      const opt = document.createElement("option");
      opt.value = n; opt.textContent = n;
      sel.appendChild(opt);
    });
  }
  selects.A.value = names[0] || "";
  selects.B.value = names[1] || names[0] || "";
  state.current.A = deepClone(state.characters[selects.A.value]);
  state.current.B = deepClone(state.characters[selects.B.value]);
  renderChar("A", state.current.A);
  renderChar("B", state.current.B);
}

function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

async function loadJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}`);
  return res.json();
}

async function boot() {
  const rules = await loadJSON("data/rules.json");
  rulesRuntime.set(rules);

  const roster = ["space_marine.json", "ork_nob.json"];
  const entries = await Promise.all(
    roster.map(async f => ({ file: f, data: await loadJSON(`data/characters/${f}`) }))
  );
  entries.forEach(e => { state.characters[e.data.name] = e.data; });

  populateSelects();

  document.getElementById("simulateBtn").addEventListener("click", () => {
    logEl.innerHTML = "";
    const A = state.current.A = deepClone(state.characters[selects.A.value]);
    const B = state.current.B = deepClone(state.characters[selects.B.value]);
    A.maxW = A.stats.W; B.maxW = B.stats.W;
    renderChar("A", A); renderChar("B", B);

    fight(A, B, 10, rulesRuntime, (t) => {
      log(t);
      updateHealthBar("A", A);
      updateHealthBar("B", B);
    });
  });

  document.getElementById("multiBtn").addEventListener("click", () => {
    let aWins = 0, bWins = 0, draws = 0;
    const Aname = selects.A.value, Bname = selects.B.value;
    for (let i = 0; i < 100; i++) {
      const A = deepClone(state.characters[Aname]);
      const B = deepClone(state.characters[Bname]);
      A.maxW = A.stats.W; B.maxW = B.stats.W;
      fight(A, B, 10, rulesRuntime, () => {});
      if (A.stats.W > 0 && A.stats.W > B.stats.W) aWins++;
      else if (B.stats.W > 0 && B.stats.W > A.stats.W) bWins++;
      else draws++;
    }
    logEl.innerHTML = "";
    log(`After 100 fights: ${Aname} wins ${aWins}, ${Bname} wins ${bWins}, draws ${draws}.`);
  });

  selects.A.addEventListener("change", () => {
    state.current.A = deepClone(state.characters[selects.A.value]);
    state.current.A.maxW = state.current.A.stats.W;
    renderChar("A", state.current.A);
  });
  selects.B.addEventListener("change", () => {
    state.current.B = deepClone(state.characters[selects.B.value]);
    state.current.B.maxW = state.current.B.stats.W;
    renderChar("B", state.current.B);
  });
}

boot();
