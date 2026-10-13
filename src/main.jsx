import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive, ArrowLeft, Check, Download, FolderOpen, ImagePlus, Link2, ListMusic, LoaderCircle, Music2, RotateCcw, Sparkles, Trash2, WandSparkles, X } from 'lucide-react';
import Balatro from './Balatro.jsx';
import './styles.css';
import './features.css';

const initial = { title: '', artist: '', album: '', albumArtist: '', year: '', genre: '', track: '', cover: '', coverUploadId: '', coverX: 50, coverY: 50 };
const formatDuration = seconds => seconds ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '—';
const clamp = value => Math.max(0, Math.min(100, value));

function App() {
  const [url, setUrl] = useState(''); const [song, setSong] = useState(null); const [form, setForm] = useState(initial);
  const [quality, setQuality] = useState('v0'); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const [job, setJob] = useState(null); const [toolsReady, setToolsReady] = useState(true); const [mode, setMode] = useState('single');
  const [delivery, setDelivery] = useState('zip'); const [deliveryModal, setDeliveryModal] = useState(false);
  const [directory, setDirectory] = useState(null); const [playlistInfo, setPlaylistInfo] = useState(null); const [savingFiles, setSavingFiles] = useState(false);
  const [serverConfig, setServerConfig] = useState({ playlistsEnabled: false, hosted: false });
  const coverObjectUrl = useRef(null); const savedJob = useRef(null); const saveAbort = useRef(null); const drag = useRef(null);

  useEffect(() => {
    Promise.all([fetch('/api/health').then(r => r.json()), fetch('/api/config').then(r => r.json())])
      .then(([health, config]) => { setToolsReady(health.toolsReady); setServerConfig(config); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!job?.id || ['done', 'error', 'cancelled'].includes(job.status)) return;
    const timer = setInterval(async () => { const response = await fetch(`/api/jobs/${job.id}`); setJob(await response.json()); }, 900);
    return () => clearInterval(timer);
  }, [job]);
  useEffect(() => {
    if (job?.status === 'done' && job.files?.length && delivery === 'folder' && directory && savedJob.current !== job.id) {
      savedJob.current = job.id; savePlaylistFiles(job, directory);
    }
  }, [job, directory, delivery]);

  const canDownload = useMemo(() => mode === 'playlist' ? delivery === 'zip' || Boolean(directory) : form.title.trim() && form.artist.trim(), [form, mode, directory, delivery]);

  async function inspect(event) {
    event.preventDefault(); setError(''); setLoading(true); setJob(null); setPlaylistInfo(null); setDirectory(null); setMode('single');
    try {
      const response = await fetch('/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setSong(data); setUrl(data.url); setForm({ ...initial, title: data.title, artist: data.artist, album: data.album, albumArtist: data.artist, year: data.year, genre: data.genre, cover: data.thumbnail });
    } catch (e) { setError(e.message || 'No se pudo analizar el enlace.'); } finally { setLoading(false); }
  }

  async function chooseCover(event) {
    const file = event.target.files?.[0]; if (!file) return; setError('');
    const extension = file.name.toLowerCase().split('.').pop();
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    const type = file.type.toLowerCase();
    if (file.size > 10 * 1024 * 1024) {
      setError('La portada ocupa demasiado. El límite es de 10 MB para evitar saturar el servidor y el proceso de conversión.');
      event.target.value = '';
      return;
    }
    if (!allowedExtensions.includes(extension) || (type && type !== 'application/octet-stream' && !allowedTypes.includes(type))) {
      setError('Esta imagen no se puede usar como portada. Elige un archivo JPG, PNG o WebP de hasta 10 MB. El navegador puede previsualizar otros formatos, pero no todos se pueden convertir e incrustar en un MP3 de forma fiable.');
      event.target.value = '';
      return;
    }
    const body = new FormData(); body.append('cover', file); setLoading(true);
    const previousId = form.coverUploadId;
    try {
      const response = await fetch('/api/covers', { method: 'POST', body }); const data = await response.json(); if (!response.ok) throw new Error(data.error);
      if (previousId) await fetch(`/api/covers/${previousId}`, { method: 'DELETE' }).catch(() => {});
      if (coverObjectUrl.current) URL.revokeObjectURL(coverObjectUrl.current);
      coverObjectUrl.current = URL.createObjectURL(file);
      setForm(current => ({ ...current, cover: coverObjectUrl.current, coverUploadId: data.id, coverX: 50, coverY: 50 }));
    } catch (e) { setError(e.message || 'No se pudo subir la portada.'); } finally { setLoading(false); event.target.value = ''; }
  }

  async function removeCover() {
    if (form.coverUploadId) await fetch(`/api/covers/${form.coverUploadId}`, { method: 'DELETE' }).catch(() => {});
    if (coverObjectUrl.current) { URL.revokeObjectURL(coverObjectUrl.current); coverObjectUrl.current = null; }
    setForm(current => ({ ...current, cover: song.thumbnail, coverUploadId: '', coverX: 50, coverY: 50 }));
  }

  function startCoverDrag(event) {
    if (!form.coverUploadId) return; event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, coverX: form.coverX, coverY: form.coverY };
  }
  function moveCover(event) {
    if (!drag.current) return; const rect = event.currentTarget.getBoundingClientRect();
    const nextX = clamp(drag.current.coverX - (event.clientX - drag.current.x) / rect.width * 100);
    const nextY = clamp(drag.current.coverY - (event.clientY - drag.current.y) / rect.height * 100);
    setForm(current => ({ ...current, coverX: nextX, coverY: nextY }));
  }

  async function inspectPlaylist() {
    setError(''); setLoading(true);
    try { const response = await fetch('/api/playlists/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: song.playlist.url }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setPlaylistInfo(data); }
    catch (e) { setError(e.message); setMode('single'); } finally { setLoading(false); }
  }

  function openPlaylistOptions() {
    if (window.showDirectoryPicker) setDeliveryModal(true);
    else choosePlaylistDelivery('zip');
  }

  async function choosePlaylistDelivery(type) {
    setDeliveryModal(false); let handle = null;
    if (type === 'folder') {
      try { handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'downmiusik-playlists', startIn: 'music' }); }
      catch (e) { if (e.name !== 'AbortError') setError(e.message); return; }
    }
    setDirectory(handle); setDelivery(type); setMode('playlist'); await inspectPlaylist();
  }

  async function chooseDirectory() {
    try { setDirectory(await window.showDirectoryPicker({ mode: 'readwrite', id: 'downmiusik-playlists', startIn: 'music' })); setError(''); }
    catch (e) { if (e.name !== 'AbortError') setError(e.message); }
  }

  async function download() {
    setError(''); setLoading(true); savedJob.current = null;
    try {
      const targetUrl = mode === 'playlist' ? song.playlist.url : url;
      const response = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: targetUrl, mode, playlistTitle: playlistInfo?.title, ...form, quality }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setJob({ id: data.id, status: 'queued', phase: 'En cola', progress: 0 });
    } catch (e) { setError(e.message || 'No se pudo crear la descarga.'); } finally { setLoading(false); }
  }

  async function cancelJob() {
    if (savingFiles) {
      saveAbort.current?.abort(); setSavingFiles(false); setJob(current => ({ ...current, status: 'cancelled', phase: 'Guardado cancelado', error: 'Los archivos que ya se copiaron se mantienen en la carpeta.' })); return;
    }
    if (!job?.id) return;
    await fetch(`/api/jobs/${job.id}/cancel`, { method: 'POST' }).catch(() => {});
    setJob(current => ({ ...current, status: 'cancelled', phase: 'Descarga cancelada' }));
  }

  async function savePlaylistFiles(doneJob, handle) {
    setSavingFiles(true); saveAbort.current = new AbortController();
    try {
      for (let index = 0; index < doneJob.files.length; index++) {
        if (saveAbort.current.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
        setJob(current => ({ ...current, phase: `Guardando ${index + 1} de ${doneJob.files.length} en ${handle.name}` }));
        const response = await fetch(`/api/jobs/${doneJob.id}/files/${index}`, { signal: saveAbort.current.signal }); if (!response.ok) throw new Error('No se pudo copiar uno de los MP3.');
        const file = await handle.getFileHandle(doneJob.files[index].name, { create: true }); const writable = await file.createWritable(); await writable.write(await response.blob()); await writable.close();
      }
      setJob(current => ({ ...current, phase: `${doneJob.files.length} canciones guardadas en ${handle.name}`, saved: true }));
    } catch (e) { if (e.name !== 'AbortError') { setError(e.message); savedJob.current = null; } } finally { setSavingFiles(false); saveAbort.current = null; }
  }

  const reset = () => { saveAbort.current?.abort(); setSong(null); setJob(null); setError(''); setPlaylistInfo(null); setDirectory(null); setMode('single'); setDeliveryModal(false); };
  const playlistSubtitle = delivery === 'folder' ? 'Las canciones se guardarán una a una en la carpeta elegida.' : 'Todas las canciones se entregarán juntas en un archivo ZIP.';

  return <div className="app-shell">
    <div className="background"><Balatro spinSpeed={5} mouseInteraction={false} pixelFilter={2000} color1="#090909" color2="#8d0713" color3="#240207" spinRotation={-2.5} contrast={4.2} lighting={0.18} isRotate /></div>
    <header className="topbar"><a className="brand" href="/" aria-label="Inicio"><span><Music2 size={19}/></span>down<span>Miusik</span></a><div className={`local-pill ${serverConfig.hosted ? 'hosted-pill' : 'local-only-pill'}`}><i/> {serverConfig.hosted ? 'Servidor protegido' : 'Solo local · Privado'}</div></header>
    <main>{!song ? <section className="hero"><div className="eyebrow"><Sparkles size={14}/> TU MÚSICA, A TU MANERA</div><h1>Del enlace a tus<br/><em>auriculares.</em></h1><p className="lead">Convierte vídeos de YouTube en MP3 de alta calidad, con portada y metadatos a tu gusto. Sin cuentas. Sin ruido.</p>
      <form className="url-box" onSubmit={inspect}><Link2 size={20}/><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Pega aquí un enlace de YouTube…" required/><button disabled={loading || !toolsReady}>{loading ? <LoaderCircle className="spin" size={19}/> : <WandSparkles size={18}/>} Analizar</button></form>
      {!toolsReady && <div className="notice">Faltan las herramientas locales. Ejecuta <code>npm run setup</code>.</div>}{error && <div className="error">{error}</div>}<div className="promise-row"><span><Check/> Audio de máxima calidad</span><span><Check/> Portada integrada</span><span><Check/> Metadatos editables</span></div></section>
    : <section className="workspace"><button className="back" onClick={reset}><ArrowLeft size={17}/> Otro enlace</button><div className="section-heading"><div><span>{mode === 'playlist' ? 'MODO PLAYLIST' : 'TODO LISTO PARA EDITAR'}</span><h1>{mode === 'playlist' ? delivery === 'zip' ? 'Toda la lista. Un ZIP.' : 'Toda la lista. Una carpeta.' : 'Dale el toque final.'}</h1></div><p>{mode === 'playlist' ? playlistSubtitle : 'Revisa los datos antes de crear tu archivo.'}</p></div>
      {serverConfig.playlistsEnabled && song.playlist && !job && <div className="playlist-banner"><ListMusic/><div><b>Este enlace pertenece a una playlist</b><small>{playlistInfo ? `${playlistInfo.title} · ${playlistInfo.count} canciones` : 'Puedes descargar solo esta canción o la lista completa.'}</small></div><button className={mode === 'playlist' ? 'active' : ''} onClick={mode === 'playlist' ? () => setMode('single') : openPlaylistOptions}>{mode === 'playlist' ? 'Solo esta canción' : 'Descargar playlist'}</button></div>}
      <div className={`editor-grid ${mode === 'playlist' ? 'playlist-mode' : ''}`}>
        {mode === 'single' ? <aside className="cover-card"><div className={`cover-wrap ${form.coverUploadId ? 'movable' : ''}`} onPointerDown={startCoverDrag} onPointerMove={moveCover} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}><img draggable="false" style={{objectPosition:`${form.coverX}% ${form.coverY}%`}} src={form.cover || song.thumbnail} alt="Portada"/><div className="vinyl"/>{form.coverUploadId && <span className="move-hint">Arrastra para encuadrar</span>}</div><div className="source-meta"><strong>{song.uploader}</strong><span>{formatDuration(song.duration)} · YouTube</span></div>
          {form.coverUploadId && <div className="cover-actions"><button onClick={() => setForm(current => ({...current,coverX:50,coverY:50}))}><RotateCcw/> Centrar</button><button className="danger" onClick={removeCover}><Trash2/> Quitar</button></div>}
          <label className="image-picker"><ImagePlus size={16}/>{form.coverUploadId ? 'Cambiar imagen' : 'Elegir imagen'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseCover}/></label><label className="cover-url">O URL DE PORTADA<input value={form.cover.startsWith('blob:') ? '' : form.cover} onChange={e => setForm({ ...form, cover: e.target.value, coverUploadId: '', coverX: 50, coverY: 50 })}/></label></aside>
        : <aside className="cover-card playlist-cover"><div className="playlist-art">{delivery === 'zip' ? <Archive size={54}/> : <ListMusic size={54}/>}<span>{playlistInfo?.count || '…'}</span></div><div className="source-meta"><strong>{playlistInfo?.title || 'Leyendo playlist…'}</strong></div>
          {delivery === 'folder' ? <button className="folder-button" onClick={chooseDirectory}><FolderOpen size={17}/>{directory ? directory.name : 'Elegir carpeta'}</button> : <div className="delivery-label"><Archive size={16}/> Descarga en ZIP</div>}<small className="folder-note">Máximo 200 canciones. No cierres esta pestaña durante el proceso.</small></aside>}
        <div className="form-card">{mode === 'single' && <div className="fields"><Field label="Título" value={form.title} onChange={title => setForm({...form,title})}/><Field label="Artista" value={form.artist} onChange={artist => setForm({...form,artist})}/><Field label="Álbum" value={form.album} onChange={album => setForm({...form,album})}/><Field label="Artista del álbum" value={form.albumArtist} onChange={albumArtist => setForm({...form,albumArtist})}/><Field label="Año" value={form.year} onChange={year => setForm({...form,year})}/><Field label="Género" value={form.genre} onChange={genre => setForm({...form,genre})}/><Field label="N.º de pista" value={form.track} onChange={track => setForm({...form,track})}/></div>}
          {mode === 'playlist' && <div className="playlist-explainer">{delivery === 'zip' ? <Archive/> : <ListMusic/>}<h2>{delivery === 'zip' ? 'Un paquete, toda la música' : 'Una descarga ordenada'}</h2><p>{delivery === 'zip' ? 'Prepararemos un ZIP con todos los MP3 numerados. Funciona también en Brave, Firefox y Safari.' : 'Guardaremos cada MP3 directamente en la carpeta elegida, con su posición en la playlist.'}</p></div>}
          <div className="quality"><label>CALIDAD DEL MP3</label><div className="quality-options">{[['v0','VBR máxima','Recomendado'],['320','320 kbps','Compatible'],['192','192 kbps','Ligero']].map(([id,name,note]) => <button key={id} className={quality===id?'active':''} onClick={()=>setQuality(id)}><b>{name}</b><small>{note}</small></button>)}</div></div>
          {error && <div className="error">{error}</div>}{job ? <Job job={job} playlist={mode === 'playlist'} delivery={delivery} saving={savingFiles} onCancel={cancelJob}/> : <button className="download-button" disabled={!canDownload || loading} onClick={download}><Download size={19}/>{mode === 'playlist' ? delivery === 'zip' ? 'Preparar ZIP' : directory ? `Descargar en ${directory.name}` : 'Elige una carpeta primero' : 'Descargar MP3'}</button>}
        </div></div></section>}</main><footer>downMiusik <span>·</span> {serverConfig.hosted ? 'Procesamiento protegido en el servidor' : 'Todo el procesamiento ocurre en tu ordenador'}</footer>
    {deliveryModal && <DeliveryModal onClose={() => setDeliveryModal(false)} onChoose={choosePlaylistDelivery}/>}</div>;
}

