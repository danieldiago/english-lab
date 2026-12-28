# English Lab

App personal para reactivar el inglés (B2 → C1 funcional) antes del máster. Interfaz en español, práctica en inglés. Sin instalación, sin cuentas y sin internet, salvo para transcribir la voz.

## Cómo abrirla

1. Descomprime el zip en una carpeta fija (por ejemplo, Documentos). No la abras desde dentro del zip.
2. **Windows:** doble clic en `iniciar-windows.bat`. Si aparece un aviso de Windows, pulsa «Más información» y «Ejecutar de todas formas».
   **Mac:** clic derecho en `iniciar-mac-linux.command` y «Abrir». Si macOS lo bloquea, permítelo en Ajustes del Sistema > Privacidad y seguridad.
3. Se abre `http://localhost:4747/`. Deja abierta la ventana negra mientras estudias.

Entra siempre por esa dirección y con el mismo navegador: tu progreso está ligado a los dos.

## En el móvil, con actualizaciones

La app se publica en GitHub Pages y se instala desde el navegador:
- **Android (Chrome):** menú ⋮ > «Añadir a pantalla de inicio» o «Instalar aplicación».
- **iPhone (Safari):** Compartir > «Añadir a pantalla de inicio».

Al publicar cambios, la app avisa con «Hay una versión nueva» y un botón «Actualizar». También puedes comprobarlo en Ajustes. Los textos de `content/` se actualizan solos al abrirla con internet. Actualizar nunca borra tu progreso.

El progreso no se comparte entre dispositivos. Elige uno como principal; para pasar los datos a otro, exporta e importa el backup.

Antes de publicar cambios de código: `node herramientas/preparar-version.mjs` (crea la versión que dispara el aviso).

## Tus datos

Se guardan en el navegador (localStorage). Exporta un backup cada semana; el plan te avisa si pasan 7 días. Para cambiar de ordenador, exporta allí e importa aquí. Al importar, la app comprueba el archivo y guarda una copia de lo anterior, que puedes recuperar en Ajustes.

## Ampliar el contenido

Edita los archivos de `content/` con cualquier editor de texto y recarga la página. Si algo está mal escrito, la app te dice en qué archivo.

| Archivo | Qué contiene | Reglas |
|---|---|---|
| `flashcards.json` | Mazo inicial | `category`: futbol, cotidiano o exigente. El hueco va entre `{{ }}` en `example`. |
| `readings.json` | Textos y objeciones | `text` es una lista de párrafos. |
| `theory.json` | Lecciones de teoría | `focus` une la lección con las tarjetas, retos o tareas del mismo tema. |
| `listening.json` | Recursos y tareas de escucha | Solo enlaces `https` comprobados. |
| `speaking.json` | Retos | `twist` es el imprevisto que aparece a mitad de respuesta. |
| `writing.json` | Tareas | `format`: registro, informe u opinion. |
| `claude-prompts.json` | Plantillas de corrección | No cambies los nombres entre `{{ }}`. |
| `config.json` | Valores por defecto y checkpoint | Fecha objetivo y criterios. |

Cada elemento necesita un `id` único. No cambies el `id` de una tarjeta que ya estudias: perdería su progreso.

La forma más rápida de ampliar el mazo: los prompts de corrección le piden a Claude expresiones nuevas en el formato de la app. Copia ese bloque y úsalo en Vocabulario > «Pegar tarjetas de Claude».

## Cómo decide el planificador (`js/planner.js`)

**Generar la semana**
1. Presupuesto = horas × 60. Si empiezas a mitad de semana, solo la parte de los días de estudio que quedan.
2. Reparto a partes iguales entre las 5 ramas, en unidades de 5 min, sin perder minutos. Si a una rama no le llegan 15 min, su tiempo pasa a las demás (se quita antes listening o vocabulario que speaking o writing).
3. Cada rama se parte en bloques de 15 a 45 min. Preferidos: vocabulario 15, speaking 20, el resto 30.
4. Temática: se acumula el % de fútbol bloque a bloque y se asigna fútbol cuando toca. El desvío máximo es de 22,5 min. El resto alterna cotidiano y exigente (reading usa exigente; listening, general).
5. Días: del bloque más largo al más corto, cada uno va al día con menor `minutos del día + 60 × bloques de esa rama ese día`.

**Teoría de cada bloque:** cada bloque recibe una lección de su misma rama y temática. Van primero las no leídas, sin repetir en la semana; cuando están todas leídas, vuelven las más antiguas. El `focus` de la lección decide qué tarjetas nuevas, retos y tareas salen primero.

**Reajustar semana**
1. Lo hecho y lo que ya tenía día futuro no se tocan.
2. Se coloca primero la rama con menor cobertura.
3. Un día no recibe bloques si con ellos supera 1,5 veces tu carga diaria. Si no cabe, el bloque se acorta (mínimo 15 min); si tampoco, se recorta. Se puede deshacer.

**Racha:** cuenta días con actividad. Se rompe si un día de estudio pasa con bloques pendientes y sin reajustar, o si una semana entera queda sin actividad.

**Listening:** cada minuto registrado descuenta bloques de listening de esa semana, primero los de la misma temática. Si borras un registro, el plan se recalcula.

## Repetición espaciada (`js/srs.js`)

Variante de SM-2. Primeros pasos con Good: 1 día, 6 días y después intervalo × facilidad. Again repite la tarjeta en la misma sesión.

## Límites que conviene conocer

- Al hablar, Chrome envía el audio al servicio de voz de Google. Necesita internet.
- La transcripción suele omitir muletillas y puntuación, y no mide la pronunciación. Escucha tu audio al terminar: no se guarda.
- La detección de expresiones usadas busca coincidencias de texto. Si no reconoce una, márcala a mano.
- El checkpoint es una regla propia para orientarte, no una prueba oficial de nivel.

## Cuando se acabe el contenido

Nada se queda en blanco: las tarjetas siguen su repaso, los retos ya hechos vuelven con una regla nueva y las lecturas, con otra objeción. En Ajustes ves cuánto has usado de cada banco y un botón que copia la petición de contenido nuevo para pegarla en Claude.

## Tests

Con Node instalado: `node --test tests/*.mjs`
