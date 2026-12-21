import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return respond(
      { error: "Method not allowed" }, 405
    );
  }

  try {
    const raw = await req.text();

    if (raw.length > 16000) {
      return respond(
        { error: "Submission too large" }, 413
      );
    }

    const body = JSON.parse(raw);

    const deviceId = body.device_public_id;
    const activityType = body.activity_type;
    const visitorName = body.visitor_name ?? "";
    const message = body.message ?? "";
    const visitorRelationship = body.visitor_relationship ?? "";

    if (
      typeof deviceId !== "string" ||
      !uuidPattern.test(deviceId)
    ) {
      return respond(
        { error: "Invalid memorial device" }, 400
      );
    }

    if (
      activityType !== "candle" &&
      activityType !== "memory"
    ) {
      return respond(
        { error: "Invalid activity type" }, 400
      );
    }

    if (
      typeof visitorName !== "string" ||
      typeof message !== "string" ||
      typeof visitorRelationship !== "string" ||
      visitorRelationship.length > 150 ||
      visitorName.length > 100 ||
      message.length > 2000
    ) {
      return respond(
        { error: "Invalid submission" }, 400
      );
    }

    if (
      activityType === "memory" &&
      (!visitorName.trim() || !message.trim())
    ) {
      return respond(
        { error: "Name and memory are required" },
        400
      );
    }

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (projectUrl !== "https://onamwjlwahkppkdjfxtt.supabase.co" || !serviceKey) {
      return respond({ error: "Staging configuration unavailable" }, 503);
    }

    const supabase = createClient(
      projectUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } = await supabase.rpc(
      "submit_memorial_visitor_activity_v2",
      {
        p_device_public_id: deviceId,
        p_activity_type: activityType,
        p_visitor_name: visitorName.trim(),
        p_visitor_relationship: activityType === "memory"
          ? visitorRelationship.trim()
          : "",
        p_message: activityType === "memory"
          ? message.trim()
          : "",
      }
    );

    if (error || data !== true) {
      if (
        error?.message === "Please try again later"
      ) {
        return respond(
          { error: "Please try again later" }, 429
        );
      }

      if (
        error?.message ===
        "This memory has already been submitted"
      ) {
        return respond(
          { error: "This memory has already been submitted" },
          409
        );
      }

      return respond(
        { error: "Submission unavailable" }, 400
      );
    }

    // Only dispatch after the database has accepted the visitor activity.
    // Delivery failure must not turn a successful submission into a failure.
    const dispatch = async () => {
      try {
        const url = Deno.env.get("SUPABASE_URL");
        const workerKey = Deno.env.get("BTD_PUSH_WORKER_KEY") || "";
        if (url !== "https://onamwjlwahkppkdjfxtt.supabase.co" || workerKey.length < 32) {
          console.error("Staging push worker unavailable");
          return;
        }
        // Worker v14 accepts the dedicated internal credential, not a service-role bearer.
        // No visitor input is forwarded, and redirects cannot forward the worker secret.
        const headers: Record<string, string> = {
          "x-btd-worker-key": workerKey,
          "Content-Type": "application/json",
        };
        const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
        if (anonKey) headers.apikey = anonKey;
        const result = await fetch(`${url}/functions/v1/staging-web-push`, {
          method: "POST",
          headers,
          body: JSON.stringify({ action: "drain" }),
          redirect: "error",
          signal: AbortSignal.timeout(25000),
        });
        if (!result.ok) console.error("Push dispatch returned status", result.status);
        await result.text();
      } catch {
        console.error("Push dispatch unavailable");
      }
    };
    const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (promise: Promise<void>) => void } }).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(dispatch());
    else await dispatch();

    return respond({
      success: true,
      message: activityType === "candle"
        ? "Your candle has been lit in loving memory."
        : "Thank you. Your memory has been submitted for family approval.",
    });

  } catch {
    return respond(
      { error: "Unable to process submission" }, 400
    );
  }
});
