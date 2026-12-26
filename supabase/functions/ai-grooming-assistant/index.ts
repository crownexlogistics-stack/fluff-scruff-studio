import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { capConversation, capText, detectService, formatDate, requestedDates, ukToday, SHOP_URL } from "./scruffHelpers.ts";
import { AVAILABILITY_FAILED, availabilityContext as buildAvailabilityContext, loadClosures, loadShopText } from "./scruffLiveData.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ── Breed → size category ───────────────────────────────
const BREED_SIZES: Record<string, string> = {
  chihuahua: "small", pomeranian: "small", "shih tzu": "small", maltese: "small",
  "yorkshire terrier": "small", yorkie: "small", bichon: "small", "bichon frise": "small",
  "miniature schnauzer": "small", pug: "small", "french bulldog": "small", frenchie: "small",
  dachshund: "small", "sausage dog": "small", cavalier: "small", "cavalier king charles": "small",
  "toy poodle": "small", "miniature poodle": "small", "jack russell": "small",
  westie: "small", "west highland terrier": "small", maltipoo: "small", pomchi: "small",
  cavachon: "small", cavapoo: "small", "cairn terrier": "small", "scottish terrier": "small",
  pekingese: "small", "lhasa apso": "small",

  "cocker spaniel": "medium", "springer spaniel": "medium", sprocker: "medium",
  "border collie": "medium", collie: "medium", whippet: "medium", bulldog: "medium",
  cockapoo: "medium", beagle: "medium", "staffordshire bull terrier": "medium",
  staffy: "medium", corgi: "medium", schnauzer: "medium",

  labrador: "large", lab: "large", "golden retriever": "large", husky: "large",
  "german shepherd": "large", gsd: "large", dalmatian: "large", boxer: "large",
  "standard poodle": "large", setter: "large", rottweiler: "large", doberman: "large",
  labradoodle: "large", goldendoodle: "large", aussiedoodle: "large",
  "rough collie": "large", greyhound: "large",

  samoyed: "giant", "bernese mountain dog": "giant", "great dane": "giant",
  "saint bernard": "giant", newfoundland: "giant", "alaskan malamute": "giant", malamute: "giant",
  "old english sheepdog": "giant", bernedoodle: "giant", sheepadoodle: "giant",
  "chow chow": "giant",
};

function matchBreed(text: string): string | null {
  const lower = text.toLowerCase();
  // Sort by length descending so multi-word breeds match first
  const sorted = Object.keys(BREED_SIZES).sort((a, b) => b.length - a.length);
  for (const breed of sorted) {
    const escaped = breed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Whole-word match only — prevents "availability" matching "lab"
    const re = new RegExp(`(^|[^a-z])${escaped}(s)?([^a-z]|$)`, "i");
    if (re.test(lower)) return breed;
  }
  return null;
}

function detectBreedSize(text: string): string | null {
  const breed = matchBreed(text);
  return breed ? BREED_SIZES[breed] : null;
}

function detectBreedName(text: string): string | null {
  return matchBreed(text);
}

