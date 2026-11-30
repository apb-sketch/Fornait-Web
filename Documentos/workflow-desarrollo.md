# Flujo de desarrollo para las prepruebas de PlayCanvas

Cada iteración entrega un cambio observable en el visor y una prueba corta para aceptarlo. Empieza por el primer punto desbloqueado de la [checklist de prepruebas](checklist-prepruebas.md). Consulta Fortnite Porting cuando una duda concreta sobre un recurso o sus dependencias afecte al resultado.

## Una iteración de principio a fin

| Paso | Qué hacer | Cuándo avanzar |
| --- | --- | --- |
| 1. Definir | Elegir una tarea y escribir cómo se comprueba. Indicar la variante, el estado y la versión de referencia cuando afecten al resultado. | El resultado cabe en una frase y se puede observar en el visor. |
| 2. Localizar | Buscar con `rg` el símbolo o nombre del recurso. Leer el punto de entrada, su módulo y las referencias locales directamente relacionadas. Para recursos de 43.10, comprobar la biblioteca y su inventario. | Está identificado qué se cambia, qué se puede reutilizar y qué dato concreto falta, si queda alguno. |
| 3. Resolver la duda | Buscar en el MCP por ruta o nombre exacto. Verificar la variante, leer sólo las propiedades y dependencias necesarias y registrar la procedencia en el manifiesto que corresponda. | El dato necesario está verificado. Si falta, dejar anotados la ruta, el campo y el motivo, y avanzar con otra tarea independiente. |
| 4. Implementar | Hacer el cambio mínimo en el módulo dueño de la funcionalidad y conectarlo por su entrada habitual. Reutilizar sistemas existentes y comprobar el diff. | El cambio cumple el objetivo y conserva el recorrido anterior que pueda verse afectado. |
| 5. Verificar | Ejecutar `bun run typecheck` y `bun run lint` en paralelo para cambios TypeScript. Probar la acción en el navegador y un caso próximo que pueda romperse. Añadir `bun run build` al incorporar recursos o cambiar entradas, rutas o empaquetado. | Pasa el criterio de aceptación o queda registrada la comprobación pendiente con el motivo concreto. |

La procedencia y las condiciones para integrar una referencia siguen la [guía del repositorio](../playcanvas-project/AGENTS.md). Un nombre de paquete encontrado sirve para localizar el recurso. El comportamiento requiere evidencia adicional cuando intervienen tiempos, colisiones o transiciones.

## Ruta corta para Fortnite Porting

**Primero, biblioteca local.** Para 43.10, buscar en el [inventario existente](../recursos/Free_Build_Fortnite/06_Referencias/Inventario_43.10.json) y abrir directamente el archivo de `destino`. Si falta en la biblioteca y existe en la caché, recuperar sólo las filas necesarias con `extraer_free_build.py --solo-organizar`, `--inventario` y un `--destino` nuevo. El [handoff de Fortnite Porting](../playcanvas-project/HANDOFF_FORTNITE_PORTING.md) documenta la caché, el comando completo y las conversiones.

