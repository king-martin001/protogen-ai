"use strict";

/* =========================================================
   PROTOGEN SPORTS — API-ONLY BUILD
   Every fixture, score, clock, status and standings row shown
   here comes from the server endpoints below (which read your
   .env credentials). Nothing is generated, randomised or
   cached-as-live. If the API has no data, the UI says so.

   Endpoints used
     GET /api/sports/fixtures
         -> { fixtures: [ Fixture ] }
     GET /api/sports/standings?league=<id>
         -> { rows: [ { team, p, w, d, l, pts } ] }

   Fixture = { id, league, comp, sport, day (-1|0|1),
               status ("live"|"finished"|"upcoming"),
               home, away, scoreH, scoreA, time, extra,
               events?: [{ minute, team, text }],
               stats?:  [{ name, home, away }] }
   (events / stats / venue are optional; the detail screen only
    shows what the API actually sends.)
========================================================= */

document.addEventListener("DOMContentLoaded", () => {

    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
    const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    }[c]));

    const scoreboard = $("#scoreboard");
    if (!scoreboard) return;

    /* ---------- ICONS ---------- */

    const ICON_SEARCH = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
    const ICON_MIC = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
    const ICON_TROPHY = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8"/></svg>`;

    /* ---------- STATIC NAVIGATION CATALOGUE (labels only, no results) ---------- */

    const LEAGUES = [
        ["Premier League", "Premier League", "football", "PL"],
        ["La Liga", "La Liga", "football", "LL"],
        ["Serie A", "Serie A", "football", "SA"],
        ["Ligue 1", "Ligue 1", "football", "L1"],
        ["Champions League", "Champions League", "football", "UCL"],
        ["Nations League", "Nations League", "football", "UNL"],
        ["International Friendlies", "International Friendlies", "football", "INT"],
        ["NBA", "NBA", "basketball", "NBA"],
        ["Tennis", "International Tennis", "tennis", "TEN"],
        ["Cricket", "International Cricket", "cricket", "CRI"],
        ["Formula 1", "Formula 1", "formula1", "F1"],
        ["Rugby", "International Rugby", "rugby", "RUG"],
        ["MLB", "Major League Baseball", "baseball", "MLB"],
        ["NFL", "NFL", "american-football", "NFL"],
        ["NHL", "NHL", "hockey", "NHL"],
        ["Volleyball", "International Volleyball", "volleyball", "VB"],
        ["Golf", "International Golf", "golf", "GLF"],
        ["MMA", "MMA Championship", "mma", "MMA"],
        ["Motorsport", "International Motorsport", "motorsport", "MSP"],
        ["Esports", "Esports Championship", "esports", "ESP"]
    ].map(([name, comp, sport, short]) => ({ name, comp, sport, short }));

    const SPORT_NAMES = {
        football: "Football", basketball: "Basketball", tennis: "Tennis", cricket: "Cricket",
        formula1: "Formula 1", rugby: "Rugby", baseball: "Baseball", "american-football": "American Football",
        hockey: "Ice Hockey", volleyball: "Volleyball", golf: "Golf", mma: "MMA & Boxing",
        motorsport: "Motorsport", esports: "Esports"
    };

    /* Standings the API can serve (league name -> API league id). */
    const STANDINGS_IDS = { "Premier League": 39, "La Liga": 140, "Serie A": 135, "Ligue 1": 61, "Champions League": 2, "Nations League": 5 };

    const REFRESH_MS = 60000;

    /* Match-details endpoint. Expected response:
       { events?: [{ minute, team, text }], stats?: [{ name, home, away }], venue? }
       Change this function if your server uses a different path. */
    const DETAIL_ENDPOINT = id => `/api/sports/match?id=${encodeURIComponent(id)}`;

    /* Logo URLs come from the API: fixtures may carry homeLogo / awayLogo,
       standings rows may carry logo. Teams without one keep an initials badge. */
    const LOGO_BY_TEAM = {};
    const safeUrl = u => (typeof u === "string" && /^(https?:\/\/|\/)/.test(u)) ? u : "";

    /* ---------- HELPERS ---------- */

    const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const PALETTE = ["#e4572e", "#2e86de", "#8e44ad", "#16a085", "#d35400", "#c0392b", "#2980b9", "#27ae60"];
    const colorOf = name => PALETTE[hash(name) % PALETTE.length];   /* cosmetic only */
    const rgba = (hex, a) => {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
    };
    const cap = s => String(s).replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
    const abbr = n => {
        const w = String(n).replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean);
        return (w.length > 1 ? w.map(x => x[0]).join("").slice(0, 3) : (w[0] || "").slice(0, 3)).toUpperCase();
    };
    const shortName = n => {
        const w = String(n).trim().split(/\s+/);
        return w.length >= 3 ? w[w.length - 1] : n;
    };
    const logo = (name, cls) => {
        const url = LOGO_BY_TEAM[name];
        return `<span class="${cls} mono" style="--lc:${colorOf(name)}" data-mono="${esc(abbr(name))}" aria-hidden="true">${url
            ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:contain;border-radius:inherit">`
            : esc(abbr(name))}</span>`;
    };
    /* If a logo image fails to load, fall back to the initials badge. */
    document.addEventListener("error", e => {
        const img = e.target;
        if (img && img.tagName === "IMG" && img.parentElement && img.parentElement.dataset.mono) {
            img.parentElement.textContent = img.parentElement.dataset.mono;
        }
    }, true);

    /* ---------- FAVOURITES (user preference, not sports data) ---------- */

    const FAV_KEY = "protogenSportsFavTeams";
    let favs = [];
    try {
        const parsed = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
        favs = Array.isArray(parsed) ? parsed : [];
    } catch { favs = []; }
    const saveFavs = () => { try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch { /* ignore */ } };

    /* ---------- HEADER ---------- */

    const title = $(".header-intro h1");
    if (title) title.textContent = "Sports";
    const searchButton = $("#searchButton");
    if (searchButton) searchButton.innerHTML = ICON_SEARCH;

    /* =========================================================
       API LAYER
    ========================================================= */

    const VALID_STATUS = ["live", "finished", "upcoming"];
    let FIXTURES = [];
    let fxState = "loading";          /* loading | loaded | error */
    let fxError = "";
    let fxUpdated = null;
    let fxWarnings = [];

    const standings = {};             /* league name -> { state, rows, error } */

    async function apiGet(path) {
        const res = await fetch(path, { cache: "no-store" });
        let data = null;
        try { data = await res.json(); } catch { /* handled below */ }
        if (!res.ok) throw new Error((data && (data.details || data.error)) || `Request failed (${res.status}).`);
        if (!data) throw new Error("The API returned an unreadable response.");
        return data;
    }

    /* Day offset and kick-off time are worked out in the viewer's own time zone. */
    function localDay(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return null;
        const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const t = new Date(); const b = new Date(t.getFullYear(), t.getMonth(), t.getDate());
        return Math.round((a - b) / 864e5);
    }
    const localTime = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };

    function cleanFixture(f) {
        if (!f || f.id == null || !f.home || !f.away || !VALID_STATUS.includes(f.status)) return null;
        return {
            id: String(f.id), league: f.league || f.comp || "", comp: f.comp || f.league || "",
            sport: f.sport || "",
            day: f.kickoff && localDay(f.kickoff) !== null ? localDay(f.kickoff) : (Number.isFinite(Number(f.day)) ? Number(f.day) : 0),
            status: f.status, home: String(f.home), away: String(f.away),
            scoreH: f.scoreH ?? "", scoreA: f.scoreA ?? "",
            time: f.status === "upcoming" && f.kickoff ? localTime(f.kickoff) : (f.time || ""), extra: f.extra || "",
            events: Array.isArray(f.events) ? f.events : [],
            stats: Array.isArray(f.stats) ? f.stats : [],
            venue: f.venue || "",
            homeLogo: safeUrl(f.homeLogo), awayLogo: safeUrl(f.awayLogo)
        };
    }

    async function loadFixtures(silent) {
        if (!silent) { fxState = "loading"; render(); }
        try {
            const data = await apiGet("/api/sports/fixtures");
            if (!Array.isArray(data.fixtures)) throw new Error("The API returned an invalid fixture list.");
            FIXTURES = data.fixtures.map(cleanFixture).filter(Boolean);
            FIXTURES.forEach(f => {
                if (f.homeLogo) LOGO_BY_TEAM[f.home] = f.homeLogo;
                if (f.awayLogo) LOGO_BY_TEAM[f.away] = f.awayLogo;
            });
            fxState = "loaded";
            fxError = "";
            fxWarnings = Array.isArray(data.errors) ? data.errors.map(e => `${e.league}: ${e.error}`) : [];
            fxUpdated = new Date();
        } catch (err) {
            /* Never keep old results: they could be mislabelled as live. */
            FIXTURES = [];
            fxState = "error";
            fxError = err.message;
            console.error("Protogen Sports fixtures:", err);
        }
        updateSportCounts();
        render();
    }

    async function loadStandings(name) {
        const s = standings[name];
        if (s && (s.state === "loading" || s.state === "loaded")) return;
        standings[name] = { state: "loading", rows: [], error: "" };
        try {
            const data = await apiGet(`/api/sports/standings?league=${STANDINGS_IDS[name]}`);
            if (!Array.isArray(data.rows)) throw new Error(`Invalid standings data for ${name}.`);
            data.rows.forEach(r => { const u = safeUrl(r.logo); if (u && r.team) LOGO_BY_TEAM[r.team] = u; });
            standings[name] = { state: "loaded", rows: data.rows, error: "" };
        } catch (err) {
            standings[name] = { state: "error", rows: [], error: err.message };
            console.error("Protogen Sports standings:", err);
        }
        if (view.nav === "standings") render();
    }

    /* =========================================================
       VIEW STATE + RENDERING
    ========================================================= */

    const view = { sport: "all", nav: "home", query: "", day: 0, following: false };
    const DAY_LABEL = { "-1": "Yesterday", "0": "Today", "1": "Tomorrow" };
    const NAV_TITLE = {
        home: d => `${DAY_LABEL[d]}'s Games`,
        live: () => "Live Now",
        fixtures: () => "Upcoming Fixtures",
        results: () => "Recent Results",
        standings: () => "Standings"
    };

    const emptyState = $("#emptyState");
    const liveCountEl = $("#liveCount");
    const liveSummary = $("#liveSummary");
    const titleEl = $("#contentTitle");
    const eyebrowEl = $("#contentEyebrow");
    const statusText = $("#dataStatusText");
    const followBtn = $("#followFilter");
    const dateBtn = $("#dateButton");
    const dateMenu = $("#dateMenu");
    const navBtns = $$(".nav-option");
    const sportBtns = $$(".sport-option");
    const mainEl = $(".main-content");
    const dayTabs = $$("[data-daytab]");

    function syncDayTabs() {
        dayTabs.forEach(b => {
            const on = Number(b.dataset.daytab) === view.day;
            b.classList.toggle("active", on);
            b.setAttribute("aria-selected", String(on));
        });
    }

    function scopedFixtures() {
        const q = view.query.trim().toLowerCase();
        return FIXTURES.filter(f =>
            (view.sport === "all" || f.sport === view.sport) &&
            (!q || `${f.home} ${f.away} ${f.comp} ${f.league} ${SPORT_NAMES[f.sport] || ""}`.toLowerCase().includes(q)) &&
            (!view.following || favs.includes(f.home) || favs.includes(f.away))
        );
    }

    function visibleFixtures() {
        const list = scopedFixtures();
        switch (view.nav) {
            case "live": return list.filter(f => f.status === "live");
            case "fixtures": return list.filter(f => f.status === "upcoming");
            case "results": return list.filter(f => f.status === "finished");
            default: return list.filter(f => f.day === view.day);
        }
    }

    const STATUS_ORDER = { live: 0, upcoming: 1, finished: 2 };

    function matchCardHtml(f) {
        const started = f.status !== "upcoming";
        const nH = parseInt(f.scoreH), nA = parseInt(f.scoreA);
        const loserH = f.status === "finished" && nH < nA;
        const loserA = f.status === "finished" && nA < nH;
        const lg = LEAGUES.find(l => l.comp === f.comp || l.name === f.league);
        const score = (side, val, loser) => `<span class="match-score is-${side}${loser ? " is-loser" : ""}">${started ? esc(val) : "–"}</span>`;
        const team = (n, side) => `
            <div class="match-team is-${side}">
                ${logo(n, "team-logo")}
                <span class="team-name"><span class="sr-only">${esc(n)}</span><span aria-hidden="true">${esc(shortName(n))}</span></span>
            </div>`;
        const label = f.status === "finished" ? "Final" : f.time;
        return `
            <article class="match-card${f.status === "live" ? " live" : ""}${favs.includes(f.home) ? " fav-home" : ""}${favs.includes(f.away) ? " fav-away" : ""}"
                data-match-id="${esc(f.id)}" tabindex="0" role="button"
                aria-label="${esc(f.home)} versus ${esc(f.away)}, open match details"
                style="--team-home:${rgba(colorOf(f.home), .36)};--team-away:${rgba(colorOf(f.away), .36)}">
                <span class="mc-league">${esc(lg ? lg.short : f.comp)}</span>
                ${team(f.home, "home")}
                ${score("home", f.scoreH, loserH)}
                <div class="match-center">
                    ${f.status === "live" ? `<span class="live-tag"><i aria-hidden="true"></i>Live</span>` : ""}
                    <span class="match-status ${f.status}">${esc(label)}</span>
                    ${f.extra ? `<span class="match-extra">${esc(f.extra)}</span>` : ""}
                </div>
                ${score("away", f.scoreA, loserA)}
                ${team(f.away, "away")}
            </article>`;
    }

    function groupShell(lg, comp, sub, bodyHtml, cls) {
        return `
            <section class="competition-group ${cls || ""}" data-league="${esc(lg ? lg.name : comp)}">
                <div class="competition-header">
                    <div class="competition-title">
                        <span class="competition-icon mono" aria-hidden="true">${esc(lg ? lg.short : abbr(comp))}</span>
                        <div class="competition-name"><h3>${esc(comp)}</h3><span class="competition-sub">${esc(sub)}</span></div>
                    </div>
                    <button type="button" class="group-toggle" aria-expanded="true"><span class="chev" aria-hidden="true">⌃</span> Show Less</button>
                </div>
                <div class="competition-body"><div class="competition-matches">${bodyHtml}</div></div>
            </section>`;
    }

    function groupHtml(comp, items) {
        const sorted = items.slice().sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
        const live = items.filter(i => i.status === "live").length;
        const lg = LEAGUES.find(l => l.comp === comp || l.name === comp);
        const sport = SPORT_NAMES[items[0].sport] || "";
        return groupShell(lg, comp, `${sport}${live ? ` · ${live} live` : ""}`, sorted.map(matchCardHtml).join(""));
    }

    function standingsHtml(lg) {
        const s = standings[lg.name] || { state: "loading" };
        let body;
        if (s.state === "loading") body = `<p class="panel-note">Loading standings…</p>`;
        else if (s.state === "error") body = `<p class="panel-note">Standings temporarily unavailable. ${esc(s.error)}</p>`;
        else if (!s.rows.length) body = `<p class="panel-note">The API returned no standings for this competition.</p>`;
        else {
            let pos = 0, lastGroup = null;
            const rows = s.rows.map(r => {
                const head = (r.group || "") !== lastGroup && r.group ? `<tr><th colspan="7" style="text-align:left;padding-top:.8em">${esc(r.group)}</th></tr>` : "";
                if ((r.group || "") !== lastGroup) pos = 0;
                lastGroup = r.group || "";
                pos++;
                return head + `
                <tr${favs.includes(r.team) ? ' class="is-fav"' : ""}>
                    <td class="pos">${pos}</td>
                    <td class="team-cell">${logo(r.team, "team-logo")}<span>${esc(r.team)}</span></td>
                    <td>${esc(r.p)}</td><td>${esc(r.w)}</td><td>${esc(r.d)}</td><td>${esc(r.l)}</td><td class="pts">${esc(r.pts)}</td>
                </tr>`;
            }).join("");
            body = `<table class="standings-table"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Pts</th></tr></thead><tbody>${rows}</tbody></table>`;
        }
        return groupShell(lg, lg.comp, SPORT_NAMES[lg.sport], body, "standings-group");
    }

    function updateSportCounts() {
        const day = FIXTURES.filter(f => f.day === 0);
        sportBtns.forEach(b => {
            const key = b.dataset.sport;
            let c = $(".sport-count", b);
            if (!c) { c = document.createElement("em"); c.className = "sport-count"; b.appendChild(c); }
            c.textContent = fxState === "loaded" ? day.filter(f => key === "all" || f.sport === key).length : "–";
        });
    }

    function showMessage(msg) {
        scoreboard.innerHTML = "";
        scoreboard.hidden = true;
        emptyState.hidden = false;
        const txt = $("#emptyText");
        if (txt) txt.textContent = msg;
        const reset = $("#resetFilters");
        if (reset) reset.hidden = !(view.query.trim() || view.following || view.sport !== "all");
    }

    function setStatusLine() {
        if (fxState === "loading") statusText.textContent = "Loading live data…";
        else if (fxState === "error") statusText.textContent = "Live data temporarily unavailable.";
        else statusText.textContent = `Data from the sports API · updated ${fxUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` +
            (fxWarnings.length ? ` · Some data unavailable — ${fxWarnings.join("; ")}` : "");
    }

    function render() {
        titleEl.textContent = NAV_TITLE[view.nav](view.day);
        if (mainEl) mainEl.dataset.nav = view.nav;
        syncDayTabs();
        dateBtn.hidden = view.nav !== "home";
        setStatusLine();

        const sportLabel = view.sport === "all" ? "All sports" : SPORT_NAMES[view.sport];
        const liveNow = scopedFixtures().filter(f => f.day === 0 && f.status === "live").length;
        liveCountEl.textContent = fxState === "loaded" ? liveNow : "–";
        liveSummary.classList.toggle("is-idle", fxState !== "loaded" || liveNow === 0);

        /* ----- Standings ----- */
        if (view.nav === "standings") {
            const q = view.query.trim().toLowerCase();
            const leagues = LEAGUES.filter(l => STANDINGS_IDS[l.name] &&
                (view.sport === "all" || l.sport === view.sport) &&
                (!q || `${l.name} ${l.comp}`.toLowerCase().includes(q)));
            eyebrowEl.textContent = `${sportLabel} · ${leagues.length} ${leagues.length === 1 ? "table" : "tables"}`;
            if (!leagues.length) {
                return showMessage(view.sport !== "all" && view.sport !== "football"
                    ? `Standings for ${sportLabel} aren't available from the current API. Only these tables are supported: ${Object.keys(STANDINGS_IDS).join(", ")}.`
                    : "No standings match your search.");
            }
            leagues.forEach(l => loadStandings(l.name));
            const note = view.sport === "all"
                ? `<p class="panel-note">Standings are provided for: ${Object.keys(STANDINGS_IDS).join(", ")}. Other competitions aren't supported by the current API.</p>` : "";
            scoreboard.innerHTML = leagues.map(standingsHtml).join("") + note;
            scoreboard.hidden = false;
            emptyState.hidden = true;
            return;
        }

        /* ----- Fixtures / results ----- */
        eyebrowEl.textContent = sportLabel;
        if (fxState === "loading") return showMessage("Loading live data…");
        if (fxState === "error") return showMessage(`Live data temporarily unavailable. ${fxError}`);

        const items = visibleFixtures();
        eyebrowEl.textContent = `${sportLabel} · ${items.length} ${items.length === 1 ? "match" : "matches"}`;

        if (!items.length) {
            const apiHasSport = view.sport === "all" || FIXTURES.some(f => f.sport === view.sport);
            let msg = "No matches available.";
            if (view.following) msg = "None of the teams you follow are playing here. Follow more teams from My Teams, or turn off the Following filter.";
            else if (view.query.trim()) msg = `Nothing matches “${view.query.trim()}”.`;
            else if (!apiHasSport) msg = `The sports API returned no ${sportLabel} data, so none can be shown.`;
            return showMessage(msg);
        }

        const byComp = new Map();
        items.forEach(f => { if (!byComp.has(f.comp)) byComp.set(f.comp, []); byComp.get(f.comp).push(f); });
        const order = LEAGUES.map(l => l.comp);
        const comps = [...byComp.keys()].sort((a, b) => {
            const la = byComp.get(a).some(i => i.status === "live") ? 0 : 1;
            const lb = byComp.get(b).some(i => i.status === "live") ? 0 : 1;
            return la - lb || order.indexOf(a) - order.indexOf(b);
        });
        scoreboard.innerHTML = comps.map(c => groupHtml(c, byComp.get(c))).join("");
        scoreboard.hidden = false;
        emptyState.hidden = true;
    }

    function setSport(key) {
        view.sport = key;
        sportBtns.forEach(b => {
            const on = b.dataset.sport === key;
            b.classList.toggle("active", on);
            b.setAttribute("aria-pressed", String(on));
            if (on && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        render();
    }

    function setNav(key) {
        view.nav = key;
        navBtns.forEach(b => {
            const on = b.dataset.view === key;
            b.classList.toggle("active", on);
            if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
        });
        render();
    }

    function closeDateMenu() {
        dateMenu.hidden = true;
        dateBtn.setAttribute("aria-expanded", "false");
    }

    function setDay(day) {
        view.day = day;
        dateBtn.innerHTML = `${DAY_LABEL[day]} <span>⌄</span>`;
        $$("[data-day]", dateMenu).forEach(b => b.setAttribute("aria-checked", String(Number(b.dataset.day) === day)));
        closeDateMenu();
        render();
    }

    sportBtns.forEach(b => b.addEventListener("click", () => setSport(b.dataset.sport)));
    navBtns.forEach(b => b.addEventListener("click", () => setNav(b.dataset.view)));
    dayTabs.forEach(b => b.addEventListener("click", () => setDay(Number(b.dataset.daytab))));

    dateBtn.addEventListener("click", e => {
        e.stopPropagation();
        const open = dateMenu.hidden;
        dateMenu.hidden = !open;
        dateBtn.setAttribute("aria-expanded", String(open));
    });
    dateMenu.addEventListener("click", e => {
        const b = e.target.closest("[data-day]");
        if (b) setDay(Number(b.dataset.day));
    });
    document.addEventListener("click", e => {
        if (!dateMenu.hidden && !e.target.closest(".date-wrap")) closeDateMenu();
    });

    followBtn.addEventListener("click", () => {
        view.following = !view.following;
        followBtn.setAttribute("aria-pressed", String(view.following));
        followBtn.classList.toggle("on", view.following);
        render();
    });

    const searchField = $("#sportsSearch");
    if (searchField) searchField.addEventListener("input", () => {
        view.query = searchField.value;
        render();
    });

    $("#resetFilters").addEventListener("click", () => {
        view.query = ""; view.following = false;
        if (searchField) searchField.value = "";
        followBtn.setAttribute("aria-pressed", "false");
        followBtn.classList.remove("on");
        setSport("all");
    });

    /* =========================================================
       SHEETS
    ========================================================= */

    const layer = document.createElement("div");
    layer.className = "sheet-layer";
    layer.hidden = true;
    document.body.appendChild(layer);

    let lastFocus = null, closeTimer = 0, favOnly = false;

    function openSheet(sheetHtml) {
        clearTimeout(closeTimer);
        lastFocus = document.activeElement;
        layer.classList.remove("open");
        layer.innerHTML = `<div class="sheet-backdrop" data-close></div>${sheetHtml}`;
        layer.hidden = false;
        document.body.classList.add("sheet-open");
        requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add("open")));
        const sheet = $(".sheet", layer);
        if (sheet) { sheet.tabIndex = -1; sheet.focus({ preventScroll: true }); }
    }

    function closeSheet() {
        if (layer.hidden) return;
        layer.classList.remove("open");
        document.body.classList.remove("sheet-open");
        closeTimer = setTimeout(() => { layer.hidden = true; layer.innerHTML = ""; }, 280);
        if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    document.addEventListener("keydown", e => {
        if (e.key === "Escape") { closeDateMenu(); closeSheet(); }
    });

    /* ---------- MATCH DETAIL (only fields the API supplied) ---------- */

    function detailPane(f, state, err) {
        if (state === "loading") return `<div class="panel"><p class="panel-note">Loading match details…</p></div>`;
        if (state === "error") return `<div class="panel"><p class="panel-note">Match details temporarily unavailable. ${esc(err)}</p></div>`;
        const started = f.status !== "upcoming";
        const events = f.events.length
            ? `<div class="panel"><h4>Match Events</h4><ul class="plays">${f.events.map(e =>
                `<li><span>${esc(e.minute ?? "")}</span><p>${esc(e.text ?? "")}${e.team ? " — " + esc(e.team) : ""}</p></li>`).join("")}</ul></div>`
            : `<div class="panel"><p class="panel-note">${started ? "The API did not provide match events for this game." : "Match events appear once the game starts."}</p></div>`;
        const stats = f.stats.length
            ? `<div class="panel"><h4>Team Stats</h4>${f.stats.map(s => {
                const a = parseFloat(s.home) || 0, b = parseFloat(s.away) || 0, m = Math.max(a, b, 1);
                return `<div class="stat">
                    <div class="stat-row"><b>${esc(s.home)}</b><span>${esc(s.name)}</span><b>${esc(s.away)}</b></div>
                    <div class="stat-bars">
                        <div class="bar l"><i style="width:${Math.round(a / m * 100)}%"></i></div>
                        <div class="bar r"><i style="width:${Math.round(b / m * 100)}%"></i></div>
                    </div></div>`;
            }).join("")}</div>`
            : `<div class="panel"><p class="panel-note">${started ? "The API did not provide team statistics for this game." : "Team stats appear once the game starts."}</p></div>`;
        return events + stats;
    }

    function buildDetail(f) {
        const started = f.status !== "upcoming";
        const mid = f.status === "finished" ? "Final" : f.time;
        const lg = LEAGUES.find(l => l.comp === f.comp || l.name === f.league);

        const team = (name, score, side) => `
            <div class="detail-team is-${side}">
                <span class="detail-num">${started ? esc(score) : "–"}</span>
                ${logo(name, "detail-logo")}
                <span class="detail-name">${esc(shortName(name))}</span>
            </div>`;

        return `
        <section class="sheet detail-sheet" role="dialog" aria-modal="true"
                 aria-label="${esc(f.home)} versus ${esc(f.away)}"
                 style="--c1:${rgba(colorOf(f.home), .92)};--c2:${rgba(colorOf(f.away), .92)};--c1b:${colorOf(f.home)};--c2b:${colorOf(f.away)}">
            <button type="button" class="sheet-grab" data-close aria-label="Close details"></button>
            <p class="detail-league">${esc(lg ? lg.comp : f.comp)}</p>
            <div class="detail-score">
                ${team(f.home, f.scoreH, "home")}
                <div class="detail-mid"><span>${esc(mid)}</span><span class="detail-sub">${esc(f.extra)}</span></div>
                ${team(f.away, f.scoreA, "away")}
            </div>
            <p class="detail-league detail-venue">${esc(f.venue)}</p>
            <div class="detail-pane">${detailPane(f, f.status === "upcoming" ? "ok" : "loading")}</div>
        </section>`;
    }

    /* ---------- LEAGUES & TEAMS SHEET (teams come from loaded fixtures) ---------- */

    function apiTeams() {
        const map = new Map();
        FIXTURES.forEach(f => [f.home, f.away].forEach(n => { if (!map.has(n)) map.set(n, f.sport); }));
        return [...map].map(([name, sport]) => ({ name, sport })).sort((a, b) => a.name.localeCompare(b.name));
    }

    function leaguesBody(query) {
        const q = query.trim().toLowerCase();
        const ls = LEAGUES.filter(l => !q || `${l.name} ${l.sport}`.toLowerCase().includes(q));
        let ts = apiTeams().filter(t => !q || t.name.toLowerCase().includes(q));
        if (favOnly) ts = ts.filter(t => favs.includes(t.name));

        const mine = q ? "" : `
            <div class="l-group">
                <div class="l-item"><button type="button" class="l-row" data-mine="leagues"><span class="l-icon">${ICON_TROPHY}</span><span class="l-text"><span class="l-name">My Leagues</span></span></button></div>
                <div class="l-item"><button type="button" class="l-row${favOnly ? " on" : ""}" data-mine="teams" aria-pressed="${favOnly}"><span class="l-icon">★</span><span class="l-text"><span class="l-name">My Teams</span><span class="l-sub">${favs.length} followed${favOnly ? " · showing only these" : ""}</span></span></button></div>
            </div>`;

        const leagues = ls.length ? `<div class="l-group">${ls.map(l => `
            <div class="l-item"><button type="button" class="l-row" data-league="${esc(l.sport)}"><span class="l-logo mono league-mono" aria-hidden="true">${esc(l.short)}</span><span class="l-text"><span class="l-name">${esc(l.name)}</span><span class="l-sub">${esc(cap(l.sport))}</span></span></button></div>`).join("")}</div>` : "";

        const teams = ts.length ? `<div class="l-group l-teams">${ts.map(t => {
            const on = favs.includes(t.name);
            return `<div class="l-item"><button type="button" class="l-row" data-team="${esc(t.name)}">${logo(t.name, "l-logo")}<span class="l-text"><span class="l-name">${esc(t.name)}</span><span class="l-sub">${esc(cap(t.sport))}</span></span></button><button type="button" class="l-star${on ? " on" : ""}" data-fav="${esc(t.name)}" aria-pressed="${on}" aria-label="${on ? "Unfollow" : "Follow"} ${esc(t.name)}">${on ? "★" : "☆"}</button></div>`;
        }).join("")}</div>` : (fxState === "loaded" ? "" : `<p class="l-empty">Teams will appear once live data has loaded.</p>`);

        return (mine + leagues + teams) || `<p class="l-empty">No leagues or teams found.</p>`;
    }

    function openLeagues() {
        openSheet(`
        <section class="sheet leagues-sheet" role="dialog" aria-modal="true" aria-label="Leagues and teams">
            <div class="leagues-top">
                <button type="button" class="round-btn" data-close aria-label="Close">✕</button>
                <div class="leagues-top-right">
                    <button type="button" class="manage-btn" data-mine="teams">Manage</button>
                    <span class="avatar" aria-hidden="true">P</span>
                </div>
            </div>
            <label class="leagues-search">
                <span aria-hidden="true">${ICON_SEARCH}</span>
                <input type="search" placeholder="Leagues &amp; Teams" aria-label="Search leagues and teams" autocomplete="off">
                <span aria-hidden="true">${ICON_MIC}</span>
            </label>
            <div class="leagues-body">${leaguesBody("")}</div>
        </section>`);
    }

    function refreshLeagues() {
        const body = $(".leagues-body", layer);
        const input = $(".leagues-search input", layer);
        if (body) body.innerHTML = leaguesBody(input ? input.value : "");
    }

    /* ---------- ACTIONS + EVENTS ---------- */

    function chooseSport(key) {
        const button = $(`.sport-option[data-sport="${key}"]`);
        if (button) button.click();
        closeSheet();
    }

    function searchFor(name) {
        const panel = $("#searchPanel"), input = $("#sportsSearch");
        if (panel) panel.hidden = false;
        if (input) {
            input.value = name;
            input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        closeSheet();
    }

    function toggleFav(name) {
        favs = favs.includes(name) ? favs.filter(n => n !== name) : [...favs, name];
        saveFavs();
        refreshLeagues();
        render();
    }

    let currentMatch = null;

    async function openMatch(card) {
        const f = FIXTURES.find(x => x.id === card.dataset.matchId);
        if (!f) return;
        currentMatch = f.id;
        openSheet(buildDetail(f));
        if (f.status === "upcoming") return;   /* nothing to fetch before kick-off */
        const setPane = html => {
            const pane = currentMatch === f.id && $(".detail-pane", layer);
            if (pane) pane.innerHTML = html;
        };
        try {
            const d = await apiGet(DETAIL_ENDPOINT(f.id));
            const merged = {
                ...f,
                events: Array.isArray(d.events) ? d.events : [],
                stats: Array.isArray(d.stats) ? d.stats : [],
                venue: d.venue || f.venue
            };
            setPane(detailPane(merged, "ok"));
            const v = $(".detail-sheet .detail-venue", layer);
            if (v && merged.venue) v.textContent = merged.venue;
        } catch (err) {
            console.error("Protogen Sports match details:", err);
            setPane(detailPane(f, "error", err.message));
        }
    }

    scoreboard.addEventListener("click", e => {
        const toggle = e.target.closest(".group-toggle");
        if (toggle) {
            const group = toggle.closest(".competition-group");
            const collapsed = group.classList.toggle("collapsed");
            toggle.setAttribute("aria-expanded", String(!collapsed));
            toggle.innerHTML = `<span class="chev" aria-hidden="true">${collapsed ? "⌄" : "⌃"}</span> ${collapsed ? "Show More" : "Show Less"}`;
            return;
        }
        const card = e.target.closest(".match-card");
        if (card) openMatch(card);
    });

    scoreboard.addEventListener("keydown", e => {
        if ((e.key === "Enter" || e.key === " ") && e.target.matches(".match-card")) {
            e.preventDefault();
            openMatch(e.target);
        }
    });

    layer.addEventListener("click", e => {
        const t = e.target.closest("[data-close],[data-fav],[data-mine],[data-league],[data-team]");
        if (!t) return;
        if (t.matches("[data-close]")) return closeSheet();
        if (t.dataset.fav) return toggleFav(t.dataset.fav);
        if (t.dataset.mine === "teams") { favOnly = !favOnly; return refreshLeagues(); }
        if (t.dataset.mine === "leagues") return chooseSport("all");
        if (t.dataset.league) return chooseSport(t.dataset.league);
        if (t.dataset.team) return searchFor(t.dataset.team);
    });

    layer.addEventListener("input", e => {
        if (e.target.matches(".leagues-search input")) refreshLeagues();
    });

    const favButton = $("#favoriteButton");
    if (favButton) {
        favButton.classList.add("my-teams");
        favButton.innerHTML = `<span aria-hidden="true">★</span><span>My Teams</span><span class="pill-menu" aria-hidden="true">≡</span>`;
        favButton.setAttribute("aria-label", "My teams and leagues");
        favButton.addEventListener("click", openLeagues);
    }

    const searchPanel = $("#searchPanel");
    if (searchButton && searchPanel) {
        searchButton.addEventListener("click", () => {
            searchPanel.hidden = !searchPanel.hidden;
            if (!searchPanel.hidden) {
                if (searchField) searchField.focus();
            } else if (searchField && searchField.value) {
                searchField.value = "";
                searchField.dispatchEvent(new Event("input", { bubbles: true }));
            }
        });
    }

    /* ---------- START ---------- */

    sportBtns.forEach(b => b.setAttribute("aria-pressed", String(b.classList.contains("active"))));
    navBtns.forEach(b => { if (b.classList.contains("active")) b.setAttribute("aria-current", "page"); });
    updateSportCounts();
    render();
    loadFixtures(false);
    setInterval(() => { if (!document.hidden) loadFixtures(true); }, REFRESH_MS);
});