function DeliveryModal({onClose,onChoose}) { return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if(e.target===e.currentTarget) onClose(); }}><div className="delivery-modal" role="dialog" aria-modal="true" aria-labelledby="delivery-title"><button className="modal-close" onClick={onClose}><X/></button><span className="modal-kicker">ELIGE CÓMO RECIBIRLA</span><h2 id="delivery-title">¿Carpeta o ZIP?</h2><p>La música será la misma. Solo cambia cómo llega a tu dispositivo.</p><div className="delivery-choices"><button onClick={() => onChoose('folder')}><FolderOpen/><b>Guardar en carpeta</b><small>Cada MP3 aparece automáticamente en la ubicación elegida.</small><em>Chrome / Edge</em></button><button onClick={() => onChoose('zip')}><Archive/><b>Descargar un ZIP</b><small>Un único archivo con todas las canciones dentro.</small><em>Todos los navegadores</em></button></div></div></div>; }
function Field({label,value,onChange}) { return <label className="field"><span>{label}</span><input value={value} onChange={e=>onChange(e.target.value)}/></label>; }
function Job({job,playlist,delivery,saving,onCancel}) {
  const done = job.status === 'done'; const stopped = ['error', 'cancelled'].includes(job.status); const autoDownloaded = useRef(false);
  useEffect(() => {
    if (!done || playlist || autoDownloaded.current) return;
    autoDownloaded.current = true;
    const link = document.createElement('a'); link.href = `/api/jobs/${job.id}/file`; link.download = ''; link.click();
  }, [done, playlist, job.id]);
    return <div className={`job ${job.status}`}><div className="job-copy"><span>{done&&!saving?<Check/>:stopped?'!':<LoaderCircle className="spin"/>}</span><div><b>{job.phase}</b><small>{job.error || (done ? playlist ? delivery==='zip'?'El ZIP está listo para descargar.':'Los archivos ya están en la carpeta elegida.' : 'La descarga debería haber comenzado automáticamente.' : 'Puedes cancelar el proceso cuando quieras.')}</small></div></div>{(!done||saving)&&!stopped&&<div className="progress"><i style={{width:`${job.progress||0}%`}}/></div>}{done&&!playlist&&<a className="download-button" href={`/api/jobs/${job.id}/file`}><Download size={19}/> Descargar de nuevo</a>}{done&&playlist&&delivery==='zip'&&<a className="download-button" href={`/api/jobs/${job.id}/archive`}><Archive size={19}/> Descargar ZIP</a>}{(!done&&!stopped)||saving?<button className="cancel-button" onClick={onCancel}><X size={16}/> Cancelar</button>:null}{stopped&&<button className="download-button" onClick={()=>location.reload()}>Volver a empezar</button>}</div>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
