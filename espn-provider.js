
"use strict";

/* =========================================================
   ESPN public-data provider for Protogen Sports.

   Routes:
     GET /api/sports/fixtures
     GET /api/sports/standings?league=ID
     GET /api/sports/match?id=ID

   ESPN is the active provider.
   No API key is required.

   Fixture requests:
   - Seven-day date windows to avoid oversized date ranges.
   - Limited request concurrency.
   - MLS calendar adjustment.
   - Duplicate-event protection.
   - UTC kickoff timestamps preserved.
========================================================= */

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const SITE_V2 = "https://site.api.espn.com/apis/v2/sports";
const SITE_WEB = "https://site.web.api.espn.com/apis/site/v2/sports";

/* League IDs are used by the standings endpoint. */
const LEAGUES = [
    { path: "soccer/eng.1", id: 39, league: "Premier League", sport: "football" },
    { path: "soccer/esp.1", id: 140, league: "La Liga", sport: "football" },
    { path: "soccer/ita.1", id: 135, league: "Serie A", sport: "football" },
    { path: "soccer/fra.1", id: 61, league: "Ligue 1", sport: "football" },
    { path: "soccer/ger.1", id: 720, league: "Bundesliga", sport: "football" },
    { path: "soccer/usa.1", id: 770, league: "MLS", sport: "football", dateOffsetDays: -1 },
    { path: "soccer/uefa.champions", id: 2, league: "Champions League", sport: "football" },
    { path: "soccer/uefa.europa", id: 776, league: "Europa League", sport: "football" },

    { path: "soccer/uefa.nations", id: 5, league: "Nations League", sport: "football", optional: true },
    { path: "soccer/fifa.friendly", league: "International Friendlies", sport: "football", optional: true },

    { path: "basketball/nba", league: "NBA", sport: "basketball" },
    { path: "football/nfl", league: "NFL", sport: "american-football" },
    { path: "baseball/mlb", league: "MLB", sport: "baseball" },
    { path: "hockey/nhl", league: "NHL", sport: "hockey" }
];

const keyOf = L => L.path.replace("/", "_");

const BY_KEY = Object.fromEntries(
    LEAGUES.map(L => [keyOf(L), L])
);

const BY_ID = Object.fromEntries(
    LEAGUES.filter(L => L.id).map(L => [String(L.id), L])
);

/*
   Fixtures are cached for 60 seconds.
   Standings are cached for 5 minutes.
   Match details are cached for 30 seconds.
*/
const TTL = {
    fixtures: 60 * 1000,
    fixtureDate: 14 * 60 * 1000,
    standings: 5 * 60 * 1000,
    match: 30 * 1000
};

/*
   Rotate through today's date and the surrounding 14 days.
   One calendar day is collected per fixture refresh.
   Each day fetches all configured competitions.
*/
const FIXTURE_DATE_OFFSETS = [
    0, 1, -1, 2, -2,
    3, -3, 4, -4,
    5, -5, 6, -6,
    7, -7
];

let fixtureDateCursor = 0;

const cache = new Map();
const inflight = new Map();


function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

/* ---------------------------------------------------------
   ESPN HTTP REQUEST
--------------------------------------------------------- */

async function espn(url) {
    let response;

    try {
        response = await fetch(url, {
            headers: {
                Accept: "application/json"
            },
            signal: AbortSignal.timeout(10000)
        });
    } catch {
        throw httpError(
            502,
            "Could not reach ESPN (network blocked, offline or timed out)."
        );
    }

    if (!response.ok) {
        throw httpError(
            response.status,
            `ESPN returned an error (${response.status}).`
        );
    }

    try {
        return await response.json();
    } catch {
        throw httpError(502, "ESPN returned an unreadable response.");
    }
}

/* ---------------------------------------------------------
   CACHE AND REQUEST DEDUPLICATION
--------------------------------------------------------- */

function cached(key, ttl, loader) {
    const hit = cache.get(key);

    if (hit && Date.now() - hit.at < ttl) {
        return Promise.resolve(hit.value);
    }

    if (inflight.has(key)) {
        return inflight.get(key);
    }

    const promise = loader()
        .then(value => {
            cache.set(key, {
                at: Date.now(),
                value
            });

            return value;
        })
        .finally(() => {
            inflight.delete(key);
        });

    inflight.set(key, promise);

    return promise;
}

/* ---------------------------------------------------------
   DATE HELPERS
--------------------------------------------------------- */

function addDays(date, amount) {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + amount);
    return result;
}

function formatDate(date) {
    return date.toISOString().slice(0, 10).replace(/-/g, "");
}

function startOfUtcDay(date) {
    return new Date(Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate()
    ));
}

/*
   ESPN date ranges can fail when too large.
   Divide the requested period into windows of no more
   than seven calendar days.
*/
function makeDateWindows(from, to, offsetDays = 0) {
    let cursor = addDays(startOfUtcDay(from), offsetDays);
    const end = addDays(startOfUtcDay(to), offsetDays);

    const windows = [];

    while (cursor <= end) {
        const windowStart = cursor;
        const windowEnd = new Date(
            Math.min(
                addDays(cursor, 6).getTime(),
                end.getTime()
            )
        );

        windows.push({
            from: formatDate(windowStart),
            to: formatDate(windowEnd)
        });

        cursor = addDays(windowEnd, 1);
    }

    return windows;
}

