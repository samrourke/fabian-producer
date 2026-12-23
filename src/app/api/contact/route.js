import { Resend } from "resend";

const clean = (value) => (typeof value === "string" ? value.trim() : "");

async function passedTurnstile(token) {
  if (!token) return false;

  const res = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.TURNSTILE_SECRET_KEY,
        response: token,
      }),
    },
  );
  const result = await res.json();
  if (!result.success) console.warn("Turnstile failed:", result["error-codes"]);
  return result.success === true;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const name = clean(body.name);
    const email = clean(body.email);
    const message = clean(body.message);

    // Honeypot
    if (clean(body.company)) {
      console.warn("Honeypot triggered");
      return Response.json({ success: true });
    }

    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!name || !validEmail || !message) {
      return Response.json(
        { error: "Please complete all fields." },
        { status: 400 },
      );
    }

    if (!(await passedTurnstile(clean(body.turnstileToken)))) {
      return Response.json(
        { error: "Verification failed. Please try again." },
        { status: 403 },
      );
    }

    // Label likely sales pitches, but still deliver them
    const looksLikeSpam =
      /https?:\/\/|www\./i.test(message) &&
      /special offer|no credit card|AI-powered|grow your business|SEO|backlinks/i.test(
        message,
      );

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: "Fabian Prynn Website <website@fabianprynn.com>",
      to: [process.env.CONTACT_EMAIL],
      replyTo: email,
      subject: `${looksLikeSpam ? "[Possible spam] " : ""}New website enquiry from ${name.replace(/\s+/g, " ")}`,
      text: `NEW WEBSITE ENQUIRY\n\nName:\n${name}\n\nEmail:\n${email}\n\nMessage:\n${message}`,
    });

    if (error) {
      console.error("Resend error:", error);
      return Response.json(
        { error: "Unable to send enquiry." },
        { status: 500 },
      );
    }

    return Response.json({ success: true, id: data?.id });
  } catch (error) {
    console.error("Contact form error:", error);
    return Response.json({ error: "Unable to send enquiry." }, { status: 500 });
  }
}