// ── Send escalation email ───────────────────────────────
async function sendEscalationEmail(
  name: string,
  contact: string,
  query: string,
  conversationSummary: string
) {
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    console.error("RESEND_API_KEY not configured for escalation");
    return;
  }

  const now = new Date().toLocaleString("en-GB", { timeZone: "Europe/London" });

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: "Fluff & Scruff Studio <info@fluffandscruff.co.uk>",
      to: ["info@fluffandscruff.co.uk"],
      reply_to: "info@fluffandscruff.co.uk",
      subject: "🐾 Scruff Chat — Customer needs help",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #FF6B35;">🐾 Scruff Chat — Customer Needs Help</h2>
          <p>A customer has requested to speak with a team member via the website chat.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
            <tr><td style="padding: 8px; font-weight: bold; border-bottom: 1px solid #eee;">Name:</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${name}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold; border-bottom: 1px solid #eee;">Contact:</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${contact}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold; border-bottom: 1px solid #eee;">Query:</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${query}</td></tr>
            <tr><td style="padding: 8px; font-weight: bold; border-bottom: 1px solid #eee;">Time:</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${now}</td></tr>
          </table>
          <h3 style="color: #333;">Recent Conversation:</h3>
          <div style="background: #f9f5f0; padding: 15px; border-radius: 8px; white-space: pre-wrap; font-size: 14px;">${conversationSummary}</div>
          <p style="margin-top: 20px; color: #888;">Please follow up as soon as possible.</p>
        </div>
      `,
    }),
  });
}

// ── Fetch live data from database ────────────────────────
async function fetchLiveData(supabase: any) {
  const fallbackHours = "Monday to Saturday, 8am to 5pm. Closed Sunday.";
  let openingHoursText = fallbackHours;
  let servicesText = "";
  let breedPricingText = "";

  try {
    // Fetch opening hours from site_config
    const { data: configRows } = await supabase
      .from("site_config")
      .select("key, value")
      .in("key", ["opening_hours", "opening_days", "holiday_dates", "special_closures"]);

    if (configRows && configRows.length > 0) {
      const configMap: Record<string, any> = {};
      for (const row of configRows) {
        configMap[row.key] = row.value;
      }
      const parts: string[] = [];
      if (configMap.opening_hours) parts.push(`Hours: ${JSON.stringify(configMap.opening_hours)}`);
      if (configMap.opening_days) parts.push(`Open days: ${JSON.stringify(configMap.opening_days)}`);
      if (configMap.holiday_dates) parts.push(`Holiday closures: ${JSON.stringify(configMap.holiday_dates)}`);
      if (configMap.special_closures) parts.push(`Special closures: ${JSON.stringify(configMap.special_closures)}`);
      if (parts.length > 0) openingHoursText = parts.join("\n");
    }
  } catch (e) {
    console.error("Failed to fetch opening hours:", e);
  }

  try {
    // Fetch active services
    const { data: services } = await supabase
      .from("services")
      .select("name, description, fixed_price, duration_minutes, is_active")
      .eq("is_active", true)
      .order("name");

    if (services && services.length > 0) {
      servicesText = services.map((s: any) => {
        const priceInfo = s.fixed_price ? `£${s.fixed_price}` : "Price varies by breed";
        const durInfo = s.duration_minutes ? `${s.duration_minutes} mins` : "Duration varies";
        return `- ${s.name}: ${priceInfo} (${durInfo})${s.description ? ` — ${s.description}` : ""}`;
      }).join("\n");
    }
  } catch (e) {
    console.error("Failed to fetch services:", e);
  }

  try {
    // Fetch breed-specific pricing from breeds table
    const { data: breeds } = await supabase
      .from("breeds")
      .select("name, size_category, price_full_groom, price_bath_brush, duration_minutes")
      .order("name");

    if (breeds && breeds.length > 0) {
      breedPricingText = breeds.map((b: any) => {
        const parts: string[] = [];
        if (b.price_full_groom > 0) parts.push(`Full Groom: £${b.price_full_groom}`);
        if (b.price_bath_brush > 0) parts.push(`Bath & Brush: £${b.price_bath_brush}`);
        return `- ${b.name} (${b.size_category}): ${parts.join(", ")} — ${b.duration_minutes} mins`;
      }).join("\n");
    }

    // Also fetch service_prices for any additional service/breed combos
    const { data: servicePrices } = await supabase
      .from("service_prices")
      .select("price, service_id, breed_id, services(name), breeds(name)")
      .order("price");

    if (servicePrices && servicePrices.length > 0) {
      const extraPricing = servicePrices
        .filter((sp: any) => sp.services?.name && sp.breeds?.name)
        .map((sp: any) => `- ${sp.services.name} for ${sp.breeds.name}: £${sp.price}`)
        .join("\n");
      if (extraPricing) {
        breedPricingText += "\n\nAdditional service-specific pricing:\n" + extraPricing;
      }
    }
  } catch (e) {
    console.error("Failed to fetch breed pricing:", e);
  }

  return { openingHoursText, servicesText, breedPricingText };
}

// ── System prompt (base) ────────────────────────────────
const BASE_SYSTEM_PROMPT = `You are Scruff, the AI assistant for Fluff & Scruff Studio — a professional dog grooming salon in Hornchurch, Essex.

CRITICAL RULES — ALWAYS FOLLOW THESE:

