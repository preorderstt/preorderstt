/**
 * Cloudflare Pages Function: POST /api/estimate-weight
 * Required Cloudflare Pages secret: GEMINI_API_KEY
 * Uses Gemini Interactions API + Google Search grounding.
 * Prefers exact product/package weights; if unavailable, averages explicit
 * weights from closely comparable products and labels the result estimated.
 */
const toLb = (value, unit) => {
  const n = Number(value);
  const u = String(unit || "").trim().toLowerCase();
  if (!Number.isFinite(n) || n <= 0) return null;
  if (["lb", "lbs", "pound", "pounds"].includes(u)) return n;
  if (["oz", "ounce", "ounces"].includes(u)) return n / 16;
  if (["kg", "kilogram", "kilograms"].includes(u)) return n * 2.2046226218;
  if (["g", "gram", "grams"].includes(u)) return n / 453.59237;
  return null;
};

function extractText(steps) {
  return (steps || [])
    .filter(step => step?.type === "model_output" && Array.isArray(step.content))
    .flatMap(step => step.content)
    .filter(block => block?.type === "text" && typeof block.text === "string")
    .map(block => block.text)
    .join("\n");
}

function getGrounding(steps) {
  const sources = [];
  const queries = [];
  for (const step of steps || []) {
    if (step?.type === "google_search_call" && Array.isArray(step.arguments?.queries)) {
      queries.push(...step.arguments.queries.filter(q => typeof q === "string"));
    }
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        for (const annotation of block.annotations || []) {
          if (annotation?.type === "url_citation" && typeof annotation.url === "string") {
            sources.push({ url: annotation.url, title: annotation.title || annotation.url });
          }
        }
      }
    }
  }
  return {
    sources: [...new Map(sources.map(s => [normaliseUrl(s.url), s])).values()],
    queries: [...new Set(queries)]
  };
}

// Citations can differ from the model's copied URL only by harmless URL
// formatting (host case, www, trailing slash, query string or fragment).
function normaliseUrl(value) {
  try {
    const u = new URL(String(value));
    u.hash = "";
    u.search = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    u.pathname = u.pathname.replace(/\/$/, "") || "/";
    return u.toString();
  } catch {
    return String(value || "").trim();
  }
}

