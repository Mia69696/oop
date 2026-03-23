# Viblo AI — Railway Deployment Guide

## What's in this folder

```
viblo-railway/
├── server.js          ← Express backend (all API proxy routes)
├── package.json       ← Node.js dependencies
├── railway.toml       ← Railway config (auto-detected)
├── .env.example       ← Environment variable template
├── .gitignore
└── public/
    └── index.html     ← Your full frontend (served by the backend)
```

---

## Step 1 — Create a GitHub Repo

1. Go to https://github.com/new
2. Name it: `viblo-ai`
3. Set to **Private** (your API keys will be in env vars, not code)
4. Click **Create repository**

---

## Step 2 — Upload your files to GitHub

In the GitHub repo page, click **"uploading an existing file"** and drag in:
- `server.js`
- `package.json`
- `railway.toml`
- `.gitignore`
- The entire `public/` folder (with `index.html` inside)

Click **Commit changes**.

---

## Step 3 — Deploy on Railway

1. Go to https://railway.app and sign up/log in
2. Click **"New Project"**
3. Choose **"Deploy from GitHub repo"**
4. Select your `viblo-ai` repo
5. Railway auto-detects Node.js and starts building

---

## Step 4 — Add Environment Variables

In Railway dashboard → your project → **Variables** tab, add:

| Variable         | Value                                               |
|------------------|-----------------------------------------------------|
| `OPENAI_KEY`     | Your OpenAI key from platform.openai.com            |
| `ELEVENLABS_KEY` | `sk_9435e6fe62ca91372fc47a29ac5784bd7afc8f67f140d8b9` |
| `YOUTUBE_KEY`    | `AIzaSyA39k_5RqXT4lud3rOFNg8JcI2qMgRcEeA`          |

Railway sets `PORT` automatically — don't add it.

---

## Step 5 — Get Your Live URL

1. In Railway → your project → **Settings** tab
2. Under **Domains**, click **"Generate Domain"**
3. You'll get a URL like: `https://viblo-ai-production.up.railway.app`

That's your live site. Open it — everything works.

---

## Step 6 — Get an OpenAI API Key

If you don't have one:
1. Go to https://platform.openai.com/api-keys
2. Click **"Create new secret key"**
3. Copy it and paste into Railway Variables as `OPENAI_KEY`
4. Railway auto-redeploys — done.

---

## API Routes (all handled by server.js)

| Method | Route               | What it does                              |
|--------|---------------------|-------------------------------------------|
| GET    | `/health`           | Check server is alive + keys loaded       |
| POST   | `/api/openai`       | AI script / ranking / clips / thumbnail   |
| GET    | `/api/youtube`      | Fetch YouTube video metadata              |
| GET    | `/api/youtube/search` | Search YouTube videos                   |
| GET    | `/api/voices`       | List all ElevenLabs voices                |
| POST   | `/api/tts`          | ElevenLabs text-to-speech (audio stream)  |
| GET    | `/*`                | Serves your frontend (public/index.html)  |

---

## Testing Locally (optional)

```bash
# 1. Install dependencies
npm install

# 2. Create a .env file
cp .env.example .env
# Edit .env and add your OPENAI_KEY

# 3. Run
node server.js

# 4. Open browser
open http://localhost:3000
```

---

## Troubleshooting

**Site loads but AI Studio gives error:**
→ Check Railway Variables — make sure `OPENAI_KEY` is set correctly.

**Voices don't load:**
→ Check `ELEVENLABS_KEY` in Railway Variables.

**YouTube analyzer gives "Video not found":**
→ Make sure the video is public (not private/unlisted).
→ Check `YOUTUBE_KEY` in Railway Variables.

**Check /health endpoint:**
→ Open `https://your-railway-url.up.railway.app/health`
→ Should show: `{"status":"ok","keys":{"openai":true,"elevenlabs":true,"youtube":true}}`
→ If any key shows `false`, it's missing from Railway Variables.
