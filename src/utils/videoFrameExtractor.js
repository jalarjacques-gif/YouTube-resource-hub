// Browser-based local video frame extractor & image compressor
// Reads a selected local video file via HTML5 <video> + <canvas> without uploading the video itself.

export function formatSecToTimestamp(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimestampToSeconds(ts) {
  if (typeof ts === 'number' && !Number.isNaN(ts)) return Math.max(0, Math.floor(ts));
  if (!ts || typeof ts !== 'string') return 0;
  const parts = ts.trim().split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function getVideoMetadata(objectUrl) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = video.duration || 0;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      cleanup();
      resolve({ duration, width, height });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Could not read video metadata. Try an MP4 or WebM file.'));
    };
  });
}

export async function captureFramesAtTimestamps(objectUrl, timestampsSeconds, onProgress) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const results = [];

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Failed to decode video frames in browser.'));
    };

    video.onloadeddata = async () => {
      try {
        const duration = video.duration || 10;
        const maxWidth = 960;
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const scale = vw > maxWidth ? maxWidth / vw : 1;
        canvas.width = Math.round(vw * scale);
        canvas.height = Math.round(vh * scale);

        for (let i = 0; i < timestampsSeconds.length; i++) {
          const rawSec = Number(timestampsSeconds[i]) || 0;
          const safeSec = Math.min(Math.max(0.2, rawSec), Math.max(0.2, duration - 0.3));

          if (onProgress) {
            onProgress(i + 1, timestampsSeconds.length);
          }

          await new Promise((seekResolve) => {
            let done = false;
            const timer = setTimeout(() => {
              if (!done) {
                done = true;
                seekResolve();
              }
            }, 4000);

            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              clearTimeout(timer);
              if (!done) {
                done = true;
                // Slight delay ensures decoded frame is painted
                setTimeout(seekResolve, 60);
              }
            };

            video.addEventListener('seeked', onSeeked);
            video.currentTime = safeSec;
          });

          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.80);
          results.push({
            timestampSeconds: Math.floor(safeSec),
            timestamp: formatSecToTimestamp(safeSec),
            imageBase64: dataUrl
          });
        }

        cleanup();
        resolve(results);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };
  });
}

export function compressImageFileToDataUrl(file, maxWidth = 960, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}
