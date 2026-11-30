# Handoff de Fortnite Porting para PlayCanvas

La biblioteca local de **Fortnite 43.10, CL-60118918** permite seguir trabajando con las exportaciones existentes. Fortnite está desinstalado en este equipo. El MCP local arranca, pero devuelve `fortniteReady: false` sin una fuente de datos cargada.

## Continuar con los archivos existentes

Abre la carpeta `fn things`. La [biblioteca de Free Build](../recursos/Free_Build_Fortnite/LEEME.md) contiene movimiento, pico, construcción y edición, modelos, sonidos y referencias. El [inventario de 43.10](../recursos/Free_Build_Fortnite/06_Referencias/Inventario_43.10.json) enumera **2.068 archivos**, entre ellos **1.793 `.ueanim`**. Cada fila guarda la ruta de salida y, cuando está disponible, el objeto Unreal y su ruta en la caché.

En PowerShell, desde `fn things`, puedes volver a copiar el lote por categorías desde la caché a una carpeta nueva, sin abrir Fortnite Porting. Usa Python 3.10 o posterior.

```powershell
python .\extraer_free_build.py --solo-organizar --destino .\recursos\Free_Build_Copia
```

El [script](../extraer_free_build.py) lee por defecto `%LOCALAPPDATA%\FortnitePorting\Assets` y acepta otra ubicación con `--origen`. Comprueba las firmas de los formatos conocidos, conserva la estructura del inventario y avisa de los archivos pendientes. Si la caché está incompleta, revisa primero la biblioteca existente. Para un lote pequeño, copia el inventario a un archivo nuevo, deja sólo las filas necesarias en `archivos` y usa `--inventario`.

**Prueba local sin juego.** Se encontraron los 2.068 archivos del inventario en la biblioteca y se comprobó su tamaño no nulo y la firma de los formatos conocidos. Se copiaron desde la caché `NoWep_Walk_Loop_N.ueanim`, `PBW_W1_Solid.uemodel`, `BlueprintTest1.png` y `Build_Edit_EnemyConfirm_01.wav`. Los cuatro SHA-256 coincidieron con los de origen. En la segunda ejecución, el script reconoció los cuatro archivos existentes.

## Volver a conectar Fortnite Porting MCP

