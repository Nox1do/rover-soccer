# Rs - Flashscore Soccer

Userscript para RoverSport, distribuido mediante Tampermonkey.

## Instalación

[Instalar Flashscore.user.js](https://raw.githubusercontent.com/Nox1do/rover-soccer/main/Flashscore/Flashscore.user.js)

1. Instalar desde el enlace anterior en Firefox con Tampermonkey.
2. Desactivar cualquier instalación anterior de Flashscore Soccer para evitar duplicados.
3. En una página Rover, abrir el menú de Tampermonkey y seleccionar **Flashscore: configurar clave Cloudflare**.
4. Introducir la clave autorizada localmente. No subir claves al repositorio ni incluirlas en el código.
5. Recargar Rover y comprobar que los vínculos existentes y Actualizar funcionan.

## Actualizaciones

El nombre del userscript, namespace y ruta `Flashscore/Flashscore.user.js` deben permanecer estables. Tampermonkey comprueba `@updateURL` y descarga las nuevas versiones desde `@downloadURL`, según sus opciones de actualización. Aumentar `@version` y `FS.VERSION` al publicar. No modificar directamente la versión instalada para configurar secretos.

## Versionado

- **1.4.8.1**: primera distribución en GitHub, basada en 1.4.8. URL de actualización permanente, clave Cloudflare almacenada en Tampermonkey, eliminación de la exposición de operaciones Cloudflare privilegiadas en la página. Sin cambios en los mercados ni aliases de 1.4.8.
- La corrección de Plzeň prevista para 1.4.9 requiere validación antes de publicarse.
- Mantener los cambios y las versiones anteriores en el historial Git. Probar antes de publicar en main.
- La lectura de vínculos y las consultas de odds no requieren la clave de escritura. Vincular/desvincular requiere configurar la clave autorizada.

La comprobación local de la configuración y sintaxis no sustituye las pruebas reales en Firefox/Rover. La actualización automática depende de las opciones de Tampermonkey.
