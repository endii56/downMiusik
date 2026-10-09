import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Check, Download, FolderOpen, ImagePlus, Link2, ListMusic, LoaderCircle, Music2, Sparkles, WandSparkles } from 'lucide-react';
import Balatro from './Balatro.jsx';
import './styles.css';
import './features.css';

const initial = { title: '', artist: '', album: '', albumArtist: '', year: '', genre: '', track: '', cover: '', coverUploadId: '' };
const formatDuration = seconds => seconds ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '—';

function App() {
  const [url, setUrl] = useState(''); const [song, setSong] = useState(null); const [form, setForm] = useState(initial);
  const [quality, setQuality] = useState('v0'); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const [job, setJob] = useState(null); const [toolsReady, setToolsReady] = useState(true); const [mode, setMode] = useState('single');
  const [directory, setDirectory] = useState(null); const [playlistInfo, setPlaylistInfo] = useState(null); const [savingFiles, setSavingFiles] = useState(false);
  const coverObjectUrl = useRef(null); const savedJob = useRef(null);

  useEffect(() => { fetch('/api/health').then(r => r.json()).then(x => setToolsReady(x.toolsReady)).catch(() => {}); }, []);
  useEffect(() => {
    if (!job?.id || ['done', 'error'].includes(job.status)) return;
    const timer = setInterval(async () => { const response = await fetch(`/api/jobs/${job.id}`); setJob(await response.json()); }, 900);
    return () => clearInterval(timer);
  }, [job]);
  useEffect(() => {
    if (job?.status === 'done' && job.files?.length && directory && savedJob.current !== job.id) {
      savedJob.current = job.id; savePlaylistFiles(job, directory);
    }
  }, [job, directory]);

  const canDownload = useMemo(() => mode === 'playlist' ? Boolean(directory) : form.title.trim() && form.artist.trim(), [form, mode, directory]);

  async function inspect(event) {
    event.preventDefault(); setError(''); setLoading(true); setJob(null); setPlaylistInfo(null); setDirectory(null); setMode('single');
    try {
      const response = await fetch('/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setSong(data); setUrl(data.url); setForm({ title: data.title, artist: data.artist, album: data.album, albumArtist: data.artist, year: data.year, genre: data.genre, track: '', cover: data.thumbnail, coverUploadId: '' });
    } catch (e) { setError(e.message || 'No se pudo analizar el enlace.'); } finally { setLoading(false); }
  }

  async function chooseCover(event) {
    const file = event.target.files?.[0]; if (!file) return; setError('');
    if (coverObjectUrl.current) URL.revokeObjectURL(coverObjectUrl.current); coverObjectUrl.current = URL.createObjectURL(file);
    setForm(current => ({ ...current, cover: coverObjectUrl.current }));
    const body = new FormData(); body.append('cover', file); setLoading(true);
    try { const response = await fetch('/api/covers', { method: 'POST', body }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setForm(current => ({ ...current, coverUploadId: data.id })); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  }

  async function selectPlaylist() {
    setMode('playlist'); setError(''); setLoading(true);
    try { const response = await fetch('/api/playlists/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: song.playlist.url }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setPlaylistInfo(data); }
    catch (e) { setError(e.message); setMode('single'); } finally { setLoading(false); }
  }

  async function chooseDirectory() {
    try {
      if (!window.showDirectoryPicker) throw new Error('Tu navegador no permite elegir carpetas. Usa Chrome o Edge actualizado.');
      setDirectory(await window.showDirectoryPicker({ mode: 'readwrite' })); setError('');
    } catch (e) { if (e.name !== 'AbortError') setError(e.message); }
  }

  async function download() {
    setError(''); setLoading(true);
    try {
      const targetUrl = mode === 'playlist' ? song.playlist.url : url;
      const response = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: targetUrl, mode, ...form, quality }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setJob({ id: data.id, status: 'queued', phase: 'En cola', progress: 0 });
    } catch (e) { setError(e.message || 'No se pudo crear la descarga.'); } finally { setLoading(false); }
  }

  async function savePlaylistFiles(doneJob, handle) {
    setSavingFiles(true);
    try {
      for (let index = 0; index < doneJob.files.length; index++) {
        setJob(current => ({ ...current, phase: `Guardando ${index + 1} de ${doneJob.files.length} en ${handle.name}` }));
        const response = await fetch(`/api/jobs/${doneJob.id}/files/${index}`); if (!response.ok) throw new Error('No se pudo copiar uno de los MP3.');
        const file = await handle.getFileHandle(doneJob.files[index].name, { create: true }); const writable = await file.createWritable(); await writable.write(await response.blob()); await writable.close();
      }
      setJob(current => ({ ...current, phase: `${doneJob.files.length} canciones guardadas en ${handle.name}`, saved: true }));
    } catch (e) { setError(e.message); savedJob.current = null; } finally { setSavingFiles(false); }
  }

  const reset = () => { setSong(null); setJob(null); setError(''); setPlaylistInfo(null); setDirectory(null); setMode('single'); };
  return <div className="app-shell">
    <div className="background"><Balatro spinSpeed={5} mouseInteraction={false} pixelFilter={2000} color1="#090909" color2="#8d0713" color3="#240207" spinRotation={-2.5} contrast={4.2} lighting={0.18} isRotate /></div>
    <header className="topbar"><a className="brand" href="/" aria-label="Inicio"><span><Music2 size={19}/></span>down<span>Miusik</span></a><div className="local-pill"><i/> Solo local · Privado</div></header>
    <main>{!song ? <section className="hero"><div className="eyebrow"><Sparkles size={14}/> TU MÚSICA, A TU MANERA</div><h1>Del enlace a tus<br/><em>auriculares.</em></h1><p className="lead">Convierte vídeos de YouTube en MP3 de alta calidad, con portada y metadatos a tu gusto. Sin cuentas. Sin ruido.</p>
      <form className="url-box" onSubmit={inspect}><Link2 size={20}/><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Pega aquí un enlace de YouTube…" required/><button disabled={loading || !toolsReady}>{loading ? <LoaderCircle className="spin" size={19}/> : <WandSparkles size={18}/>} Analizar</button></form>
      {!toolsReady && <div className="notice">Faltan las herramientas locales. Ejecuta <code>npm run setup</code>.</div>}{error && <div className="error">{error}</div>}<div className="promise-row"><span><Check/> Audio de máxima calidad</span><span><Check/> Portada integrada</span><span><Check/> Metadatos editables</span></div></section>
    : <section className="workspace"><button className="back" onClick={reset}><ArrowLeft size={17}/> Otro enlace</button><div className="section-heading"><div><span>{mode === 'playlist' ? 'MODO PLAYLIST' : 'TODO LISTO PARA EDITAR'}</span><h1>{mode === 'playlist' ? 'Toda la lista. Una carpeta.' : 'Dale el toque final.'}</h1></div><p>{mode === 'playlist' ? 'Las canciones se guardarán una a una en la carpeta elegida.' : 'Revisa los datos antes de crear tu archivo.'}</p></div>
      {song.playlist && !job && <div className="playlist-banner"><ListMusic/><div><b>Este enlace pertenece a una playlist</b><small>{playlistInfo ? `${playlistInfo.title} · ${playlistInfo.count} canciones` : 'Puedes descargar solo esta canción o la lista completa.'}</small></div><button className={mode === 'playlist' ? 'active' : ''} onClick={mode === 'playlist' ? () => setMode('single') : selectPlaylist}>{mode === 'playlist' ? 'Solo esta canción' : 'Descargar playlist'}</button></div>}
      <div className={`editor-grid ${mode === 'playlist' ? 'playlist-mode' : ''}`}>
        {mode === 'single' ? <aside className="cover-card"><div className="cover-wrap"><img src={form.cover || song.thumbnail} alt="Portada"/><div className="vinyl"/></div><div className="source-meta"><strong>{song.uploader}</strong><span>{formatDuration(song.duration)} · YouTube</span></div><label className="image-picker"><ImagePlus size={16}/> Elegir imagen<input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseCover}/></label><label className="cover-url">O URL DE PORTADA<input value={form.cover.startsWith('blob:') ? '' : form.cover} onChange={e => setForm({ ...form, cover: e.target.value, coverUploadId: '' })}/></label></aside>
        : <aside className="cover-card playlist-cover"><div className="playlist-art"><ListMusic size={54}/><span>{playlistInfo?.count || '…'}</span></div><div className="source-meta"><strong>{playlistInfo?.title || 'Leyendo playlist…'}</strong></div><button className="folder-button" onClick={chooseDirectory}><FolderOpen size={17}/>{directory ? directory.name : 'Elegir carpeta de destino'}</button><small className="folder-note">Máximo 200 canciones. No cierres esta pestaña mientras se guardan.</small></aside>}
        <div className="form-card">{mode === 'single' && <div className="fields"><Field label="Título" value={form.title} onChange={title => setForm({...form,title})}/><Field label="Artista" value={form.artist} onChange={artist => setForm({...form,artist})}/><Field label="Álbum" value={form.album} onChange={album => setForm({...form,album})}/><Field label="Artista del álbum" value={form.albumArtist} onChange={albumArtist => setForm({...form,albumArtist})}/><Field label="Año" value={form.year} onChange={year => setForm({...form,year})}/><Field label="Género" value={form.genre} onChange={genre => setForm({...form,genre})}/><Field label="N.º de pista" value={form.track} onChange={track => setForm({...form,track})}/></div>}
          {mode === 'playlist' && <div className="playlist-explainer"><ListMusic/><h2>Una descarga ordenada</h2><p>Usaremos el título, artista y portada propios de cada vídeo. Los archivos llevarán delante su número en la playlist.</p></div>}
          <div className="quality"><label>CALIDAD DEL MP3</label><div className="quality-options">{[['v0','VBR máxima','Recomendado'],['320','320 kbps','Compatible'],['192','192 kbps','Ligero']].map(([id,name,note]) => <button key={id} className={quality===id?'active':''} onClick={()=>setQuality(id)}><b>{name}</b><small>{note}</small></button>)}</div></div>
          {error && <div className="error">{error}</div>}{job ? <Job job={job} playlist={mode === 'playlist'} saving={savingFiles}/> : <button className="download-button" disabled={!canDownload || loading} onClick={download}><Download size={19}/>{mode === 'playlist' ? directory ? `Descargar en ${directory.name}` : 'Elige una carpeta primero' : 'Crear mi MP3'}</button>}
        </div></div></section>}</main><footer>downMiusik <span>·</span> Todo el procesamiento ocurre en tu ordenador</footer></div>;
}

function Field({label,value,onChange}) { return <label className="field"><span>{label}</span><input value={value} onChange={e=>onChange(e.target.value)}/></label>; }
function Job({job,playlist,saving}) { const done=job.status==='done'; return <div className={`job ${job.status}`}><div className="job-copy"><span>{done&&!saving?<Check/>:job.status==='error'?'!':<LoaderCircle className="spin"/>}</span><div><b>{job.phase}</b><small>{job.error || (done ? playlist ? 'Los archivos ya están en la carpeta elegida.' : 'Tu archivo está preparado.' : 'Puedes dejar esta ventana abierta.')}</small></div></div>{(!done||saving)&&job.status!=='error'&&<div className="progress"><i style={{width:`${job.progress||0}%`}}/></div>}{done&&!playlist&&<a className="download-button" href={`/api/jobs/${job.id}/file`}><Download size={19}/> Descargar archivo</a>}{job.status==='error'&&<button className="download-button" onClick={()=>location.reload()}>Volver a empezar</button>}</div>; }
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
