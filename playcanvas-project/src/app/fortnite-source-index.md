# Índice local de evidencia Fortnite

Usa este índice antes de consultar FortnitePorting. La evidencia está organizada por sistema y sus registros cercanos incluyen las respuestas MCP, la build, las rutas de paquete y el estado de integración. No vuelvas a pedir un dato que ya esté guardado salvo que la build o la pregunta concreta haya cambiado.

## Build objetivo

- Fortnite Windows `++Fortnite+Release-43.11-CL-60803671-Windows`.
- Los registros 43.10 se identifican como referencias históricas; no se deben presentar como datos 43.11.
- El permiso de uso comunicado por el usuario está descrito en `AGENTS.md`: desarrollo local no comercial en `localhost`.

## Registros por sistema

| Sistema | Evidencia y exportaciones | Estado/alcance |
| --- | --- | --- |
| Tactical Sprint | [player/vitals-reference.json](player/vitals-reference.json), [HUD/reference/fortnite-hud-43.11.json](HUD/reference/fortnite-hud-43.11.json), [player/sprint-energy.ts](player/sprint-energy.ts) | El drenaje en caída y la regeneración durante la pausa se controlan con las curvas 43.11 ShouldPauseEnergyUseOnFalling=1 y ShouldStopEnergyRegenerationOnPaused=0. |
| Cámara y POV | [`camera/reference/provenance.json`](camera/reference/provenance.json), `Athena_PlayerCameraModeBase.json`, `Athena_PlayerCameraModeCreative.json`, `Athena_PlayerCameraModeMelee.json`, `Athena_PlayerPawnCameraAnchor.json`; implementación en [`camera/camera.ts`](camera/camera.ts) | FOV horizontal 80°, distancia base 280 cm, ancla del pawn a +75 cm desde los pies, offsets Creative/Melee e interpolación por eje aplicados. Curvas de offset por pitch, crouch, hide-pawn, feelers y transiciones nativas siguen incompletos. El factor base del ratón ahora usa el 0.07 de MouseX/MouseY en DefaultInput.ini 43.11; el escalado del controlador nativo y la sensibilidad personal no están verificados. |
| HUD y retícula | [`HUD/provenance.json`](HUD/provenance.json), [`HUD/reference/reticle-source-audit-43.11.json`](HUD/reference/reticle-source-audit-43.11.json), [`HUD/reference/creative-quickbar-source-43.11.json`](HUD/reference/creative-quickbar-source-43.11.json), [`HUD/reference/creative-build-material-selector-discovery-43.11.json`](HUD/reference/creative-build-material-selector-discovery-43.11.json), [`HUD/reference/creative-emporium-source-43.11.json`](HUD/reference/creative-emporium-source-43.11.json) | Exportaciones originales de texturas y fuentes están registradas. El Quickbar Creative tiene nueve slots; el nuevo contexto IMC_CreativeQuickbar confirma las teclas 1–8 (acciones 7–8 tienen chord triggers) y se adapta localmente 1–4 a las cuatro piezas de PreferredQuickbarSlot 0–3. La activación nativa del contexto no se expone. Layout efectivo, grafo de materiales, selector de material y scroll nativo siguen sin evidencia suficiente. Las búsquedas dirigidas del picker también dan cero resultados, y AthenaQuickBarEditorWidget solo confirma el editor de inventario. La retícula `HUD_Xhair_Dot` está asignada al pico genérico, pero la inserción dinámica, tamaño pintado, escala DPI y visibilidad quedan bloqueados. |
| Construcción y materiales | [`builds/reference/fortnite-43.11/provenance.json`](builds/reference/fortnite-43.11/provenance.json), `build-material-families-source-43.11.json`, `build-piece-bounds.json`, `build-piece-collisions.json`, `build-edit-mode-patterns-43.11.json`; exportador [`convert-uemodel-to-glb.py`](builds/reference/fortnite-43.11/convert-uemodel-to-glb.py) | Cinco meshes adicionales de madera y las texturas Diffuse/NormalMap/SpecularMasks exportadas en 43.11 están archivadas como derivados fuente, fuera del runtime. Los `.uasset` originales no se exportan con hash y el grafo de material sigue bloqueando su integración fiel. La rejilla de colocación del jugador, el picker de materiales y partes de la interacción de edición siguen sin evidencia suficiente. |
| Movimiento y animación | [`player/ch5-character-attributes-43.11.json`](player/ch5-character-attributes-43.11.json), [`animations/movement/provenance.json`](animations/movement/provenance.json), [`animations/movement/shonestays-43.11-mcp-retarget-audit.json`](animations/movement/shonestays-43.11-mcp-retarget-audit.json), [`animations/movement/reference/sprint-default-retarget-audit-43.11.json`](animations/movement/reference/sprint-default-retarget-audit-43.11.json), [`animations/movement/shonestays-source-path-search-43.11.json`](animations/movement/shonestays-source-path-search-43.11.json), `female-commando-retarget-source-search-43.11.json, mpr-male-base-skeleton-search-43.11.json`, `commando-cine-variant-search-43.11.json` | La locomoción reimplementada consume velocidades y salto de la fila 43.11 `PlayerLoadout_AthenaPlayer`, y gravedad de `DefaultEngine.ini` 43.11 (`DefaultGravityZ=-2800`), además de la cápsula 43.11 `CollisionCylinder` (radio 32 cm, semialtura 75 cm) y multiplica la marcha atrás por el `SpeedBackwardsMultiplier=0.8` de la fila 43.11. La fila completa conserva aceleración y fricción originales aún pendientes de integración. Las curvas del HUD de sprint están documentadas, pero falta vínculo de eventos para integrarlas. El clip original `Sprint_Default` ya está archivado con propiedades y auditoría de retarget; clips Sprint/Jump/Slide/Mantle siguen sin retarget verificable al rig local. |
| Mapas | [`entorno/map/provenance.json`](entorno/map/provenance.json), [`entorno/map/reference/fortnite-43.11/provenance.json`](entorno/map/reference/fortnite-43.11/provenance.json) | Consultar bounds, fragmentos generados y hallazgos de terreno antes de cambiar cualquiera de los mapas. Cada mapa tiene límites de evidencia propios. |

