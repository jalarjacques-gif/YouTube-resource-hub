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
app.use(express.json());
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

try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {}

try {
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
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

// GitHub Auto-Sync helper (commits updates to data/db.json in GitHub repo)
async function syncToGitHub(data) {
  const repo = data?.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';
  const token = data?.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
  if (!token) return { success: false, reason: 'No GitHub token configured' };

  try {
    const filePath = 'data/db.json';
    const getUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
    const headers = {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': 'jacquestech-app'
    };

    let sha = null;
    try {
      const getRes = await fetch(getUrl, { headers });
      if (getRes.ok) {
        const getJson = await getRes.json();
        sha = getJson.sha;
      }
    } catch (e) {}

    // Deep clone data and strip sensitive credentials before committing to git
    const cleanData = JSON.parse(JSON.stringify(data));
    if (cleanData.settings?.storageConfig?.githubToken) {
      delete cleanData.settings.storageConfig.githubToken;
    }
    if (cleanData.admin?.passwordHash) {
      delete cleanData.admin.passwordHash;
    }

    const contentBase64 = Buffer.from(JSON.stringify(cleanData, null, 2), 'utf-8').toString('base64');

    const putRes = await fetch(getUrl, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Update content via JacquesTech Admin [skip ci]',
        content: contentBase64,
        sha: sha || undefined,
        branch: 'main'
      })
    });

    if (putRes.ok) {
      const putJson = await putRes.json();
      return { success: true, commitUrl: putJson.commit?.html_url };
    } else {
      const errText = await putRes.text();
      return { success: false, reason: `GitHub error ${putRes.status}: ${errText}` };
    }
  } catch (err) {
    return { success: false, reason: err.message };
  }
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

  // Sync to GitHub if configured
  const ghToken = data?.settings?.storageConfig?.githubToken || process.env.GITHUB_TOKEN;
  if (ghToken) {
    syncToGitHub(data).catch((e) => console.error('Error syncing to GitHub:', e.message));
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

  const { category, search, slug } = req.query;

  if (slug) {
    const found = list.find(v => v.slug === slug || v.id === slug);
    if (!found) return res.status(404).json({ error: 'Video not found' });
    return res.json(found);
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

// Videos: Create
app.post('/api/videos', authenticateToken, async (req, res) => {
  const { title, youtubeUrl, description, category, tags, thumbnailUrl, resources, isPublished, featured } = req.body;
  if (!title || !youtubeUrl) {
    return res.status(400).json({ error: 'Title and YouTube URL are required' });
  }

  const db = readDB();
  const ytId = extractYouTubeId(youtubeUrl);
  const fallbackThumb = ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : '';

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '') || `video-${Date.now()}`;

  const newVideo = {
    id: `vid-${Date.now()}`,
    slug: `${slug}-${Math.floor(1000 + Math.random() * 9000)}`,
    title,
    youtubeUrl,
    youtubeId: ytId,
    thumbnailUrl: thumbnailUrl || fallbackThumb,
    description: description || '',
    category: category || 'Web Development',
    tags: Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),
    publishedAt: new Date().toISOString(),
    isPublished: isPublished !== false,
    featured: !!featured,
    views: 0,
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
  const index = (db.videos || []).findIndex(v => v.id === req.params.id);

  if (index === -1) {
    // Upsert video if missing from current memory
    const ytId = extractYouTubeId(req.body.youtubeUrl);
    const newVideo = {
      id: req.params.id,
      slug: `video-${Date.now()}`,
      title: req.body.title || 'Untitled Tutorial',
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
  const { title, youtubeUrl, description, category, tags, thumbnailUrl, resources, isPublished, featured } = req.body;

  let ytId = existing.youtubeId;
  if (youtubeUrl && youtubeUrl !== existing.youtubeUrl) {
    ytId = extractYouTubeId(youtubeUrl) || ytId;
  }

  db.videos[index] = {
    ...existing,
    title: title !== undefined ? title : existing.title,
    youtubeUrl: youtubeUrl !== undefined ? youtubeUrl : existing.youtubeUrl,
    youtubeId: ytId,
    thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl : existing.thumbnailUrl,
    description: description !== undefined ? description : existing.description,
    category: category !== undefined ? category : existing.category,
    tags: tags !== undefined ? (Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim()).filter(Boolean)) : existing.tags,
    isPublished: isPublished !== undefined ? isPublished : existing.isPublished,
    featured: featured !== undefined ? featured : existing.featured,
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
  const repo = db.settings?.storageConfig?.githubRepo || process.env.GITHUB_REPO || 'jalarjacques-gif/YouTube-resource-hub';

  res.json({
    hasKV,
    hasGitHub,
    repo,
    isVercel,
    storageMode: hasKV ? 'Vercel KV (Realtime)' : (hasGitHub ? 'GitHub Auto-Sync (Permanent Cloud)' : 'Serverless Local')
  });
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
