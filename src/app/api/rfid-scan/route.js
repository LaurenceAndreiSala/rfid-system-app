// ✅ FILE: src/app/api/rfid-scan/route.js
// ✅ PURPOSE: Handles RFID scans for time-in/out events with purpose selection for instructors

import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

export async function POST(req) {
  const startTime = Date.now();

  try {
    const requestBody = await req.json();
    console.log("🔹 Received request body:", JSON.stringify(requestBody));

    const { card_number, purpose, isPurposeScan = false } = requestBody;
    const cleanCard = String(card_number || "").trim();

    if (!cleanCard) {
      console.error("❌ No card number provided");
      return new Response(
        JSON.stringify({ success: false, error: "card_number required" }),
        { status: 400 }
      );
    }

    console.log(`🔹 Processing scan for card: ${cleanCard}`);
    console.log(`⏱️ Request started at: ${new Date(startTime).toISOString()}`);

    // ✅ Find RFID card
    const { data: cardData, error: cardError } = await supabase
      .from("rfid_card")
      .select("id, users_id, card_number")
      .eq("card_number", cleanCard)
      .single();

    if (cardError && cardError.code !== "PGRST116") throw cardError;

    if (!cardData) {
      return new Response(
        JSON.stringify({ success: false, error: "RFID not found" }),
        { status: 404 }
      );
    }

    if (!cardData.users_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Card not linked to any user",
        }),
        { status: 404 }
      );
    }

    // ✅ Get user details
    const { data: user, error: userError } = await supabase
      .from("users")
      .select("id, first_name, last_name, email, role")
      .eq("id", cardData.users_id)
      .single();

    if (userError) throw userError;

    if (!user) {
      return new Response(
        JSON.stringify({ success: false, error: "User not found" }),
        { status: 404 }
      );
    }

    console.log(
      `🔹 Found user: ${user.first_name} ${user.last_name} (${user.role})`
    );

    // ✅ Get the last log to determine action
    const { data: lastLog } = await supabase
      .from("log")
      .select("action, time_stamp, metadata")
      .eq("rfid_card_id", cardData.id)
      .order("time_stamp", { ascending: false })
      .limit(1)
      .single();

    let action = "time-in"; // Default action

    // Check if this is a purpose scan (second scan after purpose selection)
    if (isPurposeScan) {
      // Force time-in for purpose scans
      action = "time-in";
      console.log("🎯 Purpose scan detected, forcing time-in action");
    } else if (lastLog) {
      const lastTime = new Date(lastLog.time_stamp).getTime();
      const currentTime = Date.now();

      // ❌ Prevent double scan within 3 seconds
      if (currentTime - lastTime < 3000) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "Already scanned recently. Please wait a few seconds.",
          }),
          { status: 400 }
        );
      }

      // Regular logic: toggle between time-in and time-out
      if (lastLog.action === "time-in") {
        action = "time-out";
      } else {
        action = "time-in";
      }
      console.log(
        `🔄 Last action was ${lastLog.action}, setting action to ${action}`
      );
    }

    const now = new Date();
    const manilaISO = new Date(
      now.getTime() + 8 * 60 * 60 * 1000
    ).toISOString();

    // ✅ Check if this is an instructor time-in without purpose
    const isInstructorTimeInWithoutPurpose =
      user.role === "instructor" &&
      action === "time-in" &&
      !purpose &&
      !isPurposeScan;

    if (isInstructorTimeInWithoutPurpose) {
      console.log("🎯 Instructor time-in detected without purpose");
      return new Response(
        JSON.stringify({
          success: true,
          requiresPurpose: true,
          user: {
            id: user.id,
            name: `${user.first_name} ${user.last_name}`,
            email: user.email,
            role: user.role,
          },
          action: "time-in",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // ✅ Prepare metadata
    const metadata = {
      via: "rfid-scan",
      user_role: user.role,
      user_name: `${user.first_name} ${user.last_name}`,
    };

    // ✅ Add purpose to metadata for instructor time-in
    if (user.role === "instructor" && action === "time-in" && purpose) {
      metadata.purpose = purpose;
    }

    // ✅ Insert log entry
    const { data: newLog, error: logErr } = await supabase
      .from("log")
      .insert([
        {
          rfid_card_id: cardData.id,
          user_id: user.id,
          action,
          time_stamp: manilaISO,
          issue_at: manilaISO,
          metadata,
        },
      ])
      .select("*")
      .single();

    if (logErr) throw logErr;

    console.log(
      `✅ RFID scan processed successfully for ${cleanCard} (${action})`
    );

    // ✅ Purpose display text
    let purposeDisplay = null;
    if (purpose && user.role === "instructor" && action === "time-in") {
      const purposeMap = {
        lecture: "Lecture",
        exam: "Exam",
        quiz: "Quiz",
        laboratory: "Laboratory",
      };
      purposeDisplay = purposeMap[purpose] || purpose;
    }

    return new Response(
      JSON.stringify({
        success: true,
        action,
        log: newLog,
        user: {
          id: user.id,
          name: `${user.first_name} ${user.last_name}`,
          email: user.email,
          role: user.role,
        },
        purpose: purposeDisplay,
        requiresPurpose: false,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    console.error("❌ RFID API error:", err.message);
    console.error("❌ Error stack:", err.stack);
    return new Response(
      JSON.stringify({
        success: false,
        error: err.message || "Internal server error",
        timestamp: new Date().toISOString(),
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  } finally {
    console.log(`⏱️ Request completed in ${Date.now() - startTime}ms`);
  }
}
