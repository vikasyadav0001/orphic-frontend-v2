import { NextResponse } from "next/server";

const FEEDBACK_TYPES = {
  bug: { label: "Bug Report", color: 15158332 },
  feature: { label: "Feature Request", color: 3447003 },
  improvement: { label: "Improvement Idea", color: 15844367 },
  other: { label: "General Feedback", color: 9807270 },
} as const;

type FeedbackType = keyof typeof FEEDBACK_TYPES;

function isFeedbackType(value: unknown): value is FeedbackType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(FEEDBACK_TYPES, value);
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

export async function POST(request: Request) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    return NextResponse.json({ error: "Feedback reporting is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  if (
    !isFeedbackType(data.feedbackType) ||
    typeof data.details !== "string" ||
    !data.details.trim() ||
    data.details.length > 2000 ||
    !isOptionalString(data.title) ||
    !isOptionalString(data.email)
  ) {
    return NextResponse.json({ error: "Invalid feedback data." }, { status: 400 });
  }

  const category = FEEDBACK_TYPES[data.feedbackType];
  const title = data.title?.trim() || "NA";
  const email = data.email?.trim() || "Not provided";

  let discordResponse: Response;
  try {
    discordResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Orphic Report Bot",
        embeds: [
          {
            title: `New ${category.label}`,
            description: data.details.trim(),
            color: category.color,
            fields: [
              { name: "Subject/Title", value: title.slice(0, 1024), inline: true },
              { name: "User Email", value: email.slice(0, 1024), inline: true },
            ],
            footer: { text: "Orphic AI • Feedback System" },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
  } catch (error) {
    console.error("Failed to deliver feedback to Discord:", error);
    return NextResponse.json({ error: "Failed to deliver feedback." }, { status: 502 });
  }

  if (!discordResponse.ok) {
    console.error(`Discord webhook returned status ${discordResponse.status}.`);
    return NextResponse.json({ error: "Failed to deliver feedback." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
