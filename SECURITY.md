# Seguridad
## Versiones compatibles
Actualmente no hay una matriz de versiones o política formal de soporte. La versión publicada en la rama principal es la única referencia para reportar problemas.

## Reportar una vulnerabilidad
No publiques detalles de una vulnerabilidad explotable en una incidencia pública. Contacta de forma privada a la persona propietaria/mantenedora del repositorio usando el canal privado de seguridad que tenga configurado GitHub. Incluye pasos para reproducir, impacto y una mitigación posible. Si no hay un canal privado publicado, solicita primero contacto privado sin revelar detalles explotables.

## Alcance conocido
Pildorix ejecuta un pequeño servidor HTTP y WebSocket escrito en `server.mjs`, sin base de datos ni autenticación. Las salas y sus estados están en memoria. El servidor es una implementación mínima específica del juego; no debe exponerse como servicio de alto tráfico o crítico sin revisión y endurecimiento adicionales. En producción, colócalo detrás de HTTPS y un proxy inverso, mantén el sistema actualizado y limita los puertos públicos al mínimo necesario.
