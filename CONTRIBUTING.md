# Guía de contribución
Gracias por tu interés en Pildorix. Antes de abrir un cambio:

1. Revisa el README para conocer los modos, controles y requisitos.
2. Abre una incidencia para explicar errores importantes o cambios de comportamiento propuestos.
3. Mantén los cambios enfocados y evita añadir dependencias de producción si las APIs nativas resuelven el caso.
4. Ejecuta `npm test` y añade o actualiza pruebas para los cambios de reglas, audio o protocolo.
5. Para cambios visuales, comprueba la app en un navegador y en un tamaño móvil.
6. Abre un pull request con resumen, motivación, pasos para reproducir/probar y capturas cuando sea útil.

## Desarrollo local
```bash
node --version  # 18 o superior
npm start
npm test
```

Visita <http://localhost:3000>. El servidor no requiere instalación de paquetes npm.

## Reglas del proyecto
- Conserva la interfaz en español salvo que el cambio solicite internacionalización.
- El motor de `public/js/engine/` debe mantenerse independiente del DOM para facilitar pruebas.
- Los mensajes WebSocket y sus flujos deben probarse con el servidor real local.
- No incluyas secretos, claves, datos personales ni dependencias generadas en los commits.
- No añadas assets con licencias incompatibles o no verificadas.

## Licencia
El código existente se distribuye bajo MIT; consulta [LICENSE](LICENSE). Al enviar un aporte, aceptas que se publique bajo los mismos términos MIT y confirmas que tienes derecho a aportarlo. No envíes contenido de terceros sin permiso o con condiciones incompatibles. Esta guía no crea términos adicionales ni sustituye asesoría legal.
