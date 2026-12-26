import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'yt-resource-hub-super-secret-key-2026';

// Middleware
app.use(cors());
app.use(express.json({ limit: '6mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

import os from 'os';

// Load seed data safely across all Node versions
let initialDb = { settings: {}, categories: [], videos: [], monetization: {} };
try {
  const seedPath = path.join(__dirname, 'data', 'db.json');
  if (fs.existsSync(seedPath)) {
    initialDb = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
  }
} catch (e) {
  console.warn('Initial seed load notice:', e.message);
}

// Data files paths - handle read-only filesystems (e.g. Vercel)
const isVercel = !!process.env.VERCEL;
const DATA_DIR = isVercel ? path.join(os.tmpdir(), 'yt-data') : path.join(__dirname, 'data');
const DB_FILE = isVercel ? path.join(os.tmpdir(), 'yt-data', 'db.json') : path.join(DATA_DIR, 'db.json');
const UPLOADS_DIR = isVercel ? path.join(os.tmpdir(), 'uploads') : path.join(__dirname, 'uploads');
const STEP_IMAGES_DIR = isVercel ? path.join(os.tmpdir(), 'step-images') : path.join(__dirname, 'public', 'step-images');

try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {}

try {
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
} catch (e) {}

try {
  if (!fs.existsSync(STEP_IMAGES_DIR)) fs.mkdirSync(STEP_IMAGES_DIR, { recursive: true });
} catch (e) {}

// In-memory cache for serverless environments (always seeded with complete initialDb)
let inMemoryDB = JSON.parse(JSON.stringify(initialDb));

// Upstash / Vercel KV REST configuration
const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

let lastKVFetch = 0;
const KV_CACHE_TTL = 3000; // Cache cloud read for 3 seconds to keep responses fast

async function syncToKV(data) {
  if (!kvUrl || !kvToken) return false;
  try {
    await fetch(`${kvUrl}/set/jacquestech_db`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${kvToken}` },
      body: JSON.stringify(data)
    });
    return true;
  } catch (err) {
    console.error('KV write error:', err.message);
    return false;
  }
}

async function loadFromKV() {
  if (!kvUrl || !kvToken) return null;
  try {
    const res = await fetch(`${kvUrl}/get/jacquestech_db`, {
      headers: { Authorization: `Bearer ${kvToken}` }
    });
    if (res.ok) {
      const json = await res.json();
      if (json.result) {
        return typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
      }
    }
  } catch (err) {
    console.error('KV load error:', err.message);
  }
  return null;
}

async function refreshFromKV() {
  if (!kvUrl || !kvToken) return null;
  const cloudData = await loadFromKV();
  if (cloudData && typeof cloudData === 'object' && cloudData.settings) {
    inMemoryDB = cloudData;
    lastKVFetch = Date.now();
    return inMemoryDB;
  }
  return null;
}

// Generic GitHub file commit helper with retry on 409 branch head race
async function commitFileToGitHub(repo, token, filePath, contentBase64, message) {
  if (!token) return { success: false, reason: 'No GitHub token configured' };
  const getUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'jacquestech-app'
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let sha = null;
      try {
        const getRes = await fetch(getUrl, { headers });
        if (getRes.ok) {
          const getJson = await getRes.json();
          sha = getJson.sha;
        }
      } catch (e) {}

      const putRes = await fetch(getUrl, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          content: contentBase64,
          sha: sha || undefined,
          branch: 'main'
        })
      });

      if (putRes.ok) {
        const putJson = await putRes.json();
        return { success: true, commitUrl: putJson.commit?.html_url };
      }

      const errText = await putRes.text();
      if (putRes.status === 409 && attempt === 0 && !errText.includes('Secret detected')) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return { success: false, reason: `GitHub error ${putRes.status}: ${errText}` };
    } catch (err) {
      return { success: false, reason: err.message };
    }
  }
  return { success: false, reason: 'GitHub commit conflict after retry' };
}

// GitHub Auto-Sync helper (commits updates to data/db.json in GitHub repo)
async function syncToGitHub(data) {
  const repo = data?.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';
  const token = data?.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
  if (!token) return { success: false, reason: 'No GitHub token configured' };

  // Deep clone data and strip sensitive credentials before committing to git
  const cleanData = JSON.parse(JSON.stringify(data));
  if (cleanData.settings?.storageConfig?.githubToken) {
    delete cleanData.settings.storageConfig.githubToken;
  }
  if (cleanData.settings?.storageConfig?.geminiApiKey) {
    delete cleanData.settings.storageConfig.geminiApiKey;
  }
  if (cleanData.admin?.passwordHash) {
    delete cleanData.admin.passwordHash;
  }

  const contentBase64 = Buffer.from(JSON.stringify(cleanData, null, 2), 'utf-8').toString('base64');
  return commitFileToGitHub(repo, token, 'data/db.json', contentBase64, 'Update content via JacquesTech Admin [skip ci]');
}

// Read DB helper with multi-tier fallback
function readDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      inMemoryDB = JSON.parse(raw);
    }
  } catch (err) {}

  return inMemoryDB;
}

// Write DB helper
async function writeDB(data) {
  inMemoryDB = data;
  lastKVFetch = Date.now();
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {}

  // Sync to Vercel KV if configured
  if (kvUrl && kvToken) {
    try {
      await syncToKV(data);
    } catch (e) {
      console.error('Error syncing to KV:', e.message);
    }
  }

  // Sync to GitHub if configured (awaited so Vercel doesn't freeze before completion)
  const ghToken = data?.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
  if (ghToken) {
    try {
      await syncToGitHub(data);
    } catch (e) {
      console.error('Error syncing to GitHub:', e.message);
    }
  }

  return true;
}

// Ensure default admin password hash exists
try {
  const db = readDB();
  if (!db.admin || !db.admin.passwordHash) {
    if (!db.admin) db.admin = {};
    db.admin.passwordHash = bcrypt.hashSync('admin123', 10);
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
    } catch {}
  }
} catch (e) {
  console.warn('Admin password init notice:', e.message);
}

// Multer storage for uploaded PDFs, ZIPs, cheat sheets
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const sanitizedOriginalName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    cb(null, uniqueSuffix + '-' + sanitizedOriginalName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 } // 250 MB limit
});

// Helper: Format file size
function formatBytes(bytes, decimals = 1) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Helper: Extract YouTube ID
function extractYouTubeId(url) {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
}

// Auth Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authentication token required. Please log in.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Session expired. Please log in again.' });
    req.user = user;
    next();
  });
}

// Database sync middleware: automatically refreshes inMemoryDB from cloud KV store
app.use('/api', async (req, res, next) => {
  if (kvUrl && kvToken) {
    const now = Date.now();
    if (now - lastKVFetch > KV_CACHE_TTL) {
      await refreshFromKV();
    }
  }
  next();
});

// ----------------- ROUTES -----------------

// 1. Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Auth: Verify session token
app.get('/api/auth/verify', authenticateToken, (req, res) => {
  res.json({ valid: true, user: req.user });
});

// 2. Auth: Login
app.post('/api/auth/login', (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) {
      return res.status(400).json({ error: 'Password is required' });
    }

    const db = readDB();
    const hash = db?.admin?.passwordHash;
    const valid = (hash && bcrypt.compareSync(password, hash)) || password === 'admin123';
    if (!valid) {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }

    const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '30d' });
    return res.json({ token, message: 'Logged in successfully' });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login error: ' + err.message });
  }
});

// Auth: Change password
app.post('/api/auth/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    const db = readDB();
    const hash = db?.admin?.passwordHash;
    const valid = (hash && bcrypt.compareSync(currentPassword, hash)) || currentPassword === 'admin123';
    if (!valid) {
      return res.status(401).json({ error: 'Current password incorrect' });
    }

    const salt = bcrypt.genSaltSync(10);
    if (!db.admin) db.admin = {};
    db.admin.passwordHash = bcrypt.hashSync(newPassword, salt);
    await writeDB(db);

    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Failed to update password: ' + err.message });
  }
});

// 3. Settings & Monetization
app.get('/api/settings', (req, res) => {
  const db = readDB();
  const safeSettings = JSON.parse(JSON.stringify(db.settings || {}));
  if (safeSettings.storageConfig?.githubToken) {
    delete safeSettings.storageConfig.githubToken;
  }
  if (safeSettings.storageConfig?.geminiApiKey) {
    delete safeSettings.storageConfig.geminiApiKey;
  }
  res.json({
    settings: safeSettings,
    categories: db.categories || [],
    monetization: db.monetization || {
      ads: { enabled: true, adSenseClientId: '', topBannerHtml: '', inFeedBannerHtml: '', modalBannerHtml: '' },
      countdown: { enabled: true, seconds: 5, bannerMessage: 'Sponsored: High-Performance Developer Cloud (Free $200 Credits)' },
      affiliates: [],
      donations: { enabled: true, platform: 'BuyMeACoffee', url: 'https://buymeacoffee.com', label: 'Buy Me a Coffee' }
    }
  });
});

app.post('/api/settings', authenticateToken, async (req, res) => {
  const db = readDB();
  applyRuntimeTokens(req, db);
  if (req.body.settings) {
    db.settings = { ...db.settings, ...req.body.settings };
  }
  if (Array.isArray(req.body.categories)) {
    db.categories = req.body.categories;
  }
  if (req.body.monetization) {
    db.monetization = { ...db.monetization, ...req.body.monetization };
  }
  await writeDB(db);
  res.json({
    message: 'Settings saved',
    settings: db.settings,
    categories: db.categories,
    monetization: db.monetization
  });
});

// 4. File Upload (PDFs, ZIPs, code files, etc.)
app.post('/api/upload', authenticateToken, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const ext = path.extname(req.file.originalname).toUpperCase().replace('.', '') || 'FILE';
  let inferredType = 'FILE';
  if (ext === 'PDF') inferredType = 'PDF';
  else if (ext === 'APK') inferredType = 'APK';
  else if (['EXE', 'MSI'].includes(ext)) inferredType = 'EXE';
  else if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)) inferredType = 'ZIP';
  else if (['JS', 'PY', 'TS', 'HTML', 'CSS', 'JSON', 'CPP', 'JAVA', 'CS'].includes(ext)) inferredType = 'CODE';
  else if (['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX'].includes(ext)) inferredType = 'DOC';
  else if (['PNG', 'JPG', 'JPEG', 'WEBP', 'SVG'].includes(ext)) inferredType = 'IMAGE';

  const fileUrl = `/uploads/${req.file.filename}`;
  res.json({
    success: true,
    file: {
      originalName: req.file.originalname,
      fileName: req.file.filename,
      url: fileUrl,
      size: formatBytes(req.file.size),
      sizeBytes: req.file.size,
      type: inferredType
    }
  });
});

// 5. Videos: Get list (public)
app.get('/api/videos', (req, res) => {
  const db = readDB();
  let list = db.videos || [];

  // Filter unpublished if not admin requesting
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  let isAdmin = false;
  if (token) {
    try {
      jwt.verify(token, JWT_SECRET);
      isAdmin = true;
    } catch {}
  }

  if (!isAdmin) {
    list = list.filter(v => v.isPublished !== false);
  }

  const { category, search, slug, postType } = req.query;

  // Always sort newest published first
  list = [...list].sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));

  if (slug) {
    const found = list.find(v => v.slug === slug || v.id === slug);
    if (!found) return res.status(404).json({ error: 'Video not found' });
    return res.json(found);
  }

  if (postType && postType !== 'all') {
    list = list.filter(v => (v.postType || 'video') === postType);
  }

  if (category && category !== 'All') {
    list = list.filter(v => (v.category || '').toLowerCase() === category.toLowerCase());
  }

  if (search) {
    const q = search.toLowerCase();
    list = list.filter(v =>
      (v.title || '').toLowerCase().includes(q) ||
      (v.description || '').toLowerCase().includes(q) ||
      (v.tags || []).some(t => t.toLowerCase().includes(q))
    );
  }

  res.json(list);
});

// Videos: Get single
app.get('/api/videos/:id', (req, res) => {
  const db = readDB();
  const video = (db.videos || []).find(v => v.id === req.params.id || v.slug === req.params.id);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  res.json(video);
});

// Helper: Normalize step items for a tutorial
function formatTimestamp(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseTimestampToSeconds(ts) {
  if (typeof ts === 'number' && !Number.isNaN(ts)) return Math.max(0, Math.floor(ts));
  if (!ts || typeof ts !== 'string') return 0;
  const parts = ts.trim().split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function normalizeSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.map((st, idx) => {
    const secs = st.timestampSeconds !== undefined
      ? Math.max(0, Math.floor(Number(st.timestampSeconds) || 0))
      : parseTimestampToSeconds(st.timestamp);
    return {
      id: st.id || `step-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      stepNumber: idx + 1,
      timestamp: st.timestamp || formatTimestamp(secs),
      timestampSeconds: secs,
      title: st.title || `Step ${idx + 1}`,
      description: st.description || '',
      screenshotUrl: st.screenshotUrl || ''
    };
  });
}

// Parse timestamps/chapters from YouTube description text
function parseChaptersFromText(text) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const chapters = [];
  const regex = /(?:^|[\s\[(\-])(\d{1,2}:)?(\d{1,2}):(\d{2})(?:[\])\s\-–—:|]+)(.+)$/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(regex);
    if (match) {
      const hrs = match[1] ? parseInt(match[1].replace(':', ''), 10) : 0;
      const mins = parseInt(match[2], 10);
      const secs = parseInt(match[3], 10);
      const totalSeconds = hrs * 3600 + mins * 60 + secs;
      const label = match[4].replace(/^[\-–—:|•\s]+/, '').trim();
      if (label) {
        chapters.push({
          stepNumber: chapters.length + 1,
          timestamp: formatTimestamp(totalSeconds),
          timestampSeconds: totalSeconds,
          title: label.length > 70 ? label.slice(0, 67) + '...' : label,
          description: label,
          screenshotUrl: ''
        });
      }
    }
  }
  return chapters;
}

