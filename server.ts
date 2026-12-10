import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { type ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import {
  extractPlaylistFromHtml,
  MAX_BATCH_VIDEOS,
  parseYouTubePlaylistAtomXml,
  type PlaylistFeedResult,
} from './src/lib/batch.ts';
import { buildNoEmbedUrl, parseNoEmbedResponse, type VideoPreviewData } from './src/lib/downloader.ts';
import {
  buildContentDispositionHeader,
  extractMediaInfoFromPlayerResponse,
  isDownloadFormatKey,
  isThumbnailQualityKey,
  type RawYouTubePlayerPayload,
  selectStreamUrlsForDownload,
} from './src/lib/mediaExtractor.ts';
import {
  buildSubtitleFilename,
  clipCuesToRange,
  formatCuesToSrt,
  formatCuesToVtt,
  isSubtitleFormat,
  isValidSubtitleLang,
  isValidYouTubeTimedTextUrl,
  parseGeminiSubtitleOutputToCues,
  parseTimedTextXmlToCues,
  parseVttOrSrtToCues,
  selectCaptionTrackBaseUrl,
  type SubtitleCue,
} from './src/lib/subtitles.ts';
import {
  parseVideoDecisionAnswers,
  type RawDecisionAnswers,
  REFERENCE_RUBRIC_CRITERIA,
} from './src/lib/videoDecisions.ts';
import {
  buildCanonicalYouTubeUrl,
  extractYouTubePlaylistId,
  YOUTUBE_PLAYLIST_ID_REGEX,
  YOUTUBE_VIDEO_ID_REGEX,
} from './src/lib/youtube.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function getDecisionsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function rateLimitApi(req: Request, res: Response, next: NextFunction): void {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const current = rateLimitStore.get(clientIp);

  if (!current || now > current.resetAt) {
    rateLimitStore.set(clientIp, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    next();
    return;
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    res.status(429).json({
      error: 'Too many analysis requests. Please wait a minute and try again.',
    });
    return;
  }

  current.count += 1;
  next();
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '16kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const MAX_UPSTREAM_BYTES = 2_500_000;
  const MAX_CONCURRENT_FFMPEG = 3;
  const MAX_FULL_MUX_SECONDS = 2700; // 45 min cap for full unclipped FFmpeg mux/transcode
  const MAX_TRANSCRIBE_SECONDS = 1200; // 20 min cap for AI audio transcription
  const MAX_CLIP_SEGMENT_SECONDS = 900; // 15 min max clip length
  const SUBTITLE_CACHE_TTL_MS = 15 * 60_000;
  let activeFfmpegJobs = 0;

  const subtitleCache = new Map<
    string,
    {
      title: string;
      languageCode: string;
      source: 'youtube-captions' | 'ai-transcription';
      cues: SubtitleCue[];
      expiresAt: number;
    }
  >();

  async function readBoundedText(response: globalThis.Response): Promise<string> {
    const text = await response.text();
    if (text.length > MAX_UPSTREAM_BYTES) {
      return text.slice(0, MAX_UPSTREAM_BYTES);
    }
    return text;
  }

  function isValidYouTubeMediaHost(rawUrl: string | undefined): rawUrl is string {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return host === 'googlevideo.com' || host.endsWith('.googlevideo.com');
    } catch {
      return false;
    }
  }

  async function fetchYouTubePlayer(videoId: string): Promise<RawYouTubePlayerPayload | null> {
    const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US)',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.60.19',
            androidSdkVersion: 32,
            osName: 'Android',
            osVersion: '12',
          },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return null;
    }
    return (await response.json()) as RawYouTubePlayerPayload;
  }

  async function fetchFallbackNoEmbed(videoId: string): Promise<Partial<VideoPreviewData> | undefined> {
    try {
      const noEmbedRes = await fetch(buildNoEmbedUrl(buildCanonicalYouTubeUrl(videoId)), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6_000),
      });
      if (!noEmbedRes.ok) return undefined;
      const payload: unknown = await noEmbedRes.json();
      return parseNoEmbedResponse(payload, videoId);
    } catch {
      return undefined;
    }
  }

  function runFfmpegToTempFile(
    args: string[],
    outputPath: string,
    abortSignal: AbortSignal
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args, {
        shell: false,
        stdio: ['ignore', 'ignore', 'pipe'],
      });

      let stderrTail = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-800);
      });

      const killTimer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Media processing timed out. Try a shorter clip or direct stream.'));
      }, 120_000);

      const onAbort = () => {
        clearTimeout(killTimer);
        child.kill('SIGKILL');
        reject(new Error('Download canceled by client.'));
      };
      abortSignal.addEventListener('abort', onAbort, { once: true });

      child.on('error', (err) => {
        clearTimeout(killTimer);
        abortSignal.removeEventListener('abort', onAbort);
        reject(err);
      });

      child.on('close', (code) => {
        clearTimeout(killTimer);
        abortSignal.removeEventListener('abort', onAbort);
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(stderrTail || `FFmpeg exited with code ${code ?? 'unknown'}`));
        }
      });
    });
  }

  app.get('/api/video-info', rateLimitApi, async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    try {
      const [playerPayload, fallbackMeta] = await Promise.all([
        fetchYouTubePlayer(videoId).catch(() => null),
        fetchFallbackNoEmbed(videoId),
      ]);

      const info = extractMediaInfoFromPlayerResponse(playerPayload, videoId, fallbackMeta);
      if (!playerPayload && !fallbackMeta) {
        res.status(404).json({
          error: 'Could not find public video metadata for this YouTube ID.',
        });
        return;
      }

      res.json({ video: info });
    } catch (error) {
      console.error('Video info lookup failed:', error);
      res.status(502).json({
        error: 'Could not retrieve video stream details right now. Please try again.',
      });
    }
  });

  app.get('/api/thumbnail', rateLimitApi, async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const qualityRaw = typeof req.query.quality === 'string' ? req.query.quality.trim() : 'maxres';

    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId) || !isThumbnailQualityKey(qualityRaw)) {
      res.status(400).json({ error: 'Invalid thumbnail video ID or quality parameter.' });
      return;
    }

    try {
      const candidateUrls =
        qualityRaw === 'maxres'
          ? [
              `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
              `https://img.youtube.com/vi/${videoId}/sddefault.jpg`,
              `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            ]
          : qualityRaw === 'sd'
            ? [
                `https://img.youtube.com/vi/${videoId}/sddefault.jpg`,
                `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
              ]
            : [`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`];

      let chosenRes: globalThis.Response | null = null;
      for (const target of candidateUrls) {
        const upstream = await fetch(target, { signal: AbortSignal.timeout(8_000) });
        if (upstream.ok && upstream.body) {
          chosenRes = upstream;
          break;
        }
      }

      if (!chosenRes || !chosenRes.body) {
        res.status(404).json({ error: 'Thumbnail image is unavailable for this video.' });
        return;
      }

      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader(`${videoId}-${qualityRaw}-thumbnail`, 'jpg')
      );
      const contentLen = chosenRes.headers.get('content-length');
      if (contentLen) {
        res.setHeader('Content-Length', contentLen);
      }

      const nodeStream = Readable.fromWeb(chosenRes.body as NodeWebReadableStream);
      nodeStream.pipe(res);
    } catch (error) {
      console.error('Thumbnail download failed:', error);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to fetch thumbnail image right now.' });
      }
    }
  });

  app.get('/api/download', rateLimitApi, async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const formatKey = typeof req.query.format === 'string' ? req.query.format.trim() : '';
    const rawStart = typeof req.query.start === 'string' ? req.query.start.trim() : '';
    const rawEnd = typeof req.query.end === 'string' ? req.query.end.trim() : '';

    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId) || !isDownloadFormatKey(formatKey)) {
      res.status(400).json({ error: 'Invalid YouTube video ID or download format.' });
      return;
    }

    const hasClip = rawStart.length > 0 || rawEnd.length > 0;
    let startSec: number | null = null;
    let endSec: number | null = null;

    if (hasClip) {
      startSec = rawStart ? Number(rawStart) : 0;
      endSec = rawEnd ? Number(rawEnd) : null;
      if (
        !Number.isInteger(startSec) ||
        startSec < 0 ||
        endSec === null ||
        !Number.isInteger(endSec) ||
        endSec <= startSec ||
        endSec - startSec > MAX_CLIP_SEGMENT_SECONDS
      ) {
        res.status(400).json({
          error: 'Clip range must have valid integer timestamps and be at most 15 minutes long.',
        });
        return;
      }
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let tempOutputPath: string | null = null;
    let ffmpegSlotAcquired = false;

    try {
      const player = await fetchYouTubePlayer(videoId);
      const selection = selectStreamUrlsForDownload(player, formatKey);

      if (!selection) {
        res.status(404).json({
          error: 'Requested quality is unavailable for direct download on this video. Try another resolution or External Mirrors.',
        });
        return;
      }

      if (selection.videoStreamUrl && !isValidYouTubeMediaHost(selection.videoStreamUrl)) {
        res.status(502).json({ error: 'Upstream video host validation failed.' });
        return;
      }
      if (selection.audioStreamUrl && !isValidYouTubeMediaHost(selection.audioStreamUrl)) {
        res.status(502).json({ error: 'Upstream audio host validation failed.' });
        return;
      }

      const rawTitle = player?.videoDetails?.title?.trim() || videoId;
      const durationSec = player?.videoDetails?.lengthSeconds
        ? Number(player.videoDetails.lengthSeconds)
        : 0;
      const clipSuffix = hasClip && startSec !== null && endSec !== null
        ? ` (${startSec}s-${endSec}s)`
        : '';
      const disposition = buildContentDispositionHeader(
        `${rawTitle}${clipSuffix}`,
        selection.extension
      );

      // Direct pass-through streaming when no muxing/transcoding/trimming is needed
      if (
        !hasClip &&
        (selection.kind === 'direct-video' || selection.kind === 'direct-audio')
      ) {
        const directUrl =
          selection.kind === 'direct-video'
            ? selection.videoStreamUrl!
            : selection.audioStreamUrl!;
        const upstream = await fetch(directUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: abortController.signal,
        });

        if (!upstream.ok || !upstream.body) {
          res.status(502).json({ error: 'Upstream media stream rejected the request.' });
          return;
        }

        res.setHeader('Content-Type', selection.mimeType);
        res.setHeader('Content-Disposition', disposition);
        res.setHeader('Cache-Control', 'no-store');
        const upstreamLength = upstream.headers.get('content-length');
        if (upstreamLength) {
          res.setHeader('Content-Length', upstreamLength);
        }

        const nodeStream = Readable.fromWeb(upstream.body as NodeWebReadableStream);
        nodeStream.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        nodeStream.pipe(res);
        return;
      }

      if (!hasClip && Number.isFinite(durationSec) && durationSec > MAX_FULL_MUX_SECONDS) {
        res.status(400).json({
          error:
            'Videos over 45 minutes exceed direct muxing limits. Set a Clip Range (up to 15 min) or use direct 360p MP4 / M4A / External Mirrors.',
        });
        return;
      }

      if (activeFfmpegJobs >= MAX_CONCURRENT_FFMPEG) {
        res.status(429).json({
          error: 'Media processor is busy with other downloads. Please try again in a few seconds.',
        });
        return;
      }

      activeFfmpegJobs += 1;
      ffmpegSlotAcquired = true;

      const tmpDir = path.resolve(os.tmpdir());
      const candidatePath = path.resolve(
        tmpDir,
        `clipvault-${randomUUID()}.${selection.extension}`
      );
      if (!candidatePath.startsWith(tmpDir + path.sep)) {
        throw new Error('Invalid temp path resolution.');
      }
      tempOutputPath = candidatePath;

      const clipArgs =
        hasClip && startSec !== null && endSec !== null
          ? ['-ss', String(startSec), '-t', String(endSec - startSec)]
          : [];

      let ffmpegArgs: string[] = [];

      if (selection.kind === 'transcoded-mp3' || (selection.kind === 'direct-audio' && hasClip)) {
        const audioCodecArgs =
          selection.extension === 'mp3'
            ? ['-c:a', 'libmp3lame', '-b:a', `${selection.mp3BitrateKbps ?? 320}k`]
            : ['-c:a', 'copy'];
        ffmpegArgs = [
          '-y',
          ...clipArgs,
          '-i',
          selection.audioStreamUrl!,
          '-vn',
          ...audioCodecArgs,
          tempOutputPath,
        ];
      } else if (selection.kind === 'direct-video') {
        ffmpegArgs = [
          '-y',
          ...clipArgs,
          '-i',
          selection.videoStreamUrl!,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          tempOutputPath,
        ];
      } else {
        // muxed-video: combine adaptive video + adaptive audio cleanly
        const audioMuxArgs = selection.requiresAudioTranscode
          ? ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k']
          : ['-c', 'copy'];
        ffmpegArgs = [
          '-y',
          ...clipArgs,
          '-i',
          selection.videoStreamUrl!,
          ...clipArgs,
          '-i',
          selection.audioStreamUrl!,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          ...audioMuxArgs,
          '-movflags',
          '+faststart',
          tempOutputPath,
        ];
      }

      await runFfmpegToTempFile(ffmpegArgs, tempOutputPath, abortController.signal);
      if (abortController.signal.aborted) {
        return;
      }

      const stat = await fs.promises.stat(tempOutputPath);
      res.setHeader('Content-Type', selection.mimeType);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', disposition);
      res.setHeader('Cache-Control', 'no-store');

      await new Promise<void>((resolve) => {
        const readStream = fs.createReadStream(tempOutputPath!);
        const cleanup = () => {
          readStream.destroy();
          resolve();
        };
        res.on('close', cleanup);
        readStream.on('error', () => {
          if (!res.writableEnded) res.end();
          resolve();
        });
        readStream.on('end', resolve);
        readStream.pipe(res);
      });
    } catch (error) {
      console.error('Download processing failed:', error);
      if (!res.headersSent && !abortController.signal.aborted) {
        res.status(502).json({
          error:
            error instanceof Error && error.message
              ? error.message
              : 'Unable to prepare this download right now. Try another quality or External Mirrors.',
        });
      }
    } finally {
      if (ffmpegSlotAcquired) {
        activeFfmpegJobs = Math.max(0, activeFfmpegJobs - 1);
      }
      if (tempOutputPath) {
        fs.promises.unlink(tempOutputPath).catch(() => {});
      }
    }
  });

  app.get('/api/subtitles', rateLimitApi, async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const formatRaw = typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : 'srt';
    const langRaw = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
    const rawStart = typeof req.query.start === 'string' ? req.query.start.trim() : '';
    const rawEnd = typeof req.query.end === 'string' ? req.query.end.trim() : '';

    const isJsonPreview = formatRaw === 'json';
    if (
      !YOUTUBE_VIDEO_ID_REGEX.test(videoId) ||
      (!isJsonPreview && !isSubtitleFormat(formatRaw)) ||
      !isValidSubtitleLang(langRaw)
    ) {
      res.status(400).json({ error: 'Invalid subtitle video ID, format, or language parameter.' });
      return;
    }

    const hasClip = rawStart.length > 0 || rawEnd.length > 0;
    let startSec: number | null = null;
    let endSec: number | null = null;

    if (hasClip) {
      startSec = rawStart ? Number(rawStart) : 0;
      endSec = rawEnd ? Number(rawEnd) : null;
      if (
        !Number.isInteger(startSec) ||
        startSec < 0 ||
        endSec === null ||
        !Number.isInteger(endSec) ||
        endSec <= startSec ||
        endSec - startSec > MAX_CLIP_SEGMENT_SECONDS
      ) {
        res.status(400).json({
          error: 'Clip range must have valid integer timestamps and be at most 15 minutes long.',
        });
        return;
      }
    }

    const cacheKey = `${videoId}:${langRaw}:${startSec ?? ''}:${endSec ?? ''}`;
    const cached = subtitleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (isJsonPreview) {
        res.json({
          videoId,
          title: cached.title,
          languageCode: cached.languageCode,
          source: cached.source,
          cues: cached.cues,
        });
        return;
      }
      const ext = formatRaw as 'srt' | 'vtt';
      const content = ext === 'vtt' ? formatCuesToVtt(cached.cues) : formatCuesToSrt(cached.cues);
      res.setHeader(
        'Content-Type',
        ext === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8'
      );
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader(
          buildSubtitleFilename(cached.title, cached.languageCode, ext).replace(/\.[^.]+$/, ''),
          ext
        )
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(content);
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let tempAudioPath: string | null = null;
    let ffmpegSlotAcquired = false;

    try {
      const player = await fetchYouTubePlayer(videoId);
      const videoTitle = player?.videoDetails?.title?.trim() || `youtube-${videoId}`;
      const durationSec = player?.videoDetails?.lengthSeconds
        ? Number(player.videoDetails.lengthSeconds)
        : 0;

      let resolvedCues: SubtitleCue[] = [];
      let resolvedLang = langRaw;
      let resolvedSource: 'youtube-captions' | 'ai-transcription' = 'youtube-captions';

      // 1. Try YouTube's official timedtext track first when present
      const track = selectCaptionTrackBaseUrl(player, langRaw);
      if (track && isValidYouTubeTimedTextUrl(track.baseUrl)) {
        for (const fmt of ['vtt', 'srv3']) {
          try {
            const capUrl = new URL(track.baseUrl);
            capUrl.searchParams.set('fmt', fmt);
            const capRes = await fetch(capUrl.toString(), {
              method: 'GET',
              headers: {
                'User-Agent':
                  'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US)',
                Accept: 'text/vtt, application/xml, text/xml',
              },
              signal: AbortSignal.timeout(8_000),
            });

            if (capRes.status === 429 || capRes.status === 403) {
              break;
            }
            if (capRes.ok) {
              const rawBody = await readBoundedText(capRes);
              const trimmed = rawBody.trimStart();
              if (trimmed && !trimmed.startsWith('<html') && !trimmed.startsWith('<!doctype')) {
                const parsed =
                  fmt === 'vtt' || trimmed.startsWith('WEBVTT')
                    ? parseVttOrSrtToCues(trimmed)
                    : parseTimedTextXmlToCues(trimmed);
                if (parsed.length > 0) {
                  resolvedCues = hasClip ? clipCuesToRange(parsed, startSec, endSec) : parsed;
                  resolvedLang = track.languageCode;
                  resolvedSource = 'youtube-captions';
                  break;
                }
              }
            }
          } catch {
            // Fall through cleanly to next format or audio transcription
          }
        }
      }

      // 2. Fallback to real audio extraction + Gemini transcription when YouTube timedtext is unavailable/blocked
      if (resolvedCues.length === 0) {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'YouTube timedtext captions are unavailable from this server and GEMINI_API_KEY is not configured for transcription.',
          });
          return;
        }

        if (!hasClip && Number.isFinite(durationSec) && durationSec > MAX_TRANSCRIBE_SECONDS) {
          res.status(413).json({
            error:
              'Full-length subtitle transcription supports videos up to 20 minutes. Use the Clip Range inputs to transcribe a 15-minute segment.',
          });
          return;
        }

        const audioSelection =
          selectStreamUrlsForDownload(player, 'm4a-128') ??
          selectStreamUrlsForDownload(player, 'webm-opus') ??
          selectStreamUrlsForDownload(player, 'mp4-360');

        const mediaInputUrl = audioSelection?.audioStreamUrl ?? audioSelection?.videoStreamUrl;
        if (!mediaInputUrl || !isValidYouTubeMediaHost(mediaInputUrl)) {
          res.status(404).json({
            error: 'No playable audio stream was found to extract subtitles for this video.',
          });
          return;
        }

        if (activeFfmpegJobs >= MAX_CONCURRENT_FFMPEG) {
          res.status(503).json({
            error: 'The media processor is busy right now. Please retry in a few seconds.',
          });
          return;
        }

        activeFfmpegJobs += 1;
        ffmpegSlotAcquired = true;

        const clipArgs =
          hasClip && startSec !== null && endSec !== null
            ? ['-ss', String(startSec), '-t', String(endSec - startSec)]
            : [];
        tempAudioPath = path.join(os.tmpdir(), `clipvault-cap-${randomUUID()}.mp3`);

        await runFfmpegToTempFile(
          [
            '-y',
            '-loglevel',
            'error',
            ...clipArgs,
            '-i',
            mediaInputUrl,
            '-vn',
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'libmp3lame',
            '-b:a',
            '32k',
            '-f',
            'mp3',
            tempAudioPath,
          ],
          tempAudioPath,
          abortController.signal
        );

        activeFfmpegJobs = Math.max(0, activeFfmpegJobs - 1);
        ffmpegSlotAcquired = false;

        const audioBuffer = await fs.promises.readFile(tempAudioPath);
        await fs.promises.unlink(tempAudioPath).catch(() => {});
        tempAudioPath = null;

        if (audioBuffer.length > 18 * 1024 * 1024) {
          res.status(413).json({
            error: 'Extracted audio segment exceeds the transcription size limit. Use Clip Range for a shorter segment.',
          });
          return;
        }

        const audioPart = {
          inlineData: {
            mimeType: 'audio/mp3',
            data: audioBuffer.toString('base64'),
          },
        };

        const langInstruction =
          langRaw && langRaw.toLowerCase() !== 'auto'
            ? ` Output captions in language code "${langRaw}".`
            : '';

        // Try Gemini 3.5 Transcribe WebVTT first (bounded cleanly so cold latency stays responsive)
        try {
          const transcribeRes = await Promise.race([
            ai.models.generateContent({
              model: 'gemini-3.5-transcribe',
              contents: {
                parts: [
                  audioPart,
                  {
                    text:
                      'Generate accurate WebVTT closed captions with MM:SS.mmm --> MM:SS.mmm timestamps for all speech and lyrics in this audio.' +
                      langInstruction +
                      ' Output ONLY valid WebVTT starting with WEBVTT.',
                  },
                ],
              },
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('transcribe-timeout')), 12_000)
            ),
          ]);
          resolvedCues = parseGeminiSubtitleOutputToCues(transcribeRes.text ?? '');
        } catch {
          resolvedCues = [];
        }

        if (resolvedCues.length === 0) {
          const structuredRes = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                audioPart,
                {
                  text:
                    'Transcribe all speech or lyrics in this audio into concise, well-timed subtitle cues (each 2 to 6 seconds long).' +
                    langInstruction,
                },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startSeconds: { type: Type.NUMBER },
                    endSeconds: { type: Type.NUMBER },
                    text: { type: Type.STRING },
                  },
                  required: ['startSeconds', 'endSeconds', 'text'],
                },
              },
            },
          });
          resolvedCues = parseGeminiSubtitleOutputToCues(structuredRes.text ?? '[]');
        }

        resolvedLang = langRaw;
        resolvedSource = 'ai-transcription';
      }

      if (resolvedCues.length === 0) {
        res.status(404).json({
          error: 'No spoken dialogue or lyrics could be extracted as subtitles for this video.',
        });
        return;
      }

      if (subtitleCache.size >= 50) {
        const oldestKey = subtitleCache.keys().next().value;
        if (oldestKey) subtitleCache.delete(oldestKey);
      }
      subtitleCache.set(cacheKey, {
        title: videoTitle,
        languageCode: resolvedLang,
        source: resolvedSource,
        cues: resolvedCues,
        expiresAt: Date.now() + SUBTITLE_CACHE_TTL_MS,
      });

      if (isJsonPreview) {
        res.json({
          videoId,
          title: videoTitle,
          languageCode: resolvedLang,
          source: resolvedSource,
          cues: resolvedCues,
        });
        return;
      }

      const ext = formatRaw as 'srt' | 'vtt';
      const content = ext === 'vtt' ? formatCuesToVtt(resolvedCues) : formatCuesToSrt(resolvedCues);
      res.setHeader(
        'Content-Type',
        ext === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8'
      );
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader(
          buildSubtitleFilename(videoTitle, resolvedLang, ext).replace(/\.[^.]+$/, ''),
          ext
        )
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(content);
    } catch (error) {
      console.error('Subtitle extraction failed:', error);
      if (!res.headersSent && !abortController.signal.aborted) {
        res.status(502).json({
          error:
            error instanceof Error && error.message
              ? error.message
              : 'Unable to extract subtitles for this video right now.',
        });
      }
    } finally {
      if (ffmpegSlotAcquired) {
        activeFfmpegJobs = Math.max(0, activeFfmpegJobs - 1);
      }
      if (tempAudioPath) {
        fs.promises.unlink(tempAudioPath).catch(() => {});
      }
    }
  });

  app.get('/api/playlist', rateLimitApi, async (req, res) => {
    const rawList = typeof req.query.list === 'string' ? req.query.list.trim() : '';
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';

    const playlistId = YOUTUBE_PLAYLIST_ID_REGEX.test(rawList)
      ? rawList
      : rawUrl
        ? extractYouTubePlaylistId(rawUrl)
        : null;

    if (!playlistId) {
      res.status(400).json({
        error: 'Please provide a valid public YouTube playlist URL or playlist ID.',
      });
      return;
    }

    try {
      let playlist: PlaylistFeedResult | null = null;

      const xmlUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`;
      const xmlResponse = await fetch(xmlUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
          'User-Agent': 'ClipVault/1.0',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (xmlResponse.ok) {
        const xmlText = await readBoundedText(xmlResponse);
        const parsedXml = parseYouTubePlaylistAtomXml(xmlText, playlistId, MAX_BATCH_VIDEOS);
        if (parsedXml.items.length > 0) {
          playlist = parsedXml;
        }
      }

      if (!playlist) {
        const pageUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
        const pageResponse = await fetch(pageUrl, {
          method: 'GET',
          headers: {
            Accept: 'text/html',
            'Accept-Language': 'en-US,en;q=0.9',
            'User-Agent': 'Mozilla/5.0 (compatible; ClipVault/1.0)',
          },
          signal: AbortSignal.timeout(10_000),
        });

        if (pageResponse.ok) {
          const htmlText = await readBoundedText(pageResponse);
          const parsedHtml = extractPlaylistFromHtml(htmlText, playlistId, MAX_BATCH_VIDEOS);
          if (parsedHtml.items.length > 0) {
            playlist = parsedHtml;
          }
        }
      }

      if (!playlist || playlist.items.length === 0) {
        res.status(404).json({
          error:
            'No public videos were found in this playlist. Make sure the playlist is public or unlisted and contains videos.',
        });
        return;
      }

      res.json({ playlist });
    } catch (error) {
      console.error('Playlist lookup failed:', error);
      res.status(502).json({
        error: 'Could not reach YouTube to load this playlist right now. Please try again.',
      });
    }
  });

  app.post('/api/analyze-video', rateLimitApi, async (req, res) => {
    const body = req.body as {
      videoId?: unknown;
      title?: unknown;
      channelName?: unknown;
    } | null;

    const videoId = typeof body?.videoId === 'string' ? body.videoId.trim() : '';
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 300) : '';
    const channelName =
      typeof body?.channelName === 'string' ? body.channelName.trim().slice(0, 160) : '';

    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId) || !title) {
      res.status(400).json({
        error: 'A valid YouTube video ID and title are required for evaluation.',
      });
      return;
    }

    const decisionsAi = getDecisionsClient();
    if (!decisionsAi) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Set GEMINI_API_KEY in Secrets.',
      });
      return;
    }

    try {
      const payloadText = JSON.stringify({
        videoId,
        title,
        channelName: channelName || 'Unknown channel',
      });

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [{ type: 'text', text: payloadText }],
        questions: {
          category: {
            type: 'choice',
            instructions: 'Classify this YouTube video into the single best category based on its title and channelName.',
            criteria: {
              education_tutorial:
                'Tutorials, courses, coding guides, lectures, or educational explainers.',
              music_audio:
                'Music videos, songs, remixes, live concerts, podcasts, or ambient audio.',
              tech_review:
                'Hardware or software reviews, product demos, or tech industry commentary.',
              entertainment_vlog:
                'Vlogs, comedy, gaming, sports highlights, trailers, or general entertainment.',
              other: 'Anything outside these categories.',
            },
          },
          recommended_format: {
            type: 'choice',
            instructions:
              'Which download format is best suited for this YouTube video given its title and channelName?',
            criteria: {
              mp4_video: 'Visual content where watching the video stream is essential.',
              mp3_audio:
                'Audio-focused content such as songs, podcasts, lectures, or playlists.',
              either_format: 'Works equally well as either video or audio.',
            },
          },
          is_audio_friendly: {
            type: 'noul',
            instructions:
              'Is this video suitable for audio-only listening without watching the screen?',
            criteria: {
              true_description: 'Audio alone conveys the primary value of the video.',
              false_description: 'Visual demonstrations or footage are essential.',
            },
          },
          reference_depth: {
            type: 'score',
            instructions:
              'Rate the informational and reference depth of this video on the ordered rubric.',
            criteria: [...REFERENCE_RUBRIC_CRITERIA],
          },
        },
      });

      if (!result.answers) {
        res.status(400).json({
          error: 'The evaluation was blocked or returned no answers for this video metadata.',
          promptFeedback: result.prompt_feedback ?? null,
        });
        return;
      }

      const analysis = parseVideoDecisionAnswers(
        result.answers as unknown as RawDecisionAnswers
      );
      res.json({ analysis });
    } catch (error) {
      console.error('Decisions API evaluation failed:', error);
      const status =
        typeof (error as { status?: unknown })?.status === 'number' &&
        (error as { status: number }).status >= 400 &&
        (error as { status: number }).status < 500
          ? (error as { status: number }).status
          : 502;
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Failed to evaluate video with Gemini Decision 1.';
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
