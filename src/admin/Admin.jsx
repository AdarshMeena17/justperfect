import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, LayoutGrid, Film, Folder, Star, Inbox, Settings2, LogOut, Plus, Eye, EyeOff,
  CircleCheck, ChevronRight, Play, Menu, X, LoaderCircle, RefreshCw, Radio } from 'lucide-react';
import { request } from '../lib/api';
import { Logo, Notice, Cover, SiteLink } from './common';
import { Library, VideoEditor } from './Library';
import { Categories, Settings, Enquiries } from './Manage';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/instrument-sans';
import './admin.css';

const pages = {
  dashboard: ['Overview', LayoutGrid], videos: ['Video library', Film], reel: ['Featured reel', Star],
  categories: ['Categories', Folder], enquiries: ['Enquiries', Inbox], settings: ['Studio settings', Settings2],
};
const here = () => {
  const key = location.pathname.split('/')[2];
  return Object.hasOwn(pages, key) ? key : 'dashboard';
};
function Login({ reload, problem }) {
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      await request('login', Object.fromEntries(new FormData(e.target)));
      await reload();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="login">
    <div className="login-art" aria-hidden="true">
      <div className="arcs"><i/><i/><i/><i/></div>
      <div className="frame"><span>JP &nbsp; / &nbsp; STUDIO</span><span>● &nbsp; INDORE, IN</span></div>
      <div className="art-type">JUST<br/>PERFECT<span>.</span></div>
    </div>
    <div className="login-body">
      <Logo/>
      <form className="fields" onSubmit={submit}>
        <div className="kicker">Studio access</div>
        <h1>Sign in</h1>
        <label>Email address<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <label>Password<span className="password"><input type={show ? 'text' : 'password'} name="password" autoComplete="current-password" required maxLength={128} />
          <button type="button" className="square" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff/> : <Eye/>}</button></span>
        </label>
        <Notice>{error || problem}</Notice>
        <button className="jp-btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight/></button>
      </form>
      <a href="/" className="light-link">Back to website <ArrowUpRight size={15}/></a>
    </div>
  </div>;
}
function Overview({ studio, go, edit }) {
  const { videos, featured, categories } = studio.catalog;
  const live = videos.filter(v => v.published);
  const picks = featured.map(id => live.find(v => v.id === id)).filter(Boolean);
  const stats = [
    ['Total videos', videos.length, 'videos', Film], ['Published', live.length, 'videos', Radio],
    ['In the reel', picks.length, 'reel', Star], ['New enquiries', studio.messages.fresh, 'enquiries', Inbox],
  ];
  return <>
    <div className="stats">
      {stats.map(([label,count,page,Icon]) =>
        <button key={label} onClick={() => go(page)}><span><Icon size={17}/>{label}</span><b>{String(count).padStart(2,'0')}</b><ArrowUpRight className="corner" size={17}/></button>)}
    </div>
    <section className="shelf">
      <header><h2>Featured reel</h2><button className="light-link" onClick={() => go('reel')}>Manage reel <ArrowRight size={16}/></button></header>
      {picks.length ? <div className="strip">{picks.slice(0,5).map((v,i) =>
        <button key={v.id} onClick={() => edit(v)}><Cover video={v}/><span className="timecode">0{i+1}</span>
          <span className="play"><Play size={11} fill="currentColor"/></span>
          <span className="shot-info"><small>{v.category}</small><strong>{v.title}</strong></span>
        </button>)}</div> : <button className="empty" onClick={() => go('videos')}>Star a published video to add it to the reel.</button>}
    </section>
    <div className="low-grid">
      <section className="summary">
        <header><h2>Categories</h2><button className="light-link" onClick={() => go('categories')}>Manage <ChevronRight size={15}/></button></header>
        {categories.map(c => {
          const count = videos.filter(v => v.category === c).length;
          return <div className="bar" key={c}><span>{c}</span><i><b style={{ width: 100 * count / (videos.length || 1) + '%' }}/></i><em>{count}</em></div>;
        })}
      </section>
      <section className="summary">
        <header><h2>Latest enquiries</h2><button className="light-link" onClick={() => go('enquiries')}>Inbox <ChevronRight size={15}/></button></header>
        {studio.messages.items.length ? studio.messages.items.slice(0,3).map(m =>
          <button key={m._id} className="recent" onClick={() => go('enquiries')}><span><strong>{m.name}</strong><small>{m.type}</small></span><span className="tag">{m.status}</span></button>) :
          <div className="quiet"><Inbox size={26}/><strong>No enquiries yet</strong><small>New studio enquiries will appear here.</small></div>}
      </section>
    </div>
  </>;
}

