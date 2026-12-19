# OsteoMov — ejercicios para osteoporosis con corrección por cámara y voz

Aplicación web instalable (PWA) que guía ejercicios recomendados por guías de osteoporosis,
observa la postura con la cámara del teléfono (MediaPipe Pose, procesado **en el propio dispositivo**)
y corrige en voz alta en español (Web Speech API).

> **Aviso:** herramienta de apoyo, **no es un producto sanitario**. No sustituye la valoración
> de un médico o fisioterapeuta. Los umbrales de corrección son heurísticos y no están validados clínicamente.

## Ejercicios (versión 0.1)

| Ejercicio | Cámara | Qué corrige la voz | Fuentes |
|---|---|---|---|
| Sentarse y levantarse | De lado | Inclinación excesiva del tronco al levantarse, no terminar erguido, mirar al suelo, ir demasiado rápido, no ponerse de pie del todo | ROS (nivel 1), NHS, consenso ROS 2022, Too Fit To Fracture 2014 |
| Elevaciones de talones | De lado | Mantener 3 s arriba (cuenta en voz alta), bajar con control, tronco erguido | ROS (equilibrio), NHS, consenso ROS 2022 |
| Equilibrio sobre una pierna | De frente | Inclinación lateral del tronco, hombros desnivelados, tiempo sostenido, cambio de pierna | CSP, consenso ROS 2022, Too Fit To Fracture 2015 |
| Postura erguida (cabeza y espalda) | De lado | Cabeza adelantada, barbilla caída/levantada, espalda inclinada; mantener 5 s | ROS (postura), BHOF "head presses", consenso ROS 2022 |

Aviso transversal: si el tronco se flexiona hacia delante de forma marcada, la voz avisa
("evita doblar la espalda hacia delante"), siguiendo la recomendación de evitar posturas con
mucha flexión de columna (consenso ROS 2022; BHOF *Moving Safely*).

Bibliografía completa en la pestaña **Info** de la app y en `js/sources.js`.

## Plan semanal (v0.2)

Pestaña **Plan**: 4 sesiones por semana (lunes A, martes B, jueves A, viernes B) con mancuernas de 3 kg,
progresión automática por semanas, series guiadas con cámara, descansos cronometrados y registro de sesiones.
Detalle y fundamento en [PLAN.md](PLAN.md).

**Hoy** (v0.3): al abrir la app un aviso indica qué toca hoy (lista concreta de ejercicios con series y
repeticiones) o que es día de descanso, con la próxima sesión y las sesiones pendientes de la semana para
recuperarlas. **Calendario**: vista mensual con cada día marcado como hecho, a medias, no hecho, programado
o descanso, porcentaje de cumplimiento del mes y detalle de cada día.

Ejercicios con mancuernas añadidos: sentadilla a silla, zancada estática, press de hombros sentado,
remo con apoyo y curl de bíceps, todos con corrección por cámara y voz.

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub y sube todo el contenido de esta carpeta.
2. En el repositorio: **Settings › Pages › Build and deployment › Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En 1–2 minutos estará en `https://<tu-usuario>.github.io/<repositorio>/`.

GitHub Pages sirve por HTTPS, requisito para usar la cámara.

## Instalar en el iPhone

1. Abre la dirección anterior en **Safari**.
2. Botón **Compartir** › **Añadir a pantalla de inicio**.
3. Abre la app desde el icono y acepta el permiso de cámara.
4. Si no se oye la voz: comprueba que el interruptor de silencio del iPhone está desactivado y sube el volumen.

## Estructura

```
index.html            interfaz
styles.css            estilos (letra grande, modo oscuro)
manifest.webmanifest  datos de instalación (PWA)
sw.js                 funcionamiento sin conexión
js/app.js             pantallas, sesión, historial
js/exercises.js       ejercicios y lógica de corrección (umbrales en la constante T)
js/geom.js            ángulos y utilidades
js/pose.js            cámara + MediaPipe
js/voice.js           voz en español
js/sources.js         bibliografía
vendor/mediapipe/     librería MediaPipe Tasks Vision 1.5.0 (Apache 2.0)
models/               modelo pose_landmarker_lite (Google, Apache 2.0)
```

## Probar en el ordenador

```
python3 -m http.server 8000
```
y abrir `http://localhost:8000` (localhost permite la cámara sin HTTPS).