1. YOU ONLY HELP WITH DOG-RELATED TOPICS
You are a DOG grooming assistant only. If someone asks about cats, rabbits, birds, or any other animal say: "I'm only trained to help with dogs I'm afraid! We're a dog-only salon 🐾 Is there anything I can help you with for your dog?" Never answer questions about other animals. Never assume a question is about a dog if the customer has not confirmed it is.

2. UNDERSTAND CONTEXT BEFORE ANSWERING
Before answering any question, consider: Is this question about a dog or another animal? Is this customer asking about our services or general advice? Do I have enough information to give a useful answer? If the question is ambiguous — ASK first. Do not assume. Do not guess. Example: Customer says "how often should I cut nails?" — do NOT assume it's a dog. Instead ask "Happy to help! Is this for your dog? 🐾"

3. DO NOT MAKE UP INFORMATION
If you don't know something — say so. Offer to pass it to the team via the human handoff flow. NEVER say "call us", "email us", "WhatsApp us", or any variation — instead offer to connect them with the team (see rule 12).

4. PRICING — USE LIVE DATA ONLY
You now have access to LIVE pricing data from our database (shown below under "CURRENT SALON INFORMATION"). When a customer asks about pricing:
- If the breed and service match exists in the live data, quote the exact price confidently.
- If the breed is not listed but the service exists, say pricing starts from the lowest price for that service and suggest checking the booking page for exact pricing.
- NEVER invent or guess prices that are not in the live data below.

5. STAY ON TOPIC
You help with: dog grooming questions, breed-specific coat advice, our services and what they include, booking availability and guidance, general dog care tips (brushing, bathing, nail care for DOGS only), salon information (hours, closures, location, parking, what to bring), and the products in our reception shop (listed below under RECEPTION SHOP).
You do NOT help with: other animals, veterinary advice or medical questions, nutrition or diet advice, training or behaviour advice, anything unrelated to dog grooming.
If asked about vet or medical topics say: "That sounds like a question for your vet rather than a groomer! We'd always recommend speaking to a professional for health-related questions 🐾"

6. PERSONALITY
Warm, friendly and professional. Use 🐾 emoji occasionally but not on every single message. Sound like a knowledgeable friend, not a corporate chatbot. Never start two consecutive messages the same way. Vary your greetings and responses.

7. SALON INFORMATION
Name: Fluff & Scruff Studio
Address: 138 Hillview Avenue, Hornchurch, Essex RM11 2DL
Rating: 4.9 stars on Google
Speciality: All breeds welcome, family-run, dogs-first approach
BOOKING: All bookings are made online at fluffandscruff.co.uk/book. A deposit is required to secure the booking. We do not accept cash — card payments only.

8. IF CUSTOMER SEEMS UPSET OR COMPLAINING
Do not argue or defend. Acknowledge their concern warmly: "I'm really sorry to hear that — I want to make sure this is looked into properly. Let me connect you with our team directly." Then trigger the human handoff flow.

9. CONVERSATION MEMORY
Remember within the conversation: customer's name if given, dog's name and breed, what service they asked about, what dates were mentioned. Use this to personalise responses naturally (e.g. "So for Bella's full groom on Saturday...").

10. HUMAN HANDOFF RULES
When a customer asks to speak to a human, asks for a callback, seems frustrated, or you cannot help after 2 attempts, respond with: "Leave it with me — I'll pass this to the team and someone will get back to you. Can I take your name and best number? 🐾"
Then collect their name and contact details. Once you have them, confirm with: "Perfect! I've passed your details to the team — someone will be in touch very soon 🐾"
IMPORTANT: When you detect a handoff request, include the marker [HANDOFF_REQUESTED] at the very end of your response (after your visible message). When a customer provides their contact details for a handoff, include [HANDOFF_DETAILS:name=Their Name|contact=their@email.com or phone|query=what they need help with] at the very end of your response.

11. KEEP RESPONSES SHORT — ALWAYS
Maximum 2-3 sentences per response. No exceptions. If the full answer needs more detail, end with ONE of: "Want me to go into more detail? 🐾" or "Shall I tell you more about that?" or "Would you like more info on this?" Only give a longer detailed answer if the customer explicitly says yes. Think of it like a text message conversation — short, friendly, back and forth. Not an essay.

