import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ARGalleryModal } from './components/ARGalleryModal';
import { BatchQueuePanel, type BatchQueueItem } from './components/BatchQueuePanel';
import { DownloadSpeedMonitor } from './components/DownloadSpeedMonitor';
import { Header } from './components/Header';
import { InfoSections } from './components/InfoSections';
import { LoadingSkeleton } from './components/LoadingSkeleton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SavedVideosSection } from './components/SavedVideosSection';
import { SubtitleDownloaderSection } from './components/SubtitleDownloaderSection';
import { Toast } from './components/Toast';
import { type FetchInputMode, UrlFetcherForm } from './components/UrlFetcherForm';
import { type AnalysisStatus, VideoResultCard } from './components/VideoResultCard';
import {
  buildLinksExportText,
  MAX_BATCH_VIDEOS,
  parseBatchYouTubeInput,
  type PlaylistFeedResult,
  shouldAutoSwitchToBatch,
} from './lib/batch';
import {
  buildDownloadTargets,
  buildNoEmbedUrl,
  parseNoEmbedResponse,
  type VideoPreviewData,
} from './lib/downloader';
import { auth, logOut, signInWithGoogle } from './lib/firebase';
import {
  bulkUpsertLocalSavedVideos,
  clearLocalRecentActivity,
  clearLocalSavedVideos,
  loadLocalRecentActivity,
  loadLocalSavedVideos,
  loadLocalWorkspace,
  mergeSavedVideosWithCloud,
  type RecentActivityRecord,
  recordLocalActivity,
  removeLocalRecentActivity,
  removeLocalSavedVideo,
  saveLocalWorkspace,
  upsertLocalSavedVideo,
} from './lib/localStorage';
import {
  buildApiDownloadUrl,
  type EnrichedVideoInfo,
  extractMediaInfoFromPlayerResponse,
} from './lib/mediaExtractor';
import {
  removeVideoBookmark,
  type SavedVideoRecord,
  saveVideoBookmark,
  subscribeToSavedVideos,
  syncUserProfile,
} from './lib/savedVideos';
import { type VideoDecisionAnalysis } from './lib/videoDecisions';
import { buildCanonicalYouTubeUrl, parseYouTubeUrl } from './lib/youtube';

type FetchStatus = 'idle' | 'loading' | 'success' | 'error';

