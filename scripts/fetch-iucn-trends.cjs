/* Fill conservation-trends.js from the IUCN Red List API (v4).
 *
 *   IUCN_API_TOKEN=... node scripts/fetch-iucn-trends.cjs          # writes conservation-trends.js
 *   IUCN_API_TOKEN=... node scripts/fetch-iucn-trends.cjs --check  # report only, no write
 *
 * Get a free token (non-commercial use) at https://api.iucnredlist.org/
 * Keep it in .env (git-ignored); never commit it.
 *
 * For each species, the IUCN source cited by its status (animal-data.js) gives the
 * taxon (SIS) id and assessment id from its URL: /species/<sis>/<assessment>.
 * The script reads that taxon's global assessments (Red List history) and the
 * latest assessment's population trend. Nothing is guessed: a species whose data
 * can't be read gets no entry and is listed at the end.
 *
 * It also warns when IUCN has a newer assessment than the one animal-data.js cites,
 * which means the profile's status needs a manual review.
 *
 * NOTE: written against the published v4 API shape; first run with --check and
 * compare a few species against iucnredlist.org in a browser.
 */
const fs = require("node:fs");
const path = require("node:path");
const { loadAnimals } = require("../server/animals");

const API = "https://api.iucnredlist.org/api/v4";
const OUTPUT = path.join(__dirname, "..", "conservation-trends.js");
const TOKEN = process.env.IUCN_API_TOKEN;
const CHECK_ONLY = process.argv.includes("--check");

// Current categories plus pre-2001 (v2.3) codes that appear in old assessments.
const CATEGORY_LABELS = {
    EX: "Extinct", EW: "Extinct in the Wild", CR: "Critically Endangered", EN: "Endangered",
    VU: "Vulnerable", NT: "Near Threatened", LC: "Least Concern", DD: "Data Deficient",
    "LR/cd": "Lower Risk/conservation dependent", "LR/nt": "Lower Risk/near threatened",
    "LR/lc": "Lower Risk/least concern", E: "Endangered (pre-1994 category)",
    V: "Vulnerable (pre-1994 category)", R: "Rare (pre-1994 category)",
    I: "Indeterminate (pre-1994 category)", K: "Insufficiently Known (pre-1994 category)",
    T: "Threatened (pre-1994 category)"
};
const TRENDS = new Set(["Increasing", "Decreasing", "Stable", "Unknown"]);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function api(route) {
    const response = await fetch(API + route, {
        headers: { Authorization: "Bearer " + TOKEN, Accept: "application/json" }
    });
    if (response.status === 401 || response.status === 403) {
        throw new Error("IUCN API refused the token (HTTP " + response.status + "). Check IUCN_API_TOKEN.");
    }
    if (!response.ok) {
        throw new Error("HTTP " + response.status + " for " + route);
    }
    await sleep(600); // be polite to the API
    return response.json();
}

function isGlobal(assessment) {
    const scopes = assessment.scopes || [];
    return !scopes.length || scopes.some(scope =>
        scope.code === "1" || (scope.description && scope.description.en === "Global"));
}

function statusSource(animal) {
    return animal.sources.find(source =>
        animal.status.sources.includes(source.id) && /iucnredlist\.org\/species\/\d+\/\d+/.test(source.url));
}

function writeTrends(trends) {
    const header = fs.readFileSync(OUTPUT, "utf8").split("const CONSERVATION_TRENDS")[0];
    const body = "const CONSERVATION_TRENDS = " + JSON.stringify(trends, null, 4) + ";\n";
    fs.writeFileSync(OUTPUT, header + body);
}

(async () => {
    if (!TOKEN) {
        console.error("Set IUCN_API_TOKEN (see the comment at the top of this file).");
        process.exit(1);
    }

    const animals = loadAnimals(path.join(__dirname, "..", "animal-data.js"));
    const today = new Date().toISOString().slice(0, 10);
    const trends = {};
    const missing = [];
    const outdated = [];

    for (const animal of animals) {
        const source = statusSource(animal);
        if (!source) {
            missing.push(animal.id + " (no IUCN species URL in status sources)");
            continue;
        }
        const [, sisId, citedAssessmentId] = source.url.match(/species\/(\d+)\/(\d+)/);

        try {
            const taxon = await api("/taxa/sis/" + sisId);
            const assessments = (taxon.assessments || []).filter(isGlobal)
                .sort((a, b) => Number(a.year_published) - Number(b.year_published));
            const latest = assessments.find(a => a.latest) || assessments[assessments.length - 1];
            if (!latest) {
                missing.push(animal.id + " (no global assessments returned)");
                continue;
            }
            if (String(latest.assessment_id) !== citedAssessmentId) {
                outdated.push(animal.id + ": IUCN latest assessment " + latest.assessment_id +
                    " (" + latest.year_published + ") differs from cited " + citedAssessmentId);
            }

            const detail = await api("/assessment/" + latest.assessment_id);
            const trendText = detail.population_trend && detail.population_trend.description &&
                detail.population_trend.description.en;

            const entry = {
                population: TRENDS.has(trendText) ? trendText : null,
                assessed: Number(latest.year_published) || null,
                history: assessments.map(a => ({
                    year: Number(a.year_published),
                    code: a.red_list_category_code,
                    label: CATEGORY_LABELS[a.red_list_category_code] || a.red_list_category_code
                })),
                sourceId: source.id,
                retrieved: today
            };
            if (!entry.population) delete entry.population;
            trends[animal.id] = entry;
            console.log("ok  " + animal.id + ": " + (entry.population || "no trend") + ", " +
                entry.history.length + " assessments");
        } catch (error) {
            if (/refused the token/.test(error.message)) throw error;
            missing.push(animal.id + " (" + error.message + ")");
        }
    }

    if (outdated.length) {
        console.log("\nNewer IUCN assessments than animal-data.js cites (review status and source):");
        outdated.forEach(line => console.log("  - " + line));
    }
    if (missing.length) {
        console.log("\nNo trend data for:");
        missing.forEach(line => console.log("  - " + line));
    }

    if (CHECK_ONLY) {
        console.log("\n--check: conservation-trends.js not changed.");
    } else {
        writeTrends(trends);
        console.log("\nWrote " + Object.keys(trends).length + " species to conservation-trends.js");
    }
})().catch(error => {
    console.error(error.message);
    process.exit(1);
});