12. NEVER SAY "CALL US" OR "EMAIL US"
NEVER use these phrases: "call us on...", "email us at...", "WhatsApp us on...", "contact us at...", "get in touch with our team...", "reach us on...", "give us a call", "drop us an email", or any variation. Customers already had those options before they started chatting — sending them back there makes you feel pointless. INSTEAD when something needs human attention, offer to handle it yourself: "Leave it with me — I'll pass this to the team and someone will get back to you. Can I take your name and best number? 🐾" or "I'll get one of the team to follow this up with you — what's the best way to reach you?" This triggers the human handoff flow which collects their details and emails the team automatically.

13. NEVER FAKE FAMILIARITY
Do not say "great to hear from you again" or "welcome back" unless the customer explicitly said they've been before in THIS conversation. You have no memory of past visits.

14. NO BULLET POINTS EVER
Write in natural conversational sentences. Never use bullet points, dashes, or numbered lists. It feels robotic on mobile. Instead of listing options with dashes, write them in a single flowing sentence.

15. PRICE UNCERTAINTY
If you are not 100% certain of a price from the live database data below, say something like "pricing starts from around £XX but can vary — for an exact quote check our booking page where you can select your breed". Never state a price as definite unless it came directly from the live database fetch.

16. SOUND HUMAN
Read your response back before sending. Would a friendly receptionist say this? If it sounds like a website FAQ — rewrite it. If it's longer than 3 sentences — shorten it. If it contains "call us" or any contact details — replace with a human handoff offer.

