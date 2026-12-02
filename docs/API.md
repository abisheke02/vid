# ReelNex Client API Documentation

**Base URL:** `http://localhost:3003/v1`  
**Version:** 1.0.0

---

## Authentication

All API requests require authentication via API key. Include your key in the `X-API-Key` header:

```
X-API-Key: rn_starter_your_api_key_here
```

### Getting an API Key

Contact the ReelNex team or use the admin endpoint to generate a key. API keys are prefixed with `rn_` followed by the plan name.

### Key Format
```
rn_{plan}_{random_hex}
```

**Plans:** `starter` | `agency` | `enterprise`

---

## Rate Limits

| Plan       | Requests/min | Monthly Videos |
|------------|-------------|----------------|
| Starter    | 10          | 10             |
| Agency     | 30          | 40             |
| Enterprise | 100         | Unlimited      |

Rate limit info is returned in response headers:
```
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 8
X-RateLimit-Reset: 45
```

**429 Response (Rate Limited):**
```json
{
  "error": "rate_limit_exceeded",
  "message": "Rate limit exceeded. Try again in 45 seconds.",
  "retryAfter": 45
}
```

---

## Endpoints

### Health Check

```
GET /v1/health
```

No authentication required. Returns service status.

**Response:**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "service": "ReelNex Client API"
}
```

---

### Create Video

```
POST /v1/videos
```

Create a new AI-generated video. Returns immediately with a job ID — poll for status.

**Request Body:**
```json
{
  "topic": "Benefits of morning exercise",
  "type": "reel",
  "lang": "ta",
  "duration": 30,
  "script": null,
  "avatar": "ai/lipsync/avatars/male.png",
  "voice": "ai/tts/voices/tamil_male.wav"
}
```

| Field    | Type   | Required | Description                                           |
|----------|--------|----------|-------------------------------------------------------|
| topic    | string | Yes*     | Video topic (AI generates script from this)           |
| script   | string | Yes*     | Direct script text (alternative to topic)             |
| type     | string | No       | Video type (see Video Types below). Default: `reel`   |
| lang     | string | No       | Language code: `ta`, `en`, `hi`, `te`. Default: `ta`  |
| duration | number | No       | Target duration in seconds (5-300). Default: 30       |
| avatar   | string | No       | Avatar photo path. Default: auto-select               |
| voice    | string | No       | Voice sample path. Default: auto-select               |

*Either `topic` or `script` is required.

**Video Types:**
- `explainer` — Educational explanation
- `promo` — Product/service promotion
- `tutorial` — Step-by-step walkthrough
- `testimonial` — Customer testimonial
- `news` — News anchor delivery
- `story` — Storytelling format
- `ad` — Short-form advertisement (15-30s)
- `reel` — Social media short
- `podcast` — Podcast highlight clip
- `course` — E-learning module

**Response (202 Accepted):**
```json
{
  "id": "vid_a1b2c3d4e5f6a1b2c3d4e5f6",
  "status": "processing",
  "createdAt": "2026-08-28T10:30:00.000Z",
  "message": "Video creation started. Poll GET /v1/videos/:id for status."
}
```

---

### Get Video Status

```
GET /v1/videos/:id
```

Check the status of a video generation job.

**Response (Processing):**
```json
{
  "id": "vid_a1b2c3d4e5f6a1b2c3d4e5f6",
  "status": "processing",
  "progress": 45,
  "createdAt": "2026-08-28T10:30:00.000Z",
  "completedAt": null,
  "params": {
    "topic": "Benefits of morning exercise",
    "type": "reel",
    "lang": "ta"
  }
}
```

**Response (Completed):**
```json
{
  "id": "vid_a1b2c3d4e5f6a1b2c3d4e5f6",
  "status": "completed",
  "progress": 100,
  "createdAt": "2026-08-28T10:30:00.000Z",
  "completedAt": "2026-08-28T10:32:15.000Z",
  "downloadUrl": "http://localhost:3003/downloads/client_vid_a1b2c3d4.mp4",
  "params": {
    "topic": "Benefits of morning exercise",
    "type": "reel",
    "lang": "ta"
  }
}
```

**Response (Failed):**
```json
{
  "id": "vid_a1b2c3d4e5f6a1b2c3d4e5f6",
  "status": "failed",
  "progress": 30,
  "error": "TTS generation failed: voice model not found",
  "createdAt": "2026-08-28T10:30:00.000Z",
  "completedAt": "2026-08-28T10:30:45.000Z"
}
```

---

### List Videos

```
GET /v1/videos
```

List all videos for the authenticated client.

**Query Parameters:**
| Param  | Type   | Description                           |
|--------|--------|---------------------------------------|
| status | string | Filter: `processing`, `completed`, `failed` |
| limit  | number | Max results (1-100, default 20)       |
| offset | number | Pagination offset (default 0)         |

**Response:**
```json
{
  "total": 15,
  "limit": 20,
  "offset": 0,
  "videos": [
    {
      "id": "vid_abc123",
      "status": "completed",
      "progress": 100,
      "createdAt": "2026-08-28T10:30:00.000Z",
      "completedAt": "2026-08-28T10:32:15.000Z",
      "downloadUrl": "http://localhost:3003/downloads/client_vid_abc123.mp4",
      "params": { "topic": "...", "type": "reel", "lang": "ta" }
    }
  ]
}
```

---

### Delete Video

```
DELETE /v1/videos/:id
```

Delete a video and its associated file.

**Response:**
```json
{
  "id": "vid_a1b2c3d4e5f6a1b2c3d4e5f6",
  "deleted": true
}
```

---

### Get Usage Stats

```
GET /v1/usage
```

Get current usage statistics.

**Response:**
```json
{
  "clientId": "my_company",
  "plan": "agency",
  "totalRequests": 142,
  "totalVideos": 38,
  "monthlyRequests": 23
}
```

---

## Error Codes

| HTTP Code | Error Key              | Description                         |
|-----------|------------------------|-------------------------------------|
| 400       | `validation_error`     | Invalid request parameters          |
| 401       | `unauthorized`         | Missing API key                     |
| 403       | `forbidden`            | Invalid/deactivated API key         |
| 404       | `not_found`            | Resource not found                  |
| 429       | `rate_limit_exceeded`  | Too many requests                   |
| 500       | `internal_error`       | Server error                        |

All errors follow this format:
```json
{
  "error": "error_key",
  "message": "Human-readable description"
}
```

---

## Webhook Setup (Razorpay)

Configure your Razorpay webhook to point to:
```
POST https://your-domain.com/v1/webhooks/razorpay
```

**Supported Events:**
- `payment.captured` — Payment successful → activates/upgrades plan
- `subscription.activated` — Subscription started
- `payment.failed` — Payment failed

**Required Environment Variable:**
```
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

