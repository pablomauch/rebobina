# Rebobina · v2.0.0

Juego musical para jugar en grupo: suena una canción y cada jugador la ubica, según su año, en su propia línea de tiempo. Gana quien junte primero las cartas de la meta.

- **Un anfitrión, todos conectados:** un teléfono crea la sala (código de 4 letras o QR) y hace sonar la música. Los demás entran desde su celular con el enlace, sin instalar nada. Un TV o notebook puede entrar como pantalla grande, o ser el anfitrión (con «Yo también juego» apagado): en pantallas anchas se usa una vista especial para televisor con las líneas en fila, el año revelado en grande y el código + QR siempre visibles.
- **Modos:** por turnos con desafíos (gastando fichas) o todos a la vez. Meta, tiempo y fichas configurables.
- **Modos:** por turnos (con desafíos), todos a la vez, por puntos y cooperativo (una sola línea con vidas).
- **Por puntos:** todos responden a la vez ubicación (±2), artista (±1), título (±1) y año (+2 exacto, +1 a ±2 años, −2 si no). En blanco vale 0. La carta es para el que más suma en la ronda (+1; empate: el más rápido). Gana el mayor puntaje tras 10–25 canciones.
- **Niveles por jugador:** Original, Pro (artista y título obligatorios, 5 fichas) y Expert (además el año exacto, 3 fichas). Los asigna el anfitrión.
- **Desafíos que activa el anfitrión:** artista y título (bonus), año exacto, doble o nada, pista pagada, canje de 3 fichas, adivina la intro, ronda relámpago cada N rondas y rondas temáticas en vivo.
- **Música:** Spotify Premium (canciones completas, en la app de Spotify o un parlante) o clips de 30 s sin cuenta (iTunes, con Deezer de respaldo).
- **Mazos:** banco propio de 974 canciones con año original (70 chilenas, 327 latinas, 577 internacionales) + playlists de Spotify importadas + mazos escritos a mano. Al importar, el año se corrige con MusicBrainz (Spotify suele mostrar el año del remaster).
- **Sin repetir:** cada teléfono guarda qué canciones ya sonaron y lo comparte con la sala.

## Instalar
Enlace: https://pablomauch.github.io/rebobina/
- iPhone: abrir en Safari → Compartir → «Agregar a pantalla de inicio».
- Android: abrir en Chrome → menú ⋮ → «Instalar app».

## Conectar Spotify (solo el anfitrión)
1. En developer.spotify.com crear una app (Web API).
2. Redirect URI: `https://pablomauch.github.io/rebobina/`
3. User Management: agregar el correo de cada cuenta anfitriona (máximo 5, regla de Spotify para apps en modo desarrollo).
4. Pegar el Client ID en Ajustes → Conectar Spotify.

Spotify solo entrega el contenido de playlists propias o colaborativas: para usar una ajena, copiarla primero a una playlist tuya.

## Contenido
- `tools/canciones.txt`: banco (`año|origen|artista|título`, origen c/l/i).
- `python3 tools/generar.py`: valida y genera `songs.js`.
- Al publicar una versión nueva, subir `VERSION` en `app.js` y `CACHE` en `sw.js`.

## Publicar en GitHub Pages
Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Novedades v2.0.0
- Diseño "objetos reales": mesa de nogal, tocadiscos, vinilos, cartas de cartón y fichas metálicas.
- Pantalla de entrada (toca para entrar) e intro animada de unos 5 segundos. En pantallas verticales se usa el video `assets/intro.mp4` (la intro dura lo que dura el video); en TV y PC, la intro animada con las fotos.
- En Ajustes, desliza hacia abajo (o toca "Buscar actualización") para instalar una versión nueva.

## Novedades v2.2.0
- La app siempre abre con el botón "Toca para entrar", también instalada en la pantalla de inicio.
- Al tocarlo suena un remix con canciones reales: un éxito por época (70, 80, latino, actual), cortados como DJ con frenazo de cinta y en sintonía con el video. Cambia en cada apertura y usa los clips oficiales de 30 s, los mismos del juego. Es audio de verdad, así que en iPhone suena aunque el equipo esté en silencio.

## Novedades v2.3.0
- En "A la vez" la carta es para una sola persona: la que acierta más rápido.
- Marcador claro: carta = cartas ganadas (la meta), ficha = fichas para desafiar o usar ayudas, cada una con su número.
- El encabezado con el tiempo queda fijo arriba al bajar por la pantalla.
- Todo es opcional: se puede confirmar sin ubicar la canción ni contestar artista, título o año.
- Spotify: si falla una canción (equipo dormido, sin respuesta), solo esa suena en clip y la siguiente vuelve a Spotify; busca solo otro equipo con Spotify abierto y avisa qué pasó.

## Novedades v2.3.1
- Resumen de cada ronda jugador por jugador: quién se lleva la carta, quién acertó pero fue más lento, y qué acertó o falló cada uno en lugar, artista, título y año (— si lo dejó en blanco).
- Al que le va mal le toca un comentario con humor (todo mal, solo el artista, se le acabó el tiempo o no se atrevió a ubicarla).
