/* ==========================================================
   Undian & Bagan Kompetisi Tim — frontend logic
   Data anak dimuat dari /data/teams.json (terpisah, tak pernah diedit di sini).
   Semua state pertandingan (undian, skor, juara) datang dari /api/* (D1 DB).
   ========================================================== */

const ANIMAL_META = {
  HARIMAU: { emoji: "🐯" },
  BADAK: { emoji: "🦏" },
  RUSA: { emoji: "🦌" },
  RANGKONG: { emoji: "🦤" },
  ANOA: { emoji: "🐃" },
  CENDRAWASIH: { emoji: "🦚" },
};
const GROUP_DEF = {
  A: ["HARIMAU", "BADAK", "RUSA"],
  B: ["RANGKONG", "ANOA", "CENDRAWASIH"],
};
const TOTAL_TEAMS = 6;

let TEAMS_DATA = [];      // dari /data/teams.json — hanya nama & rumah, tidak pernah ditulis balik
let isAdmin = false;
let isShuffling = false;
let serverState = null;   // hasil terakhir dari /api/state
let lastStateSignature = null; // dipakai buat deteksi "ada perubahan" tanpa render ulang sia-sia
let pollTimer = null;
const POLL_INTERVAL_MS = 3000;

/* ---------- DOM refs ---------- */
const $ = (id) => document.getElementById(id);

const rolePill = $("rolePill");
const roleText = $("roleText");
const loginBtn = $("loginBtn");
const logoutBtn = $("logoutBtn");
const loginModal = $("loginModal");
const passwordInput = $("passwordInput");
const loginError = $("loginError");
const submitLoginBtn = $("submitLoginBtn");
const cancelLoginBtn = $("cancelLoginBtn");

const statusBanner = $("statusBanner");
const stageLabel = $("stageLabel");
const participantCard = $("participantCard");
const teamBadge = $("teamBadge");
const badgeEmoji = $("badgeEmoji");
const badgeName = $("badgeName");
const badgeTag = $("badgeTag");

const adminDrawControls = $("adminDrawControls");
const viewerNote = $("viewerNote");
const shuffleBtn = $("shuffleBtn");
const resetBtn = $("resetBtn");

const progressText = $("progressText");
const progressFill = $("progressFill");
const board = $("board");

const generateZone = $("generateZone");
const generateBtn = $("generateBtn");
const bracketSection = $("bracketSection");
const groupsGrid = $("groupsGrid");
const semiGrid = $("semiGrid");
const finalWrap = $("finalWrap");

const championOverlay = $("championOverlay");
const championEmoji = $("championEmoji");
const championName = $("championName");
const championCloseBtn = $("championCloseBtn");

/* ---------- helpers ---------- */
function sleep(ms) { return new Promise((res) => setTimeout(res, ms)); }

