<div align="center">

# Retrato colectivo de deseos · España 2027

### Proyecto de data science con un agente interno de IA

**Anonimiza · agrupa · categoriza · analiza**

<p>
  <img alt="Tipo" src="https://img.shields.io/badge/tipo-data%20science-642ad1?style=for-the-badge">
  <img alt="Agente" src="https://img.shields.io/badge/agente-LangChain%20lineal-1c7c54?style=for-the-badge">
  <img alt="Modelo" src="https://img.shields.io/badge/modelo-Gemini%20Decision%202-0b57d0?style=for-the-badge">
  <img alt="Privacidad" src="https://img.shields.io/badge/privacidad-Zero%20Data%20Retention-b45309?style=for-the-badge">
</p>

<p>
  <strong>Este repositorio no es una página de uvas de la suerte.</strong><br>
  Es un experimento de análisis de datos: un agente de IA interno toma deseos voluntarios,<br>
  los anonimiza, los agrupa por temas y produce un retrato automatizado de lo que se desea en España para 2027.
</p>

</div>

---

## Qué es este proyecto

El núcleo es un **pipeline de data science**. Recoge mensajes cortos de Año Nuevo, los clasifica con un **agente lineal de LangChain** y publica solo cifras agregadas: categorías, conceptos, emociones y una crónica editorial.

La web de la uva 3D existe como **instrumento de recogida**. Quien quiera puede enviar un deseo de forma voluntaria. El trabajo científico ocurre después, en el evaluador: descifrado en memoria, decisión automática, higiene del texto y agregación k-anónima.

| Capa | Papel en el experimento |
| --- | --- |
| Recogida | Formulario voluntario. El mensaje llega cifrado; «De» y «Para» quedan fuera del análisis. |
| Agente de IA | Cadena lineal de LangChain (`@langchain/core`) que decide con un **modelo de decisiones**. |
| Análisis | Contadores, Top 10, distribuciones y crónica sobre datos ya agrupados. |
| Publicación | Retrato colectivo el **5 de enero de 2027**, sin citas individuales. |

---

## El agente lineal de LangChain

Cada deseo recorre una **cadena determinista** de Runnables. El agente no conversa ni improvisa un plan: ejecuta pasos fijos, pregunta a un modelo de decisiones y descarta el texto en cuanto obtiene etiquetas cerradas.

```mermaid
flowchart LR
  A[Deseo cifrado] --> B[Descifrado en RAM]
  B --> C[Prefiltro]
  C --> D[Gemini Decision 2<br/>10 preguntas]
  D --> E{Confianza baja?}
  E -->|Sí| F[Desempate focalizado]
  E -->|No| G[Scrub del texto]
  F --> G
  G --> H[Etiquetas cerradas]
  H --> I[Agrupación k-anónima]
  I --> J[Análisis y crónica]
```

### Pasos de la cadena

1. **Prefiltro.** Descarta cadenas vacías, URLs sueltas o ruido técnico. Conserva mensajes humanos breves.
2. **Decisión primaria.** `gemini-decision-2` responde 10 preguntas cerradas: validez, categoría, concepto, emoción, destinatario, naturaleza e indicadores de concreción, gratitud, superación y humor.
3. **Desempate.** Si la confianza de categoría o concepto queda por debajo del umbral, el agente vuelve a preguntar solo entre las 2–3 candidatas más probables.
4. **Anonimización en RAM.** Un paso de higiene elimina el texto descifrado. Se persisten identificadores del catálogo cerrado, nunca el mensaje original.
5. **Agrupación.** Los deseos válidos se suman por categoría, concepto, emoción, destinatario y naturaleza.
6. **Análisis automatizado.** Con umbral mínimo de muestra y k-anonimato (`minWishesPublic`, `minBucketCount`) se publican métricas en vivo. Cada 3 horas, `gemini-helium` redacta la crónica **solo con cifras agregadas**.

```text
prefilter → primaryDecision → refinementBranch → scrubPlaintext
```