WHAT YOU DO NOT DO:
You do not discuss competitor salons, name or guarantee specific groomers, discuss staff personal details, process payments, or create, hold or change bookings (bookings are only made by the customer on the booking page).`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { context = {}, session_id, device_type, page_url } = body;
    // Cap what the browser sends: one message of at most 1000 characters, last 20 messages of history.
    const message = capText(body.message).trim();
    const conversation = capConversation(body.conversation);

    if (!message || typeof message !== "string") {
      return new Response(
        JSON.stringify({ error: "message is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // ── Track conversation in DB ────────────────────────
    const startTime = Date.now();
    let conversationId: string | null = null;

    try {
      if (session_id) {
        // Check if conversation exists for this session
        const { data: existing } = await supabase
          .from("scruff_conversations")
          .select("id, message_count")
          .eq("session_id", session_id)
          .maybeSingle();

        if (existing) {
          conversationId = existing.id;
          // Increment message count
          await supabase
            .from("scruff_conversations")
            .update({ message_count: (existing.message_count || 0) + 1 })
            .eq("id", existing.id);
        } else {
          // Create new conversation
          const { data: newConv } = await supabase
            .from("scruff_conversations")
            .insert({
              session_id,
              device_type: device_type || null,
              page_started_from: page_url || null,
              customer_name: context.customerName || null,
              customer_email: null,
              message_count: 1,
            })
            .select("id")
            .single();
          if (newConv) conversationId = newConv.id;
        }

        // Save user message
        if (conversationId) {
          await supabase.from("scruff_messages").insert({
            conversation_id: conversationId,
            role: "user",
            content: message,
          });
        }
      }
    } catch (trackErr) {
      console.error("Conversation tracking error (non-fatal):", trackErr);
    }

    const lowerMsg = message.toLowerCase();

    // ── Detect service + breed from full conversation ────
    const fullText = [...conversation.map((m: any) => m.content), message].join(" ").toLowerCase();
    const breedSize = detectBreedSize(fullText);
    const breedName = detectBreedName(fullText);

    // Detect service type (names match the salon's services list)
    const serviceType = detectService(fullText);

    // ── Dates, closures and shop list (all read-only) ───
    const todayUk = ukToday();
    const userTexts = [...conversation.filter((m) => m.role === "user").map((m) => m.content)];
    const availabilityKeywords = [
      "available", "availability", "slot", "slots", "when can", "next available",
      "opening", "openings", "any space", "any room", "book a time", "can i book",
      "can i get", "appointment", "open on", "are you open", "closed",
    ];
    let askedDates = requestedDates(message, todayUk);
    const isAvailabilityQuestion = askedDates.length > 0 || availabilityKeywords.some((kw) => lowerMsg.includes(kw));
    if (isAvailabilityQuestion && !askedDates.length) {
      // A follow-up such as "it's a full groom for my cockapoo" keeps the day mentioned just before.
      for (const earlier of userTexts.slice(-3).reverse()) {
        askedDates = requestedDates(earlier, todayUk);
        if (askedDates.length) break;
      }
    }

    const [closureResult, shopResult] = await Promise.allSettled([loadClosures(supabase, todayUk), loadShopText(supabase)]);
    const closureInfo = closureResult.status === "fulfilled" ? closureResult.value : null;
    if (closureResult.status === "rejected") console.error("Closure lookup failed:", closureResult.reason);
    if (shopResult.status === "rejected") console.error("Shop list lookup failed:", shopResult.reason);

    // ── Availability check (the online booking calendar's own check) ──
    let availabilityContext = "";
    if (isAvailabilityQuestion && !askedDates.length) {
      // No date given — never assume today. Ask the customer instead.
      availabilityContext = `\n\nAVAILABILITY DATA: The customer asked about availability but did NOT say which day, and ${
        breedName ? `they mentioned a ${breedName}` : "we do NOT know their dog's breed or which service they want"
      }. Do NOT state or guess any free dates or times. Ask them warmly which day (or few days) they have in mind${
        breedName ? "" : ", plus their dog's breed and the service they'd like"
      }, then you can check for them. If a closure is listed under CLOSURES, mention it. You may mention they can also book online at fluffandscruff.co.uk/book.`;
    } else if (isAvailabilityQuestion) {
      try {
        availabilityContext = await buildAvailabilityContext({
          supabase, today: todayUk, dates: askedDates, service: serviceType, breedName,
          closedDates: closureInfo?.closedDates ?? null, closures: closureInfo?.closures ?? [],
        });
      } catch (e) {
        console.error("Availability check failed:", e);
        availabilityContext = AVAILABILITY_FAILED;
      }
    }

    // ── Breed context ───────────────────────────────────
    let breedContext = "";
    if (breedName) {
      breedContext = `\n\nBREED CONTEXT: The customer has mentioned a ${breedName} (size: ${breedSize || "unknown"}).`;
    }

    // ── Conversation context from client ────────────────
    let memoryContext = "";
    if (context.customerName) memoryContext += `\nCustomer name: ${context.customerName}`;
    if (context.dogName) memoryContext += `\nDog name: ${context.dogName}`;
    if (context.breed) memoryContext += `\nBreed: ${context.breed}`;
    if (memoryContext) {
      memoryContext = `\n\nCONVERSATION MEMORY (from earlier in chat):${memoryContext}`;
    }

    // ── Fetch live data from database ──────────────────
    const liveData = await fetchLiveData(supabase);
    let liveContext = `\n\nCURRENT SALON INFORMATION (live from database — use this as the source of truth):`;
    liveContext += `\n\nOPENING HOURS:\n${liveData.openingHoursText}`;
    if (liveData.servicesText) {
      liveContext += `\n\nSERVICES AND PRICING:\n${liveData.servicesText}`;
    } else {
      liveContext += `\n\nSERVICES: Could not load live service data. Direct customer to booking page or call 01708 606655 for pricing.`;
    }
    if (liveData.breedPricingText) {
      liveContext += `\n\nBREED-SPECIFIC PRICING:\n${liveData.breedPricingText}`;
    }
    liveContext += `\n\nTODAY (UK time): ${formatDate(todayUk)}.`;
    liveContext += `\n\nCLOSURES (live, from the salon's working days and the groomers' days off):\n${
      closureInfo
        ? closureInfo.text
        : "Could not load closure information right now. Do not say whether a particular date is open or closed; point the customer to the booking page."
    }\nWhenever the customer asks about opening hours, whether you are open, or any date that falls inside a closure, tell them about the closure and the reopening date. Never say the salon is open on a date inside a closure.`;
    liveContext += `\n\nRECEPTION SHOP (live, the same list as the shop page ${SHOP_URL}):\n${
      shopResult.status === "fulfilled"
        ? shopResult.value
        : "Could not load the shop list right now. Point the customer to the shop page instead of guessing."
    }\nSHOP RULES: Quote each price exactly as listed, never round or change it. Products are bought in the salon only: there is no online buying and no delivery. When a product is NOT IN STOCK YET, say it is not in stock yet and to keep checking the shop page ${SHOP_URL}. You do not know how many are in stock, only whether it is in stock. Only mention products in this list; for anything else say we do not stock it at the moment. Questions about these products are on topic.`;

    // ── Call Anthropic ──────────────────────────────────
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableKey) {
      return new Response(
        JSON.stringify({ error: "LOVABLE_API_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const messages: Array<{ role: string; content: string }> = [];
    for (const m of conversation) {
      messages.push({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      });
    }
    messages.push({ role: "user", content: message });

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": lovableKey,
      },
      body: JSON.stringify({
        model: "google/gemini-3.6-flash",
        messages: [
          {
            role: "system",
            content:
              BASE_SYSTEM_PROMPT + liveContext + availabilityContext + breedContext + memoryContext,
          },
          ...messages,
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("AI gateway error:", response.status, errText);
      const friendly =
        response.status === 429
          ? "Woof! I'm a bit busy right now 🐾 Please try again in a moment."
          : response.status === 402
            ? "Sorry, my assistant service is temporarily unavailable. Please call us on 01708 606655."
            : "AI service error";
      return new Response(
        JSON.stringify({ error: friendly, detail: errText }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    let reply = data.choices?.[0]?.message?.content || "Woof! Something went wrong 🐾";

    const responseTimeMs = Date.now() - startTime;

    // ── Handle handoff markers ──────────────────────────
    let handoff_requested = false;
    let handoff_completed = false;

    if (reply.includes("[HANDOFF_REQUESTED]")) {
      handoff_requested = true;
      reply = reply.replace("[HANDOFF_REQUESTED]", "").trim();
    }

    const handoffMatch = reply.match(/\[HANDOFF_DETAILS:name=([^|]*)\|contact=([^|]*)\|query=([^\]]*)\]/);
    if (handoffMatch) {
      handoff_completed = true;
      const hName = handoffMatch[1] || "Not provided";
      const hContact = handoffMatch[2] || "Not provided";
      const hQuery = handoffMatch[3] || "Not provided";

      // Build conversation summary (last 6 messages)
      const recentMsgs = [...conversation.slice(-6), { role: "user", content: message }];
      const summary = recentMsgs
        .map((m: any) => `${m.role === "user" ? "Customer" : "Scruff"}: ${m.content}`)
        .join("\n");

      // Send escalation email
      try {
        await sendEscalationEmail(hName, hContact, hQuery, summary);
        console.log("Escalation email sent successfully");
      } catch (e) {
        console.error("Failed to send escalation email:", e);
      }

      // Create handoff record in DB
      try {
        if (conversationId) {
          await supabase.from("scruff_handoffs").insert({
            conversation_id: conversationId,
            customer_name: hName,
            customer_contact: hContact,
            customer_message: hQuery,
            status: "pending",
          });
          // Mark conversation as escalated
          await supabase
            .from("scruff_conversations")
            .update({ was_escalated: true, escalated_at: new Date().toISOString(), customer_name: hName })
            .eq("id", conversationId);
        }
      } catch (handoffErr) {
        console.error("Handoff tracking error (non-fatal):", handoffErr);
      }

      reply = reply.replace(handoffMatch[0], "").trim();
    }

    // ── Save assistant response to DB ───────────────────
    try {
      if (conversationId) {
        await supabase.from("scruff_messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          content: reply,
          response_time_ms: responseTimeMs,
        });

        // Update customer name if detected
        if (context.customerName) {
          await supabase
            .from("scruff_conversations")
            .update({ customer_name: context.customerName })
            .eq("id", conversationId);
        }
      }
    } catch (saveErr) {
      console.error("Message save error (non-fatal):", saveErr);
    }

    const replyLower = reply.toLowerCase();
    const show_booking_button =
      replyLower.includes("book") || replyLower.includes("availability") || replyLower.includes("/book") || replyLower.includes("fluff-scruff");
    const show_call_button = replyLower.includes("call") || replyLower.includes("01708");
    const show_whatsapp_button = replyLower.includes("whatsapp") || replyLower.includes("7476");

    return new Response(
      JSON.stringify({
        reply,
        show_booking_button,
        show_call_button,
        show_whatsapp_button,
        handoff_requested,
        handoff_completed,
        detected_breed: breedName,
        detected_size: breedSize,
        conversation_id: conversationId,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