/* ---------------------------------------------------------
   LIMITED CONCURRENCY
--------------------------------------------------------- */

async function runLimited(items, limit, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;

    async function runWorker() {
        while (true) {
            const index = nextIndex++;

            if (index >= items.length) {
                return;
            }

            try {
                results[index] = {
                    status: "fulfilled",
                    value: await worker(items[index], index)
                };
            } catch (error) {
                results[index] = {
                    status: "rejected",
                    reason: error
                };
            }
        }
    }

    const workerCount = Math.min(limit, items.length);

    await Promise.all(
        Array.from({ length: workerCount }, () => runWorker())
    );

    return results;
}

/* ---------------------------------------------------------
   EVENT NORMALIZATION
--------------------------------------------------------- */

function mapEvent(event, league) {
    const competition =
        event.competitions && event.competitions[0];

    if (
        !competition ||
        !Array.isArray(competition.competitors)
    ) {
        return null;
    }

    const statusType =
        ((event.status || competition.status || {}).type) || {};

    if (/POSTPONED|CANCEL/i.test(statusType.name || "")) {
        return null;
    }

    const status =
        statusType.state === "in" ? "live" :
        statusType.state === "post" ? "finished" :
        statusType.state === "pre" ? "upcoming" :
        null;

    const home = competition.competitors.find(
        team => team.homeAway === "home"
    );

    const away = competition.competitors.find(
        team => team.homeAway === "away"
    );

    if (
        !status ||
        !home ||
        !away ||
        !home.team ||
        !away.team
    ) {
        return null;
    }

    return {
        id: `${keyOf(league)}~${event.id}`,

        league: league.league,
        comp: league.league,
        sport: league.sport,

        status,
        kickoff: event.date,

        home: home.team.displayName,
        away: away.team.displayName,

        homeLogo: home.team.logo || "",
        awayLogo: away.team.logo || "",

        scoreH:
            status === "upcoming"
                ? ""
                : String(home.score ?? ""),

        scoreA:
            status === "upcoming"
                ? ""
                : String(away.score ?? ""),

        time:
            status === "live"
                ? (statusType.shortDetail || "Live")
                : "",

        extra: ""
    };
}

/* ---------------------------------------------------------
   FIXTURES
--------------------------------------------------------- */


async function getFixtures() {
    return cached("fixtures", TTL.fixtures, async () => {
        /*
           ESPN's tested scoreboard endpoint works without
           a dates parameter. Date ranges cause HTTP 400.

           Fetch one scoreboard per competition.
           Keep concurrency limited to five requests.
        */

        const results = await runLimited(
            LEAGUES,
            5,
            async league => {
                const url =
                    `${SITE}/${league.path}/scoreboard?limit=300`;

                return espn(url);
            }
        );

        const eventMap = new Map();
        const errors = [];

        for (let i = 0; i < results.length; i++) {
            const league = LEAGUES[i];
            const result = results[i];

            if (result.status === "rejected") {
                const message =
                    result.reason?.message ||
                    "Unknown ESPN request error.";

                if (!league.optional) {
                    errors.push({
                        league: league.league,
                        error: message
                    });
                } else {
                    console.warn(
                        `ESPN: optional league ${league.league} unavailable:`,
                        message
                    );
                }

                continue;
            }

            const events = Array.isArray(result.value.events)
                ? result.value.events
                : [];

            for (const event of events) {
                const fixture = mapEvent(event, league);

                if (!fixture || !fixture.id) {
                    continue;
                }

                const kickoff = Date.parse(fixture.kickoff);

                if (!Number.isFinite(kickoff)) {
                    continue;
                }

                // Deduplicate fixtures across scoreboard responses.
                eventMap.set(fixture.id, fixture);
            }
        }

        const requiredLeagueCount =
            LEAGUES.filter(league => !league.optional).length;

        if (errors.length >= requiredLeagueCount) {
            throw httpError(
                502,
                errors[0]?.error ||
                "All ESPN fixture requests failed."
            );
        }

        const fixtures = Array.from(eventMap.values());

        fixtures.sort((a, b) => {
            return Date.parse(a.kickoff) - Date.parse(b.kickoff);
        });

        return {
            fixtures,
            errors
        };
    });
}

/* ---------------------------------------------------------
   STANDINGS
--------------------------------------------------------- */