1. En Windows x64, abre la edición **Fortnite Porting MCP**. En este equipo sigue disponible en `%LOCALAPPDATA%\FortnitePorting-MCP\Release-freebuild\FortnitePorting.exe`. En otro PC, descarga el artefacto de **Actions → Build Commit** o compila el fork con sus submódulos y el SDK de .NET 10. Guarda el commit de la herramienta para poder repetir la extracción. [Instalación del fork](https://github.com/1GNTV/FortnitePorting-MCP#2-install-fortnite-porting-mcp)
2. En Fortnite Porting selecciona **Latest Installed** para una instalación local, **Custom** para archivos compatibles o **On-Demand** si el servicio ofrece la versión que necesitas. Anota la versión y el CL que cargues. La ruta histórica de los contenedores de este equipo era `C:\Fortnite\FortniteGame\Content\Paks`. Comprueba en PowerShell que `fortniteReady` sea `true` y deja la aplicación abierta.

    ```powershell
    Invoke-RestMethod http://127.0.0.1:6010/health
    ```

3. Abre `fn things` como proyecto de confianza en Codex. El bloque siguiente va en `.codex/config.toml` en la raíz. La alternativa en la app es **Ajustes → Servidores MCP → Añadir servidor**, con transporte **Streamable HTTP**. Reinicia Codex y pide que ejecute `fortnite_status`. Si ya tienes el servidor configurado en el proyecto, reutiliza esa entrada. [Configuración de MCP en Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=codex#connect-codex-to-an-mcp-server)

    ```toml
    [mcp_servers.fortnite-porting]
    url = "http://127.0.0.1:6010/mcp"
    ```

La pestaña **Files** de Fortnite Porting permite buscar paquetes con el mismo índice virtual. Puedes abrirla directamente cuando estés trabajando sin Codex. [Herramientas del MCP](https://github.com/1GNTV/FortnitePorting-MCP#mcp-tools)

## Buscar, inspeccionar y exportar

1. Usa `fortnite_search_assets` si partes del nombre de una skin, un emote, un pico o un objeto catalogado. Para una secuencia esquelética, un material, una textura o un nombre de archivo, empieza con `fortnite_search_files`. Usa `path` para acotar la rama y omite `extensions` si necesitas ver también archivos auxiliares.
2. Guarda la ruta virtual y el `vfs` que devuelve `fortnite_get_file_info`. El `.utoc` indexa el contenedor IoStore y el `.ucas` almacena datos. Un `.ubulk` puede aparecer en otro contenedor, incluso bajo demanda.
3. Pasa la ruta virtual del `.uasset` a `fortnite_list_package_objects` y toma la ruta del objeto que tenga la clase correcta. Un paquete puede contener varias exportaciones. Usa `fortnite_get_asset_properties` para seguir referencias a secuencias, materiales, texturas, montajes o clases. Si la respuesta se trunca, sube `maxCharacters` dentro del límite de la herramienta y guarda únicamente el JSON completo.
4. Pasa la ruta del objeto a `fortnite_export_asset`. Usa `target: "assets_folder"` para generar archivos en la carpeta que devuelve `fortnite_status` en `exportTargets.assetsFolder.path`. Con `fortnite_export_file` puedes partir directamente de una ruta de paquete. Los destinos `blender` y `unreal` requieren abrir el complemento correspondiente en la aplicación receptora. Comprueba el archivo producido y conserva sus dependencias. [Destinos de exportación](https://github.com/1GNTV/FortnitePorting-MCP#export-targets)

**Ejemplo de animación.** Busca `NoWep_Walk_Loop_N` con `fortnite_search_files`, abre el paquete con `fortnite_list_package_objects` y comprueba que el objeto es una `AnimSequence`. Estos son los argumentos de `fortnite_export_asset` para el ciclo del inventario. El prefijo `/LocomotionInitiative/` identifica el contenido del plugin.

```json
{
    "path": "/LocomotionInitiative/Animation/Locomotion_anims/MotionMatching/Walk/FBX/NoWep_Walk_Loop_N.NoWep_Walk_Loop_N",
    "target": "assets_folder"
}
```

**Ejemplo de textura.** `FortniteGame/Content/Packages/DS_Fortnite_Mesh/BlueprintTest1.uasset` es la ruta del paquete. `/Game/Packages/DS_Fortnite_Mesh/BlueprintTest1.BlueprintTest1` es la ruta del objeto. En 43.10, el `.uasset` figura en `pakchunk0-WindowsClient.utoc` y el `.ubulk` en `pakchunk0ondemand-WindowsClient_OnDemand.utoc`. La exportación PNG conserva los píxeles de la textura. Para el color mostrado, consulta también el material y la composición del fotograma.

| Recurso            | Qué conservar y comprobar                                                                                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Animación          | `.ueanim`, esqueleto compatible y propiedades de la secuencia. Para un `AnimMontage`, conserva referencias a clips, secciones, slots y notifies. Para un emote, abre su definición y sigue también sus referencias a sonido, icono y accesorios cuando existan. |
| Modelo y accesorio | `.uemodel`, materiales y texturas. Para objetos de mano, verifica el socket, la orientación y el offset. Para arquitectura, mide pivote, ejes, escala y límites y revisa la colisión por separado.                                                              |
| Textura o HUD      | PNG si lo admite la exportación. Comprueba tamaño, alfa, región usada si viene de un atlas y referencias del widget o material.                                                                                                                                 |
| Sonido             | WAV con los ajustes usados en esta biblioteca. Para un `SoundCue`, conserva sus referencias y comprueba qué `SoundWave` usa. El WAV por sí solo no incluye el instante ni las condiciones de reproducción.                                                      |
| Material o datos   | JSON de propiedades y rutas de los padres, texturas, parámetros y objetos referenciados. Los valores serializados son valores guardados. El shader activo y los cambios por estado requieren evidencia adicional.                                               |

Para repetir **el lote del inventario** con una fuente compatible cargada, usa `python .\extraer_free_build.py --destino .\recursos\Free_Build_Copia` sin `--solo-organizar`. El script pedirá al MCP los objetos que falten cuando tengan una ruta `unreal`. Para recursos fuera del inventario, valida primero una muestra con los pasos anteriores y añade filas con una ruta de origen y un destino obtenidos de la exportación real. Si cambias de versión, conserva su inventario y sus archivos por separado.

## Preparar el recurso para PlayCanvas

- **Animaciones y modelos.** En Blender importa el esqueleto o el modelo con el complemento de Fortnite Porting o UEFormat, selecciona la armadura e importa el `.ueanim`. Comprueba nombres y jerarquía de huesos, pose de referencia, duración, movimiento de `root` y si el clip es aditivo. Si cambias de rig, comprueba el retarget. Exporta el modelo y las acciones necesarias a GLB y verifica el nombre del clip exportado. [UEFormat](https://github.com/h4lfheart/UEFormat)
- **Prueba aislada de animación.** El visor carga `public/animations/character.json` por defecto. Crea un manifiesto de prueba en esa misma carpeta y ábrelo con `/?animationPack=animations/prueba.json`. Usa rutas de huesos compatibles con el rig de destino y sigue el formato de [paquetes de animación](src/app/animations/animation-packs.md) para clips, máscaras, capas y transiciones.
- **Construcción y HUD.** Lee [la auditoría de construcción](src/app/builds/auditoria-procedencia.json) y [su registro de investigación](src/app/builds/registro-investigacion-edicion.jsonl) antes de repetir búsquedas. En la edición de pared sigue pendiente verificar la asignación de material azul y gris, el componente y fase del pulso en partida, el momento del cambio de malla y los transforms colocados del 3×3.
- **Deja el rastro de cada conversión.** Registra versión y CL, ruta virtual, objeto, `vfs`, dependencias, herramienta y opciones de exportación. Guarda los archivos finales en la carpeta del concepto y documenta las referencias en el `provenance.json` correspondiente según [AGENTS.md](AGENTS.md). `Get-FileHash -Algorithm SHA256 -LiteralPath .\archivo.glb` mide los bytes de esa conversión. Registra un hash del paquete original sólo cuando hayas tenido acceso a sus bytes.

Desde `playcanvas-project`, ejecuta `bun run typecheck`, `bun run lint` y `bun run build` al incorporar cambios. Con `bun run dev`, prueba el recurso en su estado real de uso y revisa consola, orientación, escala y sincronización. Para incorporación a la app, usa recursos que tengas permiso de reutilizar. [Alcance de los recursos exportados](https://github.com/1GNTV/FortnitePorting-MCP#license)

## Problemas frecuentes

| Síntoma                                           | Qué comprobar                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health` no responde                             | Abre el ejecutable de la edición MCP y verifica que escucha en el puerto 6010.                                                                                                                                                                                                                                                                                 |
| `fortniteReady: false`                            | Comprueba que la fuente está disponible y que ha acabado de cargar. Mientras tanto puedes trabajar con los archivos ya exportados.                                                                                                                                                                                                                             |
| `/health` responde y Codex no ve las herramientas | Verifica que la URL termina en `/mcp`, que el proyecto es de confianza y que la app se reinició con el servidor abierto.                                                                                                                                                                                                                                       |
| El paquete aparece y la exportación falla         | Consulta la clase y el destino soportados, el registro de Fortnite Porting y las dependencias. Para texturas verifica la disponibilidad del `.ubulk`. Para 43.10, un error de `.usmap` v5 requiere una compilación compatible de CUE4Parse. [Cambio de compatibilidad](https://github.com/h4lfheart/CUE4Parse/commit/6409f38e09e2a21aa839cd77b4515bca6c66f280) |
| La animación está deformada o inmóvil             | Comprueba el esqueleto, si hay pistas en el clip y la pose base de las secuencias aditivas. Contrasta el resultado primero en Blender y luego en el visor.                                                                                                                                                                                                     |