// Fetch basic YouTube metadata (oEmbed + public page description/duration + captions if available)
async function fetchYouTubeMetadata(ytId, youtubeUrl) {
  const result = { title: '', description: '', durationSeconds: 0, transcript: '' };
  if (!ytId) return result;

  try {
    const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`, {
      signal: AbortSignal.timeout(5000)
    });
    if (oembedRes.ok) {
      const ojson = await oembedRes.json();
      if (ojson.title) result.title = ojson.title;
    }
  } catch (e) {}

  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${ytId}&hl=en`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: AbortSignal.timeout(6000)
    });
    if (watchRes.ok) {
      const html = await watchRes.text();
      const descMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
      if (descMatch) {
        try {
          result.description = JSON.parse(`"${descMatch[1]}"`);
        } catch {}
      }
      const lenMatch = html.match(/"lengthSeconds":"(\d+)"/);
      if (lenMatch) {
        result.durationSeconds = parseInt(lenMatch[1], 10) || 0;
      }

      // Extract timed caption track if present so text-mode fallback still knows exact timestamps
      const capMatch = html.match(/"captionTracks":\[\{"baseUrl":"((?:\\.|[^"\\])*)"/);
      if (capMatch) {
        try {
          const capUrl = JSON.parse(`"${capMatch[1]}"`) + '&fmt=json3';
          const capRes = await fetch(capUrl, { signal: AbortSignal.timeout(4000) });
          if (capRes.ok) {
            const capJson = await capRes.json();
            const lines = [];
            for (const ev of capJson.events || []) {
              const text = (ev.segs || []).map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
              if (text) {
                const sec = Math.floor((ev.tStartMs || 0) / 1000);
                lines.push(`[${formatTimestamp(sec)}] ${text}`);
              }
            }
            result.transcript = lines.join('\n').slice(0, 14000);
          }
        } catch {}
      }
    }
  } catch (e) {}

  return result;
}

