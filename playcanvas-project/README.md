# PlayCanvas · Proyecto Fortnite (visor experimental)

Proyecto TypeScript con PlayCanvas Engine y Vite. Los recursos de referencia se conservan
separados de las funcionalidades implementadas: **no se presupone que el comportamiento
sea idéntico al de Fortnite**.

## Inicio

Requiere Node.js >=22.23.2 (ver `package.json`). El proyecto incluye `bun.lock`.

```bash
bun install
bun run dev
```

También están disponibles `bun run typecheck`, `bun run lint` y `bun run build`.

## Organización

- `src/main.ts`: inicializa PlayCanvas y arranca la escena.
- `src/app/engine/scene.ts`: crea las entidades y conecta los módulos; no reimplementa el motor.
- `src/app/camera/`: control de cámara, FOV, POV e información de referencia.
- `src/app/player/`: desplazamiento del jugador y salto con el controlador de Rapier.
- `src/app/skins/`: rig y recursos agrupados por skin.
- `src/app/animations/`: reproducción de animaciones, movimiento, emotes y sprays.
- `src/app/entorno/`: mapa, iluminación y sombras.
- `src/app/builds/`: colocación, edición, colisiones y referencias de construcción.
- `src/app/HUD/`: FPS y menú de configuración.

Los archivos `provenance.json` documentan el origen y hashes de los recursos. Los JSON
importados en carpetas `reference/` son **referencias**, no ajustes activos del motor.

Las rutas y los hashes de los archivos de construcción verificados para Fortnite 43.10
están en [el manifiesto de construcción](src/app/builds/provenance.json).

El [handoff de Fortnite Porting](HANDOFF_FORTNITE_PORTING.md) explica cómo reutilizar la
biblioteca local, exportar nuevos recursos y prepararlos para PlayCanvas.

## Escala del mundo y de las construcciones

| Medida                    | Fortnite                                          | PlayCanvas                                          |
| ------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| Huella horizontal jugable | 1.674,9675 × 1.684,8475 m en Delilah              | 1.674,9675 × 1.684,8475 m de suelo visible y físico |
| Superficie del rectángulo | 2,82206480495625 km²                              | 2,82206480495625 km²                                |
| Paso de construcción      | 512 × 512 cm en horizontal y 384 cm entre niveles | 5,12 × 5,12 m en horizontal y 3,84 m entre niveles  |

El rectángulo del escenario se centra en el origen local. Unreal usa X/Y para los ejes
horizontales y PlayCanvas usa X/Z. Rapier usa la misma huella que el plano visible y
mantiene la cápsula del personaje dentro de sus bordes. La rejilla visual central
mide 120 × 120 m y sus líneas están espaciadas 0,5 m. La cámara conserva un plano de
recorte lejano a 1.000 m.

La caja jugable cacheada de Delilah corresponde a Fortnite 43.11, CL-60803671.
Su extensión vertical de 1.000 m se documenta como dato de referencia. El plano de
PlayCanvas representa la huella rectangular y su borde sigue una regla local del
visor. Quedan por medir la costa y la extensión completa del paisaje.

Los cuatro GLB de madera ya usan la escala métrica. La comparación recoge sus
dimensiones por vértices y los valores `BuildingPlacementDistance` por actor. PlayCanvas
mantiene su lógica de colocación basada en el paso de rejilla documentado en 43.10.
[Comparación y medidas](src/app/entorno/map/reference/fortnite-43.11/comparacion-escala.json).

La extracción incluye `DefaultGame.ini`, `DefaultEngine.ini` y `BinaryConfig.ini`
copiados byte por byte de los archivos del juego, junto con las propiedades
exportadas de Delilah y de los cuatro actores de madera.
[Procedencia del mapa y de los INI](src/app/entorno/map/reference/fortnite-43.11/provenance.json).
[Procedencia de las construcciones](src/app/builds/reference/fortnite-43.11/provenance.json).

## Controles existentes

- `WASD`: desplazar la cámara libre o el personaje, según el modo elegido.
- Ratón con captura de puntero: orientar la cámara.
- `Escape`: abrir/cerrar el menú de ajustes.
- `P`: reproducir el baile «Caderas fiesteras».

## HUD del jugador

