<div align="center">

# 🎧 downMiusik

### Del enlace a tus auriculares.

Una aplicación web local para convertir vídeos públicos de YouTube en MP3, revisar sus metadatos y añadir una portada antes de descargar.

🌐 **Servicio en producción:** [downmiusik.up.railway.app](https://downmiusik.up.railway.app/)

![Node.js](https://img.shields.io/badge/Node.js-20%2B-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Local first](https://img.shields.io/badge/local--first-privado-ff3449?style=for-the-badge)
![Sin Google API](https://img.shields.io/badge/Google_API-no_necesaria-111111?style=for-the-badge&logo=youtube&logoColor=red)

[![Tests](https://github.com/endii56/downMiusik/actions/workflows/test.yml/badge.svg)](https://github.com/endii56/downMiusik/actions/workflows/test.yml)

</div>

---

## ✨ ¿Qué hace?

Pega un enlace de YouTube, revisa la información de la canción y genera un MP3 listo para tu biblioteca musical.

- Descarga el mejor audio disponible mediante `yt-dlp`.
- Convierte el resultado a MP3 con FFmpeg.
- Permite editar título, artista, álbum, artista del álbum, año, género y número de pista.
- Integra la miniatura de YouTube como carátula.
- Permite elegir una portada JPG, PNG o WebP desde el dispositivo.
- Permite arrastrar, centrar o eliminar una portada personalizada antes de incrustarla.
- Ofrece MP3 VBR de máxima calidad, 320 kbps o 192 kbps.
- Detecta enlaces con contexto de playlist.
- Puede descargar hasta 200 canciones de una playlist de forma secuencial.
- Guarda una playlist completa en una carpeta elegida una sola vez.
- Ofrece un ZIP como alternativa universal para Brave, Firefox, Safari y otros navegadores.
- Permite cancelar trabajos en cola o descargas en curso.
- Muestra el progreso de cada trabajo desde la interfaz.
- No necesita una cuenta de Google ni una clave de la API de YouTube.

La interfaz utiliza un fondo WebGL inspirado en **Balatro**, con una estética oscura en rojo y negro.

## 🧭 Cómo funciona

```mermaid
flowchart LR
    A[Enlace de YouTube] --> B[Inspección con yt-dlp]
    B --> C[Preview editable]
    C --> D[Mejor audio disponible]
    D --> E[FFmpeg]
    E --> F[MP3 + ID3 + portada]
    F --> G[Descarga local]
```

En local, todo el procesamiento ocurre en tu ordenador y el servidor escucha únicamente en `127.0.0.1`. También incluye una configuración endurecida para desplegar una instancia pública en Railway.

## 📋 Requisitos

- **Node.js 20 o posterior**.
- Windows 10/11, macOS o Linux.
- Conexión a Internet durante la instalación y las descargas.
- Chrome o Edge actualizado para guardar una playlist directamente en una carpeta.

No necesitas instalar Python, FFmpeg ni `yt-dlp` globalmente. El proyecto prepara sus propias copias locales.

## 🚀 Instalación rápida

Clona el repositorio y entra en la carpeta:

```bash
git clone https://github.com/endii56/downMiusik.git
cd downMiusik
```

Instala las dependencias y prepara las herramientas:

```bash
npm install
npm run setup
```

Arranca la aplicación:

```bash
npm start
```

Abre [http://127.0.0.1:4174](http://127.0.0.1:4174) en el navegador.

Para detenerla, vuelve a la terminal y pulsa `Ctrl+C`.

> [!NOTE]
> `npm run setup` descarga `yt-dlp` en la carpeta local `tools/`, instala FFmpeg como dependencia del proyecto y compila la interfaz. No modifica la instalación global del sistema.

## 🎵 Descargar una canción

1. Pega un enlace de un vídeo público de YouTube.
2. Pulsa **Analizar**.
3. Revisa o modifica los metadatos.
4. Conserva la miniatura o pulsa **Elegir imagen** para usar tu propia portada.
5. Selecciona la calidad.
6. Pulsa **Descargar MP3**. Cuando termine la conversión, la descarga comienza automáticamente.

Las portadas subidas pueden ser JPG, PNG o WebP y tienen un límite de 10 MB.

## 📚 Descargar una playlist

Cuando el enlace contiene el parámetro `list=...`, downMiusik ofrece automáticamente dos opciones:

- Descargar únicamente el vídeo seleccionado.
- Descargar la playlist completa.

En modo playlist:

1. Pulsa **Descargar playlist**.
2. Espera a que se lea el nombre y el número de canciones.
3. Pulsa **Elegir carpeta de destino**.
4. Concede al navegador permiso para escribir en esa carpeta.
5. Inicia la descarga y mantén la pestaña abierta.

Los archivos se guardan con el título limpio y sin prefijos de posición. Si dos canciones tienen exactamente el mismo título, se añade `(2)`, `(3)`, etc. para evitar sobrescrituras.

Si el navegador soporta acceso directo a carpetas, la aplicación permite elegir entre **guardar los MP3 en una carpeta** o **descargar un ZIP**. En navegadores como Brave, donde esa API está desactivada, downMiusik selecciona automáticamente la entrega en ZIP.

> [!IMPORTANT]
> La selección directa de carpetas utiliza la File System Access API. Usa Chrome o Edge actualizado. El permiso solo se concede a la carpeta que tú selecciones y durante la sesión autorizada.

La aplicación detecta una playlist cuando el propio enlace contiene `list`. Un enlace aislado no permite descubrir de forma fiable todas las playlists de terceros en las que pueda aparecer un vídeo.

## 🎚️ Calidad de audio

| Opción | Uso recomendado |
| --- | --- |
| **VBR máxima** | Mejor equilibrio entre calidad y tamaño. Opción predeterminada. |
| **320 kbps** | Máxima compatibilidad con reproductores que esperan un bitrate constante. |
| **192 kbps** | Archivos más pequeños. |

YouTube distribuye normalmente audio comprimido en AAC u Opus. Convertirlo a MP3 no puede recuperar información que no exista en la fuente; seleccionar 320 kbps mejora la compatibilidad, pero no convierte la grabación en audio sin pérdidas.

## 🛡️ Privacidad y protecciones

- El servidor solo acepta URLs de dominios oficiales de YouTube.
- En local escucha exclusivamente en `127.0.0.1`; en Railway usa el host y puerto proporcionados por la plataforma.
- Usa una cookie anónima, firmada, `HttpOnly`, `SameSite=Strict` y `Secure` en producción; no contiene datos personales.
- No inicia sesión en Google.
- No almacena credenciales.
- Procesa una sola descarga simultánea.
- Impide que una misma combinación de cookie e IP tenga más de una descarga activa o en cola.
- Limita peticiones generales, análisis, subidas y creación de trabajos tanto por cookie+IP como por IP.
- Cada usuario solo puede consultar, cancelar o recoger sus propios trabajos y portadas.
- Rechaza peticiones de escritura desde otros orígenes y añade cabeceras de seguridad y CSP.
- Cierra temporalmente la creación de trabajos tras varios fallos consecutivos.
- Mantiene una cola máxima configurable y elimina pronto los archivos temporales en producción.
- Serializa también las inspecciones.
- Deja al menos cinco segundos entre procesos de YouTube.
- Introduce pequeñas pausas entre peticiones durante la extracción.
- No realiza reintentos automáticos.
- Limita cada descarga individual a 750 MB localmente y 350 MB en producción por defecto.
- Limita los vídeos a 180 minutos localmente y 20 minutos en producción por defecto.

Estas medidas reducen las ráfagas de tráfico, pero ningún descargador externo puede garantizar que YouTube no aplique límites o muestre una verificación a la IP pública.

## 🧑‍💻 Desarrollo

Arranca frontend y backend en modo desarrollo:

```bash
npm run dev
```

- Interfaz Vite: [http://127.0.0.1:5173](http://127.0.0.1:5173)
- API local: `http://127.0.0.1:4174`

Otros comandos disponibles:

| Comando | Descripción |
| --- | --- |
| `npm run setup` | Descarga `yt-dlp` y compila la aplicación. |
| `npm run build` | Genera la interfaz de producción en `dist/`. |
| `npm start` | Sirve la aplicación compilada. |
| `npm test` | Ejecuta los tests del backend. |

La suite cubre validación de URLs, playlists, rutas seguras, metadatos, calidades, argumentos de `yt-dlp`, interpretación del progreso y una conversión MP3 real con etiquetas ID3. GitHub Actions ejecuta los tests y compila la interfaz automáticamente en cada `push` o pull request hacia `main`.

## 🧱 Arquitectura

```text
downMiusik/
├── src/                 # Interfaz React y fondo WebGL
├── server/              # API Express, cola y procesamiento
├── scripts/             # Instalación local de yt-dlp
├── test/                # Tests con Node Test Runner
├── tools/               # Ejecutable local de yt-dlp (ignorado por Git)
└── dist/                # Build de producción (ignorado por Git)
```

Los trabajos y portadas temporales se guardan en el directorio temporal del sistema, dentro de `downmiusik-runtime/`. Esto evita bloqueos provocados por OneDrive, antivirus o indexadores cuando el repositorio está en una carpeta sincronizada. La ubicación puede cambiarse mediante `DOWNMIUSIK_TEMP_DIR`.

Tecnologías principales:

- React 19 + Vite.
- Express 5.
- `yt-dlp` para inspección y descarga.
- FFmpeg/LAME para conversión, portada y etiquetas ID3.
- OGL/WebGL para el fondo animado.
- Multer para recibir portadas locales.

## 🔄 Actualizar yt-dlp

YouTube cambia con frecuencia. Si dejan de funcionar enlaces que antes funcionaban, actualiza la copia local de `yt-dlp`.

En Windows:

```powershell
Remove-Item .\tools\yt-dlp.exe
npm run setup
```

En macOS o Linux:

```bash
rm ./tools/yt-dlp
npm run setup
```

## 🧯 Solución de problemas

### `ffmpeg not found`

Asegúrate de haber ejecutado la preparación inicial y reinicia el servidor:

```bash
npm run setup
npm start
```

### `WinError 5: Acceso denegado` al terminar una canción

Este error suele aparecer cuando OneDrive o un antivirus bloquea el renombrado del MP3 temporal. Las versiones actuales procesan los medios fuera del repositorio, en el directorio temporal de Windows. Actualiza el proyecto y reinicia completamente el servidor; no es necesario mover el repositorio fuera de OneDrive.

### `yt-dlp` no está disponible

Elimina el ejecutable de `tools/` y ejecuta otra vez `npm run setup`.

### La interfaz no muestra los últimos cambios

Detén el servidor, recompila y arranca de nuevo:

```bash
npm run build
npm start
```

Después haz una recarga completa del navegador con `Ctrl+F5`.

### No aparece el selector de carpeta

Usa una versión reciente de Chrome o Edge y abre la aplicación desde `http://127.0.0.1:4174`. Firefox y Safari pueden no implementar la API necesaria.

### YouTube solicita confirmar que eres humano

Detén temporalmente las descargas y espera antes de volver a intentarlo. La aplicación no usa tu cuenta ni cookies y evita peticiones concurrentes, pero YouTube puede aplicar controles a cualquier IP.

## ☁️ Despliegue en Railway

El repositorio incluye `railway.json`: Railway instala Node, descarga `yt-dlp`, compila la interfaz, escucha en `0.0.0.0:$PORT` y comprueba `/api/health` automáticamente.

1. Crea un proyecto en Railway desde este repositorio de GitHub.
2. Abre **Variables** en el servicio.
3. Añade `SESSION_SECRET` con una cadena aleatoria de al menos 32 caracteres.
4. Añade `ENABLE_PLAYLISTS=false` para mantener las descargas masivas desactivadas.
5. Despliega y genera un dominio público desde **Networking**.

Puedes generar el secreto en PowerShell con:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Para activar o desactivar playlists en producción, cambia `ENABLE_PLAYLISTS` a `true` o `false` en **Variables** y aplica el nuevo despliegue. En desarrollo local están habilitadas por defecto.

Variables opcionales:

| Variable | Producción por defecto | Descripción |
| --- | ---: | --- |
| `ENABLE_PLAYLISTS` | `false` | Activa la inspección y descarga completa de listas. |
| `MAX_VIDEO_DURATION_MINUTES` | `20` | Duración máxima de una descarga individual. |
| `MAX_FILE_SIZE` | `350M` | Límite que se entrega a `yt-dlp`. |
| `MAX_QUEUE_SIZE` | `3` | Número máximo de trabajos esperando. |
| `JOB_TTL_MINUTES` | `15` | Tiempo de conservación de trabajos terminados. |

Los límites de llamadas y la cola viven en memoria, algo apropiado para una única réplica Hobby. Si en el futuro escalas a varias réplicas, deberán compartirse mediante Redis u otro almacén central. Los archivos también son temporales: un reinicio o redespliegue los elimina.

> [!WARNING]
> Este endurecimiento evita abusos básicos, pero no sustituye a una autenticación real. Si quieres que solo tú puedas acceder, protege el dominio con un proxy de autenticación o añade login antes de publicarlo. Las IP de centros de datos también pueden recibir más controles de YouTube y el tráfico de salida puede consumir la cuota del plan.

## ⚖️ Uso responsable

downMiusik está pensado para contenido propio, contenido con permiso de su titular o material cuyo uso permita la legislación aplicable.

YouTube restringe la descarga de contenido salvo cuando el servicio la autoriza, exista permiso de los titulares o lo permita la legislación aplicable. La responsabilidad de comprobar los derechos y condiciones aplicables corresponde a quien utiliza la herramienta.

No utilices este proyecto para redistribuir música, descargar contenido protegido sin autorización, evadir controles de acceso o saturar YouTube. El servicio público está destinado a uso personal y ocasional; las playlists permanecen desactivadas en producción para reducir el impacto sobre terceros.

Este proyecto no está afiliado, patrocinado ni aprobado por YouTube o Google.

---

<div align="center">

Hecho para escuchar música, no para pelearse con interfaces. 🎶

</div>