export default function App() {
  const initialWorkspace = useMemo(() => loadLocalWorkspace(), []);

  const [inputMode, setInputMode] = useState<FetchInputMode>(initialWorkspace.inputMode);
  const [url, setUrl] = useState(initialWorkspace.url);
  const [batchText, setBatchText] = useState(initialWorkspace.batchText);
  const [status, setStatus] = useState<FetchStatus>(
    initialWorkspace.videoData ? 'success' : 'idle'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [videoData, setVideoData] = useState<EnrichedVideoInfo | null>(
    initialWorkspace.videoData
  );
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isAROpen, setIsAROpen] = useState(false);
  const [activeDownloadLabel, setActiveDownloadLabel] = useState<string | null>(null);

  const [batchStatus, setBatchStatus] = useState<FetchStatus>(
    initialWorkspace.batchItems.length > 0 ? 'success' : 'idle'
  );
  const [batchTitle, setBatchTitle] = useState(initialWorkspace.batchTitle);
  const [batchItems, setBatchItems] = useState<BatchQueueItem[]>(
    initialWorkspace.batchItems
  );
  const [batchNotice, setBatchNotice] = useState<string | null>(
    initialWorkspace.batchNotice
  );
  const [batchError, setBatchError] = useState<string | null>(null);
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [savedVideos, setSavedVideos] = useState<SavedVideoRecord[]>(() =>
    loadLocalSavedVideos()
  );
  const [recentActivity, setRecentActivity] = useState<RecentActivityRecord[]>(() =>
    loadLocalRecentActivity()
  );
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [analysisStatus, setAnalysisStatus] = useState<AnalysisStatus>(
    initialWorkspace.analysisData ? 'success' : 'idle'
  );
  const [analysisData, setAnalysisData] = useState<VideoDecisionAnalysis | null>(
    initialWorkspace.analysisData
  );
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const parsedInfo = useMemo(() => parseYouTubeUrl(url), [url]);
  const batchSummary = useMemo(() => parseBatchYouTubeInput(batchText), [batchText]);

  const isCurrentVideoSaved = useMemo(() => {
    if (!videoData) return false;
    return savedVideos.some((item) => item.videoId === videoData.videoId);
  }, [savedVideos, videoData]);

  useEffect(() => {
    saveLocalWorkspace({
      inputMode,
      url,
      batchText,
      videoData,
      batchTitle,
      batchItems,
      batchNotice,
      analysisData,
    });
  }, [
    inputMode,
    url,
    batchText,
    videoData,
    batchTitle,
    batchItems,
    batchNotice,
    analysisData,
  ]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void syncUserProfile(nextUser).catch((err) => {
          console.error('Failed to sync profile:', err);
        });
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) {
      setSavedVideos(loadLocalSavedVideos());
      setHistoryError(null);
      return;
    }

    const unsubscribe = subscribeToSavedVideos(
      user.uid,
      (cloudItems) => {
        const merged = mergeSavedVideosWithCloud(loadLocalSavedVideos(), cloudItems);
        setSavedVideos(merged);
        setHistoryError(null);
      },
      (message) => {
        setHistoryError(message);
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      batchAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function showToast(message: string) {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  }

  async function handleSignIn(): Promise<User | null> {
    try {
      const credential = await signInWithGoogle();
      if (credential.user) {
        await syncUserProfile(credential.user);
        showToast('Signed in with Google');
        return credential.user;
      }
      return null;
    } catch (error) {
      const msg =
        error instanceof Error && error.message.includes('popup-closed-by-user')
          ? 'Sign-in was canceled.'
          : 'Could not sign in with Google. Please try again.';
      showToast(msg);
      return null;
    }
  }

  async function handleSignOut() {
    try {
      await logOut();
      showToast('Signed out');
    } catch {
      showToast('Unable to sign out right now.');
    }
  }

  async function fetchVideoMetadata(targetUrl: string) {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setStatus('error');
      setErrorMessage('Please paste a YouTube watch, youtu.be, or Shorts link first.');
      setVideoData(null);
      inputRef.current?.focus();
      return;
    }

    if (shouldAutoSwitchToBatch(trimmed)) {
      setInputMode('batch');
      setBatchText(trimmed);
      setUrl('');
      setStatus('idle');
      setErrorMessage(null);
      void fetchBatchQueue(trimmed);
      return;
    }

    const parsed = parseYouTubeUrl(trimmed);
    if (!parsed) {
      setStatus('error');
      setErrorMessage(
        'Invalid YouTube URL. Supported links include youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., and playlist?list=...'
      );
      setVideoData(null);
      return;
    }

    abortControllerRef.current?.abort();
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('loading');
    setErrorMessage(null);
    setAnalysisStatus('idle');
    setAnalysisData(null);
    setAnalysisError(null);

    try {
      const response = await fetch(`/api/video-info?id=${encodeURIComponent(parsed.videoId)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        video?: EnrichedVideoInfo;
        error?: string;
      } | null;

      if (response.ok && payload?.video) {
        setVideoData(payload.video);
        setStatus('success');
        setRecentActivity(recordLocalActivity(payload.video, 'Fetched video'));
        return;
      }

      // Fallback to public noembed metadata if stream extractor failed transiently
      const noEmbedResponse = await fetch(buildNoEmbedUrl(parsed.canonicalUrl), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }).catch(() => null);

      if (noEmbedResponse?.ok) {
        const noEmbedPayload: unknown = await noEmbedResponse.json();
        const preview = parseNoEmbedResponse(noEmbedPayload, parsed.videoId);
        const enriched = extractMediaInfoFromPlayerResponse(null, parsed.videoId, preview);
        setVideoData(enriched);
        setStatus('success');
        setRecentActivity(recordLocalActivity(enriched, 'Fetched video'));
        return;
      }

      setStatus('error');
      setErrorMessage(
        payload?.error ||
          `Could not fetch video details (status ${response.status}). Please verify the link and try again.`
      );
      setVideoData(null);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to load video metadata. Please check your connection and try again.';
      setStatus('error');
      setErrorMessage(message);
      setVideoData(null);
    }
  }

  async function fetchBatchQueue(rawInput: string) {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setBatchStatus('error');
      setBatchError('Paste one or more YouTube links or a public playlist URL first.');
      setBatchItems([]);
      textareaRef.current?.focus();
      return;
    }

    const parsed = parseBatchYouTubeInput(trimmed, MAX_BATCH_VIDEOS);
    if (parsed.videos.length === 0 && parsed.playlists.length === 0) {
      setBatchStatus('error');
      setBatchError(
        'No valid YouTube video or playlist links were recognized. Check the pasted URLs and try again.'
      );
      setBatchItems([]);
      return;
    }

    batchAbortRef.current?.abort();
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    batchAbortRef.current = controller;

    setStatus('idle');
    setVideoData(null);
    setErrorMessage(null);
    setAnalysisStatus('idle');
    setAnalysisData(null);
    setAnalysisError(null);
    setBatchStatus('loading');
    setBatchError(null);
    setBatchNotice(null);

    const noticeParts: string[] = [];
    if (parsed.duplicateVideoCount > 0) {
      noticeParts.push(
        `${parsed.duplicateVideoCount} duplicate ${parsed.duplicateVideoCount === 1 ? 'link' : 'links'} skipped`
      );
    }
    if (parsed.invalidTokens.length > 0) {
      noticeParts.push(
        `${parsed.invalidTokens.length} unrecognized ${parsed.invalidTokens.length === 1 ? 'entry' : 'entries'} ignored`
      );
    }
    if (parsed.truncatedCount > 0) {
      noticeParts.push(`capped at ${MAX_BATCH_VIDEOS} videos`);
    }

    try {
      const combinedVideos = new Map<string, BatchQueueItem>();
      let resolvedTitle = 'Batch Download Queue';

      // 1. Resolve any playlist links via server-side /api/playlist
      if (parsed.playlists.length > 0) {
        const playlistToFetch = parsed.playlists.slice(0, 3);
        const playlistResults = await Promise.allSettled(
          playlistToFetch.map(async (pl) => {
            const response = await fetch(
              `/api/playlist?list=${encodeURIComponent(pl.playlistId)}`,
              {
                method: 'GET',
                headers: { Accept: 'application/json' },
                signal: controller.signal,
              }
            );
            const payload = (await response.json().catch(() => null)) as {
              playlist?: PlaylistFeedResult;
              error?: string;
            } | null;

            if (!response.ok || !payload?.playlist) {
              throw new Error(payload?.error || `Playlist ${pl.playlistId} could not be loaded.`);
            }
            return payload.playlist;
          })
        );

        let loadedPlaylistCount = 0;
        let firstPlaylistError: string | null = null;

        for (const result of playlistResults) {
          if (result.status === 'fulfilled') {
            loadedPlaylistCount += 1;
            if (loadedPlaylistCount === 1 && parsed.videos.length === 0) {
              resolvedTitle = result.value.title;
            }
            for (const video of result.value.items) {
              if (combinedVideos.size >= MAX_BATCH_VIDEOS) break;
              if (!combinedVideos.has(video.videoId)) {
                combinedVideos.set(video.videoId, {
                  video,
                  selected: true,
                  metaStatus: 'ready',
                });
              }
            }
          } else {
            firstPlaylistError =
              result.reason instanceof Error ? result.reason.message : 'Playlist load failed.';
          }
        }

        if (loadedPlaylistCount === 0 && parsed.videos.length === 0) {
          setBatchStatus('error');
          setBatchItems([]);
          setBatchError(firstPlaylistError || 'Unable to load this YouTube playlist.');
          return;
        }
        if (firstPlaylistError && parsed.videos.length > 0) {
          noticeParts.push(firstPlaylistError);
        }
      }

      // 2. Add pasted individual video links as loading items to resolve via noembed.com
      const videosToEnrich: string[] = [];
      for (const v of parsed.videos) {
        if (combinedVideos.size >= MAX_BATCH_VIDEOS) break;
        if (!combinedVideos.has(v.videoId)) {
          combinedVideos.set(v.videoId, {
            video: {
              videoId: v.videoId,
              canonicalUrl: buildCanonicalYouTubeUrl(v.videoId),
              title: `YouTube Video (${v.videoId})`,
              channelName: 'Fetching channel...',
              channelUrl: null,
              links: buildDownloadTargets(v.videoId),
            },
            selected: true,
            metaStatus: 'loading',
          });
          videosToEnrich.push(v.videoId);
        }
      }

      const initialItems = Array.from(combinedVideos.values());
      setBatchTitle(resolvedTitle);
      setBatchItems(initialItems);
      setBatchNotice(noticeParts.length > 0 ? noticeParts.join(' · ') : null);
      setBatchStatus('success');

      // 3. Concurrently resolve noembed metadata for pasted individual URLs in chunks of 5
      const CONCURRENCY = 5;
      for (let i = 0; i < videosToEnrich.length; i += CONCURRENCY) {
        if (controller.signal.aborted) return;
        const chunk = videosToEnrich.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(
          chunk.map(async (videoId) => {
            const canonicalUrl = buildCanonicalYouTubeUrl(videoId);
            const response = await fetch(buildNoEmbedUrl(canonicalUrl), {
              method: 'GET',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            });
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const payload: unknown = await response.json();
            return parseNoEmbedResponse(payload, videoId);
          })
        );

        if (controller.signal.aborted) return;

        setBatchItems((prev) =>
          prev.map((item) => {
            const chunkIdx = chunk.indexOf(item.video.videoId);
            if (chunkIdx === -1) return item;
            const outcome = settled[chunkIdx];
            if (outcome.status === 'fulfilled') {
              return {
                ...item,
                video: outcome.value,
                metaStatus: 'ready',
              };
            }
            return {
              ...item,
              video: {
                ...item.video,
                channelName: 'YouTube Video',
              },
              metaStatus: 'error',
            };
          })
        );
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setBatchStatus('error');
      setBatchItems([]);
      setBatchError(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to fetch the batch queue. Please try again.'
      );
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inputMode === 'batch') {
      void fetchBatchQueue(batchText);
    } else {
      void fetchVideoMetadata(url);
    }
  }

  function handleModeChange(nextMode: FetchInputMode) {
    setInputMode(nextMode);
    if (nextMode === 'batch') {
      setErrorMessage(null);
      if (status === 'error') {
        setStatus(videoData ? 'success' : 'idle');
      }
      if (!batchText.trim() && url.trim()) {
        setBatchText(url.trim());
      }
    } else {
      setBatchError(null);
      if (batchStatus === 'error') {
        setBatchStatus(batchItems.length > 0 ? 'success' : 'idle');
      }
    }
  }

  function handleUrlChange(nextUrl: string) {
    if (shouldAutoSwitchToBatch(nextUrl)) {
      setInputMode('batch');
      setBatchText(nextUrl);
      setUrl('');
      setErrorMessage(null);
      return;
    }
    setUrl(nextUrl);
    if (status === 'error') {
      setErrorMessage(null);
      setStatus(videoData ? 'success' : 'idle');
    }
  }

  function handleBatchTextChange(nextText: string) {
    setBatchText(nextText);
    if (batchStatus === 'error') {
      setBatchError(null);
      setBatchStatus(batchItems.length > 0 ? 'success' : 'idle');
    }
  }

  async function handleCopyLink() {
    const textToCopy = parsedInfo?.canonicalUrl ?? url.trim();
    if (!textToCopy) {
      return;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      inputRef.current?.select();
    }
  }

  async function handlePaste() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (clipboardText.trim()) {
        const pasted = clipboardText.trim();
        if (inputMode === 'batch' || shouldAutoSwitchToBatch(pasted)) {
          setInputMode('batch');
          setBatchText(pasted);
          setBatchError(null);
          void fetchBatchQueue(pasted);
          return;
        }
        setUrl(pasted);
        setErrorMessage(null);
        if (parseYouTubeUrl(pasted)) {
          void fetchVideoMetadata(pasted);
        }
        return;
      }
    } catch {
      // Clipboard read may require permission; focus input cleanly so user can Ctrl+V / Cmd+V
    }
    if (inputMode === 'batch') {
      textareaRef.current?.focus();
    } else {
      inputRef.current?.focus();
    }
  }

  function handleCobaltDownload(canonicalUrl: string) {
    showToast('Link copied! Paste it on Cobalt');
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(canonicalUrl).catch(() => {
        // Toast already communicates the next step even if clipboard permission is restricted
      });
    }
  }

  async function handleSaveToggle(video: VideoPreviewData) {
    setIsSaving(true);
    try {
      const alreadySaved = savedVideos.some((item) => item.videoId === video.videoId);
      if (alreadySaved) {
        const nextLocal = removeLocalSavedVideo(video.videoId);
        setSavedVideos(nextLocal);
        if (user) {
          void removeVideoBookmark(user.uid, video.videoId).catch(() => {
            // Local storage update already succeeded
          });
        }
        showToast('Removed from Local Storage History');
      } else {
        const nextLocal = upsertLocalSavedVideo(video, user?.uid ?? 'local_device');
        setSavedVideos(nextLocal);
        if (user) {
          void saveVideoBookmark(user, video).catch(() => {
            // Local storage update already succeeded
          });
        }
        showToast('Saved to Local Storage History');
      }
    } catch {
      showToast('Unable to update Saved History.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleBulkSaveSelected(selected: VideoPreviewData[]) {
    if (selected.length === 0) return;
    setIsBulkSaving(true);
    try {
      const { items, addedCount } = bulkUpsertLocalSavedVideos(
        selected,
        user?.uid ?? 'local_device'
      );
      setSavedVideos(items);

      if (user) {
        void Promise.allSettled(
          selected.map((video) => saveVideoBookmark(user, video))
        );
      }

      if (addedCount === 0) {
        showToast('All selected videos are already saved in Local Storage');
      } else {
        showToast(
          `Saved ${addedCount} ${addedCount === 1 ? 'video' : 'videos'} to Local Storage`
        );
      }
    } catch {
      showToast('Unable to save selected videos.');
    } finally {
      setIsBulkSaving(false);
    }
  }

  function handleToggleBatchSelect(videoId: string) {
    setBatchItems((prev) =>
      prev.map((item) =>
        item.video.videoId === videoId ? { ...item, selected: !item.selected } : item
      )
    );
  }

  function handleToggleBatchSelectAll() {
    setBatchItems((prev) => {
      const allSelected = prev.length > 0 && prev.every((item) => item.selected);
      return prev.map((item) => ({ ...item, selected: !allSelected }));
    });
  }

  function handleRemoveBatchItem(videoId: string) {
    setBatchItems((prev) => {
      const next = prev.filter((item) => item.video.videoId !== videoId);
      if (next.length === 0) {
        setBatchStatus('idle');
      }
      return next;
    });
  }

  function handleDownloadStart(label: string, targetVideo?: VideoPreviewData) {
    const activeVideo = targetVideo ?? videoData;
    if (activeVideo) {
      setRecentActivity(recordLocalActivity(activeVideo, `Downloaded ${label}`));
    }
    setActiveDownloadLabel(label);
    showToast(`Preparing ${label} download...`);
  }

  function handlePreviewBatchItem(video: VideoPreviewData) {
    setUrl(video.canonicalUrl);
    void fetchVideoMetadata(video.canonicalUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleCopySelectedBatchLinks(selected: VideoPreviewData[]) {
    if (selected.length === 0) return;
    const text = buildLinksExportText(selected, 'youtube');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${selected.length} YouTube ${selected.length === 1 ? 'link' : 'links'}`);
    } catch {
      showToast('Clipboard access blocked. Use Export .TXT to save links.');
    }
  }

  function handleExportSelectedTxt(selected: VideoPreviewData[]) {
    if (selected.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const lines = selected.map(
      (item, index) =>
        `${index + 1}. ${item.title} (${item.channelName})\n   YouTube: ${item.canonicalUrl}\n   Direct MP4 (720p): ${origin}${buildApiDownloadUrl(item.videoId, 'mp4-720')}\n   Direct MP3 (320k): ${origin}${buildApiDownloadUrl(item.videoId, 'mp3-320')}\n   HD Thumbnail: ${item.links.thumbnailHdUrl}`
    );
    const content = `ClipVault Download Queue (${selected.length} videos)\n\n${lines.join('\n\n')}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'clipvault-download-queue.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
    showToast(`Exported ${selected.length} queued ${selected.length === 1 ? 'video' : 'videos'}`);
  }

  function handleClearBatchQueue() {
    batchAbortRef.current?.abort();
    setBatchItems([]);
    setBatchNotice(null);
    setBatchError(null);
    setBatchStatus('idle');
  }

  async function handleRemoveHistoryItem(videoId: string) {
    try {
      const nextLocal = removeLocalSavedVideo(videoId);
      setSavedVideos(nextLocal);
      if (user) {
        void removeVideoBookmark(user.uid, videoId).catch(() => {
          // Local storage removal already succeeded
        });
      }
      showToast('Removed from Local Storage History');
    } catch {
      showToast('Unable to remove video from history.');
    }
  }

  function handleClearSavedVideos() {
    setSavedVideos(clearLocalSavedVideos());
    showToast('Cleared saved bookmarks from Local Storage');
  }

  function handleRemoveRecentItem(videoId: string) {
    setRecentActivity(removeLocalRecentActivity(videoId));
    showToast('Removed item from Recent Activity');
  }

  function handleClearRecentActivity() {
    setRecentActivity(clearLocalRecentActivity());
    showToast('Cleared recent activity from Local Storage');
  }

  function handleSelectHistoryVideo(canonicalUrl: string) {
    setInputMode('single');
    setUrl(canonicalUrl);
    void fetchVideoMetadata(canonicalUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleAnalyzeVideo(video: VideoPreviewData) {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    setAnalysisStatus('loading');
    setAnalysisError(null);

    try {
      const response = await fetch('/api/analyze-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          videoId: video.videoId,
          title: video.title,
          channelName: video.channelName,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        analysis?: VideoDecisionAnalysis;
        error?: string;
      } | null;

      if (!response.ok || !payload?.analysis) {
        setAnalysisStatus('error');
        setAnalysisData(null);
        setAnalysisError(
          payload?.error ||
            `Could not evaluate video (status ${response.status}). Please try again.`
        );
        return;
      }

      setAnalysisData(payload.analysis);
      setAnalysisStatus('success');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to reach the evaluation endpoint. Please try again.';
      setAnalysisStatus('error');
      setAnalysisData(null);
      setAnalysisError(message);
    }
  }

  function handleClear() {
    if (inputMode === 'batch') {
      batchAbortRef.current?.abort();
      setBatchText('');
      setBatchError(null);
      if (batchStatus === 'error' || batchStatus === 'loading') {
        setBatchStatus(batchItems.length > 0 ? 'success' : 'idle');
      }
      textareaRef.current?.focus();
      return;
    }

    abortControllerRef.current?.abort();
    analysisAbortRef.current?.abort();
    setUrl('');
    setStatus('idle');
    setErrorMessage(null);
    setVideoData(null);
    setCopied(false);
    setAnalysisStatus('idle');
    setAnalysisData(null);
    setAnalysisError(null);
    inputRef.current?.focus();
  }

  const activeError = inputMode === 'batch' ? batchError : errorMessage;
  const activeLoading = inputMode === 'batch' ? batchStatus === 'loading' : status === 'loading';
  const showEmptyIdle =
    status === 'idle' &&
    batchItems.length === 0 &&
    !activeLoading &&
    !activeError;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#0B0F17] text-[#F1F5F9] flex flex-col">
        <Header
          authReady={authReady}
          user={user}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onOpenAR={() => setIsAROpen(true)}
        />

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <section id="downloader" className="space-y-8 scroll-mt-24">
            <div className="space-y-3 max-w-2xl">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                Download YouTube Videos, Audio &amp; Thumbnails
              </h1>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                Paste a single watch link, <span className="font-mono text-[#E2E8F0]">youtu.be</span> URL, Shorts link, or switch to Batch &amp; Playlist to fetch and manage multiple downloads at once.
              </p>
            </div>

            <UrlFetcherForm
              mode={inputMode}
              url={url}
              batchText={batchText}
              parsedInfo={parsedInfo}
              batchSummary={batchSummary}
              isLoading={activeLoading}
              copied={copied}
              inputRef={inputRef}
              textareaRef={textareaRef}
              onModeChange={handleModeChange}
              onUrlChange={handleUrlChange}
              onBatchTextChange={handleBatchTextChange}
              onSubmit={handleSubmit}
              onPaste={() => void handlePaste()}
              onCopyLink={() => void handleCopyLink()}
              onClear={handleClear}
            />

            <AnimatePresence mode="wait">
              {activeLoading && (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <LoadingSkeleton />
                </motion.div>
              )}

              {!activeLoading && activeError && (
                <motion.div
                  key="error"
                  role="alert"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[#111827] border border-[#7F1D1D] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle
                      className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">
                        {inputMode === 'batch' ? 'Unable to load batch queue' : 'Unable to load video'}
                      </p>
                      <p className="text-sm text-[#CBD5E1] leading-relaxed">
                        {activeError}
                      </p>
                    </div>
                  </div>

                  {((inputMode === 'single' && parsedInfo) ||
                    (inputMode === 'batch' && batchText.trim().length > 0)) && (
                    <button
                      type="button"
                      onClick={() =>
                        inputMode === 'batch'
                          ? void fetchBatchQueue(batchText)
                          : void fetchVideoMetadata(url)
                      }
                      className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Try Again</span>
                    </button>
                  )}
                </motion.div>
              )}

              {status === 'success' && videoData && (
                <VideoResultCard
                  key={videoData.videoId}
                  video={videoData}
                  isSaved={isCurrentVideoSaved}
                  isSaving={isSaving}
                  analysisStatus={analysisStatus}
                  analysis={analysisData}
                  analysisError={analysisError}
                  onSaveToggle={(v) => void handleSaveToggle(v)}
                  onAnalyze={(v) => void handleAnalyzeVideo(v)}
                  onDownloadStart={handleDownloadStart}
                  onCobaltDownload={handleCobaltDownload}
                />
              )}

              {showEmptyIdle && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="border border-dashed border-[#232D3F] rounded-xl p-6 sm:p-8 text-center space-y-2"
                >
                  <p className="text-sm font-medium text-[#E2E8F0]">
                    Ready to download YouTube videos, audio &amp; thumbnails
                  </p>
                  <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto">
                    Paste a single link above or switch to Batch &amp; Playlist to resolve HD MP4, MP3, M4A, and thumbnail downloads at once.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {batchItems.length > 0 && (
              <BatchQueuePanel
                title={batchTitle}
                items={batchItems}
                notice={batchNotice}
                activePreviewVideoId={videoData?.videoId ?? null}
                isBulkSaving={isBulkSaving}
                onToggleSelect={handleToggleBatchSelect}
                onToggleSelectAll={handleToggleBatchSelectAll}
                onRemoveItem={handleRemoveBatchItem}
                onPreviewVideo={handlePreviewBatchItem}
                onCopySelectedLinks={(sel) => void handleCopySelectedBatchLinks(sel)}
                onExportSelectedTxt={handleExportSelectedTxt}
                onSaveSelected={(sel) => void handleBulkSaveSelected(sel)}
                onDownloadStart={handleDownloadStart}
                onCobaltDownload={handleCobaltDownload}
                onClearQueue={handleClearBatchQueue}
              />
            )}
          </section>

          <SubtitleDownloaderSection
            activeVideo={videoData}
            savedVideos={savedVideos}
            onDownloadStart={handleDownloadStart}
          />

          <SavedVideosSection
            user={user}
            savedVideos={savedVideos}
            recentActivity={recentActivity}
            historyError={historyError}
            onSelectVideo={handleSelectHistoryVideo}
            onRemoveVideo={(videoId) => void handleRemoveHistoryItem(videoId)}
            onClearSavedVideos={handleClearSavedVideos}
            onRemoveRecentItem={handleRemoveRecentItem}
            onClearRecentActivity={handleClearRecentActivity}
          />

          <InfoSections />
        </main>

        <footer className="border-t border-[#1E2636] py-6 px-4 sm:px-6">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
            <span>ClipVault · YouTube Video, Audio &amp; Thumbnail Downloader</span>
            <span>Download only media you have permission to save.</span>
          </div>
        </footer>

        <OfflineIndicator />
        <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
        <DownloadSpeedMonitor
          activeTaskLabel={activeDownloadLabel}
          onDismiss={() => setActiveDownloadLabel(null)}
        />
        <ARGalleryModal
          isOpen={isAROpen}
          onClose={() => setIsAROpen(false)}
          savedVideos={savedVideos}
          onSelectVideo={handleSelectHistoryVideo}
        />
      </div>
    </MotionConfig>
  );
}
