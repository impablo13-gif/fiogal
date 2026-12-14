// Genera, desde datos/catalogo_mdj.mjs: (1) sql/12_semilla_catalogo_mdj.sql, (2) el bloque de datos del prototipo, (3) el documento 15 de Metodologia_Selecciones.
// Uso: node datos/generar.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { items, CATEGORIAS, FUENTES } from './catalogo_mdj.mjs';

const aqui = dirname(fileURLToPath(import.meta.url)), raiz = join(aqui, '..');
const lista = items();
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// 1) Semilla SQL (separada de las migraciones: son datos, no esquema; se carga una vez en cada base)
const sql = `-- FíoGal · semilla del catálogo de opciones del Modelo de Juego (${lista.length} opciones). GENERADO por datos/generar.mjs; no editar a mano.
-- Todas nacen como «pendiente_validacion» y origen «catalogo»: son posibilidades, no decisiones. Cargar UNA vez, después de las migraciones.
insert into mdj_opcion (codigo, categoria, grupo, titulo, descripcion, fuente, origen, estado) values
${lista.map(i => `  (${q(i.codigo)}, ${q(i.categoria)}, ${q(i.grupo)}, ${q(i.titulo)}, ${q(i.descripcion)}, ${q(i.fuentes)}, 'catalogo', 'pendiente_validacion')`).join(',\n')}
on conflict (codigo) do nothing;
`;
writeFileSync(join(raiz, 'sql', '12_semilla_catalogo_mdj.sql'), sql);

// 2) Datos del prototipo (entre marcadores)
const ruta = join(raiz, 'prototipo', 'index.html');
let html = readFileSync(ruta, 'utf8');
const bloque = `/*CAT_MDJ_START*/\nconst MDJ_CATS=${JSON.stringify(CATEGORIAS)};\nconst MDJ=${JSON.stringify(lista.map(i => [i.codigo, i.categoria, i.grupo, i.titulo, i.descripcion, i.fuentes]))};\n/*CAT_MDJ_END*/`;
if (!html.includes('/*CAT_MDJ_START*/')) throw new Error('faltan los marcadores del catálogo en el prototipo');
html = html.replace(/\/\*CAT_MDJ_START\*\/[\s\S]*?\/\*CAT_MDJ_END\*\//, () => bloque);
writeFileSync(ruta, html);

// 3) Documento
const doc = `# 15 · Catálogo de opciones para el Modelo de Juego de fútbol sala (v0.1)

**Qué es.** Un catálogo de **posibilidades**, no el modelo de nadie. Los grupos de trabajo de cada selección eligen, descartan o añaden las suyas en la sección «Modelo de juego» de FíoGal; el desarrollador solo aporta la estructura y las fuentes. Todas las entradas nacen **pendientes de validación**. Se generó a partir de \`datos/catalogo_mdj.mjs\` (${lista.length} opciones).

**Fuentes** (descripciones redactadas con palabras propias; los apuntes de la RFEF tienen derechos de autor y no se reproducen):
${Object.entries(FUENTES).map(([k, v]) => `- **${k}** · ${v}`).join('\n')}

**Esqueleto del modelo.** Las fichas de tarea del módulo *Estilos de juego* (Nacional A) piden desarrollar, para el **ataque**, sistemas por fase (balón no en juego y balón en juego contra defensa presionante, de mitad de pista y cerrada) con procesos de apertura, desarrollo y finalización, medios tácticos grupales **de 2 y de 3 jugadores**, y los elementos de táctica individual y técnica que los sostienen; para la **defensa**, el tipo de defensa según la altura y sus medios grupales; y para las **transiciones**, al menos una situación ofensiva (superioridad o igualdad) y una defensiva en inferioridad. Todo ello enlazado entre momentos, con especial atención al balance defensivo. Ese esqueleto es el que organiza este catálogo.

**Límites de lo consultado.** De los apuntes de Nacional A se leyeron los índices, las fichas de tarea y las aperturas de cada apartado, no el módulo entero; las páginas de sistemas de 5 contra 4 son gráficas y no se extrajeron. Las fuentes web son resúmenes de búsqueda, salvo Balzano (2016), que se leyó. Lo web es divulgación, no investigación revisada, y buena parte de la literatura hallada es de fútbol 11.

${CATEGORIAS.map(([id, nombre, sub]) => {
  const dentro = lista.filter(i => i.categoria === id);
  const grupos = [...new Set(dentro.map(i => i.grupo))];
  return `## ${nombre}\n*${sub}*\n\n` + grupos.map(g => `**${g}**\n\n| Código | Opción | Qué es | Fuente |\n|---|---|---|---|\n` + dentro.filter(i => i.grupo === g).map(i => `| \`${i.codigo}\` | ${i.titulo} | ${i.descripcion} | ${i.claves.join(', ')} |`).join('\n')).join('\n\n');
}).join('\n\n')}
`;
writeFileSync(join(raiz, '..', 'Metodologia_Selecciones', '15_Catalogo_Modelo_de_Juego_FS.md'), doc);
console.log(`catálogo: ${lista.length} opciones · semilla SQL, prototipo y documento 15 generados`);