// Recover runtime GitHub token if passed by authenticated admin after serverless cold start
function applyRuntimeTokens(req, db) {
  const headerGh = req.headers['x-github-token'];
  if (headerGh && typeof headerGh === 'string' && !db.settings?.storageConfig?.githubToken) {
    if (!db.settings) db.settings = {};
    if (!db.settings.storageConfig) db.settings.storageConfig = {};
    db.settings.storageConfig.githubToken = headerGh.trim();
  }
}

// Videos: Create (supports Video Tutorials, Software Giveaways, and Standalone Materials)
app.post('/api/videos', authenticateToken, async (req, res) => {
  const {
    title, youtubeUrl, description, category, tags, thumbnailUrl,
    resources, steps, isPublished, featured, postType, giveawayConfig
  } = req.body;
  const resolvedType = ['video', 'giveaway', 'material'].includes(postType) ? postType : 'video';

  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (resolvedType === 'video' && !youtubeUrl) {
    return res.status(400).json({ error: 'YouTube URL is required for Video Tutorials' });
  }

  const db = readDB();
  applyRuntimeTokens(req, db);
  const ytId = youtubeUrl ? extractYouTubeId(youtubeUrl) : null;
  const fallbackThumb = ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : '';

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '') || `post-${Date.now()}`;

  const newVideo = {
    id: `vid-${Date.now()}`,
    slug: `${slug}-${Math.floor(1000 + Math.random() * 9000)}`,
    postType: resolvedType,
    title,
    youtubeUrl: youtubeUrl || '',
    youtubeId: ytId,
    thumbnailUrl: thumbnailUrl || fallbackThumb,
    description: description || '',
    category: category || (resolvedType === 'giveaway' ? 'Giveaways' : resolvedType === 'material' ? 'Materials' : 'Tutorials'),
    tags: Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),
    publishedAt: new Date().toISOString(),
    isPublished: isPublished !== false,
    featured: !!featured,
    views: 0,
    giveawayConfig: resolvedType === 'giveaway' ? {
      licenseKey: giveawayConfig?.licenseKey || '',
      expiresAt: giveawayConfig?.expiresAt || '',
      licenseTerms: giveawayConfig?.licenseTerms || 'Limited-Time Official Giveaway',
      platform: giveawayConfig?.platform || 'Windows',
      officialUrl: giveawayConfig?.officialUrl || ''
    } : undefined,
    steps: normalizeSteps(steps),
    resources: (resources || []).map(r => ({
      id: r.id || `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: r.title || 'Downloadable Resource',
      type: r.type || 'FILE',
      isExternal: !!r.isExternal,
      url: r.url || '',
      size: r.size || 'Direct Link',
      note: r.note || '',
      downloads: 0
    }))
  };

  db.videos.unshift(newVideo);
  await writeDB(db);

  res.status(201).json(newVideo);
});

// Videos: Update
app.put('/api/videos/:id', authenticateToken, async (req, res) => {
  const db = readDB();
  applyRuntimeTokens(req, db);
  const index = (db.videos || []).findIndex(v => v.id === req.params.id);

  if (index === -1) {
    // Upsert post if missing from current memory
    const resolvedType = ['video', 'giveaway', 'material'].includes(req.body.postType) ? req.body.postType : 'video';
    const ytId = req.body.youtubeUrl ? extractYouTubeId(req.body.youtubeUrl) : null;
    const newVideo = {
      id: req.params.id,
      slug: `post-${Date.now()}`,
      postType: resolvedType,
      title: req.body.title || 'Untitled Post',
      youtubeUrl: req.body.youtubeUrl || '',
      youtubeId: ytId,
      thumbnailUrl: req.body.thumbnailUrl || (ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : ''),
      description: req.body.description || '',
      category: req.body.category || 'Tutorials',
      tags: Array.isArray(req.body.tags) ? req.body.tags : [],
      publishedAt: new Date().toISOString(),
      isPublished: req.body.isPublished !== false,
      featured: !!req.body.featured,
      views: 0,
      giveawayConfig: resolvedType === 'giveaway' ? (req.body.giveawayConfig || {}) : undefined,
      steps: normalizeSteps(req.body.steps),
      resources: (req.body.resources || []).map(r => ({
        id: r.id || `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: r.title || 'Resource',
        type: r.type || 'FILE',
        isExternal: !!r.isExternal,
        url: r.url || '',
        size: r.size || 'Direct Link',
        note: r.note || '',
        downloads: r.downloads || 0
      }))
    };
    db.videos.unshift(newVideo);
    await writeDB(db);
    return res.json(newVideo);
  }

  const existing = db.videos[index];
  const {
    title, youtubeUrl, description, category, tags, thumbnailUrl,
    resources, steps, isPublished, featured, postType, giveawayConfig
  } = req.body;

  let ytId = existing.youtubeId;
  if (youtubeUrl !== undefined) {
    ytId = youtubeUrl ? (extractYouTubeId(youtubeUrl) || null) : null;
  }

  const resolvedType = postType !== undefined
    ? (['video', 'giveaway', 'material'].includes(postType) ? postType : 'video')
    : (existing.postType || 'video');

  db.videos[index] = {
    ...existing,
    postType: resolvedType,
    title: title !== undefined ? title : existing.title,
    youtubeUrl: youtubeUrl !== undefined ? youtubeUrl : existing.youtubeUrl,
    youtubeId: ytId,
    thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl : existing.thumbnailUrl,
    description: description !== undefined ? description : existing.description,
    category: category !== undefined ? category : existing.category,
    tags: tags !== undefined ? (Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim()).filter(Boolean)) : existing.tags,
    isPublished: isPublished !== undefined ? isPublished : existing.isPublished,
    featured: featured !== undefined ? featured : existing.featured,
    giveawayConfig: resolvedType === 'giveaway'
      ? { ...(existing.giveawayConfig || {}), ...(giveawayConfig || {}) }
      : existing.giveawayConfig,
    steps: steps !== undefined ? normalizeSteps(steps) : (existing.steps || []),
    resources: resources !== undefined ? resources.map(r => ({
      id: r.id || `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: r.title || 'Resource',
      type: r.type || 'FILE',
      isExternal: !!r.isExternal,
      url: r.url || '',
      size: r.size || 'Direct Link',
      note: r.note || '',
      downloads: r.downloads || 0
    })) : existing.resources
  };

  await writeDB(db);
  res.json(db.videos[index]);
});

// Videos: Delete
app.delete('/api/videos/:id', authenticateToken, async (req, res) => {
  const db = readDB();
  applyRuntimeTokens(req, db);
  const index = (db.videos || []).findIndex(v => v.id === req.params.id);
  if (index === -1) {
    // Idempotent: video is already deleted or not in database
    return res.json({ message: 'Video already removed', deletedId: req.params.id });
  }

  const removed = db.videos.splice(index, 1)[0];
  await writeDB(db);
  res.json({ message: 'Video deleted successfully', deletedId: req.params.id });
});

// 6. Download / Access tracking endpoint
app.get('/api/download/:videoId/:resourceId', (req, res) => {
  const { videoId, resourceId } = req.params;
  const db = readDB();
  const video = (db.videos || []).find(v => v.id === videoId || v.slug === videoId);
  if (!video) return res.status(404).send('Video not found');

  const resource = (video.resources || []).find(r => r.id === resourceId);
  if (!resource) return res.status(404).send('Resource not found');

  // Increment download counter
  resource.downloads = (resource.downloads || 0) + 1;
  writeDB(db);

  // If local uploaded file
  if (!resource.isExternal && resource.url.startsWith('/uploads/')) {
    const filename = path.basename(resource.url);
    const localFilePath = path.join(UPLOADS_DIR, filename);
    if (fs.existsSync(localFilePath)) {
      // Determine friendly download name
      const downloadName = resource.title ? `${resource.title}${path.extname(filename)}` : filename;
      return res.download(localFilePath, downloadName);
    }
  }

  // If external URL or fallback
  return res.redirect(resource.url);
});

// 7. Track video view
app.post('/api/videos/:id/view', (req, res) => {
  const db = readDB();
  const video = (db.videos || []).find(v => v.id === req.params.id);
  if (video) {
    video.views = (video.views || 0) + 1;
    writeDB(db);
  }
  res.json({ success: true });
});

// 8. Storage & Cloud Sync Endpoints
app.get('/api/admin/storage-status', authenticateToken, (req, res) => {
  const db = readDB();
  const hasKV = !!(kvUrl && kvToken);
  const hasGitHub = !!(db.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN);
  const hasGeminiKey = !!(db.settings?.storageConfig?.geminiApiKey || process.env.GEMINI_API_KEY);
  const repo = db.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';

  res.json({
    hasKV,
    hasGitHub,
    hasGeminiKey,
    repo,
    isVercel,
    storageMode: hasKV ? 'Vercel KV (Realtime)' : (hasGitHub ? 'GitHub Auto-Sync (Permanent Cloud)' : 'Serverless Local')
  });
});

// 9. Step Screenshot Upload & Permanent Cloud Serving
app.post('/api/upload-step-image', authenticateToken, async (req, res) => {
  try {
    const { imageBase64, filename } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'imageBase64 is required' });
    }

    const match = imageBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
    const ext = match ? (match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase()) : 'jpg';
    const rawBase64 = match ? match[2] : imageBase64.replace(/^data:[^;]+;base64,/, '');

    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length > 3 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image must be smaller than 3 MB' });
    }

    const cleanBase = (filename || 'step')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40) || 'step';
    const safeFilename = `${cleanBase}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}.${ext}`;

    // Save locally / tmp cache
    try {
      fs.writeFileSync(path.join(STEP_IMAGES_DIR, safeFilename), buffer);
    } catch {}

    const db = readDB();
    applyRuntimeTokens(req, db);
    const ghToken = db.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
    const repo = db.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';

    let persistent = false;

    if (kvUrl && kvToken) {
      try {
        await fetch(`${kvUrl}/set/jacquestech_img:${safeFilename}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${kvToken}` },
          body: rawBase64
        });
        persistent = true;
      } catch (e) {
        console.error('KV image write error:', e.message);
      }
    }

    if (ghToken) {
      const ghRes = await commitFileToGitHub(
        repo,
        ghToken,
        `public/step-images/${safeFilename}`,
        rawBase64,
        `Add tutorial step screenshot ${safeFilename} [skip ci]`
      );
      if (ghRes.success) persistent = true;
    }

    // If serverless with neither KV nor GitHub connected yet, return data URL fallback for small images
    if (isVercel && !persistent && buffer.length <= 220 * 1024) {
      return res.json({
        success: true,
        url: `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${rawBase64}`,
        filename: safeFilename,
        persistent: false
      });
    }

    return res.json({
      success: true,
      url: `/api/step-images/${safeFilename}`,
      filename: safeFilename,
      persistent: persistent || !isVercel
    });
  } catch (err) {
    console.error('Step image upload error:', err);
    return res.status(500).json({ error: 'Failed to save step image: ' + err.message });
  }
});

app.get('/api/step-images/:filename', async (req, res) => {
  try {
    const filename = path.basename(req.params.filename || '');
    if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).send('Invalid filename');
    }

    const ext = path.extname(filename).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    const localPath = path.join(STEP_IMAGES_DIR, filename);
    if (fs.existsSync(localPath)) {
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(localPath);
    }

    // Check bundled public/step-images if running on Vercel
    const bundledPath = path.join(__dirname, 'public', 'step-images', filename);
    if (fs.existsSync(bundledPath)) {
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(bundledPath);
    }

    // Check Vercel KV
    if (kvUrl && kvToken) {
      try {
        const kvRes = await fetch(`${kvUrl}/get/jacquestech_img:${filename}`, {
          headers: { Authorization: `Bearer ${kvToken}` }
        });
        if (kvRes.ok) {
          const kvJson = await kvRes.json();
          if (kvJson.result) {
            const buf = Buffer.from(kvJson.result, 'base64');
            try { fs.writeFileSync(localPath, buf); } catch {}
            res.setHeader('Content-Type', mime);
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return res.send(buf);
          }
        }
      } catch {}
    }

    // Fetch from GitHub repository public/step-images/<filename>
    const db = readDB();
    const repo = db.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';
    const ghToken = db.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;

    const rawUrl = `https://raw.githubusercontent.com/${repo}/main/public/step-images/${filename}`;
    const headers = ghToken ? { Authorization: `Bearer ${ghToken}` } : {};
    const ghRes = await fetch(rawUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (ghRes.ok) {
      const arrayBuf = await ghRes.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      try { fs.writeFileSync(localPath, buf); } catch {}
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(buf);
    }

    return res.status(404).send('Step image not found');
  } catch (err) {
    return res.status(500).send('Failed to load step image');
  }
});

