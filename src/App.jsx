import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import VideoCard from './components/VideoCard';
import DownloadCountdownModal from './components/DownloadCountdownModal';
import AffiliateSection from './components/AffiliateSection';
import FaqSection from './components/FaqSection';
import CookieBanner from './components/CookieBanner';
import AdBanner from './components/AdBanner';
import Footer from './components/Footer';

// Pages
import AdminPage from './pages/AdminPage';
import TutorialPage from './pages/TutorialPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsPage from './pages/TermsPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import DisclaimerPage from './pages/DisclaimerPage';

import { Video, Search, Sparkles, Clock, Gift, Package, Download, ChevronLeft, ChevronRight, ExternalLink, Camera, ArrowRight, CheckCircle2 } from 'lucide-react';
import ResourceBadge from './components/ResourceBadge';

export default function App() {
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);

  const [videos, setVideos] = useState([]);
  const [settings, setSettings] = useState(null);
  const [monetization, setMonetization] = useState(null);
  const [categories, setCategories] = useState(['All']);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recentPage, setRecentPage] = useState(1);
  const [materialFilter, setMaterialFilter] = useState('All');
  const [giveawayFilter, setGiveawayFilter] = useState('all'); // 'all' | 'active'

  // Download countdown state
  const [countdownData, setCountdownData] = useState({
    isOpen: false,
    resource: null,
    video: null
  });

  // Client-side Navigation helper
  const handleNavigate = (path) => {
    setSelectedVideo(null);
    setRecentPage(1);
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectVideo = (video) => {
    setSelectedVideo(video);
    const url = new URL(window.location.href);
    url.searchParams.set('v', video.slug || video.id);
    window.history.pushState({ videoId: video.id }, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackFromTutorial = () => {
    setSelectedVideo(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('v');
    window.history.pushState({}, '', url.pathname + url.search);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Dynamically load Google AdSense script when Client ID is configured
  useEffect(() => {
    const clientId = monetization?.ads?.adSenseClientId?.trim();
    if (monetization?.ads?.enabled && clientId) {
      const existing = document.getElementById('google-adsense-script');
      if (!existing) {
        const script = document.createElement('script');
        script.id = 'google-adsense-script';
        script.async = true;
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${clientId}`;
        script.crossOrigin = 'anonymous';
        document.head.appendChild(script);
      }
    }
  }, [monetization]);

  // Listen to popstate (browser back/forward button)
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
      const urlParams = new URLSearchParams(window.location.search);
      const vParam = urlParams.get('v');
      if (!vParam) {
        setSelectedVideo(null);
      } else {
        setVideos((currVideos) => {
          const found = currVideos.find((v) => v.id === vParam || v.slug === vParam);
          setSelectedVideo(found || null);
          return currVideos;
        });
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Fetch public data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [videosRes, settingsRes] = await Promise.all([
        fetch('/api/videos'),
        fetch('/api/settings')
      ]);

      const videosData = await videosRes.json();
      const settingsData = await settingsRes.json();

      setVideos(Array.isArray(videosData) ? videosData : []);
      setSettings(settingsData.settings || {});
      setMonetization(settingsData.monetization || null);
      setCategories(settingsData.categories || ['All']);

      // Check if URL has ?v= param to deep-link directly to a video
      const urlParams = new URLSearchParams(window.location.search);
      const videoQuery = urlParams.get('v');
      if (videoQuery && Array.isArray(videosData)) {
        const found = videosData.find((v) => v.id === videoQuery || v.slug === videoQuery);
        if (found) setSelectedVideo(found);
      }
    } catch (err) {
      console.error('Failed to load portal data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const portalRoutes = ['/', '', '/recent', '/tutorials', '/giveaways', '/materials'];
    if (portalRoutes.includes(currentPath)) {
      if (videos.length === 0 || currentPath === '/' || currentPath === '') {
        fetchData();
      }
      const siteTitle = settings?.siteTitle || 'jacquestech';
      const titleMap = {
        '/': `${siteTitle} — Tutorials, Giveaways & Free Downloads`,
        '/recent': `Recent Uploads | ${siteTitle}`,
        '/tutorials': `Video Tutorials | ${siteTitle}`,
        '/giveaways': `Software Giveaways & Free Licenses | ${siteTitle}`,
        '/materials': `Downloadable Materials (ZIP, APK, EXE, PDF) | ${siteTitle}`
      };
      if (titleMap[currentPath]) document.title = titleMap[currentPath];
    } else {
      // Also fetch settings on other pages so Navbar/Footer have branding
      if (!settings) {
        fetch('/api/settings')
          .then((r) => r.json())
          .then((data) => {
            setSettings(data.settings || {});
            setMonetization(data.monetization || null);
          })
          .catch(() => {});
      }
    }
  }, [currentPath, settings?.siteTitle]);

  // Handle opening download countdown modal
  const handleStartDownload = (resource, video) => {
    setCountdownData({
      isOpen: true,
      resource,
      video
    });
  };

  // ROUTING DISPATCHER
  if (currentPath === '/admin' || currentPath.startsWith('/admin')) {
    return <AdminPage />;
  }
  if (currentPath === '/privacy-policy') {
    return <PrivacyPolicyPage settings={settings} monetization={monetization} onNavigate={handleNavigate} />;
  }
  if (currentPath === '/terms-of-service') {
    return <TermsPage settings={settings} monetization={monetization} onNavigate={handleNavigate} />;
  }
  if (currentPath === '/about') {
    return <AboutPage settings={settings} monetization={monetization} onNavigate={handleNavigate} />;
  }
  if (currentPath === '/contact') {
    return <ContactPage settings={settings} monetization={monetization} onNavigate={handleNavigate} />;
  }
  if (currentPath === '/disclaimer') {
    return <DisclaimerPage settings={settings} monetization={monetization} onNavigate={handleNavigate} />;
  }

  // FULL-PAGE TUTORIAL VIEWER (renders as a full website page, not a popup modal)
  if (selectedVideo) {
    return (
      <>
        <TutorialPage
          video={selectedVideo}
          settings={settings}
          monetization={monetization}
          onNavigate={handleNavigate}
          onBack={handleBackFromTutorial}
          onStartDownload={handleStartDownload}
        />

        <DownloadCountdownModal
          isOpen={countdownData.isOpen}
          onClose={() => setCountdownData({ isOpen: false, resource: null, video: null })}
          resource={countdownData.resource}
          video={countdownData.video}
          countdownSettings={monetization?.countdown}
          donationSettings={monetization?.donations}
          onDownloadTriggered={() => {
            fetchData();
          }}
        />
      </>
    );
  }

  // MAIN PUBLIC VIEWER PORTAL (HOME / RECENT / TUTORIALS / GIVEAWAYS / MATERIALS)
  const isHome = currentPath === '/' || currentPath === '';
  const isRecent = currentPath === '/recent';
  const isTutorials = currentPath === '/tutorials';
  const isGiveaways = currentPath === '/giveaways';
  const isMaterials = currentPath === '/materials';

  // Sort all published items newest first
  const sortedItems = [...videos].sort(
    (a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0)
  );

  // Filter items based on active tab, category, and search query
  const q = searchQuery.toLowerCase().trim();
  const matchesSearchFn = (vid) =>
    !q ||
    vid.title?.toLowerCase().includes(q) ||
    vid.description?.toLowerCase().includes(q) ||
    (vid.tags || []).some((t) => t.toLowerCase().includes(q)) ||
    (vid.resources || []).some((r) => r.title?.toLowerCase().includes(q));

  let filteredVideos = sortedItems.filter((vid) => {
    if (!matchesSearchFn(vid)) return false;

    if (isTutorials) {
      return (vid.postType || 'video') === 'video' || !!vid.youtubeId;
    }
    if (isGiveaways) {
      if ((vid.postType || 'video') !== 'giveaway') return false;
      if (giveawayFilter === 'active') {
        const exp = vid.giveawayConfig?.expiresAt;
        if (exp && new Date(exp + 'T23:59:59') < new Date()) return false;
      }
      return true;
    }
    if (isHome) {
      return selectedCategory === 'All' || vid.category?.toLowerCase() === selectedCategory.toLowerCase();
    }
    return true;
  });

  // Recent tab: strictly 6 items per page
  const ITEMS_PER_PAGE = 6;
  const totalRecentPages = Math.max(1, Math.ceil(filteredVideos.length / ITEMS_PER_PAGE));
  const safeRecentPage = Math.min(recentPage, totalRecentPages);
  const displayedGridItems = isRecent
    ? filteredVideos.slice((safeRecentPage - 1) * ITEMS_PER_PAGE, safeRecentPage * ITEMS_PER_PAGE)
    : filteredVideos;

  // Materials tab: flatten all downloadable files/links sorted newest post first
  const allMaterials = sortedItems.flatMap((post) =>
    (post.resources || []).map((res) => ({
      ...res,
      parentPost: post,
      publishedAt: post.publishedAt
    }))
  );
  const materialTypes = ['All', 'APK', 'EXE', 'ZIP', 'PDF', 'CODE', 'DOC', 'LINK'];
  const filteredMaterials = allMaterials.filter((m) => {
    const typeMatch = materialFilter === 'All' || (m.type || 'FILE').toUpperCase() === materialFilter;
    const textMatch =
      !q ||
      (m.title || '').toLowerCase().includes(q) ||
      (m.note || '').toLowerCase().includes(q) ||
      (m.parentPost?.title || '').toLowerCase().includes(q);
    return typeMatch && textMatch;
  });

  const totalResources = videos.reduce((acc, v) => acc + (v.resources?.length || 0), 0);
  const tutorialCount = videos.filter((v) => (v.postType || 'video') === 'video' || !!v.youtubeId).length;
  const giveawayCount = videos.filter((v) => (v.postType || 'video') === 'giveaway').length;
  const showHomeOverview = isHome && !q;

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-rose-500 selection:text-white">
      
      {/* Navigation */}
      <Navbar
        settings={settings}
        monetization={monetization}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onNavigate={handleNavigate}
        currentPath={currentPath}
      />

      {/* Hero Banner (shown on Home only so sub-tabs feel crisp & direct) */}
      {isHome && (
        <Hero
          settings={settings}
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          totalVideos={tutorialCount}
          totalGiveaways={giveawayCount}
          totalResources={totalResources}
          showFilters={false}
        />
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* TOP AD / SPONSOR BANNER SLOT */}
        {monetization?.ads?.enabled && (
          <AdBanner
            type="banner"
            customHtml={monetization.ads.topBannerHtml}
            fallbackMessage="⚡ Sponsored: Fast Cloud Servers & Free Backends — Get $200 free credit to launch your project."
            fallbackLink="https://digitalocean.com"
          />
        )}

        {/* Section Header (Hidden when showing Home Overview) */}
        {!showHomeOverview && (
          <div className="flex flex-wrap items-center justify-between gap-3 pb-6 pt-2">
            <div className="flex items-center gap-2.5">
              {isRecent ? (
                <Clock className="w-5 h-5 text-sky-400" />
              ) : isGiveaways ? (
                <Gift className="w-5 h-5 text-emerald-400" />
              ) : isMaterials ? (
                <Package className="w-5 h-5 text-amber-400" />
              ) : (
                <Video className="w-5 h-5 text-rose-500" />
              )}
              <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                {isRecent
                  ? 'Recent Uploads'
                  : isTutorials
                  ? 'All Video Tutorials'
                  : isGiveaways
                  ? 'Software Giveaways & Free Licenses'
                  : isMaterials
                  ? 'Downloadable Materials (ZIP, APK, EXE, PDF & Links)'
                  : `Search Results for "${searchQuery}"`}
              </h1>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
                {isMaterials ? filteredMaterials.length : filteredVideos.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {isGiveaways && (
                <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs">
                  <button
                    onClick={() => setGiveawayFilter('all')}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${giveawayFilter === 'all' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    All Giveaways
                  </button>
                  <button
                    onClick={() => setGiveawayFilter('active')}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${giveawayFilter === 'active' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    Active Only
                  </button>
                </div>
              )}

              {searchQuery && !isHome && (
                <p className="text-xs text-slate-400">
                  Showing results for <span className="text-white font-semibold">"{searchQuery}"</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* HOME WEBSITE OVERVIEW / SUMMARY (No uploaded video grid) */}
        {showHomeOverview ? (
          <div className="space-y-10 pt-2">
            {/* Website Summary Card */}
            <section className="bg-slate-900/70 border border-slate-800/90 rounded-3xl p-6 sm:p-8 shadow-xl">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold uppercase tracking-wider mb-3">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>About {settings?.siteTitle || 'jacquestech'}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                  Step-by-Step Tech Guides, Software Giveaways &amp; Free Downloads
                </h2>
                <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                  {settings?.bio || 'Official companion portal for jacquestech tutorials, code downloads, project assets, and tech guides.'}{' '}
                  Every tutorial is organized clearly with screen-by-screen visual guides, downloadable tools, and full video walkthroughs so you can follow along without confusion.
                </p>
              </div>
            </section>

            {/* 4 Interactive Website Sections */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base sm:text-lg font-bold text-white">Explore What&apos;s Inside</h3>
                <span className="text-xs text-slate-400">Choose a section below to browse</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[
                  {
                    path: '/recent',
                    title: 'Recent Uploads',
                    count: `${videos.length} Total Posts`,
                    desc: 'Browse all newly published video tutorials, software giveaways, and downloadable files in one chronological feed.',
                    Icon: Clock,
                    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
                    hoverBorder: 'hover:border-sky-500/40'
                  },
                  {
                    path: '/tutorials',
                    title: 'Video Tutorials',
                    count: `${tutorialCount} Tutorials`,
                    desc: 'Watch tech walkthroughs paired with start-to-finish screenshot guides and clear step instructions.',
                    Icon: Video,
                    accent: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
                    hoverBorder: 'hover:border-rose-500/40'
                  },
                  {
                    path: '/giveaways',
                    title: 'Software Giveaways',
                    count: `${giveawayCount} Giveaways`,
                    desc: 'Claim official limited-time software promotions, free Pro license keys, and activation instructions.',
                    Icon: Gift,
                    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    hoverBorder: 'hover:border-emerald-500/40'
                  },
                  {
                    path: '/materials',
                    title: 'Downloadable Materials',
                    count: `${totalResources} Files & Links`,
                    desc: 'Access all ZIP starter kits, Android APKs, Windows EXEs, PDF cheat sheets, and cloud links sorted newest first.',
                    Icon: Package,
                    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                    hoverBorder: 'hover:border-amber-500/40'
                  }
                ].map(({ path, title, count, desc, Icon, accent, hoverBorder }) => (
                  <button
                    key={path}
                    type="button"
                    onClick={() => handleNavigate(path)}
                    className={`group text-left p-6 rounded-2xl bg-slate-900/80 border border-slate-800 ${hoverBorder} transition-all shadow-lg hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between space-y-4`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${accent}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-mono font-semibold text-slate-400 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                          {count}
                        </span>
                      </div>
                      <h4 className="text-base sm:text-lg font-bold text-white group-hover:text-rose-400 transition-colors">
                        {title}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                        {desc}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-800/70 flex items-center justify-between text-xs font-semibold text-rose-400">
                      <span>Open {title}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* How This Website Helps You */}
            <section className="bg-slate-900/50 border border-slate-800/80 rounded-3xl p-6 sm:p-8 space-y-5">
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span>How This Website Works</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800/80 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-400 uppercase tracking-wider">
                    <Camera className="w-4 h-4" />
                    <span>1. Visual Step Guides</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Every tutorial breaks settings down into clear screenshots and instructions from start screen to end screen.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800/80 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 uppercase tracking-wider">
                    <Download className="w-4 h-4" />
                    <span>2. 100% Free Downloads</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Download project files, APKs, EXEs, PDFs, and official giveaway licenses directly with no signup required.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800/80 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-400 uppercase tracking-wider">
                    <Video className="w-4 h-4" />
                    <span>3. Full Video Walkthroughs</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Jump straight to any timestamp in the compact video player or tap fullscreen whenever you want to watch the full guide.
                  </p>
                </div>
              </div>
            </section>
          </div>
        ) : isMaterials ? (
          <div className="space-y-6">
            {/* Material Type Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {materialTypes.map((type) => (
                <button
                  key={type}
                  onClick={() => setMaterialFilter(type)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    materialFilter === type
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-20 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
                ))}
              </div>
            ) : filteredMaterials.length > 0 ? (
              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-2xl bg-slate-900/80 overflow-hidden shadow-xl">
                {filteredMaterials.map((mat, idx) => (
                  <div
                    key={`${mat.parentPost?.id}-${mat.id}-${idx}`}
                    className="p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-slate-900 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <ResourceBadge type={mat.type} size={mat.size} className="shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                          {mat.title}
                        </h3>
                        {mat.note && (
                          <p className="text-xs text-slate-400 mt-1">{mat.note}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-slate-500">
                          {mat.publishedAt && (
                            <span>
                              {new Date(mat.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                          )}
                          <span>•</span>
                          <button
                            type="button"
                            onClick={() => handleSelectVideo(mat.parentPost)}
                            className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>From: {mat.parentPost?.title}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          {mat.downloads !== undefined && (
                            <>
                              <span>•</span>
                              <span className="font-mono text-emerald-400">{mat.downloads} downloads</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStartDownload(mat, mat.parentPost)}
                      className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer self-end md:self-auto"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Now</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16 px-4 border border-dashed border-slate-800 rounded-3xl bg-slate-900/40">
                <Package className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white">No downloadable materials found</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                  Uploaded ZIPs, APKs, EXEs, PDFs, and cloud links will appear here with the latest item at the top.
                </p>
              </div>
            )}
          </div>
        ) : (
          /* GRID VIEW (Home, Recent, Video Tutorials, Giveaways) */
          <>
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="rounded-2xl bg-slate-900 border border-slate-800 aspect-video animate-pulse" />
                ))}
              </div>
            ) : displayedGridItems.length > 0 ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
                  {displayedGridItems.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onSelect={handleSelectVideo}
                      isAdmin={false}
                    />
                  ))}
                </div>

                {/* Pagination Bar on Recent Tab (6 items per page) */}
                {isRecent && totalRecentPages > 1 && (
                  <div className="mt-10 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={safeRecentPage <= 1}
                      onClick={() => {
                        setRecentPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>

                    {Array.from({ length: totalRecentPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => {
                          setRecentPage(pageNum);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`w-9 h-9 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          pageNum === safeRecentPage
                            ? 'bg-rose-600 text-white border-rose-500'
                            : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={safeRecentPage >= totalRecentPages}
                      onClick={() => {
                        setRecentPage((p) => Math.min(totalRecentPages, p + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-16 px-4 border border-dashed border-slate-800 rounded-3xl bg-slate-900/40">
                <div className="w-12 h-12 rounded-2xl bg-slate-800/80 flex items-center justify-center mx-auto text-rose-400 mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-white">
                  {isGiveaways
                    ? 'No Software Giveaways Posted Yet'
                    : videos.length === 0
                    ? 'New Tutorials & Code Coming Soon'
                    : 'No items match your filter'}
                </h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                  {isGiveaways
                    ? 'Active software giveaway licenses and promo deals will appear here as soon as they are published.'
                    : videos.length === 0
                    ? 'Official companion code, starter kits, and cheat sheets will appear here as new videos are published.'
                    : 'No tutorials, giveaways, or materials match your current search or filter.'}
                </p>
                {videos.length > 0 && (searchQuery || selectedCategory !== 'All' || giveawayFilter === 'active') && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                      setGiveawayFilter('all');
                    }}
                    className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {/* AFFILIATE RECOMMENDATIONS SECTION */}
        <AffiliateSection affiliates={monetization?.affiliates} />

        {/* COMPREHENSIVE FAQ & LEARNING RESOURCE GUIDE (Essential for Google AdSense Quality Criteria) */}
        <FaqSection />

      </main>

      {/* Download Countdown & Interstitial Ad Modal */}
      <DownloadCountdownModal
        isOpen={countdownData.isOpen}
        onClose={() => setCountdownData({ isOpen: false, resource: null, video: null })}
        resource={countdownData.resource}
        video={countdownData.video}
        countdownSettings={monetization?.countdown}
        donationSettings={monetization?.donations}
        onDownloadTriggered={() => {
          fetchData();
        }}
      />

      {/* Cookie Consent Banner (GDPR & Google EU Consent Policy Compliant) */}
      <CookieBanner onNavigate={handleNavigate} />

      {/* Public Footer with Comprehensive Legal & Navigation Links */}
      <Footer settings={settings} onNavigate={handleNavigate} />

    </div>
  );
}
