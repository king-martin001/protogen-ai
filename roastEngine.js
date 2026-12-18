
"use strict";

/* =========================================================
   PROTOGEN AI — SAVAGE ROAST ENGINE
   10,000 offline roasts + Ollama-generated variations
========================================================= */

const fs = require("fs");
const path = require("path");

const ROAST_FILE = path.join(__dirname, "roasts.json");

const OLLAMA_URL =
    process.env.OLLAMA_URL || "http://127.0.0.1:11434";

const OLLAMA_MODEL =
    process.env.OLLAMA_MODEL || "qwen2.5:3b";

// Keep track of recently used roasts.
const recentRoasts = new Set();
const MAX_RECENT = 500;

// Load the offline roast collection.
let roasts = [];

function loadRoasts() {
    try {
        const data = JSON.parse(
            fs.readFileSync(ROAST_FILE, "utf8")
        );

        if (!Array.isArray(data)) {
            throw new Error("roasts.json must contain an array.");
        }

        roasts = data.filter(item =>
            item &&
            typeof item.text === "string" &&
            typeof item.category === "string"
        );

        console.log(
            `[SAVAGE MODE] Loaded ${roasts.length} roasts.`
        );

        return roasts.length;

    } catch (error) {
        console.error(
            "[SAVAGE MODE] Could not load roasts:",
            error.message
        );

        roasts = [];
        return 0;
    }
}

loadRoasts();

// Clean category names.
function normalizeCategory(category) {
    if (!category || category === "All") {
        return null;
    }

    const requested = String(category)
        .trim()
        .toLowerCase();

    return roasts.find(item =>
        item.category.toLowerCase() === requested
    )?.category || null;
}

// Select an offline roast without unnecessary repetition.
function getRoast(options = {}) {
    const requestedCategory =
        normalizeCategory(options.category);

    let available = roasts.filter(item => {
        if (
            requestedCategory &&
            item.category !== requestedCategory
        ) {
            return false;
        }

        return !recentRoasts.has(item.id);
    });

    // If the selected category is exhausted, reset its history.
    if (available.length === 0) {
        if (requestedCategory) {
            for (const item of roasts) {
                if (item.category === requestedCategory) {
                    recentRoasts.delete(item.id);
                }
            }
        } else {
            recentRoasts.clear();
        }

        available = roasts.filter(item =>
            !requestedCategory ||
            item.category === requestedCategory
        );
    }

    if (available.length === 0) {
        return {
            success: false,
            message: "No roasts are available."
        };
    }

    const selected =
        available[Math.floor(Math.random() * available.length)];

    recentRoasts.add(selected.id);

    if (recentRoasts.size > MAX_RECENT) {
        const oldest = recentRoasts.values().next().value;
        recentRoasts.delete(oldest);
    }

    return {
        success: true,
        id: selected.id,
        category: selected.category,
        text: selected.text,
        source: "offline"
    };
}

// Ask Ollama to create an original comedic roast.
async function generateRoast(options = {}) {
    const category =
        options.category || "Savage General";

    const target =
        String(options.target || "you").slice(0, 100);

    const intensity = Math.min(
        5,
        Math.max(1, Number(options.intensity) || 5)
    );

    const intensityDescription = {
        1: "light teasing",
        2: "playful banter",
        3: "sharp comedy",
        4: "very savage comedy",
        5: "extremely savage comedic humiliation"
    }[intensity];

    const prompt = `
You are PROTOGEN BRO, an extremely witty comedic roast assistant.

Create ONE original roast.

Category: ${category}
Target: ${target}
Intensity: ${intensity}/5 (${intensityDescription})

Rules:
- Be creative, sharp, surprising and genuinely funny.
- Use natural, grammatically correct English.
- Avoid generic repeated punchlines.
- Family and fictional mama jokes are allowed.
- Make the roast sound like natural human banter.
- Do not make credible threats of violence or death.
- Do not encourage real-world harm.
- Do not use slurs or attack protected characteristics.
- Return only the roast, without explanations or labels.
- Maximum 45 words.
`;

    try {
        const response = await fetch(
            `${OLLAMA_URL}/api/generate`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: OLLAMA_MODEL,
                    prompt,
                    stream: false,
                    options: {
                        temperature: 0.95,
                        top_p: 0.9,
                        num_predict: 100
                    }
                }),
                signal: AbortSignal.timeout(12000)
            }
        );

        if (!response.ok) {
            throw new Error(
                `Ollama returned HTTP ${response.status}`
            );
        }

        const data = await response.json();
        const text = String(data.response || "").trim();

        if (!text) {
            throw new Error("Ollama returned an empty roast.");
        }

        return {
            success: true,
            category,
            text: text.replace(/^["']|["']$/g, ""),
            source: "ollama",
            model: OLLAMA_MODEL
        };

    } catch (error) {
        console.warn(
            "[SAVAGE MODE] Ollama unavailable:",
            error.message
        );

        // Always provide an offline fallback.
        return getRoast({ category });
    }
}

// List available categories and counts.
function getCategories() {
    const categories = {};

    for (const item of roasts) {
        categories[item.category] =
            (categories[item.category] || 0) + 1;
    }

    return categories;
}

// Get collection statistics.
function getStats() {
    return {
        total: roasts.length,
        categories: getCategories(),
        recentlyUsed: recentRoasts.size,
        ollamaModel: OLLAMA_MODEL
    };
}

module.exports = {
    getRoast,
    generateRoast,
    getCategories,
    getStats,
    loadRoasts
};
