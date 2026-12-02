/**
 * ReelNex — Razorpay Subscription Billing Module
 * Plans: Starter ₹1,999 | Pro ₹3,999 | Enterprise ₹9,999
 *
 * Usage: const { mountBillingRoutes } = require("./billing");
 *        mountBillingRoutes(app);
 *
 * All routes are prefixed /api/billing
 */

"use strict";

const express = require("express");
const https = require("https");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const RZP_KEY_ID = process.env.RAZORPAY_KEY_ID || "";
const RZP_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
const RZP_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || "";

const DATA_DIR = path.join(__dirname, "..", "data");
const SUBSCRIPTIONS_FILE = path.join(DATA_DIR, "subscriptions.json");

// Ensure data directory
fs.mkdirSync(DATA_DIR, { recursive: true });

// ─── Plan Definitions ────────────────────────────────────────────────────────
const PLANS = {
  starter: {
    name: "Starter",
    price: 1999,          // ₹1,999
    priceInPaise: 199900,
    currency: "INR",
    interval: 1,
    period: "monthly",
    videoLimit: 15,
    avatarLimit: 10,
    ttsLimit: 50,
    transcribeLimit: 20,
    brandKits: 1,
    maxDuration: 120,
    maxResolution: "720p",
    rateLimit: 30,
    monthlyRequestLimit: 500,
    description: "15 videos/month, 10 avatars, basic features",
    features: [
      "15 videos per month",
      "10 avatar generations",
      "50 TTS requests",
      "Tamil / Hindi / English",
      "720p export",
      "1 brand kit",
      "Email support",
      "Community access",
    ],
  },
  pro: {
    name: "Pro",
    price: 3999,          // ₹3,999
    priceInPaise: 399900,
    currency: "INR",
    interval: 1,
    period: "monthly",
    videoLimit: 60,
    avatarLimit: 40,
    ttsLimit: 200,
    transcribeLimit: 100,
    brandKits: 5,
    maxDuration: 300,
    maxResolution: "1080p",
    rateLimit: 100,
    monthlyRequestLimit: 2000,
    description: "60 videos/month, priority processing, 1080p",
    features: [
      "Everything in Starter",
      "60 videos per month",
      "40 avatar generations",
      "200 TTS requests",
      "All 10 Indian languages",
      "1080p export",
      "5 brand kits",
      "Priority processing queue",
      "WhatsApp + email support",
      "Custom watermark removal",
      "Analytics dashboard",
    ],
  },
  enterprise: {
    name: "Enterprise",
    price: 9999,          // ₹9,999
    priceInPaise: 999900,
    currency: "INR",
    interval: 1,
    period: "monthly",
    videoLimit: -1,       // unlimited
    avatarLimit: -1,
    ttsLimit: -1,
    transcribeLimit: -1,
    brandKits: -1,
    maxDuration: 600,
    maxResolution: "4k",
    rateLimit: 500,
    monthlyRequestLimit: -1, // unlimited
    description: "Unlimited everything, white-label, dedicated support",
    features: [
      "Everything in Pro",
      "Unlimited videos & avatars",
      "Unlimited TTS & transcription",
      "4K export",
      "Unlimited brand kits",
      "White-label output",
      "Full API access",
      "Custom voice cloning",
      "Dedicated account manager",
      "SLA guarantee (99.9%)",
      "Custom integrations",
      "On-premise deployment option",
    ],
  },
};

// ─── Subscription Storage ────────────────────────────────────────────────────
let subscriptions = {};
try {
  subscriptions = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, "utf8"));
} catch {
  subscriptions = {};
}

function saveSubscriptions() {
  try {
    fs.writeFileSync(SUBSCRIPTIONS_FILE, JSON.stringify(subscriptions, null, 2));
  } catch (err) {
    console.error("[Billing] Failed to save subscriptions:", err.message);
  }
}

function getSubscription(clientId) {
  return subscriptions[clientId] || null;
}

function upsertSubscription(clientId, data) {
  subscriptions[clientId] = {
    ...subscriptions[clientId],
    ...data,
    updatedAt: new Date().toISOString(),
  };
  saveSubscriptions();
  return subscriptions[clientId];
}

