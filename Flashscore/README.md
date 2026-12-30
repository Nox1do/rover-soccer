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

- **1.4.14**: admite las finales de Apertura y Clausura de Costa Rica, incluidos los encabezados `Final` y `Final - Final` (MOD 05), e invalida la caché del calendario (MOD 06). 34 comprobaciones locales correctas con feed simulado de Cartagines - Saprissa del 30/12/2026. Pendiente de validación real en Firefox/Rover.

- **1.4.13**: admite los playoffs de Apertura y Clausura de la Primera División de Costa Rica (MOD 05). Invalida únicamente la caché del calendario (MOD 06). 31 comprobaciones locales correctas, incluida la reproducción con feed simulado de Alajuelense - Cartagines del 23/12/2026. Pendiente de validación real en Firefox/Rover.

- **1.4.12**: cinco aliases exactos en MOD 02 para FC København, Heart of Midlothian, Kuopion Palloseura, FC Nordsjælland y Sint-Truidense VV. Validados los 18 encuentros de Conference League del 17/12/2026 con nombres del calendario público de Flashscore: 440 comprobaciones locales, incluido el orden AWAY/HOME, búsqueda y rechazo de encuentros cruzados. No se modifican otros módulos; pendiente de comprobación real en Firefox/Rover.

- **1.4.11**: admite UEFA Conference League (incluida la fase de liga); invalida únicamente la caché del calendario para aplicar el filtro nuevo. 32 comprobaciones locales correctas con feed simulado; pendiente de comprobación en Firefox/Rover.

- **1.4.10**: aliases exactos de Wolverhampton Wanderers / Wolves, incluyendo el nombre truncado de Rover. 33 comprobaciones locales correctas; se conservan atajos, mercados, orden AWAY/HOME y aliases anteriores. Pendiente de confirmación en Firefox/Rover real.

- **1.4.8.1**: primera distribución en GitHub, basada en 1.4.8. URL de actualización permanente, clave Cloudflare almacenada en Tampermonkey, eliminación de la exposición de operaciones Cloudflare privilegiadas en la página. Sin cambios en los mercados ni aliases de 1.4.8.
- **1.4.9**: aliases de Viktoria Plzeň y validación exacta de su identidad canónica para evitar otros clubes Viktoria y filiales. 22 comprobaciones locales, incluida la reproducción del RL2 de Bournemouth de -1.5 a -2.0 con cuotas simuladas. Pendiente de confirmación real en Firefox/Rover.
- Mantener los cambios y las versiones anteriores en el historial Git. Probar antes de publicar en main.
- La lectura de vínculos y las consultas de odds no requieren la clave de escritura. Vincular/desvincular requiere configurar la clave autorizada.

La comprobación local de la configuración y sintaxis no sustituye las pruebas reales en Firefox/Rover. La actualización automática depende de las opciones de Tampermonkey.