- [Material original de tarjeta Quickbar BR 43.11](HUD/reference/battle-royale-quickbar-item-card-properties-43.11.json): paquete local verificado y propiedades completas del MCP guardadas. Se registran dominio UI, parámetros y dependencias, pero el exportador no produjo un derivado inspectable y no expone el grafo; no se puede integrar como render original todavía. El probe fallido de `M_UI_QuickBarItemCard_WithVariant` también está en `HUD/reference/creative-quickbar-card-export-probe-43.11.json`.

- [Propiedades de skeleton 43.11](animations/movement/skeleton-properties-43.11.json) guarda completas las respuestas MCP del Skeleton de ShoneStays y del SkeletalMesh femenino base. No se expone el campo RetargetSources ni una pose fuente utilizable; los clips permanecen documentados como recursos, sin integración por retarget inferido.

- [Búsqueda registry de skeletons retarget 43.11](animations/movement/retarget-source-registry-search-43.11.json): SK_Female_Commando_Cine y MPR_SK_M_MALE_Base_Skeleton devolvieron cero resultados con límite 100. El resultado delimita esas consultas y no demuestra ausencia global.

- [AnimBP y Control Rig de ShoneStays 43.11](animations/movement/shonestays-anim-blueprint-architecture-43.11.json): el AnimBP copia la pose del mesh padre adjunto y ejecuta el Control Rig de ShoneStays. No se expuso qué componente padre suministra la pose ni el grafo VM completo.

## Registro de consultas y uso del MCP

- Cada respuesta MCP pertinente se conserva en JSON junto al concepto propietario y se registra su tamaño/SHA-256 local en el `provenance.json` cercano. El hash identifica ese JSON local, no los bytes del `.uasset` salvo que el registro lo diga expresamente.
- [`animations/movement/fortnite-porting-registry-types-43.11.json`](animations/movement/fortnite-porting-registry-types-43.11.json) guarda la lista de categorías aceptadas por `fortnite_search_assets`; `AnimSequence` no es una categoría válida de ese filtro. Para clases Unreal no categorizadas, usa `fortnite_search_files` y después las herramientas de paquete/propiedades.
- Los resultados sin coincidencias delimitan una búsqueda concreta; no prueban que el asset no exista fuera del VFS, en otro nombre, ni en código nativo.
- Cuando una búsqueda no resuelva la integración, guarda respuesta y limitación antes de realizar otra consulta. No conviertas una ruta candidata, un PNG derivado o una jerarquía de huesos compartida en prueba de comportamiento runtime.

## Niveles que deben mantenerse separados

1. **Candidato:** ruta, nombre o resultado de búsqueda.
2. **Recurso inspeccionado:** bytes/propiedades accesibles y procedencia registrada.
3. **Comportamiento documentado:** relación, estado, ubicación y transiciones respaldadas por fuente.
4. **Integración comprobada:** runtime comparado con fuente verificable.
5. **Bloqueado/desconocido:** falta al menos un dato necesario; conservarlo así en lugar de aproximar.