async function getStandings(leagueId) {
    const league = BY_ID[String(leagueId)];

    if (!league) {
        throw httpError(400, "Unsupported league.");
    }

    return cached(
        "standings:" + league.path,
        TTL.standings,
        async () => {
            const data = await espn(
                `${SITE_V2}/${league.path}/standings`
            );

            /*
               Some competitions have multiple groups.
            */
            const groups =
                data.children && data.children.length
                    ? data.children
                    : [data];

            const rows = [];

            groups.forEach(group => {
                const entries =
                    (group.standings &&
                        group.standings.entries) ||
                    [];

                const part = entries.map(entry => {
                    const stats = {};

                    (entry.stats || []).forEach(stat => {
                        stats[stat.name] = stat.value;
                    });

                    const team = entry.team || {};

                    return {
                        team: team.displayName || "",
                        logo:
                            (team.logos &&
                                team.logos[0] &&
                                team.logos[0].href) ||
                            "",

                        p: stats.gamesPlayed,
                        w: stats.wins,
                        d: stats.ties ?? stats.draws ?? 0,
                        l: stats.losses,
                        pts: stats.points,

                        _rank: stats.rank,

                        group:
                            groups.length > 1
                                ? (group.name || "")
                                : ""
                    };
                }).filter(row => row.team);

                part.sort((a, b) => {
                    if (
                        a._rank != null &&
                        b._rank != null
                    ) {
                        return a._rank - b._rank;
                    }

                    return (Number(b.pts) || 0) -
                        (Number(a.pts) || 0);
                });

                rows.push(...part);
            });

            return {
                rows: rows.map(({ _rank, ...row }) => row)
            };
        }
    );
}

/* ---------------------------------------------------------
   MATCH DETAILS
--------------------------------------------------------- */

async function getMatch(id) {
    const [key, eventId] = String(id).split("~");
    const league = BY_KEY[key];

    if (
        !league ||
        !/^\d+$/.test(eventId || "")
    ) {
        throw httpError(400, "Invalid match id.");
    }

    return cached(
        "match:" + id,
        TTL.match,
        async () => {
            let data;

            try {
                data = await espn(
                    `${SITE_WEB}/${league.path}/summary?event=${eventId}`
                );
            } catch {
                data = await espn(
                    `${SITE}/${league.path}/summary?event=${eventId}`
                );
            }

            /* Match events. */
            let events = [];

            if (
                Array.isArray(data.keyEvents) &&
                data.keyEvents.length
            ) {
                events = data.keyEvents.map(item => ({
                    minute:
                        (item.clock &&
                            item.clock.displayValue) ||
                        "",

                    team:
                        (item.team &&
                            item.team.displayName) ||
                        "",

                    text:
                        item.shortText ||
                        item.text ||
                        (item.type && item.type.text) ||
                        ""
                }));
            } else if (Array.isArray(data.scoringPlays)) {
                events = data.scoringPlays.map(play => ({
                    minute: [
                        play.period &&
                            play.period.displayValue,

                        play.clock &&
                            play.clock.displayValue
                    ].filter(Boolean).join(" "),

                    team:
                        (play.team &&
                            play.team.displayName) ||
                        "",

                    text: play.text || ""
                }));
            }

            events = events
                .filter(event => event.text)
                .slice(0, 60);

            /* Home and away statistics. */
            const competition =
                data.header &&
                data.header.competitions &&
                data.header.competitions[0];

            const homeCompetitor =
                competition &&
                (competition.competitors || []).find(
                    competitor =>
                        competitor.homeAway === "home"
                );

            const homeId =
                homeCompetitor &&
                String(
                    (homeCompetitor.team &&
                        homeCompetitor.team.id) ||
                    homeCompetitor.id
                );

            const teams =
                (data.boxscore &&
                    data.boxscore.teams) ||
                [];

            const homeTeam = teams.find(
                team =>
                    team.team &&
                    String(team.team.id) === homeId
            );

            const awayTeam = teams.find(
                team => team !== homeTeam
            );

            const stats = [];

            if (homeTeam && awayTeam) {
                const awayStats = Object.fromEntries(
                    (awayTeam.statistics || []).map(stat => [
                        stat.name,
                        stat
                    ])
                );

                (homeTeam.statistics || []).forEach(stat => {
                    const awayStat = awayStats[stat.name];

                    if (
                        awayStat &&
                        stat.displayValue != null &&
                        awayStat.displayValue != null
                    ) {
                        stats.push({
                            name: stat.label || stat.name,
                            home: stat.displayValue,
                            away: awayStat.displayValue
                        });
                    }
                });
            }

            const venue =
                (data.gameInfo &&
                    data.gameInfo.venue &&
                    data.gameInfo.venue.fullName) ||
                "";

            return {
                events,
                stats: stats.slice(0, 10),
                venue
            };
        }
    );
}

/* ---------------------------------------------------------
   EXPRESS HANDLERS
--------------------------------------------------------- */

const wrap = handler => async (req, res) => {
    try {
        res.json(await handler(req));
    } catch (error) {
        console.error("ESPN:", error.message);

        res
            .status(error.status === 400 ? 400 : 502)
            .json({
                error: error.message
            });
    }
};

module.exports = {
    fixturesHandler: wrap(() => getFixtures()),

    standingsHandler: wrap(req =>
        getStandings(req.query.league)
    ),

    matchHandler: wrap(req =>
        getMatch(req.query.id)
    )
};

/*
   Existing server.js routes remain unchanged:

   const espn = require("./espn-provider");

   app.get("/api/sports/fixtures", espn.fixturesHandler);
   app.get("/api/sports/standings", espn.standingsHandler);
   app.get("/api/sports/match", espn.matchHandler);
*/
