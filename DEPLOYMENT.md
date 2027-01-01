# Manual de despliegue y dominio

Esta guía publica la aplicación en un servidor Ubuntu 22.04/24.04 con Node.js 20, systemd y Nginx. El proceso de Node sirve la interfaz y el endpoint WebSocket `/ws`; no despliegues únicamente la carpeta `public` si quieres habilitar partidas online.

> Sustituye `juego.ejemplo.com`, `USUARIO_GITHUB`, `REPOSITORIO` y los datos de SSH por los tuyos. La guía supone un dominio que ya has comprado o administras y acceso sudo a un servidor público.

## 1. Preparar el dominio y el servidor

1. Compra/registra un dominio con un registrador y crea una máquina virtual Linux Ubuntu con IP pública estática. Habilita SSH (puerto 22) y HTTP/HTTPS (80/443) en el firewall del proveedor. Usa una clave SSH y limita SSH a tu IP si puedes.
2. En el panel DNS del registrador, crea:
   - Registro `A`: nombre `@`, valor la IPv4 pública del servidor.
   - Registro `A`: nombre `www`, valor la misma IPv4, si también quieres `www.juego.ejemplo.com`.
   - Si tienes IPv6 funcional extremo a extremo, puedes añadir registros `AAAA`; no los añadas si el servidor no responde por IPv6.
3. Espera a que se propaguen los DNS. Comprueba que ambos nombres resuelven a la IP correcta desde tu equipo, por ejemplo con `nslookup juego.ejemplo.com`.

## 2. Instalar Node.js, Git y Nginx

Conéctate por SSH y ejecuta:

```bash
sudo apt update
sudo apt install -y git nginx curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node --version
npm --version
```

Node.js 18 o superior está soportado; se recomienda 20 LTS para este servidor. Asegúrate de que `node --version` muestra la versión esperada.

## 3. Descargar el repositorio y verificarlo

Para un repositorio público:

```bash
sudo mkdir -p /var/www/pildorix
sudo chown "$USER":"$USER" /var/www/pildorix
git clone https://github.com/USUARIO_GITHUB/REPOSITORIO.git /var/www/pildorix/app
cd /var/www/pildorix/app
npm test
```

Para un repositorio privado, configura una deploy key SSH de solo lectura en GitHub y clona con la URL SSH. No guardes tokens ni contraseñas en archivos versionados.

## 4. Dar permiso de lectura al servicio
El servicio corre como `www-data` y el código está en `/var/www/pildorix/app`. Dale permisos de recorrido y lectura, sin hacer que el código sea propiedad del servidor web:

```bash
sudo chown -R "$USER":www-data /var/www/pildorix
sudo find /var/www/pildorix -type d -exec chmod 750 {} \;
sudo find /var/www/pildorix -type f -exec chmod 640 {} \;
```

Si usas otra cuenta para las actualizaciones, ajusta usuario y grupo, pero asegúrate de que `www-data` pueda leer archivos y recorrer directorios. No ejecutes Node como root.

## 5. Crear servicio systemd

Crea `/etc/systemd/system/pildorix.service` con:

```ini
[Unit]
Description=Pildorix game server
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/var/www/pildorix/app
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/usr/bin/node /var/www/pildorix/app/server.mjs
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

Arranca y habilita el servicio:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now pildorix
sudo systemctl status pildorix --no-pager
sudo journalctl -u pildorix -n 50 --no-pager
```

El servidor escucha el puerto indicado por `PORT` (por defecto 3000). No es necesario ni recomendable abrir ese puerto a Internet: Nginx será la entrada pública. Si el servicio no arranca, revisa que `ExecStart` apunte a la ubicación real de Node con `command -v node` y que `WorkingDirectory` exista.

## 6. Configurar Nginx y WebSocket

Crea `/etc/nginx/sites-available/pildorix`, por ejemplo con `sudo nano /etc/nginx/sites-available/pildorix`. Pega este bloque y reemplaza los nombres de dominio; quita `www` si no tienes ese subdominio configurado:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name juego.ejemplo.com www.juego.ejemplo.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

Activa y comprueba la configuración:

```bash
sudo ln -s /etc/nginx/sites-available/pildorix /etc/nginx/sites-enabled/pildorix
sudo nginx -t
sudo systemctl reload nginx
```

Si ya existe el sitio por defecto y crea conflicto, desactívalo con `sudo rm /etc/nginx/sites-enabled/default` y vuelve a comprobar Nginx.

## 7. Activar HTTPS

Instala Certbot y solicita certificados una vez que DNS ya apunte al servidor y los puertos 80/443 estén accesibles:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d juego.ejemplo.com -d www.juego.ejemplo.com
sudo certbot renew --dry-run
```

Sigue el asistente para redirigir HTTP a HTTPS. La renovación suele configurarse automáticamente. La aplicación elige `wss://` cuando la página usa HTTPS; asegúrate de conservar los encabezados WebSocket `Upgrade` y `Connection` de Nginx para que el juego online conecte.

## 8. Comprobar el despliegue

- Abre `https://juego.ejemplo.com` y verifica que cargue la portada y los recursos.
- Revisa servicio y logs: `sudo systemctl status pildorix` y `sudo journalctl -u pildorix -f`.
- Prueba el modo individual y el audio después de una interacción del usuario.
- Abre la página en dos navegadores/dispositivos y prueba crear una sala, unirse con el código, marcar listo y completar una ronda. Esto valida HTTPS y la actualización WebSocket a `wss://` a través de Nginx.
- Comprueba que los registros DNS `A` (y opcionales `AAAA`) señalen a la IP correcta. Si hay errores de certificado, confirma DNS, firewall y que `server_name` coincide con los nombres solicitados.

## 9. Actualizar una versión

Haz push de los cambios desde tu equipo y, en el servidor:

```bash
cd /var/www/pildorix/app
git pull --ff-only origin main
npm test
sudo systemctl restart pildorix
sudo systemctl status pildorix --no-pager
```

Ajusta `main` si usas otra rama principal. `npm test` no sustituye a la prueba manual de una partida online. Cada reinicio termina las conexiones activas y elimina las salas en memoria.

## Mantenimiento y límites conocidos

- Mantén Ubuntu, Node.js y Nginx actualizados; revisa los logs con regularidad y configura backups si alojas otros datos en el servidor.
- La aplicación no tiene base de datos ni persistencia de salas/cuentas; las salas online son temporales y se guardan en memoria.
- El servidor WebSocket de `server.mjs` es una implementación mínima integrada en el proyecto. Usa controles de red y límites de recursos del sistema; antes de una exposición de alto tráfico, auditoría de seguridad o servicio crítico, conviene revisar el protocolo y considerar un servidor WebSocket mantenido.
- El ejemplo de systemd ejecuta Node con permisos limitados y el código bajo `/var/www`; conserva propiedad/lectura compatibles con `www-data`.
- Para despliegues en otro proveedor, mantén el proceso Node persistente y confirma que el proxy admite WebSocket. El almacenamiento estático/CDN por sí solo no sirve el matchmaking.


## Despliegue rápido resumido
Estos son los pasos esenciales, en el mismo orden que la guía detallada. Sustituye los valores de ejemplo antes de ejecutar:

1. En el DNS del dominio configura `A @ -> IP_PUBLICA` y opcionalmente `A www -> IP_PUBLICA`. Permite TCP 22, 80 y 443 en el firewall del proveedor.
2. Conéctate por SSH al Ubuntu y sigue los apartados 2 y 3 para instalar Node/Nginx, clonar el repositorio y pasar `npm test`.
3. Sigue el apartado 4 para que `www-data` pueda leer el código, y el apartado 5 para crear `/etc/systemd/system/pildorix.service`, habilitarlo y comprobar `systemctl status pildorix`.
4. Sigue el apartado 6 para configurar Nginx con WebSocket en `juego.ejemplo.com`, habilita el sitio, ejecuta `sudo nginx -t` y recarga Nginx.
5. Sigue el apartado 7 para emitir HTTPS con Certbot. Después abre `https://juego.ejemplo.com` y prueba una partida online entre dos navegadores.

No consideres la publicación lista hasta confirmar que la web carga por HTTPS, el servicio permanece activo y la conexión online funciona a través de `wss://`.
