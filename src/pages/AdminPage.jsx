import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Lock, LogOut, Video, Plus, Settings, Key, Trash2, 
  Edit, Eye, Download, Check, AlertCircle, ArrowLeft, ExternalLink,
  Layers, HardDrive, BarChart3, DollarSign, Sparkles, Coffee, Clock, Tag,
  Cloud, Database, GitBranch, RefreshCw, Upload, CheckCircle, AlertTriangle
} from 'lucide-react';
import AdminVideoForm from '../components/AdminVideoForm';

export default function AdminPage() {
  const [token, setToken] = useState(() => localStorage.getItem('yt_hub_token') || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('videos'); // 'videos', 'add', 'monetization', 'settings', 'storage', 'security'
  const [storageStatus, setStorageStatus] = useState({ hasKV: false, hasGitHub: false, repo: 'jalarjacques-gif/YouTube-resource-hub', storageMode: '' });
  const [githubTokenInput, setGithubTokenInput] = useState('');
  const [githubRepoInput, setGithubRepoInput] = useState('jalarjacques-gif/YouTube-resource-hub');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncMsg, setSyncMsg] = useState({ text: '', type: '' });
  const [videos, setVideos] = useState([]);
  const [settings, setSettings] = useState({});
  const [monetization, setMonetization] = useState({
    ads: { enabled: true, adSenseClientId: '', topBannerHtml: '', inFeedBannerHtml: '', modalBannerHtml: '' },
    countdown: { enabled: true, seconds: 5, bannerMessage: '', bannerLink: '' },
    affiliates: [],
    donations: { enabled: true, platform: 'BuyMeACoffee', url: '', label: 'Buy Me a Coffee ☕', message: '' }
  });
  const [categories, setCategories] = useState([]);
  const [editingVideo, setEditingVideo] = useState(null);
  const [loading, setLoading] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({});
  const [categoriesInput, setCategoriesInput] = useState('');
  const [settingsSuccess, setSettingsSuccess] = useState(false);

  // Monetization form state
  const [monetizationForm, setMonetizationForm] = useState(monetization);
  const [monetizationSuccess, setMonetizationSuccess] = useState(false);

  // New affiliate modal state
  const [newAffModal, setNewAffModal] = useState(false);
  const [newAffInput, setNewAffInput] = useState({
    title: '',
    partner: '',
    badge: 'SPECIAL OFFER',
    description: '',
    link: '',
    category: 'Developer Tools'
  });

  // Change password state
  const [pwdCurrent, setPwdCurrent] = useState('');
  const [pwdNew, setPwdNew] = useState('');
  const [pwdMsg, setPwdMsg] = useState({ text: '', type: '' });

  const loadData = async (authToken = token) => {
    if (!authToken) return;
    try {
      setLoading(true);
      const [vRes, sRes] = await Promise.all([
        fetch('/api/videos', { headers: { 'Authorization': `Bearer ${authToken}` } }),
        fetch('/api/settings')
      ]);
      const vData = await vRes.json();
      const sData = await sRes.json();

      setVideos(Array.isArray(vData) ? vData : []);
      setSettings(sData.settings || {});
      setSettingsForm(sData.settings || {});
      if (sData.monetization) {
        setMonetization(sData.monetization);
        setMonetizationForm(sData.monetization);
      }
      setCategories(sData.categories || []);
      setCategoriesInput((sData.categories || []).join(', '));

      if (sData.settings?.storageConfig?.githubToken) {
        setGithubTokenInput(sData.settings.storageConfig.githubToken);
      }
      if (sData.settings?.storageConfig?.githubRepo) {
        setGithubRepoInput(sData.settings.storageConfig.githubRepo);
      }

      fetch('/api/admin/storage-status', { headers: { 'Authorization': `Bearer ${authToken}` } })
        .then(r => r.json())
        .then(st => {
          if (st) {
            setStorageStatus(st);
            if (st.repo) setGithubRepoInput(st.repo);
          }
        })
        .catch(() => {});
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      // Verify active session with server
      fetch('/api/auth/verify', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => {
          if (!res.ok) {
            // Token is expired or invalid - clear stale session
            localStorage.removeItem('yt_hub_token');
            setToken('');
          } else {
            loadData(token);
          }
        })
        .catch(() => {
          loadData(token);
        });
    }
  }, [token]);

  // Handle GitHub Sync
  const handleSyncGitHub = async (e) => {
    e?.preventDefault();
    if (!githubTokenInput) {
      setSyncMsg({ text: 'Please enter a GitHub Personal Access Token', type: 'error' });
      return;
    }
    setSyncLoading(true);
    setSyncMsg({ text: '', type: '' });
    try {
      const res = await fetch('/api/admin/sync-github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ token: githubTokenInput, repo: githubRepoInput })
      });
      const data = await res.json();
      if (res.ok) {
        if (githubTokenInput?.trim()) {
          localStorage.setItem('yt_hub_github_token', githubTokenInput.trim());
        }
        setSyncMsg({ text: data.message || 'Successfully committed database to GitHub!', type: 'success' });
        await loadData(token);
      } else {
        setSyncMsg({ text: data.error || 'Failed to sync with GitHub', type: 'error' });
      }
    } catch (err) {
      setSyncMsg({ text: err.message, type: 'error' });
    } finally {
      setSyncLoading(false);
    }
  };

  // Handle Export DB
  const handleExportDB = () => {
    fetch('/api/admin/export-db', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.blob())
      .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'jacquestech-db.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
      })
      .catch(err => alert('Export failed: ' + err.message));
  };

  // Handle Import DB
  const handleImportDB = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/admin/import-db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(parsed)
      });
      const data = await res.json();
      if (res.ok) {
        alert('Database successfully imported!');
        await loadData(token);
      } else {
        alert(data.error || 'Failed to import database');
      }
    } catch (err) {
      alert('Invalid JSON file: ' + err.message);
    }
  };

  // Handle Login
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput })
      });
      let data;
      try {
        data = await res.json();
      } catch (jsonErr) {
        throw new Error('Server starting up or returned an invalid response. Please try again in a few seconds.');
      }
      if (!res.ok) throw new Error(data?.error || 'Login failed');

      localStorage.setItem('yt_hub_token', data.token);
      setToken(data.token);
      setPasswordInput('');
      loadData(data.token);
    } catch (err) {
      setLoginError(err.message || 'Incorrect password');
    } finally {
      setLoginLoading(false);
    }
  };

  // Handle Logout
  const handleLogout = () => {
    localStorage.removeItem('yt_hub_token');
    setToken('');
    setEditingVideo(null);
  };

  // Save / Update Video
  const handleSaveVideo = async (formData, videoId) => {
    try {
      const url = videoId ? `/api/videos/${videoId}` : '/api/videos';
      const method = videoId ? 'PUT' : 'POST';
      const ghToken = localStorage.getItem('yt_hub_github_token') || '';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          ...(ghToken ? { 'x-github-token': ghToken } : {})
        },
        body: JSON.stringify(formData)
      });

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('yt_hub_token');
        setToken('');
        alert('Your admin session expired. Please log in again.');
        return;
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to save video');
      }

      setEditingVideo(null);
      setActiveTab('videos');
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  // Delete Video
  const handleDeleteVideo = async (videoId) => {
    try {
      // Optimistically remove from state so the user sees immediate feedback
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      const ghToken = localStorage.getItem('yt_hub_github_token') || '';

      const res = await fetch(`/api/videos/${videoId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          ...(ghToken ? { 'x-github-token': ghToken } : {})
        }
      });

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('yt_hub_token');
        setToken('');
        alert('Your admin session expired. Please log in again.');
        return;
      }

      if (!res.ok && res.status !== 404) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to delete video');
      }

      await loadData();
    } catch (err) {
      alert(err.message);
      await loadData();
    }
  };

  // Save Settings
  const handleSettingsSubmit = async (e) => {
    e.preventDefault();
    const newCats = categoriesInput.split(',').map((c) => c.trim()).filter(Boolean);
    if (!newCats.includes('All')) newCats.unshift('All');

    try {
      const ghToken = localStorage.getItem('yt_hub_github_token') || '';
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          ...(ghToken ? { 'x-github-token': ghToken } : {})
        },
        body: JSON.stringify({ settings: settingsForm, categories: newCats })
      });

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('yt_hub_token');
        setToken('');
        alert('Your admin session has expired. Please log in with your admin password to save changes.');
        return;
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to save settings');
      }

      const data = await res.json();
      setSettings(data.settings);
      setCategories(data.categories);
      setSettingsSuccess(true);
      setTimeout(() => setSettingsSuccess(false), 2500);
    } catch (err) {
      alert(err.message);
    }
  };

  // Save Monetization
  const handleMonetizationSubmit = async (e) => {
    e.preventDefault();
    try {
      const ghToken = localStorage.getItem('yt_hub_github_token') || '';
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          ...(ghToken ? { 'x-github-token': ghToken } : {})
        },
        body: JSON.stringify({ monetization: monetizationForm })
      });

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('yt_hub_token');
        setToken('');
        alert('Your admin session has expired. Please log in with your admin password to save changes.');
        return;
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to save monetization settings');
      }

      const data = await res.json();
      setMonetization(data.monetization);
      setMonetizationSuccess(true);
      setTimeout(() => setMonetizationSuccess(false), 2500);
    } catch (err) {
      alert(err.message);
    }
  };

  // Add Affiliate Deal
  const handleAddAffiliate = () => {
    if (!newAffInput.title || !newAffInput.link) return;
    const newAff = {
      ...newAffInput,
      id: `aff-${Date.now()}`
    };
    const updated = {
      ...monetizationForm,
      affiliates: [...(monetizationForm.affiliates || []), newAff]
    };
    setMonetizationForm(updated);
    setNewAffInput({ title: '', partner: '', badge: 'SPECIAL OFFER', description: '', link: '', category: 'Developer Tools' });
    setNewAffModal(false);
  };

  const handleRemoveAffiliate = (id) => {
    const updated = {
      ...monetizationForm,
      affiliates: (monetizationForm.affiliates || []).filter((a) => a.id !== id)
    };
    setMonetizationForm(updated);
  };

  // Change Password
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdMsg({ text: '', type: '' });

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ currentPassword: pwdCurrent, newPassword: pwdNew })
      });

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('yt_hub_token');
        setToken('');
        alert('Your admin session has expired. Please log in with your admin password.');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password update failed');

      setPwdMsg({ text: 'Password successfully updated!', type: 'success' });
      setPwdCurrent('');
      setPwdNew('');
    } catch (err) {
      setPwdMsg({ text: err.message, type: 'error' });
    }
  };

  // Stats calculation
  const totalVideos = videos.length;
  const totalResources = videos.reduce((acc, v) => acc + (v.resources?.length || 0), 0);
  const totalDownloads = videos.reduce((acc, v) => {
    return acc + (v.resources || []).reduce((rAcc, r) => rAcc + (r.downloads || 0), 0);
  }, 0);

  // 1. If not logged in: Show Admin Login Screen
  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-10 shadow-2xl shadow-rose-950/20 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-rose-600/10 border border-rose-500/20 text-rose-500 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-8 h-8" />
          </div>

          <div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Creator Admin Login</h1>
            <p className="text-xs text-slate-400 mt-1">
              Private portal to manage videos, upload downloads & configure monetization.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Admin Password
              </label>
              <input
                type="password"
                required
                autoFocus
                placeholder="Enter password..."
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
              />
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                Default: <span className="text-amber-400 font-bold">admin123</span>
              </p>
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-lg shadow-rose-950/40 transition-all cursor-pointer"
            >
              {loginLoading ? 'Verifying...' : 'Access Dashboard'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-800">
            <a
              href="/"
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Public Website</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // 2. Logged In: Full Admin Dashboard
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      
      {/* Admin Top Header */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-600 flex items-center justify-center text-white shadow-md">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-white text-sm">Creator Admin Dashboard</h1>
                <span className="text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                  Authenticated
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">URL: /admin</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <span>View Live Website</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-60" />
            </a>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/20 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Admin Workspace */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* Quick Analytics Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 uppercase font-semibold">Total Tutorials</p>
              <h3 className="text-2xl font-extrabold text-white mt-1">{totalVideos}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center">
              <Video className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 uppercase font-semibold">Attached Resources</p>
              <h3 className="text-2xl font-extrabold text-amber-400 mt-1">{totalResources}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 uppercase font-semibold">Viewer Downloads</p>
              <h3 className="text-2xl font-extrabold text-emerald-400 mt-1">{totalDownloads}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 uppercase font-semibold">Monetization</p>
              <h3 className="text-sm font-bold text-emerald-400 mt-1 flex items-center gap-1">
                <Check className="w-4 h-4 text-emerald-400" />
                <span>4 Streams Active</span>
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Dashboard Navigation Tabs */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="flex border-b border-slate-800 bg-slate-950/50 px-6 gap-2 overflow-x-auto scrollbar-none">
            <button
              onClick={() => { setActiveTab('videos'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'videos' && !editingVideo
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Video className="w-4 h-4" />
              <span>Tutorial Videos ({totalVideos})</span>
            </button>

            <button
              onClick={() => { setActiveTab('add'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'add' || editingVideo
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>{editingVideo ? 'Edit Tutorial' : 'Add New Tutorial & Files'}</span>
            </button>

            <button
              onClick={() => { setActiveTab('monetization'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'monetization'
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span>Monetization & Ads</span>
            </button>

            <button
              onClick={() => { setActiveTab('settings'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Branding & Settings</span>
            </button>

            <button
              onClick={() => { setActiveTab('storage'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'storage'
                  ? 'border-sky-500 text-sky-400 bg-sky-950/20'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cloud className="w-4 h-4 text-sky-400" />
              <span>Cloud Storage & Sync</span>
              {!storageStatus.hasKV && !storageStatus.hasGitHub && (
                <span className="text-[10px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded font-mono border border-amber-500/30">
                  Setup Required
                </span>
              )}
            </button>

            <button
              onClick={() => { setActiveTab('security'); setEditingVideo(null); }}
              className={`py-3.5 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'security'
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Key className="w-4 h-4" />
              <span>Change Password</span>
            </button>
          </div>

          <div className="p-6 sm:p-8">
            
            {/* TAB 1: ALL VIDEOS */}
            {activeTab === 'videos' && !editingVideo && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2">
                  <div>
                    <h3 className="text-base font-bold text-white">All Tutorial Posts</h3>
                    <p className="text-xs text-slate-400">Click Edit to modify links, upload new files, or copy description links.</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('add')}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-rose-950 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Video</span>
                  </button>
                </div>

                {/* Storage setup alert banner if not yet connected */}
                {!storageStatus.hasKV && !storageStatus.hasGitHub && (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-sky-950/70 via-slate-900 to-slate-900 border border-sky-800/80 text-sky-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-400 shrink-0">
                        <Cloud className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white flex items-center gap-2">
                          <span>Videos disappearing after refreshing?</span>
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30 font-semibold uppercase">Action needed</span>
                        </p>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          Vercel serverless resets memory on refresh. Connect GitHub Auto-Sync (100% free) to save all videos permanently online.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('storage')}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors shadow-md"
                    >
                      Connect GitHub Auto-Sync →
                    </button>
                  </div>
                )}

                {videos.length > 0 ? (
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-2xl bg-slate-950 overflow-hidden">
                    {videos.map((vid) => {
                      const downloadsForVid = (vid.resources || []).reduce((acc, r) => acc + (r.downloads || 0), 0);
                      const shareLink = `${window.location.origin}/?v=${vid.slug || vid.id}`;
                      return (
                        <div key={vid.id} className="p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-slate-900/60 transition-colors">
                          <div className="flex items-center gap-4 min-w-0">
                            {vid.thumbnailUrl ? (
                              <img
                                src={vid.thumbnailUrl}
                                alt={vid.title}
                                className="w-24 aspect-video rounded-lg object-cover shrink-0 border border-slate-800"
                              />
                            ) : (
                              <div className="w-24 aspect-video rounded-lg shrink-0 border border-slate-800 bg-slate-900 flex items-center justify-center text-[10px] font-bold uppercase text-slate-400">
                                {vid.postType === 'giveaway' ? 'Giveaway' : vid.postType === 'material' ? 'Material' : 'Video'}
                              </div>
                            )}
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-white truncate max-w-lg">{vid.title}</h4>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-400">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  vid.postType === 'giveaway'
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : vid.postType === 'material'
                                    ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                                    : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                }`}>
                                  {vid.postType === 'giveaway' ? 'Giveaway' : vid.postType === 'material' ? 'Material' : 'Video'}
                                </span>
                                <span className="bg-slate-800 px-2 py-0.5 rounded text-slate-300 text-[11px]">
                                  {vid.category}
                                </span>
                                <span>•</span>
                                <span className="font-mono text-rose-400 text-[11px]">
                                  {vid.resources?.length || 0} Files
                                </span>
                                {vid.steps?.length > 0 && (
                                  <>
                                    <span>•</span>
                                    <span className="font-mono text-sky-400 text-[11px]">
                                      {vid.steps.length} Visual Steps
                                    </span>
                                  </>
                                )}
                                <span>•</span>
                                <span className="font-mono text-emerald-400 text-[11px]">
                                  {downloadsForVid} downloads
                                </span>
                              </div>
                              <div className="mt-1.5 text-[11px] text-slate-500 font-mono truncate max-w-md">
                                Viewer link: <span className="text-slate-400">{shareLink}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(shareLink);
                                alert('Copied YouTube Description Link:\n' + shareLink);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs border border-slate-800 cursor-pointer"
                            >
                              Copy Link
                            </button>
                            <button
                              onClick={() => {
                                setEditingVideo(vid);
                                setActiveTab('add');
                              }}
                              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                if (window.confirm(`Delete "${vid.title}"?`)) {
                                  handleDeleteVideo(vid.id);
                                }
                              }}
                              className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-12 border border-slate-800 rounded-2xl bg-slate-950 text-slate-500 text-xs">
                    No videos published yet.
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: ADD / EDIT VIDEO */}
            {(activeTab === 'add' || editingVideo) && (
              <div>
                <div className="mb-6 pb-3 border-b border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {editingVideo ? `Editing: ${editingVideo.title}` : 'Add New Tutorial Video & Upload Files'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Paste the YouTube link, upload PDFs/ZIPs, and publish for your viewers.
                    </p>
                  </div>
                  {editingVideo && (
                    <button
                      onClick={() => setEditingVideo(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel Edit & Add New
                    </button>
                  )}
                </div>

                <AdminVideoForm
                  initialData={editingVideo}
                  categories={categories}
                  token={token}
                  onSave={(data) => handleSaveVideo(data, editingVideo?.id)}
                  onCancel={() => {
                    setEditingVideo(null);
                    setActiveTab('videos');
                  }}
                />
              </div>
            )}

            {/* TAB 3: MONETIZATION & ADS (ALL 4 WAYS) */}
            {activeTab === 'monetization' && (
              <form onSubmit={handleMonetizationSubmit} className="space-y-8 max-w-3xl">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <DollarSign className="w-5 h-5 text-emerald-400" />
                    <span>Monetization & Ad Manager</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Control display ads, the download countdown timer, affiliate partner recommendations, and channel donations.
                  </p>
                </div>

                {/* 1. DISPLAY ADS & ADSENSE */}
                <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-400" />
                        <span>1. Display Banner Ads (Google AdSense / Custom Ads)</span>
                      </h4>
                      <p className="text-xs text-slate-400">Shows ad banners on the header and inside video resource modals.</p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={monetizationForm.ads?.enabled}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          ads: { ...monetizationForm.ads, enabled: e.target.checked }
                        })}
                        className="w-4 h-4 rounded text-rose-600 bg-slate-900 border-slate-700"
                      />
                      <span className="text-xs font-semibold text-slate-300">Enable Ads</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Google AdSense Publisher ID (e.g. ca-pub-1234567890123456)
                    </label>
                    <input
                      type="text"
                      placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                      value={monetizationForm.ads?.adSenseClientId || ''}
                      onChange={(e) => setMonetizationForm({
                        ...monetizationForm,
                        ads: { ...monetizationForm.ads, adSenseClientId: e.target.value }
                      })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 font-mono text-xs text-slate-200 focus:outline-none focus:border-rose-500"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Enables official Google AdSense script verification and Google Auto Ads automatically across your site.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Top Header Banner Ad Unit (HTML or AdSense Snippet)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Paste your <ins class='adsbygoogle'...></ins> or custom banner HTML snippet here. Leave empty to show default sponsor banner."
                      value={monetizationForm.ads?.topBannerHtml || ''}
                      onChange={(e) => setMonetizationForm({
                        ...monetizationForm,
                        ads: { ...monetizationForm.ads, topBannerHtml: e.target.value }
                      })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 font-mono text-xs text-slate-200 focus:outline-none focus:border-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      In-Modal Ad Unit (Shown inside video tutorial popup)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Paste second AdSense unit snippet or affiliate banner for inside the video popup."
                      value={monetizationForm.ads?.modalBannerHtml || ''}
                      onChange={(e) => setMonetizationForm({
                        ...monetizationForm,
                        ads: { ...monetizationForm.ads, modalBannerHtml: e.target.value }
                      })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 font-mono text-xs text-slate-200 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                {/* 2. DOWNLOAD COUNTDOWN AD INTERSTITIAL */}
                <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-400" />
                        <span>2. High-Converting Download Countdown Timer</span>
                      </h4>
                      <p className="text-xs text-slate-400">Shows a countdown timer with sponsor deal when a viewer clicks "Download Now".</p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={monetizationForm.countdown?.enabled}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          countdown: { ...monetizationForm.countdown, enabled: e.target.checked }
                        })}
                        className="w-4 h-4 rounded text-rose-600 bg-slate-900 border-slate-700"
                      />
                      <span className="text-xs font-semibold text-slate-300">Enable Countdown</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                        Countdown Seconds
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="15"
                        value={monetizationForm.countdown?.seconds || 5}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          countdown: { ...monetizationForm.countdown, seconds: parseInt(e.target.value) || 5 }
                        })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                        Sponsor Message / Promo Text
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Sponsored Deal: High-Performance Developer VPS (Free $200 Credit)"
                        value={monetizationForm.countdown?.bannerMessage || ''}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          countdown: { ...monetizationForm.countdown, bannerMessage: e.target.value }
                        })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Sponsor Target URL (Affiliate link or sponsor link)
                    </label>
                    <input
                      type="url"
                      placeholder="https://your-sponsor-or-affiliate-link.com"
                      value={monetizationForm.countdown?.bannerLink || ''}
                      onChange={(e) => setMonetizationForm({
                        ...monetizationForm,
                        countdown: { ...monetizationForm.countdown, bannerLink: e.target.value }
                      })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                {/* 3. AFFILIATE DEALS MANAGER */}
                <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Tag className="w-4 h-4 text-emerald-400" />
                        <span>3. Affiliate Recommendations & Deals Section</span>
                      </h4>
                      <p className="text-xs text-slate-400">Featured developer tools and discounts that earn you referral commission.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewAffModal(true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Deal</span>
                    </button>
                  </div>

                  {monetizationForm.affiliates && monetizationForm.affiliates.length > 0 ? (
                    <div className="space-y-2">
                      {monetizationForm.affiliates.map((aff) => (
                        <div key={aff.id} className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded">
                                {aff.badge}
                              </span>
                              <span className="text-xs font-bold text-white truncate">{aff.title}</span>
                              <span className="text-xs text-slate-500">({aff.partner})</span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">{aff.link}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAffiliate(aff.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-4 border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
                      No affiliate cards added. Click "Add Deal" to feature tools like hosting, VPN, or software.
                    </div>
                  )}
                </div>

                {/* 4. DONATIONS & BUY ME A COFFEE */}
                <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Coffee className="w-4 h-4 text-amber-400" />
                        <span>4. Channel Support & Donations (Buy Me a Coffee / Patreon / PayPal)</span>
                      </h4>
                      <p className="text-xs text-slate-400">Let viewers support your channel directly when downloading free files.</p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={monetizationForm.donations?.enabled}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          donations: { ...monetizationForm.donations, enabled: e.target.checked }
                        })}
                        className="w-4 h-4 rounded text-rose-600 bg-slate-900 border-slate-700"
                      />
                      <span className="text-xs font-semibold text-slate-300">Enable Support Button</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                        Donation URL (BuyMeACoffee, Patreon, or PayPal)
                      </label>
                      <input
                        type="url"
                        placeholder="https://buymeacoffee.com/yourname"
                        value={monetizationForm.donations?.url || ''}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          donations: { ...monetizationForm.donations, url: e.target.value }
                        })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                        Button Label
                      </label>
                      <input
                        type="text"
                        placeholder="Buy Me a Coffee ☕"
                        value={monetizationForm.donations?.label || ''}
                        onChange={(e) => setMonetizationForm({
                          ...monetizationForm,
                          donations: { ...monetizationForm.donations, label: e.target.value }
                        })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                </div>

                {monetizationSuccess && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    <span>Monetization settings successfully updated & live!</span>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-950 cursor-pointer"
                  >
                    Save Monetization Settings
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: SETTINGS */}
            {activeTab === 'settings' && (
              <form onSubmit={handleSettingsSubmit} className="space-y-5 max-w-2xl">
                <div>
                  <h3 className="text-base font-bold text-white">Channel & Website Branding</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Customize what viewers see on the homepage.</p>
                </div>

                {!storageStatus.hasKV && !storageStatus.hasGitHub && (
                  <div className="p-3.5 rounded-xl bg-sky-950/40 border border-sky-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <p className="text-xs text-sky-200">
                      💾 To make branding & tutorial edits permanent across site refreshes, connect <strong>GitHub Auto-Sync</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('storage')}
                      className="text-xs text-white bg-sky-600 hover:bg-sky-500 px-3.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0 transition-colors"
                    >
                      Connect GitHub Token →
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Site Title</label>
                  <input
                    type="text"
                    value={settingsForm.siteTitle || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, siteTitle: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Creator Name</label>
                    <input
                      type="text"
                      value={settingsForm.creatorName || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, creatorName: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Channel Handle</label>
                    <input
                      type="text"
                      value={settingsForm.channelName || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, channelName: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">YouTube Channel URL</label>
                  <input
                    type="url"
                    value={settingsForm.channelUrl || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, channelUrl: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Avatar / Profile Image URL</label>
                  <input
                    type="url"
                    value={settingsForm.avatarUrl || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, avatarUrl: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Bio / Channel Description</label>
                  <textarea
                    rows={2}
                    value={settingsForm.bio || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, bio: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Banner Announcement Message</label>
                  <input
                    type="text"
                    value={settingsForm.bannerAnnouncement || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, bannerAnnouncement: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Categories (comma separated)</label>
                  <input
                    type="text"
                    value={categoriesInput}
                    onChange={(e) => setCategoriesInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                {settingsSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    <span>Settings successfully saved!</span>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-950 cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {/* TAB 5: SECURITY */}
            {activeTab === 'security' && (
              <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
                <div>
                  <h3 className="text-base font-bold text-white">Change Admin Password</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Keep your admin dashboard secure.</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">Current Password</label>
                  <input
                    type="password"
                    required
                    value={pwdCurrent}
                    onChange={(e) => setPwdCurrent(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">New Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    value={pwdNew}
                    onChange={(e) => setPwdNew(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                {pwdMsg.text && (
                  <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                    pwdMsg.type === 'success'
                      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                      : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                  }`}>
                    {pwdMsg.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    <span>{pwdMsg.text}</span>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md cursor-pointer"
                  >
                    Update Password
                  </button>
                </div>
              </form>
            )}

            {/* TAB 6: CLOUD SYNC & PERMANENT STORAGE */}
            {activeTab === 'storage' && (
              <div className="space-y-8 max-w-2xl">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-sky-400" />
                    <span>Permanent Cloud Storage & Auto-Sync</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Keep your videos, downloads, settings, and changes permanent across all Vercel serverless restarts.
                  </p>
                </div>

                {/* Status Indicator */}
                <div className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  storageStatus.hasKV 
                    ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
                    : storageStatus.hasGitHub 
                    ? 'bg-sky-950/30 border-sky-800 text-sky-300'
                    : 'bg-amber-950/30 border-amber-800 text-amber-300'
                }`}>
                  {storageStatus.hasKV || storageStatus.hasGitHub ? (
                    <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider">
                      Current Storage Mode: {storageStatus.storageMode || (storageStatus.hasGitHub ? 'GitHub Auto-Sync' : (storageStatus.hasKV ? 'Vercel KV' : 'Serverless Local'))}
                    </p>
                    <p className="text-xs mt-1 opacity-90 leading-relaxed">
                      {storageStatus.hasKV 
                        ? 'Vercel KV is connected! All tutorial updates and edits are automatically saved to your cloud database in real-time.'
                        : storageStatus.hasGitHub 
                        ? 'GitHub Auto-Sync is active! Edits automatically commit directly to your GitHub repository and trigger permanent Vercel deployments.'
                        : 'Running in ephemeral mode. Serverless restarts will reload the base repository data. Enter your GitHub Token below to enable 1-click permanent cloud auto-sync!'}
                    </p>
                  </div>
                </div>

                {/* Section 1: GitHub Cloud Auto-Sync */}
                <form onSubmit={handleSyncGitHub} className="space-y-4 p-5 rounded-2xl bg-slate-950/60 border border-slate-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <GitBranch className="w-4 h-4 text-rose-400" />
                      <span>Option 1: GitHub Auto-Sync (Recommended & Free)</span>
                    </h4>
                    <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                      Zero Extra Hosting Cost
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    By providing a GitHub Personal Access Token, every time you add, edit, or delete a video or setting in this dashboard, it commits directly to your GitHub repository (<span className="text-slate-200 font-mono">data/db.json</span>) so your changes are 100% permanent and automatically deployed to Vercel.
                  </p>

                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        GitHub Repository
                      </label>
                      <input
                        type="text"
                        value={githubRepoInput}
                        onChange={(e) => setGithubRepoInput(e.target.value)}
                        placeholder="username/repo-name"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-slate-300">
                          GitHub Personal Access Token (PAT)
                        </label>
                        <a
                          href="https://github.com/settings/tokens/new?scopes=repo&description=JacquesTech+Resource+Hub"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                        >
                          <span>Generate Token on GitHub</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <input
                        type="password"
                        value={githubTokenInput}
                        onChange={(e) => setGithubTokenInput(e.target.value)}
                        placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Requires a classic token with <span className="text-slate-300 font-mono">repo</span> scope or a fine-grained token with Contents read & write.
                      </p>
                    </div>

                    {syncMsg.text && (
                      <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                        syncMsg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}>
                        {syncMsg.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                        <span>{syncMsg.text}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={syncLoading}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                      <span>{syncLoading ? 'Connecting & Committing...' : 'Save Token & Sync to GitHub Now'}</span>
                    </button>
                  </div>
                </form>

                {/* Section 2: Vercel KV Setup Instructions */}
                <div className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span>Option 2: Vercel KV Storage (Realtime Cloud Database)</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    If you prefer a direct cloud database with instant updates:
                  </p>
                  <ol className="list-decimal list-inside text-xs text-slate-300 space-y-1 pl-1">
                    <li>Go to your <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer" className="text-rose-400 underline">Vercel Project Dashboard</a>.</li>
                    <li>Click the <strong className="text-white">Storage</strong> tab at the top.</li>
                    <li>Click <strong className="text-white">Create Database</strong> and select <strong className="text-white">KV (Powered by Upstash)</strong>.</li>
                    <li>Click <strong className="text-white">Connect to Project</strong>. That's it! Vercel will automatically connect the cloud database.</li>
                  </ol>
                </div>

                {/* Section 3: Manual Export / Import Backup */}
                <div className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-amber-400" />
                    <span>Option 3: Manual Database Backup & Restore</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Download a full copy of your database file (<span className="font-mono text-slate-300">db.json</span>) to keep offline backups, or upload an updated file.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleExportDB}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 border border-slate-700 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                      <span>Download Backup (db.json)</span>
                    </button>

                    <label className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 border border-slate-700 transition-colors cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-sky-400" />
                      <span>Upload & Restore (db.json)</span>
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportDB}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>

      </div>

      {/* MODAL: ADD AFFILIATE DEAL */}
      {newAffModal && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-400" />
              <span>Add Affiliate Deal / Recommended Tool</span>
            </h4>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Deal Title</label>
              <input
                type="text"
                placeholder="e.g. Cloud Hosting & Free $200 Credits"
                value={newAffInput.title}
                onChange={(e) => setNewAffInput({ ...newAffInput, title: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Partner / Brand</label>
                <input
                  type="text"
                  placeholder="e.g. DigitalOcean, NordVPN"
                  value={newAffInput.partner}
                  onChange={(e) => setNewAffInput({ ...newAffInput, partner: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Badge Text</label>
                <input
                  type="text"
                  placeholder="e.g. 70% OFF, FREE CREDIT"
                  value={newAffInput.badge}
                  onChange={(e) => setNewAffInput({ ...newAffInput, badge: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Affiliate Referral URL</label>
              <input
                type="url"
                placeholder="https://your-affiliate-link.com"
                value={newAffInput.link}
                onChange={(e) => setNewAffInput({ ...newAffInput, link: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Brief Description</label>
              <textarea
                rows={2}
                placeholder="What makes this tool great for your tutorial viewers?"
                value={newAffInput.description}
                onChange={(e) => setNewAffInput({ ...newAffInput, description: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewAffModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddAffiliate}
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
              >
                Add Deal
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
