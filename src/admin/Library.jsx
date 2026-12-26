import { useState } from 'react';
import { Star, Search, GripVertical, ArrowUp, ArrowDown, Pencil, Trash2, Film, X, Image as ImageIcon } from 'lucide-react';
import { Cover, Modal, Notice, FilePicker, upload, Submit, useLocalUrl, Confirm } from './common';
import ThumbnailFramePicker from './ThumbnailFramePicker';

export function VideoEditor({ item, studio, save, close }) {
  const { catalog, uploads } = studio;
  const [form, setForm] = useState({
    id: item?.id, title: item?.title || '', category: item?.category || catalog.categories[0],
    description: item?.description || '', orientation: item?.orientation || 'portrait',
    featured: catalog.featured.includes(item?.id), published: item?.published || false,
  });
  const [video, setVideo] = useState(null);
  const [image, setImage] = useState(null);
  const [fromFrame, setFromFrame] = useState(false);
  const [choosingFrame, setChoosingFrame] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const videoUrl = useLocalUrl(video);
  const imageUrl = useLocalUrl(image);
  const src = video ? videoUrl : item?.src;
  const poster = image ? imageUrl : (!video && item?.poster) || undefined;
  function changeVideo(file) {
    setVideo(file);
    setChoosingFrame(false);
    if (fromFrame) {
      setImage(null);
      setFromFrame(false);
    }
  }
  function changeThumbnail(file, frame = false) {
    setImage(file);
    setFromFrame(frame);
    setChoosingFrame(false);
  }
  const field = name => ({ value: form[name], onChange: e => setForm({ ...form, [name]: e.target.value }) });
  const toggle = name => ({ type: 'checkbox', checked: form[name], onChange: e => setForm({ ...form, [name]: e.target.checked }) });
  async function submit(e) {
    e.preventDefault();
    if (choosingFrame) return;
    setBusy('Saving…');
    setError('');
    let file, cover;
    try {
      file = await upload(video, 'video', setBusy);
      cover = await upload(image, 'image', setBusy);
      setBusy(file || cover ? 'Verifying and saving…' : 'Saving…');
      await save('video', { ...form, upload: file, cover });
      close();
    } catch (e) {
      setBusy('');
      setError(file || cover ? e.message + ' Retry saving in this editor to reuse the completed upload.' : e.message);
    }
  }
  return <Modal title={item ? 'Edit video' : 'Add video'} close={close} busy={!!busy}>
    <form onSubmit={submit}>
      <fieldset className="fields" disabled={!!busy}>
        {src && !choosingFrame && <video key={src} className="player" controls playsInline preload="none" poster={poster} src={src} />}
        <FilePicker kind="video" label={item ? 'Replace video' : 'Select or drop your video'} enabled={uploads} file={video} onFile={changeVideo}/>
        <label>Title<input required maxLength={95} placeholder="Project name" {...field('title')}/></label>
        <div className="pair">
          <label>Category<select {...field('category')}>{catalog.categories.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Frame<select {...field('orientation')} disabled={!!video || !item}>{['portrait','landscape','square'].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
        </div>
        {(!!video || !item) && <small>The frame is detected on upload. A new video replaces the previous thumbnail.</small>}
        <label>Description<textarea maxLength={650} placeholder="What went into this film?" {...field('description')}/></label>
        <section className="thumbnail-settings" aria-label="Thumbnail settings">
          <div className="thumbnail-settings__summary">
            {poster && <img src={poster} alt="Thumbnail preview" className="thumbnail-settings__image"/>}
            <div>
              <strong>Thumbnail</strong>
              <small>{image ? (fromFrame ? 'Video frame selected' : 'Custom image selected') : poster ? 'Current thumbnail' : 'Automatic video thumbnail'}</small>
              {!choosingFrame && <button type="button" className="jp-btn" disabled={!uploads || !src}
                onClick={() => setChoosingFrame(true)}><ImageIcon/>Choose video frame</button>}
            </div>
          </div>
          {choosingFrame && src && <ThumbnailFramePicker key={src} src={src}
            onSelect={file => changeThumbnail(file, true)} onCancel={() => setChoosingFrame(false)}/>}
          <FilePicker kind="image" label="Custom thumbnail (optional)" enabled={uploads} file={image} onFile={changeThumbnail}/>
        </section>
        <label className="toggle"><input {...toggle('featured')}/>Feature in the homepage reel</label>
        <label className="toggle"><input {...toggle('published')}/>Publish on the website</label>
        <small>Drafts stay out of the gallery. Anyone with the direct media URL can still access the file.</small>
        <Notice>{error}</Notice>
      </fieldset>
      <footer><button type="button" className="jp-btn" onClick={close} disabled={!!busy}>Cancel</button>
        <Submit disabled={choosingFrame || (!item && !video)} busy={busy} label={form.published ? 'Save & publish' : 'Save draft'}/></footer>
    </form>
  </Modal>;
}
const zero = i => String(i).padStart(2,'0');
export function Library({ studio, edit, save, reel = false }) {
  const { videos, categories, featured } = studio.catalog;
  const all = reel ? featured.map(id => videos.find(v => v.id === id)) : videos;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('');
  const [remove, setRemove] = useState(null);
  const [moving, setMoving] = useState('');
  const [over, setOver] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = all.filter(v => (!category || category === v.category) &&
    v.title.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!filter || filter === (v.published ? 'Published' : 'Draft')));
  const order = all.map(v => v.id);
  const locked = busy || !!(filter || category || query);
  async function change(action, payload) {
    if (busy) return;
    setBusy(true); setError('');
    try { await save(action, payload); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function move(id, to) {
    if (locked || !id || !order.includes(id) || to < 0 || to >= order.length || order[to] === id) return;
    const ids = order.filter(key => key !== id);
    ids.splice(to, 0, id);
    change('order', { ids, reel });
  }
  const star = v => {
    const { id, title, description, category, published, orientation } = v;
    change('video', { id, title, description, category, published, orientation, featured: !featured.includes(id) });
  };
  return <>
    {!reel && <div className="filters">
      <label className="search"><Search size={17}/><input aria-label="Search videos" placeholder="Search videos" value={query} onChange={e => setQuery(e.target.value)}/>
        {query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={16}/></button>}</label>
      <select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
      <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All statuses</option><option>Published</option><option>Draft</option></select>
    </div>}
    <div className="subline"><span>{zero(rows.length)} videos</span><span>{locked && !busy ? 'Clear filters to reorder' : 'Drag or use arrows to reorder'}</span></div>
    <Notice>{error}</Notice>
    <section className="rows" aria-busy={busy}>
      {!rows.length && <div className="empty"><Film/>{reel ? 'Star a video in your library to feature it here.' : 'No videos to show.'}</div>}
      {rows.map(v => {
        const i = order.indexOf(v.id);
        const marked = featured.includes(v.id);
        return <article key={v.id} className={'film-row' + (over === v.id ? ' over' : '')}
          onDragOver={e => { if (moving) { e.preventDefault(); setOver(v.id); } }}
          onDrop={e => { e.preventDefault(); move(moving, i); setMoving(''); setOver(''); }}>
          <div className="grab" title="Reorder" draggable={!locked} onDragStart={e => {
            e.dataTransfer.setData('text/plain', v.id); setMoving(v.id);
          }} onDragEnd={() => { setMoving(''); setOver(''); }}><GripVertical size={16}/></div>
          <button className="film-main" onClick={() => edit(v)}>
            <Cover video={v}/><span><strong>{v.title}</strong><small>{v.category}</small></span>
          </button>
          <span className={'tag ' + (v.published ? 'live' : '')}>{v.published ? 'Published' : 'Draft'}</span>
          <div className="tools">
            <button className="square" title="Move up" aria-label={'Move up ' + v.title} disabled={locked || i === 0} onClick={() => move(v.id, i-1)}><ArrowUp/></button>
            <button className="square" title="Move down" aria-label={'Move down ' + v.title} disabled={locked || i === order.length-1} onClick={() => move(v.id, i+1)}><ArrowDown/></button>
            <button className={'square' + (marked ? ' starred' : '')} aria-pressed={marked} title={marked ? 'Remove from reel' : 'Add to reel'}
              aria-label={'Feature ' + v.title} disabled={busy} onClick={() => star(v)}><Star fill={marked ? 'currentColor' : 'none'}/></button>
            <button className="square" aria-label={'Edit ' + v.title} title="Edit video" onClick={() => edit(v)}><Pencil/></button>
            {!reel && <button className="square danger" title="Remove video" aria-label={'Remove ' + v.title} onClick={() => setRemove(v)}><Trash2/></button>}
          </div>
        </article>;
      })}
    </section>
    {remove && <Confirm close={() => setRemove(null)} question="Remove video?" onConfirm={() => save('remove', remove.id)}
      detail={'“' + remove.title + '” will be removed from the gallery, reel and library. The original file will be kept. To hide the video temporarily, save it as a draft instead.'}/>}
  </>;
}