**Antes de la primera consulta necesaria**, comprobar `fortnite_status` o llamar a `/health`. Si el catálogo indica `ready: false` o `fortniteReady: false`, continuar con las exportaciones locales, el código u otra tarea de la checklist. Volver a comprobar cuando haya una fuente compatible cargada. El servidor local está configurado en [config.toml](../.codex/config.toml). El arranque y los destinos de exportación se describen en la [documentación de Fortnite Porting MCP](https://github.com/1GNTV/FortnitePorting-MCP#export-targets).

| Lo que ya tienes | Consulta más directa |
| --- | --- |
| Ruta exacta del objeto | `fortnite_get_asset` para identificarlo. Usar `fortnite_get_asset_properties` directamente si el objeto ya está identificado y sólo falta un campo. |
| Ruta del paquete `.uasset` | `fortnite_get_file_info` para confirmar su presencia. Usar `fortnite_list_package_objects` si falta identificar el objeto dentro del paquete. |
| Nombre, pero sin ruta | `fortnite_search_assets` si buscas un objeto del registro o `fortnite_search_files` si buscas el archivo. Empezar con un nombre específico y `limit: 5`. Añadir tipo o carpeta cuando se conozcan. |
| Recurso identificado y pendiente de una conversión autorizada | Abrir el archivo local si ya existe. Si hace falta exportarlo, pasar la ruta exacta a `fortnite_export_asset` o `fortnite_export_file`. Usar `assets_folder` para trabajar con archivos y `blender` si la conversión requiere una sesión activa de Blender. |

- Si la búsqueda devuelve candidatos ambiguos, refinar por carpeta, clase o variante. Ampliar el límite sólo si siguen existiendo candidatos pertinentes.
- Si hace falta una exportación nueva, comprobar en Fortnite Porting la versión y el CL cargados antes de reutilizar un inventario. `fortnite_status` informa de la disponibilidad del catálogo. Guardar una fuente distinta en un destino separado para poder rastrear qué versión produjo cada archivo.
- Para comprobar una animación de forma aislada, cargar un [manifiesto alternativo de animaciones](../playcanvas-project/src/app/animations/animation-packs.md) con `/?animationPack=animations/prueba.json`. Para una tarea de construcción o edición, empezar por la [auditoría de procedencia](../playcanvas-project/src/app/builds/auditoria-procedencia.json) y su [registro de investigación](../playcanvas-project/src/app/builds/registro-investigacion-edicion.jsonl).
- Para inspeccionar propiedades, empezar con `maxCharacters: 2500`. Si el campo queda fuera del fragmento, ampliar esa consulta y filtrar el resultado en local. Registrar los campos que justifican el cambio y su procedencia. Si guardas el volcado como referencia, usa la respuesta completa.
- Agrupar lecturas independientes del repositorio. En el MCP, resolver primero la ruta y después consultar sus propiedades o dependencias. Reutilizar los resultados registrados si coinciden el origen y la versión. Actualizar hashes sólo de los archivos afectados según la guía del repositorio.

### Acceso directo desde PowerShell

Si el chat tiene disponibles las herramientas `fortnite_*`, usarlas directamente. Si el servidor responde en local y las herramientas no aparecen en el chat, el [script de acceso directo](../.codex/fortnite-porting.ps1) funciona desde PowerShell 7, en la raíz del repositorio.

```powershell
& ./.codex/fortnite-porting.ps1
& ./.codex/fortnite-porting.ps1 -Tool fortnite_status
& ./.codex/fortnite-porting.ps1 -Tool fortnite_search_files -Arguments @{
    query = 'Melee_WideGrip_Equip_CMM'
    limit = 3
}
```

El primer comando consulta `/health` sin abrir una sesión MCP. El último sirve para comprobar una búsqueda acotada cuando el catálogo esté listo. El repositorio ya documenta una ruta para ese clip, así que una tarea sobre su equipamiento comienza en la [referencia local](../playcanvas-project/src/app/animations/reference/equipment-evidence.json).

## Cómo ahorrar cuota en cada vuelta

- Pedir un resultado observable por iteración. Continuar en el mismo chat mientras se esté probando el mismo cambio. Para retomar una tarea en otro chat, pasar el archivo, el resultado esperado, las rutas relevantes y el último fallo.
- Buscar y filtrar con herramientas locales. Leer los fragmentos que encuentre `rg -n -C 3`, consultar JSON por campos y calcular hashes en PowerShell. Para una captura, comprobar la vista de la zona que cambió. Una lectura o captura más amplia tiene sentido si la evidencia inicial deja una duda que afecta al resultado.
- Si falla una comprobación, corregir con el mensaje concreto y repetir esa prueba antes de lanzar toda la batería. Al cerrar, dejar en la checklist el estado actualizado y, si hay un fallo, el paso exacto para reproducirlo.
- Si una iteración consume demasiado, registrar el tiempo y cuántas veces se repitieron búsquedas, exportaciones o pruebas. Ajustar el paso que más se repitió y anotar sólo lo que sirva para evitarlo en la siguiente vuelta.

## Primeras iteraciones del mapa

1. **Entrada y reinicio.** El mapa abre en `Player POV`. Tras moverse, reiniciar devuelve al personaje y la cámara al punto inicial. Esta tarea parte de los módulos del visor y puede empezar sin consultar el MCP.
2. **Recorrido.** Probar desplazamiento, giro, salto, aterrizaje y colisiones con un recorrido corto. El mismo recorrido sirve para validar cada cambio posterior.
3. **Pico.** Confirmar primero la selección y el agarre existentes. Resolver después el contacto de una variante y comprobar que un golpe causa exactamente un impacto visible en el objeto de prueba.
4. **Arma de prueba.** Trabajar con una única variante. Validar primero selección e impacto en diana, luego munición y recarga. Cerrar con una vuelta completa que incluya el cambio a edición.

## Encargo breve para copiar

> Aplica `Documentos/workflow-desarrollo.md`. Tarea: añadir la entrada al mapa de prepruebas directamente en `Player POV`. Se acepta si al abrirla puedo mover al personaje con WASD. Usa el código existente. Consulta Fortnite Porting sólo si aparece una dependencia concreta. Entrega el cambio, la prueba ejecutada y cualquier bloqueo con el dato que falta.
