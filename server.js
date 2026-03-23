require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const path = require('path');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── API KEYS (set these in Railway environment variables) ───
const OPENAI_KEY   = process.env.OPENAI_KEY   || '';
const ELEVENLABS_KEY = process.env.ELEVENLABS_KEY || 'sk_9435e6fe62ca91372fc47a29ac5784bd7afc8f67f140d8b9';
const YOUTUBE_KEY  = process.env.YOUTUBE_KEY  || 'AIzaSyA39k_5RqXT4lud3rOFNg8JcI2qMgRcEeA';

// ─── MIDDLEWARE ───
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiter – 60 requests/minute per IP
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { error: 'Too many requests. Slow down.' }
});
app.use('/api/', limiter);

// ─── HEALTH CHECK ───
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    keys: {
      openai:     !!OPENAI_KEY,
      elevenlabs: !!ELEVENLABS_KEY,
      youtube:    !!YOUTUBE_KEY
    }
  });
});

// ════════════════════════════════════════════════════════════
// OPENAI — Script / Ranking / Clip Strategy / Thumbnail
// POST /api/openai
// Body: { mode: 'script'|'ranking'|'clips'|'thumbnail', prompt: string }
// ════════════════════════════════════════════════════════════
const SYSTEM_PROMPTS = {
  script: `You are a viral video script writer. Write a punchy, engaging 60-second YouTube Short script.
Include clearly labelled sections:
  HOOK (first 3 seconds — must grab attention immediately)
  MAIN CONTENT (numbered points, punchy, scannable)
  OUTRO CTA (subscribe / comment / follow prompt)
Keep under 350 words. Write like a real creator, not an AI.`,

  ranking: `You are a viral content strategist who makes "Top List" videos.
Given a topic, output ONLY a valid JSON array of exactly 5 objects. No markdown, no explanation, just raw JSON.
Each object: { "n": 1, "emo": "🥇", "name": "short name max 5 words", "why": "one punchy sentence max 12 words", "score": "9.8" }
Scores should be between 7.0–9.9. Be opinionated and entertaining.`,

  clips: `You are a viral content analyst who specialises in short-form clips.
Given a video topic/description, suggest exactly 5 clip strategies.
For each clip: timestamp range (e.g. 0:12–0:34), what makes it viral, platform fit (TikTok/Reels/Shorts), and a virality score 0–100.
Format with clear numbered sections. Be specific and actionable.`,

  thumbnail: `You are a YouTube thumbnail design expert.
Given a topic, write a detailed AI image generation prompt for a viral thumbnail.
Cover: visual style, background, foreground subject, text overlay (max 5 words), color palette, emotional expression, composition rule.
Make it ultra-specific so an AI image tool can execute it perfectly.`
};