// ─── Razorpay API Helper ─────────────────────────────────────────────────────
function rzpRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    if (!RZP_KEY_ID || !RZP_KEY_SECRET) {
      return reject(new Error("Razorpay keys not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env"));
    }

    const auth = Buffer.from(`${RZP_KEY_ID}:${RZP_KEY_SECRET}`).toString("base64");
    const payload = body ? JSON.stringify(body) : null;

    const opts = {
      hostname: "api.razorpay.com",
      path: `/v1${endpoint}`,
      method,
      headers: {
        "Authorization": `Basic ${auth}`,
        "Content-Type": "application/json",
        ...(payload && { "Content-Length": Buffer.byteLength(payload) }),
      },
    };

    const req = https.request(opts, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, data });
        }
      });
    });

    req.on("error", reject);
    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error("Razorpay API request timeout"));
    });

    if (payload) req.write(payload);
    req.end();
  });
}

// ─── Mount Billing Routes ────────────────────────────────────────────────────
function mountBillingRoutes(app) {

  // ───────────────────────────────────────────────────────────────────────────
  // GET /api/billing/plans — List all available plans
  // ───────────────────────────────────────────────────────────────────────────
  app.get("/api/billing/plans", (req, res) => {
    const planList = Object.entries(PLANS).map(([key, p]) => ({
      key,
      name: p.name,
      price: p.price,
      priceFormatted: `₹${p.price.toLocaleString("en-IN")}`,
      priceInPaise: p.priceInPaise,
      currency: p.currency,
      period: p.period,
      limits: {
        videos: p.videoLimit === -1 ? "Unlimited" : p.videoLimit,
        avatars: p.avatarLimit === -1 ? "Unlimited" : p.avatarLimit,
        tts: p.ttsLimit === -1 ? "Unlimited" : p.ttsLimit,
        transcriptions: p.transcribeLimit === -1 ? "Unlimited" : p.transcribeLimit,
        brandKits: p.brandKits === -1 ? "Unlimited" : p.brandKits,
        maxDuration: `${p.maxDuration}s`,
        maxResolution: p.maxResolution,
        rateLimit: `${p.rateLimit}/min`,
      },
      description: p.description,
      features: p.features,
    }));

    res.json({ plans: planList });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /api/billing/create-subscription — Create Razorpay subscription
  // ───────────────────────────────────────────────────────────────────────────
  app.post("/api/billing/create-subscription", async (req, res) => {
    if (!RZP_KEY_ID) {
      return res.status(503).json({
        error: "service_unavailable",
        message: "Payment gateway not configured. Contact support.",
      });
    }

    const { plan, clientId, email, name } = req.body;

    if (!plan || !clientId) {
      return res.status(400).json({
        error: "validation_error",
        message: "Fields 'plan' and 'clientId' are required.",
      });
    }

    const planDef = PLANS[plan];
    if (!planDef) {
      return res.status(400).json({
        error: "validation_error",
        message: `Unknown plan '${plan}'. Valid: ${Object.keys(PLANS).join(", ")}`,
      });
    }

    try {
      // Step 1: Create or fetch Razorpay Plan
      const planResult = await rzpRequest("POST", "/plans", {
        period: planDef.period,
        interval: planDef.interval,
        item: {
          name: `ReelNex ${planDef.name} Plan`,
          amount: planDef.priceInPaise,
          currency: planDef.currency,
          description: planDef.description,
        },
        notes: { internalPlan: plan },
      });

      if (planResult.status !== 200) {
        console.error("[Billing] Plan creation failed:", planResult.data);
        return res.status(502).json({
          error: "gateway_error",
          message: "Failed to create payment plan. Try again later.",
        });
      }

      const rzpPlanId = planResult.data.id;

      // Step 2: Create Subscription
      const subResult = await rzpRequest("POST", "/subscriptions", {
        plan_id: rzpPlanId,
        total_count: 12, // 12 billing cycles
        quantity: 1,
        notes: {
          clientId,
          plan,
          email: email || "",
          name: name || "",
        },
        customer_notify: 1,
      });

      if (subResult.status !== 200) {
        console.error("[Billing] Subscription creation failed:", subResult.data);
        return res.status(502).json({
          error: "gateway_error",
          message: "Failed to create subscription. Try again later.",
        });
      }

      const subscription = subResult.data;

      // Store locally
      upsertSubscription(clientId, {
        subscriptionId: subscription.id,
        plan,
        status: subscription.status,
        rzpPlanId,
        shortUrl: subscription.short_url,
        createdAt: new Date().toISOString(),
      });

      res.status(201).json({
        success: true,
        subscriptionId: subscription.id,
        plan: planDef.name,
        amount: planDef.price,
        currency: planDef.currency,
        status: subscription.status,
        shortUrl: subscription.short_url,
        rzpKeyId: RZP_KEY_ID,
        message: "Subscription created. Redirect user to shortUrl or use checkout.",
      });
    } catch (err) {
      console.error("[Billing] Error:", err.message);
      res.status(500).json({
        error: "internal_error",
        message: err.message,
      });
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /api/billing/create-order — One-time payment order (upgrade/addon)
  // ───────────────────────────────────────────────────────────────────────────
  app.post("/api/billing/create-order", async (req, res) => {
    if (!RZP_KEY_ID) {
      return res.status(503).json({
        error: "service_unavailable",
        message: "Payment gateway not configured.",
      });
    }

    const { plan, clientId, email } = req.body;
    const planDef = PLANS[plan];

    if (!planDef) {
      return res.status(400).json({
        error: "validation_error",
        message: `Unknown plan: ${plan}. Valid: ${Object.keys(PLANS).join(", ")}`,
      });
    }

    try {
      const { status, data } = await rzpRequest("POST", "/orders", {
        amount: planDef.priceInPaise,
        currency: planDef.currency,
        receipt: `rn_${plan}_${Date.now()}`,
        notes: {
          plan,
          clientId: clientId || "anonymous",
          email: email || "",
        },
      });

      if (status !== 200) {
        return res.status(502).json({
          error: "gateway_error",
          message: data.error?.description || "Razorpay order creation failed.",
        });
      }

      res.json({
        success: true,
        orderId: data.id,
        amount: data.amount,
        amountFormatted: `₹${(data.amount / 100).toLocaleString("en-IN")}`,
        currency: data.currency,
        plan: planDef.name,
        rzpKeyId: RZP_KEY_ID,
      });
    } catch (err) {
      res.status(500).json({ error: "internal_error", message: err.message });
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /api/billing/verify — Verify Razorpay payment signature
  // ───────────────────────────────────────────────────────────────────────────
  app.post("/api/billing/verify", (req, res) => {
    const { orderId, paymentId, signature, subscriptionId } = req.body;

    if (!paymentId || !signature) {
      return res.status(400).json({
        error: "validation_error",
        message: "Fields 'paymentId' and 'signature' are required.",
      });
    }

    let expectedSignature;

    if (subscriptionId) {
      // Subscription payment verification
      expectedSignature = crypto
        .createHmac("sha256", RZP_KEY_SECRET)
        .update(`${paymentId}|${subscriptionId}`)
        .digest("hex");
    } else if (orderId) {
      // Order payment verification
      expectedSignature = crypto
        .createHmac("sha256", RZP_KEY_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
    } else {
      return res.status(400).json({
        error: "validation_error",
        message: "Either 'orderId' or 'subscriptionId' is required.",
      });
    }

    if (expectedSignature !== signature) {
      return res.status(400).json({
        error: "verification_failed",
        message: "Payment signature mismatch — payment not verified.",
      });
    }

    res.json({
      success: true,
      verified: true,
      paymentId,
      message: "Payment verified successfully.",
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /api/billing/webhook — Razorpay subscription webhook
  // ───────────────────────────────────────────────────────────────────────────
  app.post("/api/billing/webhook", express.raw({ type: "application/json" }), (req, res) => {
    if (!RZP_WEBHOOK_SECRET) {
      console.error("[Billing Webhook] Secret not configured");
      return res.status(500).json({ error: "Webhook secret not configured" });
    }

    const signature = req.headers["x-razorpay-signature"];
    if (!signature) {
      return res.status(400).json({ error: "Missing signature" });
    }

    const body = typeof req.body === "string" ? req.body : req.body.toString("utf8");
    const expected = crypto
      .createHmac("sha256", RZP_WEBHOOK_SECRET)
      .update(body)
      .digest("hex");

    if (signature !== expected) {
      return res.status(400).json({ error: "Invalid signature" });
    }

    const event = JSON.parse(body);
    const eventType = event.event;
    console.log(`[Billing Webhook] ${eventType}`);

    switch (eventType) {
      case "subscription.authenticated": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, {
            subscriptionId: sub.id,
            status: "authenticated",
          });
        }
        break;
      }

      case "subscription.activated": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        const plan = sub.notes?.plan;
        if (clientId) {
          upsertSubscription(clientId, {
            subscriptionId: sub.id,
            plan: plan || "starter",
            status: "active",
            activatedAt: new Date().toISOString(),
            currentStart: sub.current_start ? new Date(sub.current_start * 1000).toISOString() : null,
            currentEnd: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
          });
          console.log(`[Billing] Activated subscription for ${clientId} → ${plan}`);
        }
        break;
      }

      case "subscription.charged": {
        const sub = event.payload.subscription.entity;
        const payment = event.payload.payment?.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, {
            status: "active",
            lastPaymentId: payment?.id,
            lastPaymentAt: new Date().toISOString(),
            currentStart: sub.current_start ? new Date(sub.current_start * 1000).toISOString() : null,
            currentEnd: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
          });
          console.log(`[Billing] Charged ${clientId} — ₹${(payment?.amount || 0) / 100}`);
        }
        break;
      }

      case "subscription.pending": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, { status: "pending" });
          console.log(`[Billing] Subscription pending for ${clientId}`);
        }
        break;
      }

      case "subscription.halted": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, { status: "halted", haltedAt: new Date().toISOString() });
          console.log(`[Billing] Subscription halted for ${clientId}`);
        }
        break;
      }

      case "subscription.cancelled": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, { status: "cancelled", cancelledAt: new Date().toISOString() });
          console.log(`[Billing] Subscription cancelled for ${clientId}`);
        }
        break;
      }

      case "subscription.completed": {
        const sub = event.payload.subscription.entity;
        const clientId = sub.notes?.clientId;
        if (clientId) {
          upsertSubscription(clientId, { status: "completed", completedAt: new Date().toISOString() });
          console.log(`[Billing] Subscription completed for ${clientId}`);
        }
        break;
      }

      case "payment.captured": {
        const payment = event.payload.payment.entity;
        console.log(`[Billing] Payment captured: ${payment.id} — ₹${payment.amount / 100}`);
        break;
      }

      case "payment.failed": {
        const payment = event.payload.payment.entity;
        console.log(`[Billing] Payment failed: ${payment.id} — ${payment.error_description || "unknown"}`);
        break;
      }

      default:
        console.log(`[Billing Webhook] Unhandled: ${eventType}`);
    }

    res.json({ status: "ok", event: eventType });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // GET /api/billing/subscription/:clientId — Get subscription status
  // ───────────────────────────────────────────────────────────────────────────
  app.get("/api/billing/subscription/:clientId", (req, res) => {
    const sub = getSubscription(req.params.clientId);
    if (!sub) {
      return res.status(404).json({
        error: "not_found",
        message: "No subscription found for this client.",
      });
    }
    res.json({ clientId: req.params.clientId, subscription: sub });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /api/billing/cancel-subscription — Cancel subscription
  // ───────────────────────────────────────────────────────────────────────────
  app.post("/api/billing/cancel-subscription", async (req, res) => {
    const { clientId, cancelAtEnd } = req.body;

    if (!clientId) {
      return res.status(400).json({ error: "validation_error", message: "'clientId' is required." });
    }

    const sub = getSubscription(clientId);
    if (!sub || !sub.subscriptionId) {
      return res.status(404).json({ error: "not_found", message: "No active subscription found." });
    }

    try {
      const endpoint = `/subscriptions/${sub.subscriptionId}/cancel`;
      const body = cancelAtEnd ? { cancel_at_cycle_end: 1 } : {};
      const { status, data } = await rzpRequest("POST", endpoint, body);

      if (status !== 200) {
        return res.status(502).json({
          error: "gateway_error",
          message: data.error?.description || "Failed to cancel subscription.",
        });
      }

      upsertSubscription(clientId, {
        status: cancelAtEnd ? "cancel_scheduled" : "cancelled",
        cancelledAt: new Date().toISOString(),
        cancelAtEnd: !!cancelAtEnd,
      });

      res.json({
        success: true,
        message: cancelAtEnd
          ? "Subscription will cancel at end of current billing period."
          : "Subscription cancelled immediately.",
        clientId,
      });
    } catch (err) {
      res.status(500).json({ error: "internal_error", message: err.message });
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // GET /api/billing/usage/:clientId — Billing-specific usage metrics
  // ───────────────────────────────────────────────────────────────────────────
  app.get("/api/billing/usage/:clientId", (req, res) => {
    const sub = getSubscription(req.params.clientId);
    const plan = sub?.plan || "starter";
    const planDef = PLANS[plan];

    // Read usage from shared usage file
    let usageData = {};
    try {
      const allUsage = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "usage.json"), "utf8"));
      usageData = allUsage[req.params.clientId] || {};
    } catch {}

    res.json({
      clientId: req.params.clientId,
      plan,
      planName: planDef.name,
      subscription: sub ? { status: sub.status, currentEnd: sub.currentEnd } : null,
      usage: {
        monthlyRequests: usageData.monthlyRequests || 0,
        monthlyLimit: planDef.monthlyRequestLimit === -1 ? "Unlimited" : planDef.monthlyRequestLimit,
        totalVideos: usageData.totalVideos || 0,
        videoLimit: planDef.videoLimit === -1 ? "Unlimited" : planDef.videoLimit,
        totalAvatars: usageData.totalAvatars || 0,
        avatarLimit: planDef.avatarLimit === -1 ? "Unlimited" : planDef.avatarLimit,
        totalTTS: usageData.totalTTS || 0,
        ttsLimit: planDef.ttsLimit === -1 ? "Unlimited" : planDef.ttsLimit,
      },
      billing: {
        price: `₹${planDef.price.toLocaleString("en-IN")}`,
        period: planDef.period,
        nextBilling: sub?.currentEnd || null,
      },
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // GET /api/billing/checkout-page/:plan — Embedded checkout HTML page
  // ───────────────────────────────────────────────────────────────────────────
  app.get("/api/billing/checkout-page/:plan", (req, res) => {
    const plan = req.params.plan;
    const p = PLANS[plan];
    if (!p) return res.status(404).send("Plan not found");
    if (!RZP_KEY_ID) return res.send("<h2>Payment gateway not configured. Contact support.</h2>");

    res.send(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ReelNex — ${p.name} Plan</title>
<script src="https://checkout.razorpay.com/v1/checkout.js"><\/script>
<style>
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:#0a0a0f;color:#f0f0f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
.box{background:#1a1a24;border:1px solid #2a2a38;border-radius:16px;padding:40px;max-width:440px;width:100%;text-align:center}
h1{font-size:28px;margin-bottom:6px}em{color:#ffe500;font-style:normal}
.badge{display:inline-block;background:#ffe50020;color:#ffe500;padding:4px 12px;border-radius:20px;font-size:12px;font-weight:600;margin-bottom:16px}
p{color:#6b6b88;margin-bottom:24px;line-height:1.5}
.price{font-size:44px;font-weight:800;color:#ffe500;margin-bottom:4px}
.per{color:#6b6b88;font-size:14px;margin-bottom:28px}
ul{text-align:left;list-style:none;padding:0;margin-bottom:32px}
li{padding:8px 0;border-bottom:1px solid #2a2a38;font-size:14px;color:#ccc}
li:before{content:"✓ ";color:#22c55e;font-weight:700}
button{background:#ffe500;color:#000;border:none;border-radius:10px;padding:16px 40px;font-size:16px;font-weight:800;cursor:pointer;width:100%;transition:all .2s}
button:hover{opacity:.88;transform:translateY(-1px)}
button:disabled{opacity:.5;cursor:not-allowed}
.secure{color:#6b6b88;font-size:11px;margin-top:16px}
</style></head>
<body><div class="box">
<h1>Reel<em>Nex</em></h1>
<div class="badge">${p.name} Plan</div>
<p>${p.description}</p>
<div class="price">₹${p.price.toLocaleString("en-IN")}</div>
<div class="per">per month · cancel anytime</div>
<ul>${p.features.map((f) => `<li>${f}</li>`).join("")}</ul>
<button id="payBtn" onclick="pay()">Subscribe Now</button>
<p class="secure">🔒 Secured by Razorpay · 256-bit SSL</p>
</div>
<script>
async function pay() {
  const btn = document.getElementById("payBtn");
  btn.disabled = true; btn.textContent = "Processing...";
  try {
    const r = await fetch("/api/billing/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "${plan}" })
    });
    const d = await r.json();
    if (d.error) { alert(d.message || d.error); btn.disabled = false; btn.textContent = "Subscribe Now"; return; }
    const rzp = new Razorpay({
      key: d.rzpKeyId,
      amount: d.amount,
      currency: d.currency,
      name: "ReelNex",
      description: "${p.name} Plan — Monthly",
      order_id: d.orderId,
      handler: async function(resp) {
        const v = await fetch("/api/billing/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature })
        });
        const vd = await v.json();
        if (vd.success) {
          document.querySelector(".box").innerHTML = '<h2>✅ Payment Successful!</h2><p style="color:#22c55e;font-size:18px">Welcome to ReelNex <em>${p.name}</em>.</p><p>Your account has been upgraded. You can close this tab.</p>';
        } else {
          alert("Verification failed: " + (vd.message || vd.error));
          btn.disabled = false; btn.textContent = "Subscribe Now";
        }
      },
      modal: { ondismiss: function() { btn.disabled = false; btn.textContent = "Subscribe Now"; } },
      prefill: { email: "" },
      theme: { color: "#ffe500" }
    });
    rzp.open();
  } catch(e) {
    alert("Error: " + e.message);
    btn.disabled = false; btn.textContent = "Subscribe Now";
  }
}
<\/script></body></html>`);
  });
}

// ─── Exports ─────────────────────────────────────────────────────────────────
module.exports = { mountBillingRoutes, PLANS };
