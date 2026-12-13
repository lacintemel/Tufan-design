export async function POST(request: Request) {
  const isHtmlForm = request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const body = isHtmlForm
    ? await request.formData().then(data => Object.fromEntries(data)).catch(() => null)
    : await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid form" }, { status: 400 });
  }
  const lines: string[] = [];
  for (const field of ["name", "email", "phone", "projectType", "budget", "message"]) {
    const value = body[field] ?? "";
    const required = ["name", "email", "projectType", "message"].includes(field);
    if (typeof value !== "string" || (required && !value.trim()) ||
        value.length > (field === "message" ? 5000 : 254) ||
        (field !== "message" && /[\r\n]/.test(value))) {
      return Response.json({ error: "Invalid field", field }, { status: 422 });
    }
    if (value.trim()) lines.push(field + ": " + value.trim());
  }
  const email = body.email.trim();
  if (!/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email)) {
    return Response.json({ error: "Invalid email" }, { status: 422 });
  }
  const { RESEND_API_KEY, CONTACT_FROM, CONTACT_TO } = process.env;
  if (!RESEND_API_KEY || !CONTACT_FROM || !CONTACT_TO) {
    return Response.json({ error: "Mail unavailable" }, { status: 503 });
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: CONTACT_FROM, to: [CONTACT_TO], reply_to: email,
        subject: "By Tufan Design project inquiry", text: lines.join("\n"),
      }),
      signal: AbortSignal.timeout(10000),
    });
    const receipt = response.ok ? await response.json() : null;
    if (typeof receipt?.id === "string" && receipt.id.trim()) {
      return Response.json({ accepted: true }, { status: 202 });
    }
  } catch {
    // An unconfirmed provider response must leave the inquiry in the form.
  }
  return Response.json({ error: "Delivery unconfirmed" }, { status: 502 });
}
