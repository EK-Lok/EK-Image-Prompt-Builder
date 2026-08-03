// netlify/functions/generate-prompt.js
//
// This function runs on Netlify's servers, never in the learner's browser.
// It is the only place the OpenAI API key exists. The key is read from an
// environment variable, so it is never visible in the page source.

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Method not allowed" })
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch (err) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "Invalid request body" })
    };
  }

  // --- On / off switch -----------------------------------------------
  // Set APP_ENABLED to "false" in Netlify's Environment variables to turn
  // the AI tool off for everyone except the trainer.
  const appEnabled = (process.env.APP_ENABLED || "true").toLowerCase() === "true";

  // --- Trainer bypass -------------------------------------------------
  // Set BYPASS_CODE in Netlify's Environment variables to a private word
  // only you know. Enter the same word under "Trainer access" in the app
  // footer to keep working even while APP_ENABLED is "false".
  const trainerCode = process.env.BYPASS_CODE || "";
  const suppliedCode = (body.bypassCode || "").trim();
  const isTrainer = trainerCode && suppliedCode && suppliedCode === trainerCode;

  if (!appEnabled && !isTrainer) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        disabled: true,
        message: "This tool is currently turned off by the trainer."
      })
    };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Server is missing an OpenAI API key." })
    };
  }

  const fields = body.fields || {};

  const systemPrompt = [
    "You are an expert AI image-prompt writer.",
    "You turn structured form fields, given to you as JSON, into a single, highly detailed prompt for an AI image generator.",
    "Write in clear, professional English, in full flowing paragraphs, not bullet points.",
    "Structure your output using exactly these section headers, in this exact order, each in capitals alone on its own line, followed by one paragraph, with a blank line between sections. Do not rename, merge, split or add any headers beyond this list:",
    "MAIN SCENE AND SUBJECT (use MAIN SCENE AND ENVIRONMENT instead if noSubject is true),",
    "TIME, WEATHER AND ENVIRONMENT,",
    "CAMERA, LENS AND COMPOSITION,",
    "LIGHTING,",
    "MOOD, COLOUR AND VISUAL STORY,",
    "STYLE AND RENDERING,",
    "IMPORTANT VISUAL DETAILS (only include this section if details were supplied),",
    "ACCURACY AND CONSISTENCY,",
    "DEPTH OF FIELD, FOCUS AND IMAGE QUALITY,",
    "AVOID.",
    "For the DEPTH OF FIELD, FOCUS AND IMAGE QUALITY section specifically: begin with the exact sentence given in the depthOfField field, word for word, do not reword it, shorten it or restate its blur amounts as raw numbers or percentages. Immediately after that sentence, add the image quality field, then a sentence about clean edges, fine but controlled detail, realistic depth, accurate textures and professional finishing, then state the final aspect ratio from the ratio field and note the image should be composed specifically for that frame shape with all essential subjects kept safely inside the image boundaries.",
    "Output only the finished prompt, with no introduction, explanation or commentary before or after it."
  ].join(" ");

  const userPrompt = "Build the prompt from these fields:\n" + JSON.stringify(fields, null, 2);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + apiKey
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.55,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        statusCode: 502,
        body: JSON.stringify({ error: "OpenAI request failed", details: errText })
      };
    }

    const data = await response.json();
    const promptText =
      data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;

    if (!promptText) {
      return {
        statusCode: 502,
        body: JSON.stringify({ error: "No content returned from OpenAI." })
      };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: promptText.trim() })
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Unexpected server error", details: String(err) })
    };
  }
};
