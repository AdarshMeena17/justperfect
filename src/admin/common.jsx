import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, X, Trash2, UploadCloud, LoaderCircle } from 'lucide-react';
import { request } from '../lib/api';

export function Logo() {
  return <span className="studio-logo">JUSTPERFECT<span>.</span></span>;
}
export function SiteLink() {
  return <a className="jp-btn" href="/" target="_blank" rel="noopener noreferrer">View website <ArrowUpRight size={16}/></a>;
}
export function Notice({ children }) {
  return children ? <p className="warning" role="alert">{children}</p> : null;
}
export function Modal({ title, close, children, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header><h2 id="dialog-title">{title}</h2><button type="button" className="square" aria-label="Close" disabled={busy} onClick={close}><X/></button></header>
    {children}
  </dialog>;
}
export function Confirm({ question, detail, onConfirm, close, label = 'Remove' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Modal title={question} close={close} busy={busy}>
    <div className="fields"><p>{detail}</p><Notice>{error}</Notice></div>
    <footer><button className="jp-btn" disabled={busy} onClick={close}>Cancel</button>
      <button className="jp-btn primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await onConfirm(); close(); } catch (e) { setBusy(false); setError(e.message); }
      }}><Trash2/>{label}</button></footer>
  </Modal>;
}
export function Cover({ video }) {
  return <div className="cover">{video.poster && <img src={video.poster} alt="" loading="lazy" />}</div>;
}
export function FilePicker({ kind, enabled, onFile, file, label }) {
  const [hover, setHover] = useState(false);
  const [error, setError] = useState('');
  const video = kind === 'video';
  const types = video ? ['video/mp4'] : ['image/png','image/jpeg','image/webp'];
  function select(next) {
    if (!next) return;
    if (!types.includes(next.type) || next.size <= 0 || next.size > (video ? 1e8 : 1e7)) {
      setError(video ? 'Choose an MP4 file up to 100 MB.' : 'Choose a JPG, WEBP or PNG up to 10 MB.'); return;
    }
    setError('');
    onFile(next);
  }
  return <div>
    <label className={'drop' + (hover ? ' dragging' : '') + (!enabled ? ' muted' : '')}
      onDragOver={e => { e.preventDefault(); setHover(enabled); }} onDragLeave={() => setHover(false)}
      onDrop={e => { e.preventDefault(); setHover(false); if (enabled) select(e.dataTransfer.files[0]); }}>
      <UploadCloud/><span>{file?.name || label}
        <small>{!enabled ? 'Connect Cloudinary to enable uploads' : video ? 'H.264 MP4 · Up to 100 MB' : 'JPG, PNG or WEBP · Up to 10 MB'}</small>
      </span>
      <input className="sr" disabled={!enabled} aria-label={label} type="file" accept={types.join(',')}
        onChange={e => { select(e.target.files[0]); e.target.value = ''; }} />
    </label>
    {file && <button className="text-button" type="button" onClick={() => onFile(null)}>Clear selection</button>}
    <Notice>{error}</Notice>
  </div>;
}
export function useLocalUrl(file) {
  const [selection, setSelection] = useState(null);
  useEffect(() => {
    if (!file) { setSelection(null); return; }
    const url = URL.createObjectURL(file);
    setSelection({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return selection && selection.file === file ? selection.url : undefined;
}
// Keep the verified upload ID while retrying a failed catalog save.
const uploads = new WeakMap();
export async function upload(file, kind, progress) {
  if (!file) return undefined;
  if (uploads.has(file)) return uploads.get(file);
  const { endpoint, params } = await request('sign', { kind });
  const body = new FormData();
  for (const [key, value] of Object.entries(params)) body.append(key, value);
  body.append('file', file);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.responseType = 'json';
    xhr.timeout = 300000;
    xhr.upload.onprogress = e => { if (e.lengthComputable) progress('Uploading ' + kind + ' · ' + Math.round(100*e.loaded/e.total) + '%'); };
    xhr.onabort = xhr.ontimeout = xhr.onerror = () => reject(new Error('Upload interrupted. Try again.'));
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300 || xhr.response?.public_id !== params.public_id) {
        reject(new Error(xhr.response?.error?.message || 'The upload failed. Check your file and connection.')); return;
      }
      uploads.set(file, params.public_id);
      resolve(params.public_id);
    };
    xhr.send(body);
  });
}
export function Submit({ busy, label = 'Save changes', disabled }) {
  return <button type="submit" className="jp-btn primary" disabled={!!busy || disabled}>
    {busy && <LoaderCircle className="spin"/>}{busy || label}
  </button>;
}