app.post('/api/openai', async (req, res) => {
  const { mode, prompt } = req.body;
  if (!prompt || !mode) return res.status(400).json({ error: 'Missing mode or prompt' });
  if (!SYSTEM_PROMPTS[mode]) return res.status(400).json({ error: 'Invalid mode' });

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_KEY}`
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        max_tokens: 1000,
        temperature: 0.85,
        messages: [
          { role: 'system', content: SYSTEM_PROMPTS[mode] },
          { role: 'user',   content: prompt }
        ]
      })
    });

    if (!response.ok) {
      const err = await response.json();
      console.error('OpenAI error:', err);
      return res.status(response.status).json({ error: err.error?.message || 'OpenAI error' });
    }

    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '';
    res.json({ text });

  } catch (err) {
    console.error('OpenAI fetch error:', err);
    res.status(500).json({ error: 'Failed to reach OpenAI' });
  }
});

// ════════════════════════════════════════════════════════════
// YOUTUBE — Fetch video metadata
// GET /api/youtube?videoId=xxx
// ════════════════════════════════════════════════════════════
app.get('/api/youtube', async (req, res) => {
  const { videoId } = req.query;
  if (!videoId) return res.status(400).json({ error: 'Missing videoId' });

  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoId}&key=${YOUTUBE_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || 'YouTube API error' });
    if (!data.items?.length) return res.status(404).json({ error: 'Video not found or is private' });

    const item = data.items[0];
    res.json({
      title:       item.snippet.title,
      description: item.snippet.description,
      channel:     item.snippet.channelTitle,
      thumbnail:   item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url,
      views:       item.statistics.viewCount,
      likes:       item.statistics.likeCount,
      comments:    item.statistics.commentCount,
      duration:    item.contentDetails.duration,
      publishedAt: item.snippet.publishedAt
    });

  } catch (err) {
    console.error('YouTube fetch error:', err);
    res.status(500).json({ error: 'Failed to reach YouTube API' });
  }
});

// ════════════════════════════════════════════════════════════
// YOUTUBE SEARCH — search for videos
// GET /api/youtube/search?q=xxx&maxResults=6
// ════════════════════════════════════════════════════════════
app.get('/api/youtube/search', async (req, res) => {
  const { q, maxResults = 6 } = req.query;
  if (!q) return res.status(400).json({ error: 'Missing search query' });

  try {
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(q)}&maxResults=${maxResults}&type=video&key=${YOUTUBE_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message });

    const results = (data.items || []).map(item => ({
      videoId:   item.id.videoId,
      title:     item.snippet.title,
      channel:   item.snippet.channelTitle,
      thumbnail: item.snippet.thumbnails?.medium?.url,
      published: item.snippet.publishedAt
    }));
    res.json({ results });

  } catch (err) {
    res.status(500).json({ error: 'YouTube search failed' });
  }
});

// ════════════════════════════════════════════════════════════
// ELEVENLABS — List all voices
// GET /api/voices
// ════════════════════════════════════════════════════════════
app.get('/api/voices', async (req, res) => {
  try {
    const response = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': ELEVENLABS_KEY }
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: 'ElevenLabs error' });
    res.json({ voices: data.voices || [] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reach ElevenLabs' });
  }
});

// ════════════════════════════════════════════════════════════
// ELEVENLABS — Text to Speech
// POST /api/tts
// Body: { voiceId: string, text: string }
// Returns: audio/mpeg stream
// ════════════════════════════════════════════════════════════
app.post('/api/tts', async (req, res) => {
  const { voiceId, text } = req.body;
  if (!voiceId || !text) return res.status(400).json({ error: 'Missing voiceId or text' });

  try {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key':    ELEVENLABS_KEY,
        'Content-Type':  'application/json',
        'Accept':        'audio/mpeg'
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_monolingual_v1',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 }
      })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      return res.status(response.status).json({ error: err.detail?.message || 'TTS failed' });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-cache');
    response.body.pipe(res);

  } catch (err) {
    res.status(500).json({ error: 'TTS generation failed' });
  }
});

// ════════════════════════════════════════════════════════════
// ELEVENLABS — Voice Cloning (upload sample)
// POST /api/clone-voice
// Body: multipart/form-data { name, files[] }
// ════════════════════════════════════════════════════════════
app.post('/api/clone-voice', async (req, res) => {
  // In production: use multer middleware to handle audio file upload
  // then forward to ElevenLabs /v1/voices/add
  res.json({ message: 'Voice cloning endpoint ready. Requires multipart/form-data with audio file.' });
});

// ════════════════════════════════════════════════════════════
// SERVE FRONTEND for all other routes
// ════════════════════════════════════════════════════════════
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── START ───
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════╗
  ║        VIBLO AI BACKEND LIVE         ║
  ║   Running on port ${PORT}               ║
  ║   Health: /health                    ║
  ║   OpenAI: POST /api/openai           ║
  ║   YouTube: GET  /api/youtube         ║
  ║   Voices:  GET  /api/voices          ║
  ║   TTS:     POST /api/tts             ║
  ╚══════════════════════════════════════╝
  `);
});