export default function Admin() {
  const [studio, setStudio] = useState(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [page, setPage] = useState(here);
  const [editor, setEditor] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const timer = useRef();
  const seq = useRef(0);
  const clear = useCallback((message = '') => {
    seq.current++; setStudio(null); setEditor(false); setProblem(message); setOpen(false); setNotice('');
  }, []);
  const reload = useCallback(async () => {
    const version = ++seq.current;
    try {
      const data = await request('dashboard');
      if (seq.current !== version) return;
      setProblem(''); setStudio(data);
      if (location.pathname.replace(/\/$/,'') === '/admin') history.replaceState(null,'','/admin/dashboard');
    } catch (e) {
      if (seq.current === version) { clear(e.status === 401 ? '' : e.message); setLoading(false); }
    } finally { if (seq.current === version) setLoading(false); }
  }, [clear]);
  useEffect(() => {
    document.title = 'JUSTPERFECT — Studio admin';
    const onPop = () => { setPage(here()); setOpen(false); setEditor(false); };
    const onHide = e => { if (e.persisted) clear(); };
    const onReturn = e => { if (e.persisted) reload(); };
    const onSession = () => clear('Signed out in another tab.');
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('jp-session') : null;
    if (channel) channel.onmessage = onSession;
    window.addEventListener('popstate', onPop);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onReturn);
    reload();
    return () => {
      channel?.close(); clearTimeout(timer.current);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onReturn);
    };
  }, [reload, clear]);
  useEffect(() => {
    if (!studio) return;
    const t = setTimeout(() => clear('Session expired. Sign in again.'), Math.max(0, studio.expires - Date.now()));
    return () => clearTimeout(t);
  }, [studio?.expires, clear]);
  function toast(value) {
    setNotice(value); clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 3000);
  }
  async function logout() {
    try {
      await request('logout', {});
      clear(); setPage('dashboard'); history.replaceState(null,'','/admin');
      if (typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel('jp-session');
        channel.postMessage('logout'); channel.close();
      }
    } catch { setProblem('Unable to sign out. Reconnect and try again.'); }
  }
  function go(key) {
    if (page !== key) history.pushState(null, '', '/admin/' + key);
    setPage(key); setOpen(false); setEditor(false); window.scrollTo(0,0);
    if (key === 'enquiries' || key === 'dashboard') refresh(0).catch(e => setProblem(e.message));
  }
  async function execute(action, data) {
    try { return await request(action, data); } catch (e) {
      if (e.status === 401) clear('Session ended. Please sign in again.');
      if (e.status === 409) setProblem(e.message);
      throw e;
    }
  }
  async function refresh(index) {
    const messages = await execute('inbox&page=' + index);
    setStudio(s => s && { ...s, messages });
  }
  async function save(action, input) {
    const { catalog } = await execute(action, { revision: studio.catalog.revision, input });
    setStudio(s => s && { ...s, catalog });
    toast(action === 'remove' ? 'Video removed' : 'Changes saved');
  }
  const common = { studio, save, go, edit: setEditor, refresh, execute };
  return <div className="jp">
    {loading ? <div className="splash"><Logo/><LoaderCircle className="spin"/></div> :
    !studio ? <Login reload={reload} problem={problem}/> :
    <div className="studio-shell">
      {open && <button className="scrim" aria-label="Close navigation" onClick={() => setOpen(false)}/>}
      <aside className={open ? 'expanded' : ''}>
        <div className="brand"><Logo/><button className="mobile square" aria-label="Close menu" onClick={() => setOpen(false)}><X/></button></div>
        <nav aria-label="Studio">
          {Object.entries(pages).map(([key,[name,Icon]]) => <div key={key}>
            {key === 'dashboard' && <div className="kicker">Workspace</div>}
            {key === 'enquiries' && <div className="kicker">Studio</div>}
            <button aria-current={page === key ? 'page' : undefined} onClick={() => go(key)}><Icon/>{name}
              {key === 'enquiries' && studio.messages.fresh > 0 && <b>{studio.messages.fresh}</b>}
            </button>
          </div>)}
        </nav>
        <div className="account">
          <div className="identity"><b>{studio.email[0].toUpperCase()}</b><div><strong>Administrator</strong><small title={studio.email}>{studio.email}</small></div></div>
          <button className="light-link" onClick={logout}><LogOut size={17}/>Sign out</button>
        </div>
      </aside>
      <main>
        <div className="jp-top">
          <button className="mobile square" onClick={() => setOpen(true)} aria-label="Open menu"><Menu/></button>
          <div className="trail"><span>Studio</span><ChevronRight size={14}/>{pages[page][0]}</div>
          <span className="mobile"><Logo/></span>
          <div className="tools"><button title="Refresh dashboard" aria-label="Refresh dashboard" className="square" onClick={reload}><RefreshCw/></button><SiteLink/></div>
        </div>
        <div className="jp-page">
          <header className="page-title"><h1>{pages[page][0]}</h1>
            {['dashboard','videos','reel'].includes(page) &&
              <button className="jp-btn primary" onClick={() => setEditor(null)}><Plus/>Add video</button>}
          </header>
          <Notice>{problem}</Notice>
          {page === 'dashboard' && <Overview {...common}/>}
          {['videos','reel'].includes(page) && <Library key={page} {...common} reel={page === 'reel'}/>}
          {page === 'categories' && <Categories {...common}/>}
          {page === 'enquiries' && <Enquiries {...common}/>}
          {page === 'settings' && <Settings key={studio.catalog.revision} {...common}/>}
        </div>
      </main>
      {editor !== false && <VideoEditor {...common} item={editor} close={() => setEditor(false)}/>}
      {notice && <div role="status" className="toast"><CircleCheck size={18}/>{notice}</div>}
    </div>}
  </div>;
}
