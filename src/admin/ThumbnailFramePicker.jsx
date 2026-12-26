import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { Notice } from './common';
import { thumbnailCrop } from './thumbnail';

function timeLabel(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return minutes + ':' + remainder;
}

function drawFrame(video, canvas, crop) {
  canvas.width = crop.outputWidth;
  canvas.height = crop.outputHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not initialize the thumbnail preview.');
  context.drawImage(video, crop.x, crop.y, crop.width, crop.height,
    0, 0, canvas.width, canvas.height);
}

export default function ThumbnailFramePicker({ src, onSelect, onCancel }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const drag = useRef(null);
  const [metadata, setMetadata] = useState(null);
  const [time, setTime] = useState(0);
  const [aspect, setAspect] = useState('original');
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [ready, setReady] = useState(false);
  const [frame, setFrame] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  const crop = useMemo(() => metadata &&
    thumbnailCrop(metadata.width, metadata.height, aspect, zoom, horizontal, vertical),
    [metadata, aspect, zoom, horizontal, vertical]);

  function frameReady() {
    const video = videoRef.current;
    if (!video || video.seeking || video.readyState < 2) return;
    setReady(true);
    setFrame(value => value + 1);
  }

  function seek(value) {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const next = Math.max(0, Math.min(value, Math.max(0, video.duration - 0.05)));
    setTime(next);
    if (Math.abs(video.currentTime - next) < 0.001 && !video.seeking) {
      frameReady();
      return;
    }
    setReady(false);
    video.currentTime = next;
  }

  function loadedMetadata(event) {
    const { videoWidth: width, videoHeight: height, duration } = event.currentTarget;
    if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
      setError('This video does not provide usable frames. You can upload a custom image instead.');
      return;
    }
    setMetadata({ width, height, duration });
    seek(Math.min(1, duration / 2));
  }

  useEffect(() => {
    if (!ready || !crop || !canvasRef.current || !videoRef.current) return;
    try {
      drawFrame(videoRef.current, canvasRef.current, crop);
      setError('');
    } catch {
      setError('Could not preview this frame. Try another frame or upload a custom image.');
    }
  }, [ready, crop, frame]);

  function reset() {
    setAspect('original');
    setZoom(1);
    setHorizontal(50);
    setVertical(50);
  }

  // The range controls also allow keyboard adjustment. Dragging the image
  // gives mouse and touch users a direct way to position the crop.
  function startDrag(event) {
    if (!ready || capturing || !crop) return;
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { x: event.clientX, y: event.clientY, horizontal, vertical, rect };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveDrag(event) {
    if (!drag.current || !crop) return;
    const start = drag.current;
    const width = metadata.width - crop.width;
    const height = metadata.height - crop.height;
    if (width > 0.01) setHorizontal(Math.max(0, Math.min(100,
      start.horizontal - (event.clientX - start.x) / start.rect.width * crop.width / width * 100)));
    if (height > 0.01) setVertical(Math.max(0, Math.min(100,
      start.vertical - (event.clientY - start.y) / start.rect.height * crop.height / height * 100)));
  }

  async function useFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!ready || !crop || !video || !canvas || video.seeking || video.readyState < 2 || capturing) return;
    setCapturing(true);
    setError('');
    try {
      drawFrame(video, canvas, crop);
      const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!image || !image.size || image.size > 10000000) throw new Error('Image could not be exported.');
      const name = 'video-frame-' + Math.round(video.currentTime * 1000) + 'ms.jpg';
      onSelect(new File([image], name, { type: 'image/jpeg' }));
    } catch {
      setError('Could not export this frame. Try a different frame or upload a custom image.');
    } finally {
      setCapturing(false);
    }
  }

  const maxTime = metadata ? Math.max(0, metadata.duration - 0.05) : 0;
  const canPanX = crop && metadata.width - crop.width > 0.01;
  const canPanY = crop && metadata.height - crop.height > 0.01;
  return <section className="frame-editor" aria-label="Video thumbnail editor">
    <div className="frame-editor__heading">
      <strong>Choose a video frame</strong>
      <button type="button" className="text-button" disabled={capturing} onClick={onCancel}>Cancel</button>
    </div>
    <video ref={videoRef} className="frame-editor__source" src={src} preload="auto"
      crossOrigin="anonymous" muted playsInline aria-hidden="true" tabIndex={-1}
      onLoadedMetadata={loadedMetadata} onLoadedData={frameReady}
      onSeeking={() => setReady(false)} onSeeked={frameReady}
      onError={() => { setReady(false); setError('Could not load video frames. You can still upload a custom image.'); }} />
    <div className="frame-editor__preview">
      {metadata && <canvas ref={canvasRef} aria-label="Cropped thumbnail preview"
        className={canPanX || canPanY ? 'is-draggable' : ''}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onLostPointerCapture={() => { drag.current = null; }} />}
      {!ready && !error && <span className="frame-editor__loading" role="status">{metadata ? 'Loading frame…' : 'Loading video…'}</span>}
    </div>
    <label className="frame-editor__range">
      <span>Frame <small>{timeLabel(time)} / {timeLabel(metadata?.duration || 0)}</small></span>
      <input type="range" aria-label="Thumbnail frame time" min="0" max={maxTime} step="0.05"
        value={time} disabled={!metadata || maxTime === 0 || capturing} onChange={e => seek(Number(e.target.value))}/>
    </label>
    <label>Crop ratio
      <select value={aspect} disabled={!metadata || capturing} onChange={e => setAspect(e.target.value)}>
        <option value="original">Original video ratio</option>
        <option value="landscape">Landscape (16:9)</option>
        <option value="portrait">Portrait (9:16)</option>
        <option value="square">Square (1:1)</option>
      </select>
    </label>
    <label className="frame-editor__range">
      <span>Zoom <small>{Math.round(zoom * 100)}%</small></span>
      <input type="range" aria-label="Thumbnail zoom" min="1" max="3" step="0.05" value={zoom}
        disabled={!metadata || capturing} onChange={e => setZoom(Number(e.target.value))}/>
    </label>
    <div className="pair">
      <label className="frame-editor__range">Horizontal position
        <input type="range" aria-label="Horizontal crop position" min="0" max="100" step="1" value={horizontal}
          disabled={!canPanX || capturing} onChange={e => setHorizontal(Number(e.target.value))}/>
      </label>
      <label className="frame-editor__range">Vertical position
        <input type="range" aria-label="Vertical crop position" min="0" max="100" step="1" value={vertical}
          disabled={!canPanY || capturing} onChange={e => setVertical(Number(e.target.value))}/>
      </label>
    </div>
    <small>Drag the preview to position the crop. The selected image is saved when you save the video.</small>
    <Notice>{error}</Notice>
    <div className="frame-editor__actions">
      <button type="button" className="jp-btn" disabled={!metadata || capturing} onClick={reset}><RotateCcw/>Reset crop</button>
      <button type="button" className="jp-btn primary" disabled={!ready || !!error || capturing} onClick={useFrame}>
        <Check/>{capturing ? 'Preparing image…' : 'Use this thumbnail'}
      </button>
    </div>
  </section>;
}