async function apiGet(path) {
  const res = await fetch(path, { credentials: "same-origin" });
  return res.json();
}
async function apiPost(path, body) {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function showStatus(msg, isError = true) {
  statusBanner.textContent = msg || "";
  statusBanner.style.color = isError ? "var(--danger)" : "var(--moss)";
}

/* ---------- init ---------- */
async function init() {
  const [teamsResp, sessionResp] = await Promise.all([
    fetch("/data/teams.json").then((r) => r.json()),
    apiGet("/api/session"),
  ]);
  TEAMS_DATA = teamsResp;
  isAdmin = !!sessionResp.admin;

  applyRoleUI();
  await refreshState();
  attachEvents();
  document.addEventListener("visibilitychange", handleVisibilityChange);
  startPolling();
}

/* ---------- polling otomatis (viewer & admin sama-sama dapat update real-time) ---------- */
function isUserTypingScore() {
  const active = document.activeElement;
  return !!(active && active.classList && active.classList.contains("score-input"));
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(pollTick, POLL_INTERVAL_MS);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function handleVisibilityChange() {
  // Hemat request saat tab disembunyikan; sambung lagi begitu dibuka + langsung sinkron sekali.
  if (document.hidden) {
    stopPolling();
  } else {
    pollTick();
    startPolling();
  }
}

async function pollTick() {
  // Jangan tabrakan dengan animasi kocok lokal, dan jangan rebut fokus admin yang sedang mengetik skor.
  if (isShuffling || isUserTypingScore()) return;
  try {
    const state = await apiGet("/api/state");
    const signature = JSON.stringify(state);
    if (signature === lastStateSignature) return; // tidak ada perubahan, skip render
    lastStateSignature = signature;
    serverState = state;
    renderFromState();
  } catch {
    // Diamkan kalau sesekali gagal (jaringan blip) — coba lagi di tick berikutnya.
  }
}

function applyRoleUI() {
  if (isAdmin) {
    rolePill.classList.add("admin");
    roleText.textContent = "Admin";
    loginBtn.style.display = "none";
    logoutBtn.style.display = "inline-block";
    adminDrawControls.style.display = "flex";
    viewerNote.style.display = "none";
  } else {
    rolePill.classList.remove("admin");
    roleText.textContent = "Pengunjung (lihat saja)";
    loginBtn.style.display = "inline-block";
    logoutBtn.style.display = "none";
    adminDrawControls.style.display = "none";
    viewerNote.style.display = "block";
  }
}

/* ---------- state sync ---------- */
async function refreshState() {
  const state = await apiGet("/api/state");
  serverState = state;
  lastStateSignature = JSON.stringify(state);
  renderFromState();
}

function renderFromState() {
  const draws = serverState.draws || []; // [{team_id, animal_name}]
  const drawnCount = draws.length;

  // Papan tim
  initBoard();
  draws.forEach((d) => {
    const animal = { name: d.animal_name, emoji: ANIMAL_META[d.animal_name]?.emoji || "🏅" };
    renderFilledCard(d.team_id, animal, false);
  });
  updateProgress(drawnCount);

  // Stage / tombol kocok
  if (drawnCount >= TOTAL_TEAMS) {
    stageLabel.textContent = "Undian selesai — selamat bertanding!";
    shuffleBtn.disabled = true;
    shuffleBtn.textContent = "✅ Semua Tim Terundi";
    generateZone.classList.toggle("show", isAdmin || hasGroupMatches());
    if (!isAdmin) generateZone.classList.remove("show");
  } else {
    stageLabel.textContent = isAdmin
      ? "Menunggu undian dimulai"
      : "Menunggu panitia memulai undian";
    shuffleBtn.disabled = false;
    shuffleBtn.textContent = drawnCount === 0 ? "🎲 Kocok Nama Tim" : `🎲 Kocok Tim ${drawnCount + 1}`;
    generateZone.classList.remove("show");
  }

  // Bagan kompetisi (kalau sudah ada data pertandingan dari server)
  if (hasGroupMatches()) {
    bracketSection.classList.add("show");
    renderGroups();
    renderSemifinal();
    renderFinal();
  } else {
    bracketSection.classList.remove("show");
  }

  // Juara
  if (serverState.championAnimal) {
    showChampionOverlay(serverState.championAnimal);
  }
}

function hasGroupMatches() {
  return (serverState.groupMatches || []).length > 0;
}

/* ---------- papan tim ---------- */
function initBoard() {
  board.innerHTML = "";
  TEAMS_DATA.forEach((team, idx) => {
    const card = document.createElement("div");
    card.className = "team-card empty";
    card.id = "team-card-" + idx;
    card.innerHTML = `<div class="team-card-empty-tag">Tim ${idx + 1} · Menunggu undian</div>`;
    board.appendChild(card);
  });
}

function renderFilledCard(idx, animal, pulse) {
  const card = document.getElementById("team-card-" + idx);
  if (!card) return;
  const team = TEAMS_DATA[idx];
  card.className = "team-card filled" + (pulse ? " just-filled" : "");
  const membersHtml = team.anggota
    .map((m) => `<div class="member-row"><span class="member-name">${m.nama}</span><span class="member-house">${m.rumah}</span></div>`)
    .join("");
  card.innerHTML = `
    <div class="team-card-head">
      <div class="team-card-emoji">${animal.emoji}</div>
      <div class="team-card-title">${animal.name}</div>
    </div>
    ${membersHtml}
  `;
  if (pulse) setTimeout(() => card.classList.remove("just-filled"), 750);
}

function updateProgress(done) {
  progressText.textContent = `${done} / ${TOTAL_TEAMS} tim terundi`;
  progressFill.style.width = (done / TOTAL_TEAMS) * 100 + "%";
}

/* ---------- undian (admin) ---------- */
async function runShuffleForTeam(teamIdx) {
  isShuffling = true;
  shuffleBtn.disabled = true;
  teamBadge.classList.remove("show");
  showStatus("");

  const team = TEAMS_DATA[teamIdx];
  stageLabel.textContent = `Mengundi nama untuk Tim ${teamIdx + 1}`;

  const members = team.anggota;
  let cycles = 10;
  let delay = 90;
  for (let i = 0; i < cycles; i++) {
    const m = members[i % members.length];
    participantCard.innerHTML = `<div class="participant-name">${m.nama}</div><div class="participant-house">${m.rumah}</div>`;
    await sleep(delay);
    delay = Math.min(delay + 28, 420);
  }
  const kapten = members[0];
  participantCard.innerHTML = `<div class="participant-name">${kapten.nama}</div><div class="participant-house">${kapten.rumah}</div>`;
  await sleep(380);

  stageLabel.textContent = `Mengocok nama hewan untuk Tim ${teamIdx + 1}...`;
  await sleep(300);

  // Minta hasil sebenarnya dari server (server yang menentukan hewan mana yang tersedia)
  const { ok, data } = await apiPost("/api/draw", { teamId: teamIdx });
  if (!ok) {
    showStatus(data.error || "Gagal mengundi. Coba lagi.");
    isShuffling = false;
    shuffleBtn.disabled = false;
    return;
  }

  const picked = { name: data.animalName, emoji: ANIMAL_META[data.animalName]?.emoji || "🏅" };
  const animalKeys = Object.keys(ANIMAL_META);

  let animalCycles = 14;
  let adelay = 80;
  for (let i = 0; i < animalCycles; i++) {
    const key = animalKeys[i % animalKeys.length];
    badgeEmoji.textContent = ANIMAL_META[key].emoji;
    badgeName.textContent = key;
    badgeTag.textContent = `Tim ${teamIdx + 1}`;
    teamBadge.classList.remove("show");
    void teamBadge.offsetWidth;
    teamBadge.style.animation = "none";
    teamBadge.classList.add("show");
    await sleep(adelay);
    adelay = Math.min(adelay + 22, 260);
  }

  badgeEmoji.textContent = picked.emoji;
  badgeName.textContent = picked.name;
  badgeTag.textContent = `Tim ${teamIdx + 1}`;
  teamBadge.classList.remove("show");
  teamBadge.style.animation = "";
  void teamBadge.offsetWidth;
  teamBadge.classList.add("show");

  stageLabel.textContent = `Tim ${teamIdx + 1} resmi menjadi Tim ${picked.name}!`;
  renderFilledCard(teamIdx, picked, true);

  await refreshState();
  await sleep(400);

  isShuffling = false;
}

/* ---------- bagan kompetisi ---------- */
function findAnimalTeamIdx(name) {
  const d = (serverState.draws || []).find((x) => x.animal_name === name);
  return d ? d.team_id : null;
}

function computeGroupStandings(groupLetter) {
  const matches = (serverState.groupMatches || []).filter((m) => m.group_letter === groupLetter);
  const stats = {};
  GROUP_DEF[groupLetter].forEach((name) => {
    stats[name] = { animalName: name, played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0, gd: 0, pts: 0 };
  });
  matches.forEach((m) => {
    if (m.home_score === null || m.away_score === null || m.home_score === undefined || m.away_score === undefined) return;
    const h = stats[m.home_animal];
    const a = stats[m.away_animal];
    h.played++; a.played++;
    h.gf += m.home_score; h.ga += m.away_score;
    a.gf += m.away_score; a.ga += m.home_score;
    if (m.home_score > m.away_score) { h.win++; h.pts += 3; a.lose++; }
    else if (m.home_score < m.away_score) { a.win++; a.pts += 3; h.lose++; }
    else { h.draw++; a.draw++; h.pts += 1; a.pts += 1; }
  });
  Object.values(stats).forEach((s) => (s.gd = s.gf - s.ga));
  return Object.values(stats).sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.animalName.localeCompare(y.animalName));
}

function standingsRowHtml(s, i) {
  const emoji = ANIMAL_META[s.animalName]?.emoji || "🏅";
  return `
    <tr class="${i === 0 ? "rank1" : i === 1 ? "rank2" : ""}">
      <td><span class="pos-badge">${i + 1}</span></td>
      <td><div class="team-cell"><span class="team-emoji">${emoji}</span><span>${s.animalName}</span></div></td>
      <td class="num">${s.played}</td>
      <td class="num">${s.win}</td>
      <td class="num">${s.draw}</td>
      <td class="num">${s.lose}</td>
      <td class="num">${s.gd > 0 ? "+" + s.gd : s.gd}</td>
      <td class="num"><strong>${s.pts}</strong></td>
    </tr>
  `;
}

function matchRowHtml(m) {
  const homeEmoji = ANIMAL_META[m.home_animal]?.emoji || "🏅";
  const awayEmoji = ANIMAL_META[m.away_animal]?.emoji || "🏅";
  const homeVal = m.home_score === null || m.home_score === undefined ? "" : m.home_score;
  const awayVal = m.away_score === null || m.away_score === undefined ? "" : m.away_score;

  const inputsOrText = isAdmin
    ? `
      <input type="number" min="0" class="score-input" data-match="${m.id}" data-side="home" value="${homeVal}" placeholder="-">
      <span class="score-vs">:</span>
      <input type="number" min="0" class="score-input" data-match="${m.id}" data-side="away" value="${awayVal}" placeholder="-">
    `
    : `
      <span class="score-display">${homeVal === "" ? "-" : homeVal}</span>
      <span class="score-vs">:</span>
      <span class="score-display">${awayVal === "" ? "-" : awayVal}</span>
    `;

  return `
    <div class="match-row">
      <div class="match-team"><span>${homeEmoji}</span><span class="tname">${m.home_animal}</span></div>
      ${inputsOrText}
      <div class="match-team right"><span class="tname">${m.away_animal}</span><span>${awayEmoji}</span></div>
    </div>
  `;
}

function renderGroups() {
  groupsGrid.innerHTML = "";
  ["A", "B"].forEach((letter) => {
    const standings = computeGroupStandings(letter);
    const matches = (serverState.groupMatches || []).filter((m) => m.group_letter === letter).sort((a, b) => a.id.localeCompare(b.id));

    const block = document.createElement("div");
    block.className = "group-block";
    block.innerHTML = `
      <div class="group-title ${letter === "B" ? "groupB" : ""}"><span class="tag-dot"></span> Grup ${letter}</div>
      <div class="group-sub">${GROUP_DEF[letter].join(" · ")}</div>
      <table class="standings">
        <thead><tr><th></th><th>Tim</th><th class="num">M</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">SG</th><th class="num">Pts</th></tr></thead>
        <tbody>${standings.map((s, i) => standingsRowHtml(s, i)).join("")}</tbody>
      </table>
      <div class="matches-title">Jadwal &amp; Skor Pertandingan</div>
      <div>${matches.map(matchRowHtml).join("")}</div>
    `;
    groupsGrid.appendChild(block);
  });
}

function knockoutSlotHtml(animalName, ready, originLabel) {
  if (!animalName) {
    return `<div class="semi-slot"><span class="empty-text">Menunggu hasil grup...</span></div>`;
  }
  const emoji = ANIMAL_META[animalName]?.emoji || "🏅";
  return `
    <div class="semi-slot"><span class="emoji">${emoji}</span><span class="name">${animalName}</span></div>
    <div class="semi-origin">${originLabel}</div>
  `;
}

function renderSemifinal() {
  const knockout = serverState.knockoutMatches || [];
  const semi1 = knockout.find((k) => k.id === "semi-1");
  const semi2 = knockout.find((k) => k.id === "semi-2");
  if (!semi1 || !semi2) { semiGrid.innerHTML = ""; return; }

  semiGrid.innerHTML = `
    ${knockoutCardHtml("Semifinal 1", semi1, "Juara Grup A", "Runner-up Grup B")}
    ${knockoutCardHtml("Semifinal 2", semi2, "Juara Grup B", "Runner-up Grup A")}
  `;
}

function knockoutCardHtml(label, match, originHome, originAway) {
  const homeReady = !!match.home_animal;
  const awayReady = !!match.away_animal;
  const bothReady = homeReady && awayReady;

  const homeVal = match.home_score === null || match.home_score === undefined ? "" : match.home_score;
  const awayVal = match.away_score === null || match.away_score === undefined ? "" : match.away_score;

  let scoreRow = "";
  if (bothReady) {
    if (isAdmin) {
      scoreRow = `
        <div class="semi-score-row">
          <input type="number" min="0" class="score-input" data-knockout="${match.id}" data-side="home" value="${homeVal}" placeholder="-">
          <span class="score-vs" style="color:rgba(233,226,208,0.5);">:</span>
          <input type="number" min="0" class="score-input" data-knockout="${match.id}" data-side="away" value="${awayVal}" placeholder="-">
        </div>
      `;
    } else {
      scoreRow = `
        <div class="semi-score-row">
          <span class="score-display" style="color:var(--paper);">${homeVal === "" ? "-" : homeVal}</span>
          <span class="score-vs" style="color:rgba(233,226,208,0.5);">:</span>
          <span class="score-display" style="color:var(--paper);">${awayVal === "" ? "-" : awayVal}</span>
        </div>
      `;
    }
  }

  return `
    <div class="semi-card">
      <div class="semi-label">${label}</div>
      ${knockoutSlotHtml(match.home_animal, homeReady, originHome)}
      <div class="semi-vs">VS</div>
      ${knockoutSlotHtml(match.away_animal, awayReady, originAway)}
      ${scoreRow}
    </div>
  `;
}

function renderFinal() {
  const knockout = serverState.knockoutMatches || [];
  const final = knockout.find((k) => k.id === "final");
  if (!final) { finalWrap.innerHTML = ""; return; }

  const homeReady = !!final.home_animal;
  const awayReady = !!final.away_animal;
  const bothReady = homeReady && awayReady;

  const homeVal = final.home_score === null || final.home_score === undefined ? "" : final.home_score;
  const awayVal = final.away_score === null || final.away_score === undefined ? "" : final.away_score;

  function finalSlot(animalName) {
    if (!animalName) {
      return `<div class="final-slot"><span class="empty-text" style="font-family:'DM Mono',monospace;font-size:12px;color:rgba(233,226,208,0.35);">Menunggu semifinal...</span></div>`;
    }
    const emoji = ANIMAL_META[animalName]?.emoji || "🏅";
    return `<div class="final-slot"><span class="emoji">${emoji}</span><span class="name">${animalName}</span></div>`;
  }

  let scoreRow = "";
  if (bothReady) {
    if (isAdmin) {
      scoreRow = `
        <div class="final-score-row">
          <input type="number" min="0" class="score-input" data-knockout="final" data-side="home" value="${homeVal}" placeholder="-" style="width:48px; font-size:17px;">
          <span class="score-vs" style="color:rgba(233,226,208,0.5); font-size:14px;">:</span>
          <input type="number" min="0" class="score-input" data-knockout="final" data-side="away" value="${awayVal}" placeholder="-" style="width:48px; font-size:17px;">
        </div>
      `;
    } else {
      scoreRow = `
        <div class="final-score-row">
          <span class="score-display" style="color:var(--paper); font-size:20px;">${homeVal === "" ? "-" : homeVal}</span>
          <span class="score-vs" style="color:rgba(233,226,208,0.5);">:</span>
          <span class="score-display" style="color:var(--paper); font-size:20px;">${awayVal === "" ? "-" : awayVal}</span>
        </div>
      `;
    }
  }

  finalWrap.innerHTML = `
    <div class="final-card">
      <div class="final-label">Pertandingan Puncak</div>
      <div class="final-teams">
        ${finalSlot(final.home_animal)}
        <div class="final-vs">VS</div>
        ${finalSlot(final.away_animal)}
      </div>
      ${scoreRow}
    </div>
  `;
}

/* ---------- input skor handlers ---------- */
async function handleGroupScoreChange(e) {
  const input = e.target;
  if (!input.classList.contains("score-input") || !input.dataset.match) return;
  const matchId = input.dataset.match;
  const side = input.dataset.side;

  const match = (serverState.groupMatches || []).find((m) => m.id === matchId);
  if (!match) return;
  const val = input.value === "" ? null : Math.max(0, parseInt(input.value, 10) || 0);

  const homeScore = side === "home" ? val : (match.home_score === undefined ? null : match.home_score);
  const awayScore = side === "away" ? val : (match.away_score === undefined ? null : match.away_score);

  const { ok, data } = await apiPost("/api/match-score", { matchId, homeScore, awayScore });
  if (!ok) { showStatus(data.error || "Gagal menyimpan skor."); return; }
  showStatus("");
  await refreshState();
}

async function handleKnockoutScoreChange(e) {
  const input = e.target;
  if (!input.classList.contains("score-input") || !input.dataset.knockout) return;
  const matchId = input.dataset.knockout;
  const side = input.dataset.side;

  const knockout = serverState.knockoutMatches || [];
  const match = knockout.find((m) => m.id === matchId);
  if (!match) return;
  const val = input.value === "" ? null : Math.max(0, parseInt(input.value, 10) || 0);

  const homeScore = side === "home" ? val : (match.home_score === undefined ? null : match.home_score);
  const awayScore = side === "away" ? val : (match.away_score === undefined ? null : match.away_score);

  const { ok, data } = await apiPost("/api/knockout-score", { matchId, homeScore, awayScore });
  if (!ok) { showStatus(data.error || "Gagal menyimpan skor."); return; }
  showStatus("");
  await refreshState();
}

/* ---------- generate bracket ---------- */
async function handleGenerateBracket() {
  // Pemicu fase grup sebenarnya sudah otomatis dibuat server begitu undian ke-6 selesai.
  // Tombol ini hanya memuat ulang state supaya bagan langsung muncul di layar admin.
  generateBtn.disabled = true;
  generateBtn.textContent = "✅ Bagan Dibuat";
  await refreshState();
  bracketSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- champion overlay ---------- */
let championShownFor = null;

function showChampionOverlay(animalName) {
  if (championShownFor === animalName) return; // sudah pernah ditampilkan, jangan re-trigger terus
  championShownFor = animalName;
  const emoji = ANIMAL_META[animalName]?.emoji || "🏆";
  championEmoji.textContent = emoji;
  championName.textContent = animalName;
  championOverlay.classList.add("show");
  spawnConfetti();
}

function spawnConfetti() {
  const colors = ["#d4a24c", "#c46b3f", "#3a5a40", "#e9e2d0"];
  const count = 60;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    piece.style.left = Math.random() * 100 + "%";
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = 2.4 + Math.random() * 1.8 + "s";
    piece.style.animationDelay = Math.random() * 0.6 + "s";
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    championOverlay.appendChild(piece);
    setTimeout(() => piece.remove(), 5000);
  }
}

/* ---------- auth ---------- */
function openLoginModal() {
  loginError.textContent = "";
  passwordInput.value = "";
  loginModal.classList.add("show");
  setTimeout(() => passwordInput.focus(), 50);
}
function closeLoginModal() {
  loginModal.classList.remove("show");
}

async function submitLogin() {
  const password = passwordInput.value;
  if (!password) {
    loginError.textContent = "Password wajib diisi.";
    return;
  }
  submitLoginBtn.disabled = true;
  const { ok, data } = await apiPost("/api/login", { password });
  submitLoginBtn.disabled = false;
  if (!ok) {
    loginError.textContent = data.error || "Password salah.";
    return;
  }
  isAdmin = true;
  closeLoginModal();
  applyRoleUI();
  await refreshState();
}

async function doLogout() {
  await apiPost("/api/logout", {});
  isAdmin = false;
  applyRoleUI();
  await refreshState();
}

/* ---------- reset ---------- */
async function doReset() {
  if (!confirm("Yakin ingin mengulang seluruh undian dan skor dari awal?")) return;
  const { ok, data } = await apiPost("/api/reset", {});
  if (!ok) { showStatus(data.error || "Gagal reset."); return; }
  championShownFor = null;
  championOverlay.classList.remove("show");
  teamBadge.classList.remove("show");
  participantCard.innerHTML = `<div class="participant-placeholder">Tekan "Kocok Nama Tim" untuk memulai</div>`;
  showStatus("");
  await refreshState();
}

/* ---------- events ---------- */
function attachEvents() {
  loginBtn.addEventListener("click", openLoginModal);
  cancelLoginBtn.addEventListener("click", closeLoginModal);
  submitLoginBtn.addEventListener("click", submitLogin);
  passwordInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submitLogin(); });
  logoutBtn.addEventListener("click", doLogout);

  shuffleBtn.addEventListener("click", () => {
    if (isShuffling || !isAdmin) return;
    const drawnCount = (serverState.draws || []).length;
    if (drawnCount >= TOTAL_TEAMS) return;
    runShuffleForTeam(drawnCount);
  });

  resetBtn.addEventListener("click", () => {
    if (isShuffling || !isAdmin) return;
    doReset();
  });

  generateBtn.addEventListener("click", handleGenerateBracket);

  groupsGrid.addEventListener("change", handleGroupScoreChange);
  semiGrid.addEventListener("change", handleKnockoutScoreChange);
  finalWrap.addEventListener("change", handleKnockoutScoreChange);

  championCloseBtn.addEventListener("click", () => championOverlay.classList.remove("show"));
}

init();
