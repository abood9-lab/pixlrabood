import { Router, type IRouter } from "express";
import { requireAuth, type AuthRequest } from "../lib/auth";

const router: IRouter = Router();

router.post("/ai/caption", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const { prompt } = req.body as { prompt?: string };
  if (!prompt?.trim()) {
    res.status(400).json({ error: "prompt is required" });
    return;
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "AI service not configured" });
    return;
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        messages: [
          {
            role: "system",
            content:
              "You are a creative Instagram caption writer. Write engaging, natural, on-trend captions. Keep them concise (1-3 sentences max). Include 3-5 relevant hashtags at the end. Do NOT use asterisks or markdown. Respond with only the caption.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 200,
        temperature: 0.85,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      req.log.error({ status: response.status, err }, "GROQ API error");
      res.status(502).json({ error: "AI service error" });
      return;
    }

    const data = (await response.json()) as {
      choices: { message: { content: string } }[];
    };
    const caption = data.choices[0]?.message?.content?.trim() ?? "";
    res.json({ caption });
  } catch (e) {
    req.log.error({ err: e }, "AI caption generation failed");
    res.status(500).json({ error: "Failed to generate caption" });
  }
});

export default router;