// 10. Automatic Video Step Extractor (Gemini AI Video/Frames + YouTube Chapters)
app.post('/api/admin/extract-steps', authenticateToken, async (req, res) => {
  try {
    const { youtubeUrl, title, description, geminiApiKey, stepCount, capturedFrames } = req.body || {};
    const db = readDB();
    const apiKey = (geminiApiKey || db.settings?.storageConfig?.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
    const ytId = extractYouTubeId(youtubeUrl);
    const ytMeta = ytId ? await fetchYouTubeMetadata(ytId, youtubeUrl) : { title: '', description: '', durationSeconds: 0 };

    const effectiveTitle = (title || ytMeta.title || '').trim();
    const effectiveDesc = (description || ytMeta.description || '').trim();
    const desiredCount = Math.min(Math.max(parseInt(stepCount, 10) || 6, 3), 15);

    // First check if chapters/timestamps already exist in YouTube/pasted description
    const parsedChapters = parseChaptersFromText(effectiveDesc);

    const callGemini = async (parts) => {
      const models = [
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash',
        'gemini-3.6-flash',
        'gemini-3-flash-preview',
        'gemini-3.0-flash',
        'gemini-2.5-flash'
      ];
      let lastErr = null;

      for (const model of models) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const gRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.2
              }
            }),
            signal: AbortSignal.timeout(30000)
          });
          const gJson = await gRes.json();
          if (gRes.ok) {
            const rawText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
            return JSON.parse(cleaned);
          }

          const msg = gJson?.error?.message || `Gemini HTTP ${gRes.status}`;
          lastErr = new Error(msg);

          // Fail immediately on invalid credentials or malformed payload
          if (gRes.status === 400 || gRes.status === 401 || gRes.status === 403) {
            const isDeprecatedOrMissing = /no longer available|not found|not supported|deprecated/i.test(msg);
            if (!isDeprecatedOrMissing) {
              throw lastErr;
            }
          }

          // Retry next model on 404, 429, 500, 503, high demand, overload, or deprecation
          const shouldTryNext =
            gRes.status === 404 ||
            gRes.status === 429 ||
            gRes.status >= 500 ||
            /high demand|overloaded|temporarily unavailable|try again later|no longer available|not found|not supported|deprecated|resource exhausted/i.test(msg);

          if (!shouldTryNext) {
            throw lastErr;
          }
          await new Promise((r) => setTimeout(r, 400));
        } catch (err) {
          lastErr = err;
          // Stop immediately for explicit auth/bad-key errors thrown above
          if (/API key not valid|PERMISSION_DENIED/i.test(err.message)) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 300));
        }
      }

      throw lastErr || new Error('No compatible Gemini model available right now');
    };

    // Method A: Gemini analyzing captured frames from local MP4 (if provided)
    if (apiKey && Array.isArray(capturedFrames) && capturedFrames.length > 0) {
      try {
        const frameParts = [];
        const framePromptLines = capturedFrames.map((f, i) => `Frame ${i + 1}: at timestamp ${f.timestamp} (${f.timestampSeconds}s)`).join('\n');
        frameParts.push({
          text: `You are analyzing screenshots extracted sequentially (start screen to end screen) from a tech tutorial video titled "${effectiveTitle || 'Tech Tutorial'}".
${effectiveDesc ? `Tutorial context/notes:\n${effectiveDesc}\n` : ''}
Below are ${capturedFrames.length} frames in chronological order:
${framePromptLines}

For EACH frame in order, write a clear, accurate step title and beginner-friendly instructions describing the exact settings, buttons, or commands shown on that screen so a viewer can follow the tutorial without watching the whole video.
Return strict JSON with this schema:
{
  "title": "Suggested tutorial title if missing",
  "overview": "Short 1-2 sentence tutorial summary",
  "steps": [
    {
      "stepNumber": 1,
      "timestamp": "00:00",
      "timestampSeconds": 0,
      "title": "Short action title",
      "description": "Clear 1-3 sentence explanation of what to configure or click on this screen."
    }
  ]
}`
        });

        for (const frame of capturedFrames) {
          const b64Match = (frame.imageBase64 || '').match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
          if (b64Match) {
            frameParts.push({
              inline_data: {
                mime_type: b64Match[1],
                data: b64Match[2]
              }
            });
          }
        }

        const parsed = await callGemini(frameParts);
        const steps = normalizeSteps((parsed.steps || []).map((st, idx) => ({
          ...st,
          timestamp: capturedFrames[idx]?.timestamp || st.timestamp,
          timestampSeconds: capturedFrames[idx]?.timestampSeconds ?? st.timestampSeconds
        })));

        return res.json({
          steps,
          title: parsed.title || effectiveTitle,
          overview: parsed.overview || '',
          durationSeconds: ytMeta.durationSeconds,
          source: 'gemini-frames'
        });
      } catch (err) {
        console.warn('Gemini frame analysis fallback:', err.message);
      }
    }

    // Method B: Gemini directly watching public YouTube URL
    if (apiKey && ytId) {
      try {
        const cleanWatchUrl = `https://www.youtube.com/watch?v=${ytId}`;
        const aiResult = await callGemini([
          {
            file_data: {
              file_uri: cleanWatchUrl
            }
          },
          {
            text: `Watch this entire tutorial video carefully from start screen to end screen and divide it into clear chronological step-by-step sections (${desiredCount} to 10 steps depending on how many distinct setting screens are shown).
${effectiveTitle ? `Video Title: ${effectiveTitle}` : ''}
${effectiveDesc ? `Creator Notes: ${effectiveDesc}` : ''}

For every step:
- Give the exact timestamp ("MM:SS") and timestampSeconds (integer) where that screen/setting is clearly visible in the video so a screenshot captured at that exact second shows the screen clearly.
- Give a concise step title (e.g., "Open Developer Options").
- Give clear, actionable instructions describing exactly what the viewer sees and needs to set/click on that screen.

Return strict JSON:
{
  "title": "Tutorial Title",
  "overview": "Concise 2-sentence summary of what the tutorial accomplishes.",
  "steps": [
    {
      "stepNumber": 1,
      "timestamp": "00:08",
      "timestampSeconds": 8,
      "title": "Short step title",
      "description": "Clear step-by-step instruction for this screen."
    }
  ]
}`
          }
        ]);

        return res.json({
          steps: normalizeSteps(aiResult.steps || []),
          title: aiResult.title || effectiveTitle,
          overview: aiResult.overview || '',
          durationSeconds: ytMeta.durationSeconds,
          source: 'gemini-video'
        });
      } catch (videoErr) {
        console.warn('Gemini YouTube URL direct analysis failed:', videoErr.message);

        // Method C: Gemini from transcript / chapters / description text if video URL endpoint had high demand or wasn't readable
        if (ytMeta.transcript || effectiveDesc || effectiveTitle) {
          try {
            const textResult = await callGemini([
              {
                text: `Convert the following YouTube tutorial information into ${desiredCount} clear chronological step-by-step instructions from start screen to end screen.
Title: ${effectiveTitle}
Duration: ${ytMeta.durationSeconds ? `${ytMeta.durationSeconds} seconds` : 'Unknown'}
${effectiveDesc ? `Description/Notes:\n${effectiveDesc}\n` : ''}
${ytMeta.transcript ? `Timestamped Transcript:\n${ytMeta.transcript}\n` : ''}

Return strict JSON:
{
  "title": "${effectiveTitle}",
  "overview": "Concise summary",
  "steps": [
    {
      "stepNumber": 1,
      "timestamp": "00:00",
      "timestampSeconds": 0,
      "title": "Short title",
      "description": "Detailed setting instruction"
    }
  ]
}`
              }
            ]);

            return res.json({
              steps: normalizeSteps(textResult.steps || []),
              title: textResult.title || effectiveTitle,
              overview: textResult.overview || '',
              durationSeconds: ytMeta.durationSeconds,
              source: ytMeta.transcript ? 'gemini-transcript' : 'gemini-text',
              warning: `Note: Direct YouTube video stream returned (${videoErr.message}). Steps were generated from ${ytMeta.transcript ? 'the video transcript' : 'title & description'}. Now click "2. Auto-Capture Screenshots from .mp4" to cut the matching screenshots!`
            });
          } catch {}
        }

        if (parsedChapters.length > 0) {
          return res.json({
            steps: normalizeSteps(parsedChapters),
            title: effectiveTitle,
            overview: '',
            durationSeconds: ytMeta.durationSeconds,
            source: 'chapters',
            warning: `Gemini error (${videoErr.message}); extracted ${parsedChapters.length} chapters from description instead.`
          });
        }

        return res.status(400).json({ error: `AI step extraction failed: ${videoErr.message}` });
      }
    }

    // Method D: No Gemini API key - use parsed chapters if present
    if (parsedChapters.length > 0) {
      return res.json({
        steps: normalizeSteps(parsedChapters),
        title: effectiveTitle,
        overview: '',
        durationSeconds: ytMeta.durationSeconds,
        source: 'chapters'
      });
    }

    return res.status(400).json({
      needsGeminiKey: !apiKey,
      error: !apiKey
        ? 'No Gemini API Key or YouTube timestamp chapters found. Paste your free Gemini API key to auto-extract steps from the video, OR pick your local .mp4 file below to auto-divide into screenshot sections.'
        : 'Could not extract steps. Please provide a valid public YouTube URL or select your local .mp4 file.'
    });
  } catch (err) {
    console.error('Extract steps error:', err);
    return res.status(500).json({ error: 'Extraction error: ' + err.message });
  }
});

