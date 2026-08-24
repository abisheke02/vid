"use strict";
/**
 * ReelNex — Razorpay Subscription Billing
 * Plans: Starter ₹1,999 | Agency ₹3,999 | Enterprise ₹9,999
 *
 * Usage: require this module from server.js — sets up Express billing routes.
 * All routes are prefixed /api/billing
 */
const https = require("https");
const path  = require("path");
const fs    = require("fs");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const RZP_KEY_ID     = process.env.RAZORPAY_KEY_ID     || "";
const RZP_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";

// ── Plan definitions ──────────────────────────────────────────────────────────
const PLANS = {
  starter: {
    name:        "Starter",
    price:       199900,    // paise (₹1,999)
    currency:    "INR",
    interval:    1,
    period:      "monthly",
    videoLimit:  10,
    brandKits:   1,
    description: "10 reels/month, 1 brand kit",
    features:    ["Tamil / Hindi subtitles", "3 colour grade presets", "720p export", "Email support"],
  },
  agency: {
    name:        "Agency",
    price:       399900,    // ₹3,999
    currency:    "INR",
    interval:    1,
    period:      "monthly",
    videoLimit:  40,
    brandKits:   5,
    description: "40 reels/month, 5 brand kits",
    features:    ["Everything in Starter", "1080p export", "Priority processing", "WhatsApp support"],
  },
  enterprise: {
    name:        "Enterprise",
    price:       999900,    // ₹9,999
    currency:    "INR",
    interval:    1,
    period:      "monthly",
    videoLimit:  -1,        // unlimited
    brandKits:   -1,
    description: "Unlimited reels, white-label, API access",
    features:    ["Everything in Agency", "White-label output", "API access", "Dedicated support", "Custom integrations"],
  },
};

// ── Razorpay API helper ───────────────────────────────────────────────────────
function rzpRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(`${RZP_KEY_ID}:${RZP_KEY_SECRET}`).toString("base64");
    const opts = {
      hostname: "api.razorpay.com",
      path:     `/v1${endpoint}`,
      method,
      headers: {
        Authorization:  `Basic ${auth}`,
        "Content-Type": "application/json",
      },
    };
    const req = https.request(opts, (res) => {
      let d = "";
      res.on("data", x => d += x);
      res.on("end", () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(d) }); }
        catch { resolve({ status: res.statusCode, data: d }); }
      });
    });
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// ── Mount billing routes ──────────────────────────────────────────────────────
function mountBillingRoutes(app) {

  // GET /api/billing/plans — list all plans
  app.get("/api/billing/plans", (req, res) => {
    res.json(Object.entries(PLANS).map(([key, p]) => ({
      key, name: p.name, price: p.price, priceFormatted: `₹${(p.price/100).toLocaleString("en-IN")}`,
      period: p.period, videoLimit: p.videoLimit, brandKits: p.brandKits,
      description: p.description, features: p.features,
    })));
  });

  // POST /api/billing/create-order  { plan, userId, email }
  // Creates a Razorpay order for one-time checkout (subscription upgrade flow)
  app.post("/api/billing/create-order", async (req, res) => {
    if (!RZP_KEY_ID) return res.status(400).json({ error: "Razorpay keys not configured in .env" });
    const { plan, userId, email } = req.body;
    const p = PLANS[plan];
    if (!p) return res.status(400).json({ error: `Unknown plan: ${plan}` });

    try {
      const { status, data } = await rzpRequest("POST", "/orders", {
        amount:   p.price,
        currency: p.currency,
        receipt:  `reelnex_${plan}_${Date.now()}`,
        notes:    { plan, userId: userId || "anonymous", email: email || "" },
      });
      if (status !== 200) return res.status(status).json({ error: data.error?.description || "Razorpay error" });
      res.json({
        orderId:  data.id,
        amount:   data.amount,
        currency: data.currency,
        plan:     p.name,
        rzpKeyId: RZP_KEY_ID,
      });
    } catch(e) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST /api/billing/verify  { orderId, paymentId, signature }
  // Verify payment signature after checkout completes
  app.post("/api/billing/verify", (req, res) => {
    const { orderId, paymentId, signature } = req.body;
    if (!orderId || !paymentId || !signature) return res.status(400).json({ error: "Missing fields" });

    const crypto = require("crypto");
    const expected = crypto
      .createHmac("sha256", RZP_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (expected !== signature) return res.status(400).json({ error: "Signature mismatch — payment not verified" });

    // Here you'd update the user's plan in DB. For now, return success.
    res.json({ success: true, message: "Payment verified", orderId, paymentId });
  });

  // GET /api/billing/checkout-page/:plan — serve embedded checkout HTML
  app.get("/api/billing/checkout-page/:plan", (req, res) => {
    const plan = req.params.plan;
    const p    = PLANS[plan];
    if (!p) return res.status(404).send("Plan not found");
    if (!RZP_KEY_ID) return res.send("<h2>Razorpay not configured. Add RAZORPAY_KEY_ID to .env</h2>");

    res.send(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>ReelNex — ${p.name} Plan</title>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<style>body{font-family:system-ui;background:#0a0a0f;color:#f0f0f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.box{background:#1a1a24;border:1px solid #2a2a38;border-radius:16px;padding:40px;max-width:420px;width:100%;text-align:center}
h1{font-size:28px;margin-bottom:6px}em{color:#ffe500;font-style:normal}
p{color:#6b6b88;margin-bottom:24px}.price{font-size:40px;font-weight:800;color:#ffe500;margin-bottom:4px}
.per{color:#6b6b88;font-size:14px;margin-bottom:28px}
ul{text-align:left;list-style:none;padding:0;margin-bottom:32px}
li{padding:7px 0;border-bottom:1px solid #2a2a38;font-size:14px}li:before{content:"✓ ";color:#22c55e;font-weight:700}
button{background:#ffe500;color:#000;border:none;border-radius:10px;padding:16px 40px;font-size:16px;font-weight:800;cursor:pointer;width:100%}
button:hover{opacity:.88}</style></head>
<body><div class="box">
<h1>Reel<em>Nex</em></h1>
<p>${p.description}</p>
<div class="price">₹${(p.price/100).toLocaleString("en-IN")}</div>
<div class="per">per month · cancel anytime</div>
<ul>${p.features.map(f => `<li>${f}</li>`).join("")}</ul>
<button onclick="pay()">Subscribe Now</button>
</div>
<script>
async function pay() {
  const r = await fetch("/api/billing/create-order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan:"${plan}"})});
  const d = await r.json();
  if(d.error){alert(d.error);return;}
  const rzp = new Razorpay({
    key: d.rzpKeyId, amount: d.amount, currency: d.currency,
    name: "ReelNex", description: d.plan + " Plan",
    order_id: d.orderId,
    handler: async function(resp) {
      const v = await fetch("/api/billing/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(resp)});
      const vd = await v.json();
      if(vd.success) { document.querySelector(".box").innerHTML="<h2>Payment Successful!<br><em>Welcome to ReelNex ${p.name}.</em></h2><p>You can close this tab.</p>"; }
      else alert("Verification failed: "+vd.error);
    },
    theme:{color:"#ffe500"}
  });
  rzp.open();
}
</script></body></html>`);
  });
}

module.exports = { mountBillingRoutes, PLANS };
