import React, { useState, useEffect, useRef } from 'react';
import {
  X, ExternalLink, Share2, Check, Download, Maximize2, Minimize2,
  Camera, Play, ArrowDown, ZoomIn
} from 'lucide-react';
import YoutubeIcon from './YoutubeIcon';
import { getYouTubeEmbedUrl } from '../utils/youtube';
import ResourceBadge from './ResourceBadge';
import AdBanner from './AdBanner';

export default function VideoModal({ video, monetization, onClose, onStartDownload }) {
  const [copied, setCopied] = useState(false);
  const [startAtSeconds, setStartAtSeconds] = useState(0);
  const [autoplayVideo, setAutoplayVideo] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomedStep, setZoomedStep] = useState(null);

  const containerRef = useRef(null);
  const videoSectionRef = useRef(null);
  const playerWrapperRef = useRef(null);

  const hasSteps = Array.isArray(video?.steps) && video.steps.length > 0;

  // Reset state & scroll to top when switching videos
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
    setStartAtSeconds(0);
    setAutoplayVideo(false);
    setIsFullscreen(false);
    setZoomedStep(null);
  }, [video]);

  // Listen to native fullscreen exit (e.g., Escape key)
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  if (!video) return null;

  const embedUrl = video.youtubeId
    ? getYouTubeEmbedUrl(video.youtubeId, {
        autoplay: autoplayVideo ? 1 : 0,
        start: startAtSeconds
      })
    : '';

  const shareableUrl = `${window.location.origin}/?v=${video.slug || video.id}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareableUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleJumpToTimestamp = (seconds) => {
    setStartAtSeconds(Math.max(0, Number(seconds) || 0));
    setAutoplayVideo(true);
    if (videoSectionRef.current) {
      videoSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleToggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {}
      }
      setIsFullscreen(false);
      return;
    }

    // Try native browser fullscreen on player wrapper, with clean CSS fullscreen fallback (e.g. iOS Safari)
    if (playerWrapperRef.current?.requestFullscreen) {
      try {
        await playerWrapperRef.current.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {}
    }
    setIsFullscreen(true);
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/90 backdrop-blur-md flex justify-center items-start p-2 sm:p-4 md:p-6"
      onClick={onClose}
    >
      {/* Modal Dialog Card */}
      <div
        className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl shadow-rose-950/40 my-2 sm:my-6 animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 z-30 p-2 sm:p-2.5 rounded-full bg-slate-950/85 text-slate-300 hover:text-white hover:bg-rose-600 backdrop-blur border border-slate-700/60 shadow-lg transition-all cursor-pointer"
          title="Close Tutorial"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Content Section */}
        <div className="p-5 sm:p-7 md:p-8 space-y-7">

          {/* 1. Title & Quick Actions Header (Always at Top) */}
          <div className="pr-10">
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-rose-500/10 text-rose-400 border border-rose-500/20">
                {video.category || 'Tutorial'}
              </span>
              {hasSteps && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20 inline-flex items-center gap-1">
                  <Camera className="w-3 h-3" />
                  <span>{video.steps.length} Visual Steps</span>
                </span>
              )}
              {video.publishedAt && (
                <span className="text-xs text-slate-400">
                  {new Date(video.publishedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </span>
              )}
            </div>

            <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight leading-tight">
              {video.title}
            </h1>

            {/* Quick action bar */}
            <div className="flex flex-wrap items-center gap-2.5 mt-4 pt-4 border-t border-slate-800/80">
              <a
                href={video.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md shadow-rose-900/30 transition-all cursor-pointer"
              >
                <YoutubeIcon className="w-4 h-4 text-white" />
                <span>Watch on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>

              <button
                onClick={handleCopyLink}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700/80 transition-all cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Copied Link!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-slate-400" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              {video.youtubeId && (
                <button
                  onClick={() => videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-sky-300 text-xs font-semibold border border-slate-700/80 transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Jump to Full Video</span>
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 2. STEP-BY-STEP VISUAL GUIDE (Shown First for Quick Screen Settings!) */}
          {hasSteps && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    <Camera className="w-5 h-5 text-rose-500" />
                    <span>Step-by-Step Visual Guide (Start to Finish)</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Follow each screen in order below. Click any screenshot to zoom in, or tap a timestamp to watch that exact moment.
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-2.5 py-1 rounded-lg">
                  {video.steps.length} {video.steps.length === 1 ? 'Step' : 'Steps'}
                </span>
              </div>

              <div className={`grid gap-4 sm:gap-5 ${video.steps.length === 1 ? 'grid-cols-1 max-w-xl' : 'grid-cols-1 sm:grid-cols-2'}`}>
                {video.steps.map((step, idx) => (
                  <div
                    key={step.id || idx}
                    className="group flex flex-col rounded-2xl bg-slate-950 border border-slate-800/90 hover:border-slate-700 overflow-hidden shadow-lg transition-all"
                  >
                    {/* Screenshot Area */}
                    <div
                      onClick={() => step.screenshotUrl && setZoomedStep({ ...step, stepNumber: idx + 1 })}
                      className={`relative aspect-video w-full bg-slate-900 overflow-hidden border-b border-slate-800/80 ${
                        step.screenshotUrl ? 'cursor-zoom-in' : ''
                      }`}
                    >
                      {step.screenshotUrl ? (
                        <>
                          <img
                            src={step.screenshotUrl}
                            alt={step.title || `Step ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/90 text-white text-xs font-semibold border border-white/20 shadow-lg">
                              <ZoomIn className="w-3.5 h-3.5" />
                              <span>Zoom</span>
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-600 text-xs">
                          <Camera className="w-6 h-6 mb-1 opacity-50" />
                          <span>Step {idx + 1}</span>
                        </div>
                      )}

                      {/* Top-left Step Number Pill */}
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-rose-600/95 text-white text-[11px] font-extrabold shadow-md">
                        Step {idx + 1}
                      </span>

                      {/* Top-right Timestamp Jump Pill */}
                      {step.timestamp && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleJumpToTimestamp(step.timestampSeconds);
                          }}
                          title={`Jump video below to ${step.timestamp}`}
                          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-950/85 hover:bg-sky-600 text-sky-300 hover:text-white text-[11px] font-mono font-bold border border-slate-700/80 backdrop-blur transition-colors cursor-pointer"
                        >
                          ▶ {step.timestamp}
                        </button>
                      )}
                    </div>

                    {/* Text Underneath Every Screenshot Describing the Step */}
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <h3 className="text-sm font-bold text-white leading-snug">
                          {step.title || `Step ${idx + 1}`}
                        </h3>
                        {step.description && (
                          <p className="text-xs sm:text-[13px] text-slate-300 mt-1.5 leading-relaxed whitespace-pre-line">
                            {step.description}
                          </p>
                        )}
                      </div>

                      {video.youtubeId && step.timestamp && (
                        <div className="pt-2 border-t border-slate-800/60 flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => handleJumpToTimestamp(step.timestampSeconds)}
                            className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Watch at {step.timestamp}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Description & Overview */}
          {video.description && (
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 sm:p-5">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Video Overview & Notes</h3>
              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                {video.description}
              </p>

              {/* Tags */}
              {video.tags && video.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-slate-800/50">
                  {video.tags.map((tag) => (
                    <span key={tag} className="text-xs text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* IN-MODAL AD / SPONSOR BANNER */}
          {monetization?.ads?.enabled && (
            <AdBanner
              type="modal"
              customHtml={monetization.ads.modalBannerHtml}
              fallbackMessage="⚡ Sponsored: Deploy high-performance databases & backends with $200 free credit."
              fallbackLink="https://digitalocean.com"
            />
          )}

          {/* 4. Downloadable Resources Section */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Download className="w-5 h-5 text-rose-500" />
                  <span>Downloadable Resources & Files</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any resource below to download or access instantly.
                </p>
              </div>

              <span className="text-xs font-mono font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 rounded-lg">
                {video.resources?.length || 0} Available
              </span>
            </div>

            {video.resources && video.resources.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {video.resources.map((res) => (
                  <div
                    key={res.id}
                    className="group flex flex-col justify-between p-4 rounded-2xl bg-slate-950 border border-slate-800/90 hover:border-rose-500/40 hover:bg-slate-950/90 transition-all duration-200"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <ResourceBadge type={res.type} size={res.size} />
                        {res.downloads !== undefined && (
                          <span className="text-[10px] text-slate-500 font-mono">
                            {res.downloads} downloads
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-white group-hover:text-rose-400 transition-colors">
                        {res.title}
                      </h4>

                      {res.note && (
                        <p className="text-xs text-slate-400 mt-1.5 flex items-start gap-1.5">
                          <span className="text-rose-400 shrink-0 font-bold">•</span>
                          <span>{res.note}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center justify-between">
                      <span className="text-xs text-slate-400 font-mono">
                        {res.isExternal ? 'Cloud Link' : 'Direct Server File'}
                      </span>

                      <button
                        onClick={() => onStartDownload(res, video)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 text-white text-xs font-bold shadow-md shadow-rose-950/50 transition-all cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Now</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 px-4 rounded-2xl bg-slate-950/50 border border-slate-800 text-slate-500 text-xs">
                No files or resources attached to this tutorial yet.
              </div>
            )}
          </div>

          {/* 5. OVERALL YOUTUBE VIDEO AT THE BOTTOM (Narrower Compact Display + Bottom-Right Fullscreen Icon) */}
          <div ref={videoSectionRef} className="pt-4 border-t border-slate-800/90">
            <div className="text-center mb-4">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center justify-center gap-2">
                <YoutubeIcon className="w-4 h-4 text-rose-500" />
                <span>Full Tutorial Video</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Compact view below — tap the fullscreen icon at the bottom-right corner of the video area to expand.
              </p>
            </div>

            {/* Narrower Centered Container (smaller aspect ratio / width unless fullscreen) */}
            <div
              ref={playerWrapperRef}
              className={
                isFullscreen
                  ? 'fixed inset-0 z-[70] bg-black flex flex-col justify-between'
                  : 'relative w-full max-w-md mx-auto bg-black rounded-2xl overflow-hidden border border-slate-700/80 shadow-xl shadow-black/60'
              }
            >
              {/* Video Frame */}
              <div
                className={
                  isFullscreen
                    ? 'relative flex-1 w-full bg-black'
                    : 'relative w-full h-52 sm:h-56 bg-black'
                }
              >
                {video.youtubeId ? (
                  <iframe
                    key={`${video.youtubeId}-${startAtSeconds}-${autoplayVideo}`}
                    src={embedUrl}
                    title={video.title}
                    className="w-full h-full border-0 block"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-600 text-xs">
                    Video Player Unavailable
                  </div>
                )}
              </div>

              {/* Bottom Bar of Video Area with Fullscreen Icon at Bottom-Right */}
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-950/95 border-t border-slate-800/90">
                <span className="text-[11px] text-slate-400 truncate pr-2">
                  {startAtSeconds > 0
                    ? `Playing from ${Math.floor(startAtSeconds / 60)}:${String(startAtSeconds % 60).padStart(2, '0')}`
                    : 'Compact Player'}
                </span>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title={isFullscreen ? 'Exit Fullscreen' : 'View Video Fullscreen'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-[11px] font-semibold border border-slate-700 transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>Exit Fullscreen</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Fullscreen</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Step Screenshot Zoom Lightbox */}
      {zoomedStep && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setZoomedStep(null);
          }}
          className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setZoomedStep(null)}
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-slate-950/85 hover:bg-rose-600 text-white border border-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedStep.screenshotUrl}
              alt={zoomedStep.title}
              className="w-full max-h-[75vh] object-contain bg-black"
            />
            <div className="p-4 sm:p-5 border-t border-slate-800">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-400">
                  Step {zoomedStep.stepNumber}
                </span>
                {zoomedStep.timestamp && (
                  <span className="text-xs font-mono text-sky-400">{zoomedStep.timestamp}</span>
                )}
              </div>
              <h4 className="text-base font-bold text-white">{zoomedStep.title}</h4>
              {zoomedStep.description && (
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">{zoomedStep.description}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