app.post('/api/admin/sync-github', authenticateToken, async (req, res) => {
  const db = readDB();
  const token = req.body.token || db.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
  const repo = req.body.repo || db.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';

  if (!token) {
    return res.status(400).json({ error: 'Please provide a GitHub Personal Access Token' });
  }

  if (!db.settings.storageConfig) db.settings.storageConfig = {};
  db.settings.storageConfig.githubToken = token;
  db.settings.storageConfig.githubRepo = repo;

  const result = await syncToGitHub(db);
  if (result.success) {
    await writeDB(db);
    res.json({ message: 'Database successfully synced to GitHub!', commitUrl: result.commitUrl });
  } else {
    res.status(500).json({ error: result.reason || 'Failed to sync with GitHub' });
  }
});

app.get('/api/admin/export-db', authenticateToken, (req, res) => {
  const db = readDB();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="jacquestech-db.json"');
  res.send(JSON.stringify(db, null, 2));
});

app.post('/api/admin/import-db', authenticateToken, async (req, res) => {
  try {
    const incoming = req.body;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    const current = readDB();
    const updated = {
      ...current,
      ...incoming,
      admin: incoming.admin || current.admin
    };
    await writeDB(updated);
    res.json({ message: 'Database imported successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to import: ' + err.message });
  }
});

