import { useState } from 'react';
import { Pencil, Trash2, Plus, Inbox, Check, X, ChevronLeft, ChevronRight, ArrowUpRight, RotateCw } from 'lucide-react';
import { Notice, FilePicker, Submit, upload, useLocalUrl, Confirm } from './common';
import { stages } from '../lib/booking';

export function Categories({ studio, save }) {
  const { categories, videos } = studio.catalog;
  const [editing, setEditing] = useState('');
  const [name, setName] = useState('');
  const [remove, setRemove] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const select = (value) => { setEditing(value); setName(value); setError(''); };
  return <div className="narrow">
    <form className="filters" onSubmit={async e => {
      e.preventDefault();
      setBusy(true); setError('');
      try { await save('category', { current: editing || undefined, name }); select(''); }
      catch (e) { setError(e.message); }
      finally { setBusy(false); }
    }}>
      <input aria-label="Category name" maxLength={42} placeholder="New category name" required value={name} onChange={e => setName(e.target.value)}/>
      {editing && <button type="button" className="square" aria-label="Cancel edit" onClick={() => select('')}><X/></button>}
      <button className="jp-btn primary" disabled={busy}>{editing ? <Check/> : <Plus/>}{editing ? 'Rename' : 'Add category'}</button>
    </form>
    <Notice>{error}</Notice>
    <div className="rows">{categories.map(category => {
      const group = videos.filter(v => v.category === category);
      const locked = group.length > 0 || categories.length === 1;
      return <div className="category" key={category}>
        <div className="grow"><strong>{category}</strong><small>{group.filter(v => v.published).length} published · {group.length} total</small></div>
        <button className="square" title="Rename" aria-label={'Rename ' + category} onClick={() => select(category)}><Pencil/></button>
        <button className="square danger" title={locked ? 'Move videos first and keep at least one category' : 'Delete'} aria-label={'Delete ' + category}
          disabled={locked} onClick={() => setRemove(category)}><Trash2/></button>
      </div>;
    })}</div>
    <small>Only categories with published videos appear on the site. Move all videos before deleting a category.</small>
    {remove && <Confirm close={() => setRemove('')} question="Delete category?" detail={'Remove the empty category “' + remove + '” from this library?'}
      onConfirm={async () => { await save('category', { current: remove }); select(''); }} />}
  </div>;
}

function Founder({ data, old, change, uploads }) {
  const image = useLocalUrl(data.file);
  return <article className="founder">
    <img src={image || old.portrait} alt={old.name}/>
    <div className="fields">
      <label>Name<input required value={data.name} maxLength={65} onChange={e => change({ name: e.target.value })}/></label>
      <label>Portrait caption<input required value={data.treatment} maxLength={60} onChange={e => change({ treatment: e.target.value })}/></label>
      <label>Instagram handle<input value={data.instagram} placeholder="@username" pattern="@?[a-zA-Z0-9_.]{1,30}" onChange={e => change({ instagram: e.target.value })}/></label>
      <FilePicker kind="image" file={data.file} onFile={file => change({ file })} enabled={uploads} label="Replace portrait"/>
    </div>
  </article>;
}
export function Settings({ studio, save }) {
  const { profile } = studio.catalog;
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [team, setTeam] = useState(profile.founders.map(p => ({
    name: p.name, treatment: p.treatment, instagram: p.instagram.split('/').filter(Boolean).at(-1) || '',
  })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  async function submit(e) {
    e.preventDefault(); setBusy('Saving…'); setError('');
    try {
      const founders = [];
      for (const { file, ...f } of team) founders.push({ ...f, image: await upload(file, 'image', setBusy) });
      await save('profile', { phone, email, founders });
      setTeam(team.map(({ file, ...f }) => f));
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }
  return <form onSubmit={submit}>
    <fieldset disabled={!!busy} className="fields">
      <h2>Public contact</h2>
      <div className="pair">
        <label>Studio email<input required type="email" maxLength={200} value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label>WhatsApp with country code<input required type="tel" pattern="[+][1-9][0-9]{7,14}" value={phone} onChange={e => setPhone(e.target.value)} /></label>
      </div>
      <h2>The duo</h2>
      <div className="pair">{team.map((person,i) => <Founder key={i} data={person} old={profile.founders[i]} uploads={studio.uploads}
        change={part => setTeam(curr => curr.map((p, j) => i === j ? { ...p, ...part } : p))}/>)}</div>
      <Notice>{error}</Notice>
      <div><Submit busy={busy}/></div>
    </fieldset>
  </form>;
}

export function Enquiries({ studio, refresh, execute }) {
  const { items, total, page } = studio.messages;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(null);
  async function run(task) {
    setBusy(true); setError('');
    try { await task(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <>
    <div className="inbox-nav"><span>{total} enquiries · {studio.messages.fresh} new</span>
      <button className="jp-btn" disabled={busy} onClick={() => run(() => refresh(page))}><RotateCw/> Refresh</button></div>
    <Notice>{error}</Notice>
    {!items.length && <div className="empty"><Inbox/><h3>No enquiries here yet</h3><p>Messages sent with “Send to studio” will appear here. WhatsApp and email stay separate.</p></div>}
    {items.map(m => <article key={m._id} className="message">
      <header><div className="grow"><small>{new Date(m.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} IST</small>
        <h2>{m.name}</h2><p>{m.type} · {m.phone}</p></div>
        <select aria-label={'Status for ' + m.name} value={m.status} disabled={busy} onChange={e => {
          const status = e.target.value;
          run(async () => { await execute('stage', { id: m._id, status }); await refresh(page); });
        }}>{stages.map(s => <option key={s}>{s}</option>)}</select>
      </header>
      <p className="brief">{m.brief}</p>
      <div className="meta">{[m.date, m.location, m.budget, m.instagram].filter(Boolean).map((v,i) => <span key={i}>{v}</span>)}</div>
      <footer><a className="jp-btn" href={'tel:' + m.phone}>Call</a>
        <a className="jp-btn" href={'https://wa.me/' + (m.phone.replace(/\D/g,'').length === 10 ? '91' : '') + m.phone.replace(/\D/g,'')}
          target="_blank" rel="noopener noreferrer">WhatsApp<ArrowUpRight/></a>
        <button className="square danger" aria-label="Delete enquiry" onClick={() => setRemove(m)}><Trash2/></button>
      </footer></article>)}
    {total > 25 && <div className="inbox-nav"><button className="jp-btn" disabled={page === 0 || busy} onClick={() => run(() => refresh(page-1))}><ChevronLeft/>Previous</button>
      <span>Page {page+1}</span><button className="jp-btn" disabled={(page+1)*25 >= total || busy} onClick={() => run(() => refresh(page+1))}>Next<ChevronRight/></button></div>}
    {remove && <Confirm close={() => setRemove(null)} question="Delete enquiry?" label="Delete" detail={'Permanently delete the message from ' + remove.name + ' and their contact details?'}
      onConfirm={async () => { await execute('erase', { id: remove._id }); await refresh(items.length === 1 ? Math.max(0,page-1) : page); }}/>}
  </>;
}