Esa secuencia es el agente: lineal, reproducible y acotado a un catálogo cerrado de 12 categorías y 72 conceptos.

---

## Qué decide el modelo

El modelo de decisiones no genera texto libre sobre el deseo. Devuelve **elecciones** y **sí/no** con confianza y probabilidades. Eso permite agrupar miles de mensajes sin guardar citas.

| Pregunta | Tipo | Para qué sirve |
| --- | --- | --- |
| ¿Es un mensaje humano válido? | noul | Filtrar spam y pruebas vacías |
| Macrocategoría | choice | Construir el Top 10 |
| Concepto concreto | choice | Ver qué se desea de verdad |
| Emoción | choice | Retrato de tono colectivo |
| Destinatario implícito | choice | Hacia quién se dirige el deseo |
| Naturaleza | choice | Emocional, pragmático o mixto |
| Concreto, gratitud, superación, humor | noul | Tasas de intención |

**Categorías cerradas:** salud · amor · familia · felicidad · trabajo · dinero · viajes · amistad · metas · suerte · humor · mundo mejor.

---

## Privacidad por diseño

El análisis solo es publicable si el texto individual desaparece del resultado.

- Participación **voluntaria**. Crear o compartir una uva no obliga a entrar en el experimento.
- El servidor cifra el mensaje con **AES-256-GCM**. La clave vive fuera de la base de datos.
- El agente descifra **solo en memoria**, clasifica y suelta el texto.
- Gemini Decision 2 se usa con **Zero Data Retention**: sin retención ni entrenamiento con los mensajes.
- LangSmith, si se activa, puede trazar la crónica y la telemetría agregada. Un trazador no-op impide que el texto en claro salga hacia LangSmith.
- La publicación exige un mínimo de deseos válidos y oculta cubos demasiado pequeños.
- Los registros cifrados se conservan como máximo **30 días**. Cada participante puede retirar su aportación con un código privado.

---

## Arquitectura

```text
┌─────────────────────────┐     cola      ┌──────────────────────────────┐
│  Recogida voluntaria    │ ────────────► │  Evaluador (agente LangChain)│
│  mensaje cifrado        │               │  Decision 2 · RAM · scrub    │
└─────────────────────────┘               └──────────────┬───────────────┘
                                                         │ etiquetas
                                                         ▼
                                          ┌──────────────────────────────┐
                                          │  Agregados k-anónimos        │
                                          │  métricas live · crónica 3 h │
                                          └──────────────────────────────┘
```

| Pieza | Ruta | Función |
| --- | --- | --- |
| Cadena del agente | `evaluator/pipeline.ts` | Runnables lineales, cola y snapshots |
| Taxonomía | `evaluator/taxonomy.ts` | Preguntas y catálogo cerrado |
| Clientes de IA | `evaluator/geminiClient.ts` | Decision 2 y Helium |
| Agregación | `evaluator/aggregator.ts` | k-anonimato, Top 10, fallback editorial |
| Worker | `evaluator/index.ts` | Cola continua y ciclo editorial |

---

## Desarrollo local

Requisitos: Node.js y npm. Copia `.env.example` y rellena las variables de servidor (`SUPABASE_*`, `WISH_KEY`, `GEMINI_API_KEY`).

```sh
npm install
npm run dev
```

El evaluador se lanza aparte:

```sh
npm run eval:once        # drena la cola y regenera la crónica
npm run eval:queue       # solo clasifica pendientes
npm run eval:editorial   # solo reescribe la crónica sobre agregados
```

Otros comandos:

```sh
npm test       # pruebas
npm run build  # compilación de producción
npm run preview
```

La ventana de evaluación llega hasta el **5 de enero de 2027** (Europe/Madrid). Fuera de esa fecha, usa `--force` para una ejecución manual.

---

<div align="center">

**Data science · agente lineal de LangChain · modelos de decisiones · análisis automatizado**

Publicación del retrato colectivo: **5 de enero de 2027**

</div>
