/**
 * Cloudflare Pages Function: POST /api/estimate-weight-photo
 * Required Cloudflare Pages secret: GEMINI_API_KEY
 * Produces a cautious visual estimate only; photos cannot reveal true weight.
 */
export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) return Response.json({error:"Photo weight estimation is not configured. Check the GEMINI_API_KEY production secret."},{status:503});
    let body;
    try { body = await request.json(); } catch { return Response.json({error:"Invalid photo request."},{status:400}); }
    const image = String(body?.image || "");
    const mimeType = String(body?.mimeType || "");
    if (!["image/jpeg","image/png","image/webp"].includes(mimeType) || !image || image.length > 7_000_000)
      return Response.json({error:"Upload a JPG, PNG or WebP photo no larger than 5 MB."},{status:400});
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return Response.json({error:"The uploaded image could not be read."},{status:400});

    const prompt = `Look at this product photo and estimate the likely weight of ONE item, in pounds (lb).
Identify what the item appears to be, its apparent size/material/construction, and estimate a plausible typical item weight.
Do not claim to know the exact weight. A photo has no reliable scale and may not show hidden contents or packaging.
Use a conservative typical retail-item estimate. If the item is too unclear or has no meaningful visual size reference, return null weight.
Return ONLY JSON: {"item":"short item description","weightLb":0.75,"confidence":"low"}
Confidence must be low, medium, or high. Keep confidence low unless the item and approximate size are clearly identifiable.`;
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent", {
      method:"POST",
      headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{parts:[{text:prompt},{inline_data:{mime_type:mimeType,data:image}}]}],generationConfig:{responseMimeType:"application/json",temperature:0.2}})
    });
    const raw = await response.text();
    let data={}; try { data=JSON.parse(raw); } catch {}
    if (!response.ok) {
      const apiMessage = data?.error?.message || raw || "No error details returned by Google.";
      return Response.json({
        error: "Google photo analysis failed (HTTP " + response.status + "): " + String(apiMessage).slice(0, 500),
        upstreamStatus: response.status,
        model: "gemini-3.8-flash"
      }, {status:502});
    }
    const text = data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("") || "";
    let result; try { result=JSON.parse(text); } catch {}
    const weight=Number(result?.weightLb);
    if (!result || !Number.isFinite(weight) || weight<=0 || weight>100)
      return Response.json({error:"The photo did not provide enough information for a useful weight estimate. Try a clearer photo or enter the weight manually."},{status:422});
    return Response.json({item:String(result.item||"Item").slice(0,100),weightLb:Math.round(weight*100)/100,confidence:["low","medium","high"].includes(result.confidence)?result.confidence:"low",method:"AI visual estimate; not measured"});
  } catch (error) {
    return Response.json({error:"The photo weight estimate could not be completed. Please try again."},{status:500});
  }
}