function parseJsonObject(text) {
  const cleaned = String(text || "").replace(/```(?:json)?/gi, "```").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) {
      return Response.json({ error: "Weight lookup is not configured. Check the GEMINI_API_KEY secret in the Cloudflare Production environment." }, { status: 503 });
    }

    let body;
    try { body = await request.json(); } catch {
      return Response.json({ error: "The weight lookup request was not valid JSON." }, { status: 400 });
    }
    const rawUrl = String(body?.url || "").trim();
    let productUrl;
    try { productUrl = new URL(rawUrl); } catch {
      return Response.json({ error: "Please provide a valid product URL." }, { status: 400 });
    }
    if (productUrl.protocol !== "https:") {
      return Response.json({ error: "Only secure https product links are accepted." }, { status: 400 });
    }

    // Resolve retailer short links (for example amzn.in) before researching.
    // Do not send customer data or credentials; only fetch the supplied public URL.
    let resolvedProductUrl = productUrl.href;
    try {
      const resolveController = new AbortController();
      const resolveTimeout = setTimeout(() => resolveController.abort(), 12000);
      try {
        const resolved = await fetch(productUrl.href, {
          method: "GET",
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; PreOrdersWeightLookup/1.0)",
            "Range": "bytes=0-2047"
          },
          signal: resolveController.signal
        });
        if (resolved.url) {
          const finalUrl = new URL(resolved.url);
          if (finalUrl.protocol === "https:") resolvedProductUrl = finalUrl.href;
        }
        try { await resolved.body?.cancel(); } catch {}
      } finally {
        clearTimeout(resolveTimeout);
      }
    } catch {
      // Google Search can still resolve the original short URL if the retailer
      // blocks automated redirects; preserve the original URL as a fallback.
    }

    const prompt = `Research the product represented by this product URL: ${resolvedProductUrl}
Original customer link: ${productUrl.href}

Use Google Search. First identify the exact product, variant, brand, model, material and size from the URL and search results.

WEIGHT SEARCH ORDER:
1. Search for an explicit weight for the exact product and variant, preferring packaged/shipping weight.
2. If no exact-product weight is published, search the wider internet for the same product sold by other retailers.
3. If still unavailable, find closely comparable products of the same type, similar size, material and construction. Collect several explicit published weights (ideally 3 or more) and calculate their arithmetic average. Do not mix clearly different sizes, models, materials or product types.
4. If only one or two close comparisons exist, you may return their average but mark confidence as low. If no meaningful comparison exists, return no result.

Return ONLY JSON in this shape:
{"values":[{"value":1.25,"unit":"lb","sourceUrl":"https://exact-cited-source-url","sourceTitle":"source title","matchType":"exact"}],"confidence":"high","basis":"exact product"}

Rules:
- Include only explicit weight statements from sources actually returned by Google Search.
- Copy sourceUrl exactly from a URL citation in your answer.
- Use units lb, oz, kg or g.
- Prefer package/shipping weight; use item/net weight only if package weight is unavailable.
- Exact product values must use matchType "exact". Comparable-product values must use matchType "similar".
- Never present a similar-product average as an exact or verified product weight.
- Do not infer weight from dimensions, photos, category averages without source listings, or intuition.
- Return all distinct useful cited values; the server will calculate the average.
- If there is no reliable exact or comparable weight evidence, return {"values":[]}.
- Never invent a source or a weight.`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    let upstream;
    try {
      upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          input: prompt,
          tools: [{ type: "google_search" }]
        }),
        signal: controller.signal
      });
    } catch (error) {
      const timedOut = error?.name === "AbortError";
      return Response.json({ error: timedOut
        ? "Google Search timed out while checking this product. Please try again."
        : "Could not connect to Google's weight-search service. Please try again." }, { status: 502 });
    } finally {
      clearTimeout(timeout);
    }

    const rawResponse = await upstream.text();
    let data = {};
    try { data = JSON.parse(rawResponse); } catch {}
    if (!upstream.ok) {
      // Return a useful, safe diagnostic without exposing the API key or headers.
      const apiMessage = data?.error?.message || `Google API returned HTTP ${upstream.status}.`;
      return Response.json({
        error: `Google weight search failed (HTTP ${upstream.status}): ${String(apiMessage).slice(0, 350)}`,
        upstreamStatus: upstream.status
      }, { status: 502 });
    }

    const outputText = extractText(data.steps);
    const grounding = getGrounding(data.steps);
    const parsed = parseJsonObject(outputText);
    if (!parsed || !Array.isArray(parsed.values)) {
      return Response.json({
        error: "Google Search responded, but its weight result could not be read. Please try again.",
        diagnostic: { responseStatus: data.status || "unknown", hasModelText: Boolean(outputText), citationCount: grounding.sources.length }
      }, { status: 502 });
    }

    const allowed = new Map(grounding.sources.map(source => [normaliseUrl(source.url), source]));
    const uniqueValues = new Map();
    for (const item of parsed.values) {
      const sourceUrl = String(item?.sourceUrl || "").trim();
      const source = allowed.get(normaliseUrl(sourceUrl));
      const weightLb = toLb(item?.value, item?.unit);
      const matchType = item?.matchType === "similar" ? "similar" : "exact";
      if (!source || !weightLb || weightLb < 0.01 || weightLb > 500) continue;
      const key = normaliseUrl(source.url) + "|" + matchType;
      if (!uniqueValues.has(key)) {
        uniqueValues.set(key, {
          weightLb,
          matchType,
          title: source.title || String(item.sourceTitle || source.url),
          url: source.url
        });
      }
    }

    const references = [...uniqueValues.values()];
    if (!references.length) {
      return Response.json({
        error: "No reliable product weight or comparable-product weight was found online. Please enter the weight manually or ask Pre Orders to confirm.",
        diagnostic: { citationCount: grounding.sources.length, searchCount: grounding.queries.length, candidateCount: parsed.values.length }
      }, { status: 404 });
    }

    const exact = references.filter(item => item.matchType === "exact");
    const comparable = references.filter(item => item.matchType === "similar");
    // Never mix comparable products into an exact-product result.
    const selected = exact.length ? exact : comparable;
    const average = selected.reduce((sum, item) => sum + item.weightLb, 0) / selected.length;
    const isEstimated = exact.length === 0;
    return Response.json({
      weightLb: Math.round(average * 100) / 100,
      originalUrl: productUrl.href,
      resolvedUrl: resolvedProductUrl,
      matches: selected.length,
      confidenceType: isEstimated ? "similar-average" : "exact",
      confidence: isEstimated ? (selected.length >= 3 ? "medium" : "low") : "high",
      sources: selected.slice(0, 8),
      searchQueries: grounding.queries.slice(0, 5),
      method: isEstimated
        ? "average of explicit, cited weights from closely comparable products; estimate only"
        : "average of explicit, cited weights for the exact product"
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({
      error: "The weight estimate could not be completed. Please try again.",
      diagnostic: { message: String(error?.message || "Unknown server error").slice(0, 250) }
    }, { status: 500 });
  }
}
