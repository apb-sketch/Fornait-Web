# Paquetes de animación esquelética

El visor carga automáticamente el paquete de `public/animations/character.json` al abrir la página. Los GLB pueden estar junto al JSON. Las rutas se resuelven desde el manifiesto y los archivos se sirven desde el mismo origen que el visor. Cada pista debe usar las rutas completas de huesos del esqueleto de destino.

Para probar otro paquete sin cambiar el principal, usa `/?animationPack=animations/otro-paquete.json`.

Este ejemplo declara un fundido a medida para equipar una herramienta. Los nombres de archivo, clips, huesos y tiempos deben corresponder a los recursos de tu proyecto.

```json
{
    "version": 1,
    "clips": {
        "draw": { "file": "tools.glb", "animation": "draw" },
        "hold": { "file": "tools.glb", "animation": "hold" }
    },
    "layers": [
        {
            "name": "equipment",
            "mode": "override",
            "rotationSpace": "mesh",
            "mask": { "branches": [{ "bone": "spine_03", "depth": 0 }] },
            "initial": "base",
            "states": {
                "base": {},
                "draw": { "clip": "draw" },
                "hold": { "clip": "hold", "loop": true }
            },
            "transitions": [
                { "from": "*", "to": "base", "seconds": 0.12, "when": { "equipment": "none" } },
                { "from": "base", "to": "draw", "seconds": 0.12, "when": { "equipment": "pickaxe" } },
                { "from": "draw", "to": "hold", "seconds": 0.1, "afterClip": true }
            ]
        }
    ]
}
```

- El motor evalúa las capas en el orden del JSON. Un estado vacío deja pasar el resultado de las capas anteriores. Un clip avanza con `speed` (1 por defecto) y mantiene su última pose al terminar, o vuelve a empezar con `loop`.
- El campo opcional `locomotion` apunta a nueve identificadores de `clips`, uno por estado: `idle`, `N`, `NE`, `E`, `SE`, `S`, `SW`, `W` y `NW`. Estos ciclos se usan como base en Player POV y las capas se aplican sobre ellos.
- Las condiciones admiten `equipment` con `none`, `pickaxe`, `build` o `edit`, `air` con `grounded`, `rising`, `falling` o `landed`, y `locomotion` con `idle` o una de las ocho direcciones. `landed` se emite durante el fotograma de contacto. Las condiciones de una regla se combinan entre sí y se aplica la primera regla válida de la lista.
- `seconds` fija el tiempo de mezcla. Las curvas disponibles para la transición son `linear` y `smoothstep`. Una transición con `afterClip` espera a que termine el clip de origen, que debe ser no cíclico.
- Una máscara admite ramas de huesos con profundidad, o `weights` con pesos explícitos. Una profundidad cero afecta a la rama completa, una positiva incrementa el peso a cada nivel y una negativa lo reduce. Los pesos se limitan entre 0 y 1. Una capa sin máscara abarca todo el esqueleto.
- `override` mezcla poses absolutas y admite `rotationSpace` y `scaleSpace` con `local` o `mesh`. En `local-additive` y `mesh-additive`, declara en cada clip del estado su pose de referencia con `"reference": { "clip": "id", "time": 0 }`. La rotación es la única operación que pasa a espacio de malla en `mesh-additive`. Se usan clips absolutos, incluidos los que ya fueron compuestos con su referencia por un exportador.

El paquete sólo mueve huesos. Un nombre de clip ausente, una ruta incompatible o una máscara ambigua produce un error de carga. El visor conserva su locomoción y baile base si el paquete no está disponible. La transferencia entre esqueletos y el movimiento del personaje siguen siendo responsabilidad del exportador y del controlador de movimiento, respectivamente.
