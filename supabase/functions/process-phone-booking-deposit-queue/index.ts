import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { PermanentError, UncertainSendError, processQueue } from "./processQueue.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const MESSAGING_SERVICE_SID = "MG3c95c22cb05574f545cc1b32d9db4600";
const ORIGIN = "https://fluffandscruff.co.uk";

async function sendSms(phone: string, body: string) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!sid || !token) throw new Error("Twilio credentials missing");
  const params = new URLSearchParams();
  params.append("To", phone);
  params.append("MessagingServiceSid", MESSAGING_SERVICE_SID);
  params.append("Body", body);
  let res: Response;
  try {
    res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
        },
        body: params.toString(),
      },
    );
  } catch (e: any) {
    throw new UncertainSendError(`No answer from Twilio: ${e?.message || e}`);
  }
  if (res.ok) return;
  const reason = `Twilio: ${await res.text().catch(() => res.status)}`;
  // 503 means the request was turned away; other server errors may follow a real send.
  if (res.status >= 500 && res.status !== 503) throw new UncertainSendError(reason);
  throw new Error(reason);
}

async function buildSms(row: any, booking: any): Promise<string> {
  const total = Number(booking.total_price || 0);
  const depositAmount = Math.round(total * 0.6 * 100);
  if (depositAmount < 30) throw new PermanentError("Deposit below Stripe minimum");

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) throw new Error("STRIPE_SECRET_KEY missing");
  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

  const serviceName = booking.services?.name || "Dog Grooming";
  const dogName = booking.dog_name || "your pup";

  const session = await stripe.checkout.sessions.create({
    customer_email: booking.customer_email || undefined,
    line_items: [{
      price_data: {
        currency: "gbp",
        product_data: {
          name: `Deposit — ${serviceName}`,
          description: `60% deposit for ${dogName}'s appointment`,
        },
        unit_amount: depositAmount,
      },
      quantity: 1,
    }],
    mode: "payment",
    success_url: `${ORIGIN}/booking-success?booking_id=${booking.id}&payment_type=deposit`,
    cancel_url: `${ORIGIN}/?deposit_cancelled=true&booking_id=${booking.id}`,
    metadata: {
      booking_id: booking.id,
      customer_name: booking.customer_name || "",
      dog_name: dogName,
      total_price: String(total),
      payment_type: "deposit",
      payment_amount: String(depositAmount / 100),
      source: "phone_ai",
    },
  });

  const first =
    (row.customer_name || booking.customer_name || "there")
      .split(" ")[0];
  return (
    `Hi ${first}, to confirm ${dogName}'s grooming appointment at ` +
    `Fluff & Scruff Studio please pay your 60% deposit of £${(depositAmount / 100).toFixed(2)} ` +
    `here: ${session.url} — questions? Call 01708 606655.`
  );
}

async function sendAlert(bookingId: string, subject: string, html: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) throw new Error("RESEND_API_KEY missing");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `deposit-text-alert-${bookingId}`,
    },
    body: JSON.stringify({
      from: "Fluff & Scruff Studio <bookings@fluffandscruff.co.uk>",
      to: ["info@fluffandscruff.co.uk"],
      subject,
      html,
    }),
  });
  // 409: this booking's alert was already accepted on an earlier try.
  if (!res.ok && res.status !== 409) throw new Error(`Resend: ${await res.text()}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    return json(await processQueue(supabase, { now: Date.now, buildSms, sendSms, sendAlert }));
  } catch (e: any) {
    console.error("[deposit-queue] run failed", e);
    return json({ error: "Could not process the queue" }, 500);
  }
});