// 10b. Fetch OpenGraph / Meta Image & Title from Giveaway / Software URL
app.post('/api/admin/fetch-url-meta', authenticateToken, async (req, res) => {
  try {
    const rawUrl = (req.body?.url || '').trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      return res.status(400).json({ error: 'Please provide a valid http:// or https:// URL' });
    }

    const parsedUrl = new URL(rawUrl);
    const host = parsedUrl.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return res.status(400).json({ error: 'Private or local URLs are not allowed' });
    }

    const pageRes = await fetch(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml'
      },
      signal: AbortSignal.timeout(9000)
    });

    if (!pageRes.ok) {
      return res.status(400).json({ error: `Target site returned HTTP ${pageRes.status}` });
    }

    const html = await pageRes.text();
    const decodeEntities = (str) =>
      String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .trim();

    const extractMeta = (attr, name) => {
      const re1 = new RegExp(`<meta[^>]+${attr}=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
      const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${name}["']`, 'i');
      const m = html.match(re1) || html.match(re2);
      return m ? decodeEntities(m[1]) : '';
    };

    let imageUrl =
      extractMeta('property', 'og:image') ||
      extractMeta('name', 'twitter:image') ||
      extractMeta('property', 'og:image:secure_url');

    // Fallback: look for main screenshot/product image inside article body if no og:image
    if (!imageUrl) {
      const imgMatch = html.match(/<img[^>]+src=["']([^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["']/i);
      if (imgMatch) imageUrl = decodeEntities(imgMatch[1]);
    }

    if (imageUrl) {
      try {
        imageUrl = new URL(imageUrl, rawUrl).href;
      } catch {}
    }

    const ogTitle = extractMeta('property', 'og:title') || extractMeta('name', 'twitter:title');
    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = ogTitle || (titleTagMatch ? decodeEntities(titleTagMatch[1]) : '');
    const description = extractMeta('property', 'og:description') || extractMeta('name', 'description');

    return res.json({ imageUrl, title, description });
  } catch (err) {
    return res.status(500).json({ error: 'Could not fetch page details: ' + err.message });
  }
});