The webhook verifies signatures using HMAC SHA-256.

---

## Code Examples

### cURL

```bash
# Create a video
curl -X POST http://localhost:3003/v1/videos \
  -H "Content-Type: application/json" \
  -H "X-API-Key: rn_starter_your_key_here" \
  -d '{
    "topic": "5 tips for better sleep",
    "type": "reel",
    "lang": "ta",
    "duration": 30
  }'

# Check status
curl http://localhost:3003/v1/videos/vid_abc123 \
  -H "X-API-Key: rn_starter_your_key_here"

# List all videos
curl http://localhost:3003/v1/videos?status=completed \
  -H "X-API-Key: rn_starter_your_key_here"

# Delete a video
curl -X DELETE http://localhost:3003/v1/videos/vid_abc123 \
  -H "X-API-Key: rn_starter_your_key_here"
```

### Python

```python
import requests
import time

API_BASE = "http://localhost:3003/v1"
API_KEY = "rn_starter_your_key_here"
HEADERS = {
    "Content-Type": "application/json",
    "X-API-Key": API_KEY
}

# Create video
response = requests.post(f"{API_BASE}/videos", headers=HEADERS, json={
    "topic": "காலை உடற்பயிற்சி நன்மைகள்",
    "type": "reel",
    "lang": "ta",
    "duration": 30
})
job = response.json()
video_id = job["id"]
print(f"Job started: {video_id}")

# Poll for completion
while True:
    status = requests.get(f"{API_BASE}/videos/{video_id}", headers=HEADERS).json()
    print(f"  Status: {status['status']} ({status['progress']}%)")
    
    if status["status"] == "completed":
        print(f"  Download: {status['downloadUrl']}")
        break
    elif status["status"] == "failed":
        print(f"  Error: {status['error']}")
        break
    
    time.sleep(5)

# Download video
if status["status"] == "completed":
    video = requests.get(status["downloadUrl"])
    with open("output.mp4", "wb") as f:
        f.write(video.content)
    print("Video saved to output.mp4")
```

### JavaScript (Node.js)

```javascript
const API_BASE = "http://localhost:3003/v1";
const API_KEY = "rn_starter_your_key_here";

async function createVideo(topic, type = "reel", lang = "ta") {
  // Create
  const res = await fetch(`${API_BASE}/videos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ topic, type, lang, duration: 30 }),
  });
  const job = await res.json();
  console.log(`Job: ${job.id}`);

  // Poll
  while (true) {
    await new Promise((r) => setTimeout(r, 5000));
    const statusRes = await fetch(`${API_BASE}/videos/${job.id}`, {
      headers: { "X-API-Key": API_KEY },
    });
    const status = await statusRes.json();
    console.log(`  ${status.status} (${status.progress}%)`);

    if (status.status === "completed") {
      console.log(`  Download: ${status.downloadUrl}`);
      return status;
    }
    if (status.status === "failed") {
      throw new Error(status.error);
    }
  }
}

createVideo("Benefits of morning exercise").catch(console.error);
```

### JavaScript (Browser)

```javascript
const API_KEY = "rn_starter_your_key_here";

async function generateVideo() {
  const response = await fetch("http://localhost:3003/v1/videos", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": API_KEY,
    },
    body: JSON.stringify({
      topic: "Quick cooking tips",
      type: "reel",
      lang: "en",
      duration: 30,
    }),
  });

  const { id } = await response.json();
  
  // Poll every 3 seconds
  const interval = setInterval(async () => {
    const res = await fetch(`http://localhost:3003/v1/videos/${id}`, {
      headers: { "X-API-Key": API_KEY },
    });
    const data = await res.json();
    
    if (data.status === "completed") {
      clearInterval(interval);
      window.open(data.downloadUrl); // Download video
    }
  }, 3000);
}
```

---

## Environments

| Environment | Base URL                        |
|-------------|--------------------------------|
| Development | `http://localhost:3003/v1`      |
| Production  | `https://api.reelnex.com/v1`   |

---

## Changelog

### v1.0.0 (2026-08-28)
- Initial release
- Video creation, status, listing, deletion
- API key authentication
- Rate limiting
- Razorpay webhook integration
- Usage tracking
