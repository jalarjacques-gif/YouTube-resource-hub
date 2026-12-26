import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, ExternalLink, Share2, Check, Download, Maximize2, Minimize2,
  Camera, Play, ArrowDown, ZoomIn, X, Gift, Copy, Calendar, Monitor
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import YoutubeIcon from '../components/YoutubeIcon';
import ResourceBadge from '../components/ResourceBadge';
import AdBanner from '../components/AdBanner';
import CookieBanner from '../components/CookieBanner';
import { getYouTubeEmbedUrl } from '../utils/youtube';

export default function TutorialPage({
  video,
  settings,
  monetization,
  onNavigate,
  onBack,
  onStartDownload
}) {
  const [copied, setCopied] = useState(false);
  const [keyCopied, setKeyCopied] = useState(false);
  const [startAtSeconds, setStartAtSeconds] = useState(0);
  const [autoplayVideo, setAutoplayVideo] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomedStep, setZoomedStep] = useState(null);

  const videoSectionRef = useRef(null);
  const playerWrapperRef = useRef(null);

  const hasSteps = Array.isArray(video?.steps) && video.steps.length > 0;
  const isGiveaway = video?.postType === 'giveaway';
  const expiresAt = video?.giveawayConfig?.expiresAt;
  const isExpired = isGiveaway && expiresAt ? (new Date(expiresAt + 'T23:59:59') < new Date()) : false;

  // Scroll page to top, update page title for SEO, and reset video state
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setStartAtSeconds(0);
    setAutoplayVideo(false);
    setIsFullscreen(false);
    setZoomedStep(null);
    setKeyCopied(false);
    if (video?.title) {
      document.title = `${video.title} | ${settings?.siteTitle || 'jacquestech'}`;
    }
  }, [video?.id, video?.title, settings?.siteTitle]);

  // Sync fullscreen state when exited via browser Escape key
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
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-rose-500 selection:text-white">
      {/* Full Website Navigation */}
      <Navbar settings={settings} monetization={monetization} onNavigate={onNavigate} />

      {/* Main Full-Page Tutorial Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Top Breadcrumb Back Link */}
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Tutorials</span>
          </button>
        </div>

        {/* Tutorial Hero Header */}
        <section className="bg-slate-900/70 border border-slate-800/90 rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-xl">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-rose-500/10 text-rose-400 border border-rose-500/20">
              {video.category || 'Tutorial'}
            </span>
            {isGiveaway && (
              <span className={`text-xs font-bold px-2.5 py-1 rounded-md border inline-flex items-center gap-1 ${
                isExpired
                  ? 'bg-slate-800 text-slate-400 border-slate-700'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
              }`}>
                <Gift className="w-3 h-3" />
                <span>{isExpired ? 'Giveaway Expired' : 'Active Giveaway'}</span>
              </span>
            )}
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

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tight leading-tight">
            {video.title}
          </h1>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5 mt-5 pt-5 border-t border-slate-800/80">
            {video.youtubeUrl && (
              <a
                href={video.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md shadow-rose-900/30 transition-all cursor-pointer"
              >
                <YoutubeIcon className="w-4 h-4 text-white" />
                <span>Watch on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            )}

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700/80 transition-all cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-400">Copied Link!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 text-slate-400" />
                  <span>Copy Share Link</span>
                </>
              )}
            </button>

            {video.youtubeId && (
              <button
                type="button"
                onClick={() => videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-sky-300 text-xs font-semibold border border-slate-700/80 transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Jump to Full Video</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>

        {/* Cover Image Banner (Shown for Giveaways / Materials without an embedded YouTube player) */}
        {!video.youtubeId && video.thumbnailUrl && (
          <section className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-800 bg-slate-900/60 shadow-xl">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              className="w-full max-h-[420px] object-contain mx-auto bg-slate-950"
            />
          </section>
        )}

        {/* Giveaway License & Activation Card */}
        {isGiveaway && video.giveawayConfig && (
          <section className="bg-gradient-to-br from-emerald-950/35 via-slate-900 to-slate-900 border border-emerald-700/40 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white">Software Giveaway &amp; Activation Details</h2>
                  <p className="text-xs text-slate-400">
                    Official promotional offer — use the details below before the giveaway expires.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {video.giveawayConfig.platform && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                    <Monitor className="w-3.5 h-3.5 text-sky-400" />
                    <span>{video.giveawayConfig.platform}</span>
                  </span>
                )}
                {expiresAt && (
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono ${
                    isExpired
                      ? 'bg-slate-900 border-slate-700 text-slate-400'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}>
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{isExpired ? `Ended ${expiresAt}` : `Valid until ${expiresAt}`}</span>
                  </span>
                )}
              </div>
            </div>

            {video.giveawayConfig.licenseTerms && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-2.5 font-medium">
                <strong>Terms:</strong> {video.giveawayConfig.licenseTerms}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {video.giveawayConfig.licenseKey && (
                <div className="flex-1 min-w-[240px] flex items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5">
                  <div className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-bold">License Key / Promo Code</span>
                    <code className="text-sm font-mono font-bold text-emerald-400 break-all">
                      {video.giveawayConfig.licenseKey}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(video.giveawayConfig.licenseKey);
                      setKeyCopied(true);
                      setTimeout(() => setKeyCopied(false), 2000);
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {keyCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{keyCopied ? 'Copied!' : 'Copy Key'}</span>
                  </button>
                </div>
              )}

              {video.giveawayConfig.officialUrl && (
                <a
                  href={video.giveawayConfig.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-950/50 transition-colors"
                >
                  <span>Visit Official Giveaway Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </section>
        )}

        {/* Step-by-Step Visual Guide Section */}
        {hasSteps && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                  <Camera className="w-5 h-5 text-rose-500" />
                  <span>Step-by-Step Visual Guide (Start to Finish)</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Follow each setting screen in order below. Click a screenshot to enlarge it, or tap a timestamp to jump straight to that part of the video.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-3 py-1 rounded-lg">
                {video.steps.length} {video.steps.length === 1 ? 'Step' : 'Steps'}
              </span>
            </div>

            <div className={`grid gap-5 sm:gap-6 ${video.steps.length === 1 ? 'grid-cols-1 max-w-2xl' : 'grid-cols-1 md:grid-cols-2'}`}>
              {video.steps.map((step, idx) => (
                <article
                  key={step.id || idx}
                  className="group flex flex-col rounded-2xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 overflow-hidden shadow-lg transition-all"
                >
                  {/* Screenshot Area */}
                  <div
                    onClick={() => step.screenshotUrl && setZoomedStep({ ...step, stepNumber: idx + 1 })}
                    className={`relative w-full bg-slate-950 overflow-hidden border-b border-slate-800/80 ${
                      step.screenshotUrl ? 'aspect-video cursor-zoom-in' : 'py-10'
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
                      <div className="w-full flex flex-col items-center justify-center text-slate-500 text-xs">
                        <Camera className="w-6 h-6 mb-1.5 opacity-50" />
                        <span>Step {idx + 1}</span>
                      </div>
                    )}

                    {/* Top-left Step Badge */}
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-rose-600/95 text-white text-[11px] font-extrabold shadow-md">
                      Step {idx + 1}
                    </span>

                    {/* Top-right Timestamp Jump */}
                    {step.timestamp && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleJumpToTimestamp(step.timestampSeconds);
                        }}
                        title={`Jump video below to ${step.timestamp}`}
                        className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/85 hover:bg-sky-600 text-sky-300 hover:text-white text-[11px] font-mono font-bold border border-slate-700/80 backdrop-blur transition-colors cursor-pointer"
                      >
                        ▶ {step.timestamp}
                      </button>
                    )}
                  </div>

                  {/* Step Instructions Underneath */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="text-base font-bold text-white leading-snug">
                        {step.title || `Step ${idx + 1}`}
                      </h3>
                      {step.description && (
                        <p className="text-sm text-slate-300 mt-2 leading-relaxed whitespace-pre-line">
                          {step.description}
                        </p>
                      )}
                    </div>

                    {video.youtubeId && step.timestamp && (
                      <div className="pt-3 border-t border-slate-800/70 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => handleJumpToTimestamp(step.timestampSeconds)}
                          className="text-xs font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Watch at {step.timestamp}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Overview & Notes */}
        {video.description && (
          <section className="bg-slate-900/70 border border-slate-800/80 rounded-2xl p-5 sm:p-6">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5">
              Video Overview &amp; Notes
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {video.description}
            </p>

            {video.tags && video.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-4 pt-4 border-t border-slate-800/60">
                {video.tags.map((tag) => (
                  <span key={tag} className="text-xs text-slate-400 bg-slate-950 px-2.5 py-0.5 rounded border border-slate-800">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Ad / Sponsor Banner */}
        {monetization?.ads?.enabled && (
          <AdBanner
            type="modal"
            customHtml={monetization.ads.modalBannerHtml}
            fallbackMessage="⚡ Sponsored: Deploy high-performance databases & backends with $200 free credit."
            fallbackLink="https://digitalocean.com"
          />
        )}

        {/* Downloadable Resources Section */}
        <section className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-5 sm:p-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <Download className="w-5 h-5 text-rose-500" />
                <span>Downloadable Resources &amp; Files</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any resource below to download or access instantly.
              </p>
            </div>

            <span className="text-xs font-mono font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 rounded-lg">
              {video.resources?.length || 0} Available
            </span>
          </div>

          {video.resources && video.resources.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {video.resources.map((res) => (
                <div
                  key={res.id}
                  className="group flex flex-col justify-between p-4 rounded-2xl bg-slate-950 border border-slate-800/90 hover:border-rose-500/40 transition-all duration-200"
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

                    <h3 className="text-sm font-bold text-white group-hover:text-rose-400 transition-colors">
                      {res.title}
                    </h3>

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
                      type="button"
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
        </section>

        {/* Full Tutorial Video Section at the Bottom (Only shown when a YouTube video is attached) */}
        {video.youtubeId && (
        <section ref={videoSectionRef} className="pt-4 pb-6 border-t border-slate-800/90">
          <div className="text-center mb-5">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center justify-center gap-2">
              <YoutubeIcon className="w-5 h-5 text-rose-500" />
              <span>Full Tutorial Video</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Compact player below — tap the fullscreen icon at the bottom-right corner of the video area to expand.
            </p>
          </div>

          <div
            ref={playerWrapperRef}
            className={
              isFullscreen
                ? 'fixed inset-0 z-[70] bg-black flex flex-col justify-between'
                : 'relative w-full max-w-md mx-auto bg-black rounded-2xl overflow-hidden border border-slate-700/80 shadow-xl shadow-black/60'
            }
          >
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

            {/* Bottom Control Bar with Fullscreen Icon at Bottom-Right */}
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
        </section>
        )}
      </main>

      {/* Step Screenshot Zoom Lightbox */}
      {zoomedStep && (
        <div
          onClick={() => setZoomedStep(null)}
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

      <CookieBanner onNavigate={onNavigate} />
      <Footer settings={settings} onNavigate={onNavigate} />
    </div>
  );
}
