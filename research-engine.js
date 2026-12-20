"use strict";

const { reasoningProfile } = require("./ai-core");

function createResearchEngine({ ai, log = console }) {
  if (!ai || !ai._internal) {
    throw new Error("Protogen AI core is required.");
  }

  const { searchInternet, createMessages, generate } = ai._internal;

  async function researchHandler(req, res) {
    const topic = typeof req.body?.topic === "string"
      ? req.body.topic.trim()
      : "";

    const mode = req.body?.mode === "deep" ? "deep" : "standard";

    if (!topic) {
      return res.status(400).json({ error: "Enter a research topic." });
    }

    if (topic.length > 5000) {
      return res.status(400).json({ error: "Research topic is too long." });
    }

    const abort = new AbortController();

    res.on("close", () => {
      if (!res.writableEnded) {
        abort.abort(new Error("Research request cancelled."));
      }
    });

    try {
      if (abort.signal.aborted) return;

      const queries = mode === "deep"
        ? [
            `${topic} overview and background`,
            `${topic} latest developments and trends`,
            `${topic} evidence, statistics and research findings`,
            `${topic} challenges, risks and limitations`,
            `${topic} future outlook and opportunities`
          ]
        : [
            `${topic} overview and background`,
            `${topic} latest developments and evidence`,
            `${topic} challenges and future outlook`
          ];

      log.log(`[Research] Starting ${mode} research: ${topic}`);

      const results = await Promise.allSettled(
        queries.map(query => searchInternet(query))
      );

      if (abort.signal.aborted) return;

      const successful = results
        .filter(result => result.status === "fulfilled")
        .map(result => result.value);

      if (!successful.length) {
        throw new Error("All research searches failed. Check Tavily and try again.");
      }

      const sourceMap = new Map();

      for (const result of successful) {
        for (const source of result.sources || []) {
          if (!source.url) continue;

          const key = source.url.trim().replace(/\/$/, "").toLowerCase();

          if (!sourceMap.has(key)) {
            sourceMap.set(key, {
              title: source.title || "Untitled source",
              url: source.url,
              publishedDate: source.publishedDate || null
            });
          }
        }
      }

      const sources = [...sourceMap.values()].slice(0, 20);

      const evidence = successful
        .map((result, index) =>
          `RESEARCH SEARCH ${index + 1}\n${result.context}`
        )
        .join("\n\n================================\n\n");

      const sourceDirectory = sources
        .map((source, index) =>
          `[${index + 1}] ${source.title}\nURL: ${source.url}\nPublished: ${source.publishedDate || "Not provided"}`
        )
        .join("\n\n");

      const researchPrompt = `
You are PROTOGEN RESEARCH, the research analysis system inside Protogen AI.

Prepare a detailed, accurate research report about:

${topic}

Use the supplied search evidence. Do not invent facts, statistics, quotations, publications or sources.

RESEARCH REPORT FORMAT

# Executive Summary
Summarize the most important findings.

# Background
Explain the topic and its context.

# Key Findings
Present the most important findings with numbered source citations such as [1] and [2].

# Evidence and Analysis
Explain what the evidence establishes, where sources agree, and where uncertainty remains.

# Challenges and Limitations
Discuss important risks, disagreements and information gaps.

# Future Outlook
Explain likely developments, distinguishing evidence from predictions.

# Conclusion
Give a clear, balanced conclusion.

# Sources
Use the numbered source directory below. Cite sources using their exact numbers. Never invent a citation.

SOURCE DIRECTORY:
${sourceDirectory}

CITATION RULES:
- Use [1], [2], etc. for factual claims.
- Only cite sources that appear in the supplied directory.
- Do not claim that a source proves something it does not establish.
- Clearly identify missing or conflicting evidence.
- If a fact cannot be verified, say so.

SEARCH EVIDENCE:
${evidence}
`;

      const messages = createMessages([], researchPrompt);
      const profile = {
        ...reasoningProfile(researchPrompt),
        effort: "medium",
        temperature: 0.3,
        maxTokens: 3072
      };

      const generated = await generate({
        messages,
        profile,
        signal: abort.signal,
        emit: () => {}
      });

      if (abort.signal.aborted) return;

      log.log(`[Research] Completed: ${topic}`);

      return res.json({
        success: true,
        topic,
        mode,
        answer: generated.answer,
        provider: generated.provider,
        model: generated.model,
        fallback: Boolean(generated.fallback),
        queries,
        searchesCompleted: successful.length,
        sources
      });
    } catch (error) {
      if (abort.signal.aborted) return;

      log.error("[Research] Failed:", error.message);

      return res.status(503).json({
        error: "Protogen Research could not complete this report.",
        details: error.message
      });
    }
  }

  return { researchHandler };
}

module.exports = { createResearchEngine };
