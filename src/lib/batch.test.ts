import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLinksExportText,
  extractPlaylistFromHtml,
  parseBatchYouTubeInput,
  parseYouTubePlaylistAtomXml,
  shouldAutoSwitchToBatch,
} from './batch';
import { buildDownloadTargets } from './downloader';

test('parseBatchYouTubeInput extracts unique videos, playlists, and invalid tokens', () => {
  const raw = `
    https://www.youtube.com/watch?v=dQw4w9WgXcQ
    https://youtu.be/dQw4w9WgXcQ
    https://www.youtube.com/shorts/9bZkp7q19f0
    https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI
    https://not-youtube.example.com/watch?v=abc
  `;
  const result = parseBatchYouTubeInput(raw);
  assert.equal(result.videos.length, 2);
  assert.equal(result.videos[0].videoId, 'dQw4w9WgXcQ');
  assert.equal(result.videos[1].videoId, '9bZkp7q19f0');
  assert.equal(result.duplicateVideoCount, 1);
  assert.equal(result.playlists.length, 1);
  assert.equal(result.playlists[0].playlistId, 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
  assert.deepEqual(result.invalidTokens, ['https://not-youtube.example.com/watch?v=abc']);
});

test('parseYouTubePlaylistAtomXml parses playlist title, author, and video entries', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
    <title>Coding &amp; Architecture Mix</title>
    <author><name>Tech Channel</name></author>
    <entry>
      <yt:videoId>dQw4w9WgXcQ</yt:videoId>
      <title>First Video &quot;HD&quot;</title>
      <author>
        <name>Creator One</name>
        <uri>https://www.youtube.com/channel/UC123</uri>
      </author>
    </entry>
    <entry>
      <yt:videoId>invalid</yt:videoId>
      <title>Skip Me</title>
    </entry>
    <entry>
      <yt:videoId>9bZkp7q19f0</yt:videoId>
      <title>Second Video</title>
      <author>
        <name>Creator Two</name>
        <uri>javascript:alert(1)</uri>
      </author>
    </entry>
  </feed>`;

  const parsed = parseYouTubePlaylistAtomXml(xml, 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
  assert.equal(parsed.title, 'Coding & Architecture Mix');
  assert.equal(parsed.channelName, 'Tech Channel');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].title, 'First Video "HD"');
  assert.equal(parsed.items[0].channelUrl, 'https://www.youtube.com/channel/UC123');
  assert.equal(parsed.items[1].channelUrl, null);
});

test('extractPlaylistFromHtml safely extracts playlistVideoRenderer entries', () => {
  const html = `<html><head><title>Web Performance Talks - YouTube</title></head><body>
    <script>var ytInitialData = {"contents":{"playlistVideoRenderer":{"videoId":"dQw4w9WgXcQ","title":{"runs":[{"text":"Talk One \\"Fast\\""}]}}},"other":{"playlistVideoRenderer":{"videoId":"9bZkp7q19f0","title":{"runs":[{"text":"Talk Two"}]}}}};</script>
  </body></html>`;
  const parsed = extractPlaylistFromHtml(html, 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
  assert.equal(parsed.title, 'Web Performance Talks');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].title, 'Talk One "Fast"');
  assert.equal(parsed.items[1].videoId, '9bZkp7q19f0');
});

test('shouldAutoSwitchToBatch detects multi-URL and playlist inputs', () => {
  assert.equal(shouldAutoSwitchToBatch('https://youtu.be/dQw4w9WgXcQ'), false);
  assert.equal(
    shouldAutoSwitchToBatch('https://youtu.be/dQw4w9WgXcQ\nhttps://youtu.be/9bZkp7q19f0'),
    true
  );
  assert.equal(
    shouldAutoSwitchToBatch('https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'),
    true
  );
});

test('buildLinksExportText formats selected URLs cleanly', () => {
  const items = [
    {
      videoId: 'dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Video 1',
      channelName: 'Channel 1',
      channelUrl: null,
      links: buildDownloadTargets('dQw4w9WgXcQ'),
    },
  ];
  assert.equal(
    buildLinksExportText(items, 'server1'),
    'https://www.ssyoutube.com/watch?v=dQw4w9WgXcQ'
  );
});
