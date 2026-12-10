export function InfoSections() {
  return (
    <div className="mt-16 pt-12 border-t border-[#1E2636] space-y-14">
      <section id="supported-links" className="scroll-mt-24 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          01. Supported YouTube Link Formats
        </h2>
        <p className="text-sm text-[#94A3B8] max-w-2xl leading-relaxed">
          Paste a single YouTube video link, multiple URLs at once, or a public playlist link. ClipVault extracts video identifiers and loads thumbnails, titles, channels, and download options cleanly.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">Standard Watch URLs</h3>
            <p className="font-mono text-xs text-[#94A3B8] break-all">
              youtube.com/watch?v=dQw4w9WgXcQ
            </p>
          </div>
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">Short Links &amp; Shorts</h3>
            <p className="font-mono text-xs text-[#94A3B8] break-all">
              youtu.be/dQw4w9WgXcQ · /shorts/9bZkp7q19f0
            </p>
          </div>
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">Playlists &amp; Batch Lists</h3>
            <p className="font-mono text-xs text-[#94A3B8] break-all">
              youtube.com/playlist?list=PL...
            </p>
          </div>
        </div>
      </section>

      <section id="servers" className="scroll-mt-24 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          02. Direct Downloads, Clipping &amp; Mirrors
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1">
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">HD MP4 Video &amp; Clipping</h3>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Download up to 4K/1080p/720p MP4 with synced AAC audio, or set a custom Start and End timestamp to save only the segment you need.
            </p>
          </div>
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">Audio, Subtitles &amp; Thumbnails</h3>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Extract 320 kbps or 192 kbps MP3, original M4A AAC, Opus WebM, timestamped SRT/VTT subtitles, and direct JPG thumbnails with no extra steps.
            </p>
          </div>
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#E2E8F0]">External Mirrors</h3>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Whenever a video is restricted from direct extraction, switch to the External Mirrors tab (SSYouTube, YouTubePP, or Cobalt).
            </p>
          </div>
        </div>
      </section>

      <section id="faq" className="scroll-mt-24 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          03. Common Questions
        </h2>
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <dt className="text-sm font-semibold text-[#E2E8F0]">
              How do 1080p, 4K MP4, MP3, and SRT/VTT downloads work?
            </dt>
            <dd className="text-sm text-[#94A3B8] leading-relaxed">
              ClipVault resolves available YouTube video, audio, and caption streams on the server, muxes HD formats cleanly, and extracts timestamped SRT/VTT subtitles directly to your browser.
            </dd>
          </div>
          <div className="border-t border-[#232D3F] pt-3 space-y-1.5">
            <dt className="text-sm font-semibold text-[#E2E8F0]">
              How do I save just part of a video, audio track, or subtitles?
            </dt>
            <dd className="text-sm text-[#94A3B8] leading-relaxed">
              Enter Start and End timestamps (such as 0:15 to 0:45) inside the Clip Range bar before clicking any MP4, MP3, M4A, SRT, or VTT download button.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
