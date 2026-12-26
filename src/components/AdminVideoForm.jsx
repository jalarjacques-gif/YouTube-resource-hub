import React, { useState, useEffect, useRef } from 'react';
import {
  Upload, Plus, Trash2, Link as LinkIcon, FileText, Check, AlertCircle,
  Sparkles, ExternalLink, Camera, Wand2, Film, Image as ImageIcon,
  ArrowUp, ArrowDown, Key, Loader2, RefreshCw, Gift, Package
} from 'lucide-react';
import { extractYouTubeId, getYouTubeThumbnail } from '../utils/youtube';
import {
  formatSecToTimestamp,
  parseTimestampToSeconds,
  getVideoMetadata,
  captureFramesAtTimestamps,
  compressImageFileToDataUrl
} from '../utils/videoFrameExtractor';
import ResourceBadge from './ResourceBadge';

export default function AdminVideoForm({ initialData, categories, onSave, onCancel, token }) {
  const [formData, setFormData] = useState({
    postType: 'video', // 'video' | 'giveaway' | 'material'
    title: '',
    youtubeUrl: '',
    category: categories?.[0] || 'Tutorials',
    tags: '',
    description: '',
    thumbnailUrl: '',
    isPublished: true,
    featured: false,
    giveawayConfig: {
      licenseKey: '',
      expiresAt: '',
      licenseTerms: '1-Year Free License (Official Giveaway)',
      platform: 'Windows',
      officialUrl: ''
    },
    resources: [],
    steps: []
  });

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [newLinkModal, setNewLinkModal] = useState(false);
  const [linkInput, setLinkInput] = useState({
    title: '',
    url: '',
    type: 'LINK',
    size: 'Cloud',
    note: ''
  });

  // Step-by-Step Visual Guide & Auto-Extraction state
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('yt_hub_gemini_key') || '');
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [sectionCount, setSectionCount] = useState(6);
  const [extractingSteps, setExtractingSteps] = useState(false);
  const [stepStatus, setStepStatus] = useState({ text: '', type: '' });
  const [localVideoUrl, setLocalVideoUrl] = useState('');
  const [localVideoName, setLocalVideoName] = useState('');
  const [localVideoDuration, setLocalVideoDuration] = useState(0);
  const [captureProgress, setCaptureProgress] = useState({ active: false, current: 0, total: 0, label: '' });
  const localVideoInputRef = useRef(null);
  const [pullingMeta, setPullingMeta] = useState(false);
  const [metaStatus, setMetaStatus] = useState({ text: '', type: '' });

  useEffect(() => {
    return () => {
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
      }
    };
  }, [localVideoUrl]);

  useEffect(() => {
    if (initialData) {
      setFormData({
        postType: 'video',
        ...initialData,
        giveawayConfig: {
          licenseKey: '',
          expiresAt: '',
          licenseTerms: '1-Year Free License (Official Giveaway)',
          platform: 'Windows',
          officialUrl: '',
          ...(initialData.giveawayConfig || {})
        },
        tags: Array.isArray(initialData.tags) ? initialData.tags.join(', ') : (initialData.tags || ''),
        resources: initialData.resources || [],
        steps: initialData.steps || []
      });
    }
  }, [initialData]);

  const handleGeminiKeyChange = (val) => {
    setGeminiApiKey(val);
    if (val.trim()) {
      localStorage.setItem('yt_hub_gemini_key', val.trim());
    } else {
      localStorage.removeItem('yt_hub_gemini_key');
    }
  };

  // Upload compressed step screenshot to backend (GitHub / KV / fallback)
  const uploadStepImageDataUrl = async (dataUrl, filename = 'step') => {
    const ghToken = localStorage.getItem('yt_hub_github_token') || '';
    const res = await fetch('/api/upload-step-image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...(ghToken ? { 'x-github-token': ghToken } : {})
      },
      body: JSON.stringify({ imageBase64: dataUrl, filename })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Failed to upload screenshot');
    return json.url;
  };

  // Helper: Capture screenshots for given steps using an already-loaded local video Object URL
  const captureAndAttachScreenshots = async (objectUrl, currentSteps, labelPrefix = 'Capturing step') => {
    if (!objectUrl || !currentSteps.length) return currentSteps;
    setCaptureProgress({ active: true, current: 0, total: currentSteps.length, label: 'Reading video frames...' });

    const timestamps = currentSteps.map((st, idx) =>
      st.timestampSeconds !== undefined
        ? Number(st.timestampSeconds) || 0
        : parseTimestampToSeconds(st.timestamp) || idx * 10
    );

    const frames = await captureFramesAtTimestamps(objectUrl, timestamps, (curr, total) => {
      setCaptureProgress({ active: true, current: curr, total, label: `${labelPrefix} ${curr} of ${total}...` });
    });

    const updatedSteps = [...currentSteps];
    for (let i = 0; i < frames.length; i++) {
      setCaptureProgress({ active: true, current: i + 1, total: frames.length, label: `Saving screenshot ${i + 1} of ${frames.length}...` });
      try {
        const uploadedUrl = await uploadStepImageDataUrl(frames[i].imageBase64, `step-${i + 1}`);
        updatedSteps[i] = {
          ...updatedSteps[i],
          screenshotUrl: uploadedUrl,
          timestamp: updatedSteps[i].timestamp || frames[i].timestamp,
          timestampSeconds: updatedSteps[i].timestampSeconds ?? frames[i].timestampSeconds
        };
      } catch (err) {
        // Fallback to inline compressed preview if upload failed
        updatedSteps[i] = {
          ...updatedSteps[i],
          screenshotUrl: frames[i].imageBase64
        };
      }
    }

    setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
    return updatedSteps;
  };

  // Auto-Extract Steps from YouTube (Gemini AI or Description Chapters)
  const handleAutoExtractSteps = async () => {
    if (!formData.youtubeUrl) {
      setStepStatus({ text: 'Please paste your YouTube Video URL at the top first.', type: 'error' });
      return;
    }

    setExtractingSteps(true);
    setStepStatus({ text: 'Analyzing video and extracting step-by-step guide...', type: 'info' });

    try {
      const res = await fetch('/api/admin/extract-steps', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          youtubeUrl: formData.youtubeUrl,
          title: formData.title,
          description: formData.description,
          geminiApiKey: geminiApiKey.trim(),
          stepCount: sectionCount
        })
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.needsGeminiKey) setShowAiSettings(true);
        throw new Error(data.error || 'Could not extract steps');
      }

      let nextSteps = (data.steps || []).map((st, idx) => ({
        ...st,
        id: st.id || `step-${Date.now()}-${idx}`,
        stepNumber: idx + 1,
        screenshotUrl: formData.steps?.[idx]?.screenshotUrl || st.screenshotUrl || ''
      }));

      // If local MP4 is already loaded, auto-capture exact frames for every extracted timestamp!
      if (localVideoUrl && nextSteps.length > 0) {
        nextSteps = await captureAndAttachScreenshots(localVideoUrl, nextSteps, 'Auto-capturing screenshot');
      }

      setFormData((prev) => ({
        ...prev,
        title: prev.title || data.title || '',
        description: prev.description || data.overview || '',
        steps: nextSteps
      }));

      const captureHint = localVideoUrl
        ? `and captured ${nextSteps.length} screenshots from your video!`
        : 'Now select your local video file (.mp4) below to auto-capture exact screenshots for every step.';

      setStepStatus({
        text: data.warning
          ? `${data.warning} (${nextSteps.length} steps ready)`
          : `Extracted ${nextSteps.length} tutorial steps (${data.source === 'gemini-video' ? 'AI Video Analysis' : 'Chapters'}) ${captureHint}`,
        type: 'success'
      });
    } catch (err) {
      setStepStatus({ text: err.message, type: 'error' });
    } finally {
      setExtractingSteps(false);
    }
  };

  // Local Video File Selected -> Auto-capture frames (and describe with Gemini if empty & key set)
  const handleLocalVideoSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (localVideoUrl) {
      URL.revokeObjectURL(localVideoUrl);
    }

    const objUrl = URL.createObjectURL(file);
    setLocalVideoUrl(objUrl);
    setLocalVideoName(file.name);
    setStepStatus({ text: `Loaded "${file.name}" locally. Preparing screenshot capture...`, type: 'info' });

    try {
      const meta = await getVideoMetadata(objUrl);
      const duration = meta.duration || 60;
      setLocalVideoDuration(duration);

      if (formData.steps.length > 0) {
        // Steps already exist (from AI / Chapters / manual) -> capture at those exact timestamps
        const updatedSteps = await captureAndAttachScreenshots(objUrl, formData.steps, 'Capturing step');
        setFormData((prev) => ({ ...prev, steps: updatedSteps }));
        setStepStatus({
          text: `Captured ${updatedSteps.length} screenshots matching your step timestamps! You can adjust any timestamp & click Capture again if needed.`,
          type: 'success'
        });
      } else {
        // Divide video evenly from start screen to end screen into `sectionCount` pieces
        const count = sectionCount;
        const timestamps = [];
        for (let i = 0; i < count; i++) {
          const ratio = count === 1 ? 0.1 : (0.04 + (0.90 * i) / (count - 1));
          timestamps.push(Math.floor(duration * ratio));
        }

        setCaptureProgress({ active: true, current: 0, total: count, label: 'Extracting video screens...' });
        const rawFrames = await captureFramesAtTimestamps(objUrl, timestamps, (curr, total) => {
          setCaptureProgress({ active: true, current: curr, total, label: `Capturing section ${curr} of ${total}...` });
        });

        // If Gemini key is configured (either in browser or potentially on server), try AI description of frames!
        let describedSteps = null;
        if (geminiApiKey.trim()) {
          try {
            setCaptureProgress({ active: true, current: count, total: count, label: 'AI is reading screenshots & writing steps...' });
            const aiRes = await fetch('/api/admin/extract-steps', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                youtubeUrl: formData.youtubeUrl,
                title: formData.title,
                description: formData.description,
                geminiApiKey: geminiApiKey.trim(),
                capturedFrames: rawFrames
              })
            });
            if (aiRes.ok) {
              const aiJson = await aiRes.json();
              if (Array.isArray(aiJson.steps) && aiJson.steps.length > 0) {
                describedSteps = aiJson.steps;
                if (!formData.title && aiJson.title) {
                  setFormData((prev) => ({ ...prev, title: aiJson.title }));
                }
                if (!formData.description && aiJson.overview) {
                  setFormData((prev) => ({ ...prev, description: aiJson.overview }));
                }
              }
            }
          } catch {}
        }

        // Upload each frame permanently to /api/upload-step-image
        const finalSteps = [];
        for (let i = 0; i < rawFrames.length; i++) {
          setCaptureProgress({ active: true, current: i + 1, total: rawFrames.length, label: `Saving screenshot ${i + 1} of ${rawFrames.length}...` });
          let imgUrl = rawFrames[i].imageBase64;
          try {
            imgUrl = await uploadStepImageDataUrl(rawFrames[i].imageBase64, `step-${i + 1}`);
          } catch {}

          const aiStep = describedSteps?.[i];
          finalSteps.push({
            id: `step-${Date.now()}-${i}`,
            stepNumber: i + 1,
            timestamp: rawFrames[i].timestamp,
            timestampSeconds: rawFrames[i].timestampSeconds,
            title: aiStep?.title || `Step ${i + 1} (${rawFrames[i].timestamp})`,
            description: aiStep?.description || '',
            screenshotUrl: imgUrl
          });
        }

        setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
        setFormData((prev) => ({ ...prev, steps: finalSteps }));
        setStepStatus({
          text: describedSteps
            ? `Automatically divided video into ${finalSteps.length} screenshots AND generated step instructions with AI!`
            : `Divided video into ${finalSteps.length} screenshots from start to finish! Add descriptions underneath each image or paste a Gemini API key to auto-write them.`,
          type: 'success'
        });
      }
    } catch (err) {
      setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
      setStepStatus({ text: err.message || 'Could not process local video file', type: 'error' });
    }
  };

  // Re-capture ALL existing steps from currently loaded local video
  const handleRecaptureAllFromLocal = async () => {
    if (!localVideoUrl || formData.steps.length === 0) return;
    try {
      const updated = await captureAndAttachScreenshots(localVideoUrl, formData.steps, 'Re-capturing step');
      setFormData((prev) => ({ ...prev, steps: updated }));
      setStepStatus({ text: `Re-captured ${updated.length} step screenshots successfully.`, type: 'success' });
    } catch (err) {
      setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
      setStepStatus({ text: err.message, type: 'error' });
    }
  };

  // Re-capture single step frame at its current timestamp
  const handleRecaptureSingleStep = async (idx) => {
    if (!localVideoUrl) return;
    const step = formData.steps[idx];
    if (!step) return;
    const sec = parseTimestampToSeconds(step.timestamp);
    setCaptureProgress({ active: true, current: 1, total: 1, label: `Capturing frame at ${step.timestamp}...` });
    try {
      const [frame] = await captureFramesAtTimestamps(localVideoUrl, [sec]);
      const url = await uploadStepImageDataUrl(frame.imageBase64, `step-${idx + 1}`);
      setFormData((prev) => {
        const next = [...prev.steps];
        next[idx] = { ...next[idx], screenshotUrl: url, timestampSeconds: sec };
        return { ...prev, steps: next };
      });
      setStepStatus({ text: `Updated Step ${idx + 1} screenshot at ${step.timestamp}.`, type: 'success' });
    } catch (err) {
      setStepStatus({ text: 'Frame capture error: ' + err.message, type: 'error' });
    } finally {
      setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
    }
  };

  // Upload custom screenshot image for a single step
  const handleSingleStepImageUpload = async (idx, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      setCaptureProgress({ active: true, current: 1, total: 1, label: `Uploading image for Step ${idx + 1}...` });
      const dataUrl = await compressImageFileToDataUrl(file);
      const url = await uploadStepImageDataUrl(dataUrl, `step-${idx + 1}`);
      setFormData((prev) => {
        const next = [...prev.steps];
        next[idx] = { ...next[idx], screenshotUrl: url };
        return { ...prev, steps: next };
      });
    } catch (err) {
      setStepStatus({ text: 'Image upload failed: ' + err.message, type: 'error' });
    } finally {
      setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
    }
  };

  // Paste screenshot directly from clipboard (e.g. Win+Shift+S -> Ctrl+V) into a step card
  const handlePasteStepImage = async (idx, e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        try {
          setCaptureProgress({ active: true, current: 1, total: 1, label: `Saving pasted screenshot for Step ${idx + 1}...` });
          const dataUrl = await compressImageFileToDataUrl(file);
          const url = await uploadStepImageDataUrl(dataUrl, `step-${idx + 1}`);
          setFormData((prev) => {
            const next = [...prev.steps];
            next[idx] = { ...next[idx], screenshotUrl: url };
            return { ...prev, steps: next };
          });
          setStepStatus({ text: `Pasted & saved screenshot for Step ${idx + 1}.`, type: 'success' });
        } catch (err) {
          setStepStatus({ text: 'Paste upload failed: ' + err.message, type: 'error' });
        } finally {
          setCaptureProgress({ active: false, current: 0, total: 0, label: '' });
        }
        break;
      }
    }
  };

  const handleAddEmptyStep = () => {
    setFormData((prev) => {
      const nextNum = prev.steps.length + 1;
      return {
        ...prev,
        steps: [
          ...prev.steps,
          {
            id: `step-${Date.now()}-${nextNum}`,
            stepNumber: nextNum,
            timestamp: '00:00',
            timestampSeconds: 0,
            title: `Step ${nextNum}`,
            description: '',
            screenshotUrl: ''
          }
        ]
      };
    });
  };

  const handleUpdateStep = (idx, field, value) => {
    setFormData((prev) => {
      const next = [...prev.steps];
      const updated = { ...next[idx], [field]: value };
      if (field === 'timestamp') {
        updated.timestampSeconds = parseTimestampToSeconds(value);
      }
      next[idx] = updated;
      return { ...prev, steps: next };
    });
  };

  const handleMoveStep = (idx, direction) => {
    setFormData((prev) => {
      const target = idx + direction;
      if (target < 0 || target >= prev.steps.length) return prev;
      const next = [...prev.steps];
      [next[idx], next[target]] = [next[target], next[idx]];
      return {
        ...prev,
        steps: next.map((s, i) => ({ ...s, stepNumber: i + 1 }))
      };
    });
  };

  const handleRemoveStep = (idx) => {
    setFormData((prev) => ({
      ...prev,
      steps: prev.steps
        .filter((_, i) => i !== idx)
        .map((s, i) => ({ ...s, stepNumber: i + 1 }))
    }));
  };

  // When YouTube URL changes, auto populate thumbnail and try to suggest title if empty
  const handleYoutubeUrlChange = (url) => {
    const ytId = extractYouTubeId(url);
    const updates = { youtubeUrl: url };
    if (ytId && (!formData.thumbnailUrl || formData.thumbnailUrl.includes('img.youtube.com'))) {
      updates.thumbnailUrl = getYouTubeThumbnail(ytId);
    }
    setFormData((prev) => ({ ...prev, ...updates }));
  };

  // Upload file (PDF, ZIP, CODE, etc.)
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError('');

    const bodyData = new FormData();
    bodyData.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: bodyData
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      // Append new resource
      const newResource = {
        id: `res-${Date.now()}`,
        title: file.name.replace(/\.[^/.]+$/, ''), // Clean title
        type: data.file.type,
        isExternal: false,
        url: data.file.url,
        size: data.file.size,
        note: `Direct download (${file.name})`,
        downloads: 0
      };

      setFormData((prev) => ({
        ...prev,
        resources: [...prev.resources, newResource]
      }));
    } catch (err) {
      setUploadError(err.message || 'File upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // Add external link resource
  const handleAddExternalLink = () => {
    if (!linkInput.title || !linkInput.url) return;

    const newResource = {
      id: `res-${Date.now()}`,
      title: linkInput.title,
      type: linkInput.type || 'LINK',
      isExternal: true,
      url: linkInput.url,
      size: linkInput.size || 'Direct Link',
      note: linkInput.note || '',
      downloads: 0
    };

    setFormData((prev) => ({
      ...prev,
      resources: [...prev.resources, newResource]
    }));

    setLinkInput({ title: '', url: '', type: 'LINK', size: 'Cloud', note: '' });
    setNewLinkModal(false);
  };

  const handleRemoveResource = (index) => {
    setFormData((prev) => ({
      ...prev,
      resources: prev.resources.filter((_, i) => i !== index)
    }));
  };

  // Pull cover image, title & description automatically from a Giveaway / Software page URL
  const handlePullUrlMeta = async (targetUrl) => {
    const cleanUrl = (targetUrl || formData.giveawayConfig?.officialUrl || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setMetaStatus({ text: 'Paste a valid https:// giveaway URL first.', type: 'error' });
      return;
    }

    setPullingMeta(true);
    setMetaStatus({ text: 'Fetching cover image & details from link...', type: 'info' });
    try {
      const res = await fetch('/api/admin/fetch-url-meta', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ url: cleanUrl })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not pull details');

      setFormData((prev) => ({
        ...prev,
        thumbnailUrl: data.imageUrl || prev.thumbnailUrl,
        title: prev.title || data.title || '',
        description: prev.description || data.description || ''
      }));

      if (data.imageUrl) {
        setMetaStatus({ text: 'Pulled cover image & details from the giveaway page!', type: 'success' });
      } else {
        setMetaStatus({ text: 'Page loaded, but no cover image meta tag was found. You can paste an image URL or Ctrl+V an image into Thumbnail Preview.', type: 'error' });
      }
    } catch (err) {
      setMetaStatus({ text: err.message, type: 'error' });
    } finally {
      setPullingMeta(false);
    }
  };

  // Upload or paste custom thumbnail image
  const handleThumbnailUpload = async (file) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const url = await uploadStepImageDataUrl(dataUrl, 'thumb');
      setFormData((prev) => ({ ...prev, thumbnailUrl: url }));
    } catch (err) {
      setMetaStatus({ text: 'Thumbnail upload failed: ' + err.message, type: 'error' });
    }
  };

  const handleThumbnailPaste = async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await handleThumbnailUpload(file);
        break;
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title) return;
    if (formData.postType === 'video' && !formData.youtubeUrl) return;

    onSave({
      ...formData,
      tags: formData.tags.split(',').map((t) => t.trim()).filter(Boolean)
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">

      {/* Post Type Selector */}
      <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5">
        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
          What Are You Publishing?
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { id: 'video', label: 'Video Tutorial', desc: 'YouTube video + visual steps + files', Icon: Film, color: 'rose' },
            { id: 'giveaway', label: 'Software Giveaway', desc: 'Free license key / promo deal + download', Icon: Gift, color: 'emerald' },
            { id: 'material', label: 'Download Material', desc: 'Standalone APK, EXE, ZIP, PDF or link', Icon: Package, color: 'sky' }
          ].map(({ id, label, desc, Icon, color }) => {
            const active = formData.postType === id;
            const activeClasses = color === 'emerald'
              ? 'bg-emerald-500/15 border-emerald-500/60 text-white'
              : color === 'sky'
              ? 'bg-sky-500/15 border-sky-500/60 text-white'
              : 'bg-rose-500/15 border-rose-500/60 text-white';
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, postType: id }))}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  active ? activeClasses : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </div>
                <p className="text-[11px] opacity-80 mt-1">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Giveaway Config Panel (Only shown when Software Giveaway is selected) */}
      {formData.postType === 'giveaway' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-950/20 border border-emerald-800/50 space-y-4">
          <h4 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
            <Gift className="w-4 h-4" />
            <span>Software Giveaway &amp; License Details</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                License Key / Promo Code (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. AOMEI-FREE-2026-XXXX"
                value={formData.giveawayConfig?.licenseKey || ''}
                onChange={(e) => setFormData((prev) => ({
                  ...prev,
                  giveawayConfig: { ...(prev.giveawayConfig || {}), licenseKey: e.target.value }
                }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-emerald-300 placeholder-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={formData.giveawayConfig?.expiresAt || ''}
                onChange={(e) => setFormData((prev) => ({
                  ...prev,
                  giveawayConfig: { ...(prev.giveawayConfig || {}), expiresAt: e.target.value }
                }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                License Terms
              </label>
              <input
                type="text"
                placeholder="e.g. 1-Year Free License, No Free Upgrades"
                value={formData.giveawayConfig?.licenseTerms || ''}
                onChange={(e) => setFormData((prev) => ({
                  ...prev,
                  giveawayConfig: { ...(prev.giveawayConfig || {}), licenseTerms: e.target.value }
                }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                Platform / OS
              </label>
              <input
                type="text"
                placeholder="e.g. Windows 10/11, Android, macOS"
                value={formData.giveawayConfig?.platform || ''}
                onChange={(e) => setFormData((prev) => ({
                  ...prev,
                  giveawayConfig: { ...(prev.giveawayConfig || {}), platform: e.target.value }
                }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                Official Giveaway / Promo Registration URL (Optional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  placeholder="https://www.giveawayoftheday.com/..."
                  value={formData.giveawayConfig?.officialUrl || ''}
                  onChange={(e) => setFormData((prev) => ({
                    ...prev,
                    giveawayConfig: { ...(prev.giveawayConfig || {}), officialUrl: e.target.value }
                  }))}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={pullingMeta}
                  onClick={() => handlePullUrlMeta(formData.giveawayConfig?.officialUrl)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                >
                  {pullingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                  <span>{pullingMeta ? 'Pulling...' : 'Pull Image & Info'}</span>
                </button>
              </div>
              {metaStatus.text && (
                <p className={`text-[11px] mt-1.5 ${
                  metaStatus.type === 'success' ? 'text-emerald-400' : metaStatus.type === 'error' ? 'text-rose-400' : 'text-sky-400'
                }`}>
                  {metaStatus.text}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* YouTube URL & Thumbnail */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              YouTube Video URL {formData.postType === 'video' ? <span className="text-rose-500">*</span> : <span className="text-slate-500">(Optional)</span>}
            </label>
            <input
              type="text"
              required={formData.postType === 'video'}
              placeholder="e.g. https://www.youtube.com/watch?v=dQw4w9WgXcQ"
              value={formData.youtubeUrl}
              onChange={(e) => handleYoutubeUrlChange(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {formData.postType === 'video'
                ? 'Paste standard watch link, youtu.be short link, or Shorts URL.'
                : 'Optional: Attach a YouTube walkthrough video if you have one, or leave blank.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              {formData.postType === 'giveaway' ? 'Software / Giveaway Title' : formData.postType === 'material' ? 'Material / Download Title' : 'Video Title'} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Python Automation Tutorial - 5 Practical Scripts"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 font-semibold"
            />
          </div>
        </div>

        {/* Thumbnail Preview + Manual URL / Upload / Paste */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Cover Image / Thumbnail
          </label>
          <div
            onPaste={handleThumbnailPaste}
            tabIndex={0}
            className="aspect-video rounded-xl border border-slate-800 focus:border-rose-500 focus:outline-none bg-slate-950 overflow-hidden relative flex items-center justify-center group"
          >
            {formData.thumbnailUrl ? (
              <img
                src={formData.thumbnailUrl}
                alt="Thumbnail"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[11px] text-slate-500 text-center px-3">
                Auto-loads from YouTube/Giveaway URL, upload below, or click &amp; press Ctrl+V
              </span>
            )}
            <label className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/90 hover:bg-rose-600 text-white text-[10px] font-semibold border border-slate-700 cursor-pointer transition-colors">
              <Upload className="w-3 h-3" />
              <span>Upload</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleThumbnailUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <input
            type="text"
            placeholder="Or paste image URL (https://...)"
            value={formData.thumbnailUrl}
            onChange={(e) => setFormData({ ...formData, thumbnailUrl: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-300 placeholder-slate-600 focus:outline-none focus:border-rose-500"
          />
        </div>
      </div>

      {/* Category & Tags */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
            Category
          </label>
          <select
            value={formData.category}
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
          >
            {categories.filter((c) => c !== 'All').map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
            Tags (comma separated)
          </label>
          <input
            type="text"
            placeholder="React, Next.js, PDF, Source Code"
            value={formData.tags}
            onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
          />
        </div>
      </div>

      {/* Description */}
      <div>
        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
          Description & Notes for Viewers
        </label>
        <textarea
          rows={3}
          placeholder="Detailed notes, installation instructions, or overview of the resources..."
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
        />
      </div>

      {/* Step-by-Step Visual Guide Builder (Auto-Screenshots + AI Steps) */}
      <div className="pt-5 border-t border-slate-800 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-rose-400" />
              <span>Step-by-Step Visual Guide (Screenshots + Instructions)</span>
              <span className="text-xs text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded font-mono">
                {formData.steps.length} Steps
              </span>
            </h4>
            <p className="text-xs text-slate-400 mt-1">
              Automatically extract steps from your YouTube video and capture screenshots from your local video file (start screen to end screen). Viewers see these steps at the top of the tutorial.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAiSettings((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              geminiApiKey
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>{geminiApiKey ? 'Gemini AI Key Saved' : 'Setup AI Key (Optional)'}</span>
          </button>
        </div>

        {/* Inline Gemini AI Key Panel */}
        {showAiSettings && (
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Google Gemini API Key (For Automatic Video & Screenshot Analysis)</span>
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
              >
                <span>Get Free Key on Google AI Studio</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <input
              type="password"
              value={geminiApiKey}
              onChange={(e) => handleGeminiKeyChange(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
            />
            <p className="text-[11px] text-slate-500">
              Saved securely in your browser session (never exposed publicly or committed to GitHub).
            </p>
          </div>
        )}

        {/* Automatic Action Bar */}
        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800/90 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Step 1: AI / Chapter Extractor */}
            <button
              type="button"
              disabled={extractingSteps || captureProgress.active}
              onClick={handleAutoExtractSteps}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
            >
              {extractingSteps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              <span>{extractingSteps ? 'Extracting Steps...' : '1. Auto-Extract Steps from YouTube'}</span>
            </button>

            {/* Step 2: Local MP4 Frame Capture */}
            <input
              ref={localVideoInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleLocalVideoSelect}
            />
            <button
              type="button"
              disabled={extractingSteps || captureProgress.active}
              onClick={() => localVideoInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-sky-950/40 transition-all cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              <span>{localVideoUrl ? 'Change Local Video (.mp4)' : '2. Auto-Capture Screenshots from .mp4'}</span>
            </button>

            {localVideoUrl && formData.steps.length > 0 && (
              <button
                type="button"
                disabled={captureProgress.active}
                onClick={handleRecaptureAllFromLocal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                <span>Re-capture All Frames</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-[11px] text-slate-400">Sections:</span>
              <select
                value={sectionCount}
                onChange={(e) => setSectionCount(Number(e.target.value))}
                className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-rose-500"
              >
                <option value={4}>4 Steps</option>
                <option value={6}>6 Steps</option>
                <option value={8}>8 Steps</option>
                <option value={10}>10 Steps</option>
                <option value={12}>12 Steps</option>
              </select>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            <strong className="text-slate-200">How Screenshots Work:</strong> Button <span className="text-rose-400 font-semibold">1. Auto-Extract Steps</span> pulls the step text &amp; timestamps from YouTube (YouTube blocks external sites from cutting images directly from its player). Then click <span className="text-sky-400 font-semibold">2. Auto-Capture Screenshots from .mp4</span> to pick your local video file — your browser automatically cuts crisp screenshots for every step (the video is never uploaded). You can also click any step box and press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[10px]">Ctrl+V</kbd> to paste a snip directly!
            {localVideoName && (
              <span className="block mt-1 text-emerald-400 font-mono">
                Loaded locally: {localVideoName} ({formatSecToTimestamp(localVideoDuration)})
              </span>
            )}
          </p>

          {/* Progress bar during capture */}
          {captureProgress.active && (
            <div className="p-3 rounded-xl bg-slate-900 border border-sky-500/30 space-y-2">
              <div className="flex items-center justify-between text-xs text-sky-300 font-medium">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {captureProgress.label}
                </span>
                <span className="font-mono">{captureProgress.current}/{captureProgress.total}</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${captureProgress.total ? Math.round((captureProgress.current / captureProgress.total) * 100) : 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Status Message */}
          {stepStatus.text && (
            <div className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
              stepStatus.type === 'success'
                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                : stepStatus.type === 'error'
                ? 'bg-rose-500/10 text-rose-300 border border-rose-500/20'
                : 'bg-sky-500/10 text-sky-300 border border-sky-500/20'
            }`}>
              {stepStatus.type === 'success' ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{stepStatus.text}</span>
            </div>
          )}
        </div>

        {/* Editable Step Cards */}
        {formData.steps.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formData.steps.map((step, idx) => (
              <div
                key={step.id || idx}
                onPaste={(e) => handlePasteStepImage(idx, e)}
                tabIndex={0}
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 focus:border-sky-500/60 focus:outline-none space-y-3 flex flex-col"
              >
                {/* Card Header: Step # + Reorder + Delete */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/30">
                      Step {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={step.timestamp || '00:00'}
                      onChange={(e) => handleUpdateStep(idx, 'timestamp', e.target.value)}
                      title="Timestamp (MM:SS)"
                      className="w-16 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono text-sky-400 text-center focus:outline-none focus:border-sky-500"
                    />
                    {localVideoUrl && (
                      <button
                        type="button"
                        onClick={() => handleRecaptureSingleStep(idx)}
                        title="Capture frame at this timestamp from local video"
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-sky-500/20 text-sky-400 border border-slate-800 transition-colors cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveStep(idx, -1)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === formData.steps.length - 1}
                      onClick={() => handleMoveStep(idx, 1)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(idx)}
                      className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Delete Step"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Screenshot Preview + Upload Overlay */}
                <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center group">
                  {step.screenshotUrl ? (
                    <img
                      src={step.screenshotUrl}
                      alt={step.title || `Step ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center px-4 text-slate-500">
                      <ImageIcon className="w-7 h-7 mx-auto mb-1 opacity-60" />
                      <p className="text-[11px] font-medium text-slate-400">No screenshot yet</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Select .mp4 above, Upload Image, or Ctrl+V here</p>
                    </div>
                  )}

                  <label className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950/90 hover:bg-rose-600 text-white text-[11px] font-semibold border border-slate-700/80 backdrop-blur shadow cursor-pointer transition-colors">
                    <Upload className="w-3 h-3" />
                    <span>{step.screenshotUrl ? 'Replace' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleSingleStepImageUpload(idx, e)}
                    />
                  </label>
                </div>

                {/* Step Title & Instructions Underneath Screenshot */}
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder={`Step ${idx + 1} title (e.g. Open Settings Menu)`}
                    value={step.title || ''}
                    onChange={(e) => handleUpdateStep(idx, 'title', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                  />
                  <textarea
                    rows={2}
                    placeholder="Describe what to click or configure on this screen..."
                    value={step.description || ''}
                    onChange={(e) => handleUpdateStep(idx, 'description', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 placeholder-slate-600 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
            No visual steps added yet. Use <span className="text-slate-300 font-semibold">Auto-Extract Steps</span> or select your <span className="text-slate-300 font-semibold">.mp4</span> file above, or add steps manually below.
          </div>
        )}

        <div className="flex justify-start">
          <button
            type="button"
            onClick={handleAddEmptyStep}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-rose-400" />
            <span>Add Manual Step</span>
          </button>
        </div>
      </div>

      {/* Attachments & Resources Section */}
      <div className="pt-4 border-t border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
              <span>Attached Resources</span>
              <span className="text-xs text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded font-mono">
                {formData.resources.length}
              </span>
            </h4>
            <p className="text-xs text-slate-400">
              Upload local PDFs & ZIPs, or add Google Drive, Dropbox, & GitHub download links.
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-400 font-medium">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Recommended: Use Google Drive, Dropbox, or GitHub links for 100% permanent, fast, and free downloads.</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* File Upload Button */}
            <label className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer transition-colors ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>{uploading ? 'Uploading...' : 'Upload File (ZIP/APK/EXE/PDF)'}</span>
              <input
                type="file"
                className="hidden"
                onChange={handleFileUpload}
                accept=".pdf,.zip,.rar,.7z,.tar,.gz,.apk,.exe,.msi,.dmg,.js,.py,.txt,.doc,.docx"
              />
            </label>

            {/* Cloud Link Button */}
            <button
              type="button"
              onClick={() => setNewLinkModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer transition-colors"
            >
              <LinkIcon className="w-3.5 h-3.5 text-sky-400" />
              <span>Add External Link</span>
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Resource List */}
        {formData.resources.length > 0 ? (
          <div className="space-y-2.5">
            {formData.resources.map((res, idx) => (
              <div
                key={res.id || idx}
                className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ResourceBadge type={res.type} size={res.size} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{res.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {res.isExternal ? `Link: ${res.url}` : `Uploaded: ${res.url}`}
                      {res.note ? ` • ${res.note}` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveResource(idx)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Remove resource"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
            No resources attached yet. Click above to upload a file or add a cloud link.
          </div>
        )}
      </div>

      {/* Visibility Options */}
      <div className="flex flex-wrap items-center gap-6 pt-4 border-t border-slate-800">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={formData.isPublished}
            onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
            className="w-4 h-4 rounded text-rose-600 bg-slate-950 border-slate-700"
          />
          <span>Published (Visible to viewers)</span>
        </label>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={formData.featured}
            onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
            className="w-4 h-4 rounded text-rose-600 bg-slate-950 border-slate-700"
          />
          <span>Featured Video (Star badge)</span>
        </label>
      </div>

      {/* Submit / Cancel Buttons */}
      <div className="flex items-center justify-end gap-3 pt-6 border-t border-slate-800">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 border border-slate-700 transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-950/50 transition-all cursor-pointer"
        >
          {initialData ? 'Update Video & Resources' : 'Publish Video & Resources'}
        </button>
      </div>

      {/* Add External Link Modal */}
      {newLinkModal && (
        <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-sky-400" />
              <span>Add Cloud / External Download Link</span>
            </h4>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Resource Title</label>
              <input
                type="text"
                placeholder="e.g. Google Drive Full Project ZIP, GitHub Repo"
                value={linkInput.title}
                onChange={(e) => setLinkInput({ ...linkInput, title: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Target Download URL</label>
              <input
                type="url"
                placeholder="https://drive.google.com/... or https://github.com/..."
                value={linkInput.url}
                onChange={(e) => setLinkInput({ ...linkInput, url: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Type</label>
                <select
                  value={linkInput.type}
                  onChange={(e) => setLinkInput({ ...linkInput, type: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="LINK">LINK (Web / Cloud)</option>
                  <option value="APK">APK (Android App)</option>
                  <option value="EXE">EXE (Windows Installer)</option>
                  <option value="ZIP">ZIP Archive</option>
                  <option value="PDF">PDF Document</option>
                  <option value="CODE">CODE Repository</option>
                  <option value="DOC">Document / Notes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Display Size / Info</label>
                <input
                  type="text"
                  placeholder="e.g. 15 MB, Cloud, Free"
                  value={linkInput.size}
                  onChange={(e) => setLinkInput({ ...linkInput, size: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Extra Note (Optional)</label>
              <input
                type="text"
                placeholder="e.g. No signup required, password: 123"
                value={linkInput.note}
                onChange={(e) => setLinkInput({ ...linkInput, note: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewLinkModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddExternalLink}
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-sky-600 hover:bg-sky-500"
              >
                Attach Link
              </button>
            </div>
          </div>
        </div>
      )}

    </form>
  );
}