En el servidor de desarrollo abierto desde `localhost`, el HUD carga las
texturas extraídas de Fortnite 43.11 y las fuentes Burbank de sus paquetes.
Las texturas que contienen varios iconos se convierten en máscaras para el
navegador. El icono del pico corresponde al Golf Club que equipa el visor.
Los archivos de imagen y fuente y los 19 paquetes originales de Unreal
se guardan en una carpeta local excluida del repositorio y de la
compilación de producción.

La importación toma los anclajes y los tamaños de `BattleRoyaleGameUI`.
Las medidas serializadas son 344 × 40 para vida y escudo, 208 × 8 para
sprint y 95 × 110 para el contenido de cada ranura. La adaptación web
usa estas proporciones. La escala de pantalla, los materiales animados y
la composición final de Unreal requieren validación aparte.
[Registro de la importación local y hashes](src/app/HUD/reference/fortnite-hud-import-43.11.json).

En **Player POV**, la vida, el escudo y el sprint aparecen en la esquina inferior
izquierda. El selector rápido muestra **Pico** y cinco ranuras de objetos. Puedes
seleccionar el equipo con su atajo o pulsar la ranura cuando el puntero esté libre.
El visor usa el pico que ya trae el paquete de animación. En **Prepruebas**, el emisor
y el percutor ocupan las dos primeras ranuras de objetos.

La vida y el escudo tienen barras separadas con iconos y valores legibles. La barra
de sprint aparece encima del escudo al gastar energía y se oculta al completar la
recarga. Epic documenta la posición sobre el escudo para Creative. El tiempo de
visibilidad durante la recarga es una decisión del visor.
[Documentación de movimiento de Epic](https://dev.epicgames.com/documentation/en-us/fortnite/player-movements-in-fortnite-creative).

| Dato                    | Fuente                                                                                                                                                         | Aplicación en PlayCanvas                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Posición de la vida     | El HUD de escritorio de Windows 43.11, CL-60803671, contiene un anclaje inferior izquierdo con respaldo de 80 unidades a la derecha y 40 hacia arriba.         | Panel inferior izquierdo con márgenes propios del visor.                                                                    |
| Equipo rápido           | `AthenaQuickbarPrimary` contiene seis widgets de ranura. La configuración de inventario `EquipHarvest` reserva una ranura de herramienta.                      | Un espacio para el pico y cinco para objetos, con las ranuras sin equipo vacías.                                            |
| Vida y escudo           | El ejemplo oficial de isla de Epic inicia con 100 de vida y 0 de escudo, con máximos de 100 cada uno.                                                          | Estado inicial del visor. La vida y el escudo son indicadores de aparición porque el visor carece de daño al jugador.       |
| Sprint con construcción | La composición `Ch6S3_StaminaOverrides_Composite_Build` registra un máximo de 115, mínimo de activación de 10, coste de 15 por segundo y 18 al saltar.         | La barra consume energía con el movimiento de sprint. Al agotarse, el personaje vuelve a correr.                            |
| Recarga y aire          | La misma composición registra 2 s de espera, recarga de 45 por segundo, pausa del consumo en el aire y 0,5 s de gracia. La tabla base registra 52 por segundo. | Se aplica la composición con construcción. Tras agotar la energía, suelta la entrada de sprint antes de volver a activarla. |

El visor usa sus velocidades base de **3,5 m/s** al correr y **5,5 m/s** al esprintar.
El registro conserva los multiplicadores, la aceleración y los costes de deslizamiento
para estudio. Quedan por verificar la secuencia completa de sprint en partida, la
vida de aparición efectiva en Battle Royale y la escala final de los widgets con
los ajustes de pantalla del jugador.

[Registros 43.11 y SHA-256](src/app/HUD/reference/fortnite-hud-43.11.json) ·
[Isla de ejemplo de Epic](https://dev.epicgames.com/documentation/en-us/fortnite/onboarding-sample-island-in-fortnite-creative).

## Inspector

Existe `src/inspector.ts`, pero la configuración actual de Vite **no lo carga automáticamente**.
No se ha cambiado esta funcionalidad durante la reorganización.

## Alcance

El visor combina recursos documentados, reglas locales de construcción y un circuito
de prepruebas. Los manifiestos de procedencia recogen la evidencia que respalda cada integración.