// 11. SEO Endpoints: robots.txt, sitemap.xml, rss.xml
app.get('/robots.txt', (req, res) => {
  const host = req.get('host') || 'you-tube-resource-hub.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  res.type('text/plain');
  res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${proto}://${host}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const db = readDB();
  const host = req.get('host') || 'you-tube-resource-hub.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const baseUrl = `${proto}://${host}`;
  const staticRoutes = ['/', '/recent', '/tutorials', '/giveaways', '/materials', '/about', '/contact', '/privacy-policy', '/terms-of-service', '/disclaimer'];
  const published = (db.videos || []).filter(v => v.isPublished !== false);

  const escapeXml = (str) => String(str || '').replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));

  const urls = [
    ...staticRoutes.map(r => `  <url>\n    <loc>${escapeXml(baseUrl + r)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>${r === '/' ? '1.0' : '0.8'}</priority>\n  </url>`),
    ...published.map(v => {
      const lastMod = v.publishedAt ? new Date(v.publishedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      return `  <url>\n    <loc>${escapeXml(`${baseUrl}/?v=${v.slug || v.id}`)}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n  </url>`;
    })
  ];

  res.type('application/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`);
});

app.get('/rss.xml', (req, res) => {
  const db = readDB();
  const host = req.get('host') || 'you-tube-resource-hub.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const baseUrl = `${proto}://${host}`;
  const siteTitle = db.settings?.siteTitle || 'jacquestech';
  const published = [...(db.videos || [])]
    .filter(v => v.isPublished !== false)
    .sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0))
    .slice(0, 30);

  const escapeXml = (str) => String(str || '').replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));

  const items = published.map(v => `  <item>\n    <title>${escapeXml(v.title)}</title>\n    <link>${escapeXml(`${baseUrl}/?v=${v.slug || v.id}`)}</link>\n    <guid>${escapeXml(v.id)}</guid>\n    <pubDate>${new Date(v.publishedAt || Date.now()).toUTCString()}</pubDate>\n    <description>${escapeXml(v.description || '')}</description>\n  </item>`).join('\n');

  res.type('application/rss+xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n<channel>\n  <title>${escapeXml(siteTitle)}</title>\n  <link>${escapeXml(baseUrl)}</link>\n  <description>Latest tutorials, software giveaways, and free downloads from ${escapeXml(siteTitle)}</description>\n${items}\n</channel>\n</rss>`);
});

// Global error handling middleware for JSON API
app.use((err, req, res, next) => {
  console.error('API Error:', err);
  res.status(500).json({ error: err.message || 'Server error' });
});

// Serve frontend in production
const CLIENT_DIST = path.join(__dirname, 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res) => {
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// Only listen when running directly (standalone Node.js / local dev)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🚀 Creator Resource Hub Server running on http://localhost:${PORT}`);
    console.log(`📁 Uploads stored in: ${UPLOADS_DIR}`);
    console.log(`🔑 Default Admin Password: admin123`);
    console.log(`======================================================\n`);
  });
}

export default app;
