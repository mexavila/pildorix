# Pildorix
Juego original de puzles de pastillas y gérmenes para navegador. Está construido con HTML, CSS y JavaScript nativos, y funciona con Node.js sin dependencias de producción. Incluye juego individual, duelo local para dos personas y partidas online por salas.

## Requisitos
- Node.js 18 o superior.
- npm (incluido con Node.js).
- Navegador moderno con Canvas 2D, módulos JavaScript y Web Audio. El multijugador online necesita WebSocket.

## Ejecutar en local
```bash
git clone <URL-DEL-REPOSITORIO>
cd drmario
npm start
```

Abre <http://localhost:3000>. No hace falta `npm install` para ejecutar el juego: el servidor usa módulos integrados de Node.js y nipplejs se sirve ya incluido en `public/vendor/` (MIT, ver `public/vendor/nipplejs.LICENSE.txt`). Para desarrollo, `npm run dev` inicia el mismo servidor. Para actualizar nipplejs: `npm install nipplejs@latest` y copia `node_modules/nipplejs/dist/index.mjs` a `public/vendor/nipplejs.mjs`.

## Modos de juego
- **Un jugador:** supera 21 niveles. La botella empieza con 4 gérmenes en el nivel 1 y aumenta en 4 por nivel, hasta un máximo de 84. Puedes elegir el nivel inicial y la velocidad.
- **Dos jugadores local:** dos personas juegan en el mismo teclado, al mejor de tres rondas. Los combos que eliminan dos o más gérmenes pueden enviar gérmenes al rival.
- **Online:** crea o únete a una sala de dos personas mediante un código de cuatro caracteres. La persona anfitriona configura nivel, velocidad, gérmenes iniciales y formato de una, tres o cinco rondas. Hace falta mantener el servidor Node en ejecución; las salas viven en memoria y se pierden al reiniciarlo.

### Controles
| Acción | Jugador 1 | Jugador 2 (local) |
| --- | --- | --- |
| Mover | `←` / `→` | `A` / `D` |
| Bajar | `↓` | `S` |
| Girar horario | `↑` / `X` | `E` |
| Girar antihorario | `Z` | `Q` |
| Caída rápida | `Espacio` | `F` |
| Pausa | `P` | `P` |
| Música | `M` silencia/activa | `M` silencia/activa |
| Volver al menú | `Esc` | `Esc` |

### Controles táctiles (móviles y tablets)
En dispositivos táctiles aparece un mando con **dos joysticks virtuales** bajo la botella, creados con [nipplejs](https://yoannmoi.net/nipplejs/) (en el duelo local hay dos mandos, uno para cada jugador):

| Joystick | Empuja ← / → | Empuja ↓ |
| --- | --- | --- |
| **Mover** (verde) | Mueve la píldora (mantén para repetir) | Bajar (soft drop) |
| **Girar** (morado) | Gira antihorario / horario (mantén para repetir) | Caída rápida |

También puedes usar **gestos sobre la botella**:

| Acción | Gesto sobre la botella |
| --- | --- |
| Mover | Desliza ← / → |
| Bajar | Desliza ↓ despacio |
| Girar horario | Toca la botella |
| Caída rápida | Desliza ↓ rápido |

Los dos joysticks son independientes y se pueden usar a la vez (mover y girar con dos dedos). El tablero se adapta al tamaño de la pantalla para que HUD, botella y mandos quepan a la vez, tanto en vertical como en horizontal.

La música y los efectos se sintetizan con Web Audio. El navegador puede requerir una interacción con la página antes de habilitar audio.

## Pruebas
```bash
npm test
```

Ejecuta pruebas de reglas/sesión, audio y protocolo WebSocket contra un servidor local. `npm run test:e2e` está definido como comando adicional, pero el archivo `tests/e2e.mjs` no está incluido todavía; por ello no es parte de la suite disponible.

GitHub Actions ejecuta `npm test` con Node.js 18, 20 y 22 al hacer push o abrir un pull request.

## Estructura
```text
.
├── server.mjs                     # servidor HTTP estático y WebSocket sin dependencias
├── public/
│   ├── index.html                 # interfaz en español
│   ├── css/style.css              # estilos adaptables
│   ├── vendor/             # nipplejs (joysticks virtuales, MIT) incluido para servir sin npm install
│   └── js/
│       ├── app.js                 # interfaz, controles y bucle del juego
│       ├── gestures.js            # gestos táctiles sobre la botella y dirección de los joysticks
│       ├── audio.js               # música y efectos sintetizados
│       ├── net.js                 # cliente WebSocket
│       ├── render.js              # dibujo en Canvas
│       └── engine/                # reglas, sesión, constantes y RNG
├── tests/                         # pruebas de sesión, audio y protocolo
├── .github/                       # CI y plantillas de colaboración
├── CONTRIBUTING.md
├── DEPLOYMENT.md
├── LICENSE                       # licencia MIT
└── SECURITY.md
```

## Despliegue
Este proyecto **no es un sitio estático**: para conservar el modo online necesita un proceso Node.js persistente y un proxy inverso que admita WebSocket. Consulta [DEPLOYMENT.md](DEPLOYMENT.md) para desplegar en un servidor Ubuntu con Nginx, HTTPS y dominio propio.

## Apoyar el proyecto
Si te gusta Pildorix, puedes dejar un tip en [Ko-fi](https://ko-fi.com/teyvatmilfs).

## Licencia
Este proyecto se distribuye bajo la licencia [MIT](LICENSE), una licencia libre permisiva que permite usar, copiar, modificar, distribuir, sublicenciar y vender copias del software, siempre que se incluya el aviso de copyright y la licencia. Se proporciona sin garantía. Revisa el archivo `LICENSE` antes de reutilizarlo; recursos de terceros, si se añaden, pueden tener licencias diferentes.
