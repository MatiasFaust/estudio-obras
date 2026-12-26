// Expedientes con fechas (ingreso, último movimiento, quietos), historial y teléfono del cliente, en MODO DEMOSTRACIÓN.
// Es independiente de los otros e2e: usa su propio navegador, así que pueden correr a la vez.
// Variables opcionales: BASE_URL (por defecto http://localhost:3000) y BROWSER_PATH.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (c, msg) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + msg); };
/** Fecha local de hace `n` días ("2026-12-21"), como la arma la demo */
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const TODAY = daysAgo(0);

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1440, height: 900 });

  /** Toca el primer elemento visible con ese texto (exacto si se pide) */
  async function click(selector, text, exact = false) {
    for (const h of await page.$$(selector)) {
      const hit = await h.evaluate((e, t, ex) => e.checkVisibility() && (ex ? e.textContent.trim() === t : e.textContent.includes(t)), text, exact);
      if (hit) { await h.click(); return; }
    }
    throw new Error(`No encontré ${selector} con "${text}"`);
  }
  /** Elige una opción de un desplegable (SimpleSelect) por su etiqueta */
  async function pick(label, option) {
    await page.click(`[aria-label="${label}"]`);
    await sleep(300);
    for (const h of await page.$$('[role=option]')) {
      const o = await h.evaluate((e) => ({ text: e.textContent.trim(), on: e.checkVisibility() }));
      if (o.on && o.text === option) { await h.click(); break; }
    }
    await sleep(300);
  }
  /** Pone una fecha en un campo de fecha, como si la eligieran en el calendario */
  const setDate = (sel, value) => page.$eval(sel, (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  const setDb = (d) => page.evaluate((x) => localStorage.setItem('estudio-demo-db-v1', JSON.stringify(x)), d);
  /** Filas visibles: texto, si está quieta y sus enlaces */
  const rows = () => page.$$eval('main tbody tr', (trs) => trs.filter((r) => r.checkVisibility()).map((r) => ({
    text: r.innerText.replace(/\s+/g, ' '),
    quiet: !!r.querySelector('[data-quiet]'),
    links: [...r.querySelectorAll('a')].map((a) => a.getAttribute('href')),
  })));
  const row = async (n) => (await rows()).find((r) => r.text.includes(n));
  const openList = async () => {
    await page.goto(`${BASE}/expedientes`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('main tbody tr', { timeout: 10000 });
    await sleep(400);
  };
  const openEdit = async (n) => {
    await page.click(`[aria-label="Más opciones de ${n}"]`);
    await sleep(300);
    await click('[role=menuitem]', 'Editar');
    await page.waitForSelector('#ex-moved', { timeout: 5000 });
    await sleep(500);
  };
  const save = async (label = 'Guardar') => {
    await click('[role=dialog] button[type=submit]', label, true);
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 10000 }).catch(() => {});
    await sleep(600);
  };
  const history = () => page.$$eval('[aria-label="Historial del expediente"] li', (lis) => lis.map((l) => l.innerText.replace(/\s+/g, ' ')));
  const quietButton = () => page.$$eval('main button', (bs) => bs.find((b) => b.textContent.includes('Quietos'))?.textContent.trim());

  // --- Administradora
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2' });
  await click('button', 'Laura Méndez');
  await page.waitForFunction(() => location.pathname === '/elegir', { timeout: 10000 });
  await openList();

  // Columnas y fechas
  const heads = await page.$$eval('main thead th', (ths) => ths.filter((t) => t.checkVisibility()).map((t) => t.textContent.trim()));
  check(heads.includes('Ingreso') && heads.includes('Último movimiento'), `columnas de ingreso y último movimiento (${heads.join(', ')})`);
  const e1 = await row('21/0101/2026');
  const e2 = await row('21/0050/2025');
  check(e1?.text.includes('hace 10 días') && !e1.quiet, `movido hace 10 días: no está quieto (${e1?.text})`);
  check(e2?.text.includes('hace 45 días') && e2.quiet, `movido hace 45 días: aparece quieto (${e2?.text})`);
  check(await page.$eval('main', (m) => [...m.querySelectorAll('[data-quiet]')].every((q) => q.closest('td').innerText.includes('días'))), 'el aviso de quieto va en la columna del último movimiento');

  // Teléfono del cliente a mano (el cliente de la demo tiene celular)
  check(e1?.links.includes('tel:099000001') && e1.links.includes('https://wa.me/59899000001'), `teléfono del cliente: llamar y WhatsApp (${e1?.links.join(' ')})`);
  check(!e2?.links.some((l) => l.startsWith('tel:')), 'sin cliente cargado no muestra teléfono');

  // Filtro de quietos
  check((await quietButton()) === 'Quietos (1)', `botón de quietos con la cantidad (${await quietButton()})`);
  await click('main button', 'Quietos');
  await sleep(300);
  const onlyQuiet = await rows();
  check(onlyQuiet.length === 1 && onlyQuiet[0].text.includes('21/0050/2025'), `el filtro muestra solo los quietos (${onlyQuiet.length})`);
  await click('main button', 'Quietos');
  await sleep(300);
  check((await rows()).length === 2, 'al sacar el filtro vuelven todos');
  await page.screenshot({ path: path.join(OUT, 'expedientes-fechas.png') });

  // Cambiar la tarea en la tabla: último movimiento hoy y queda en el historial
  await page.click('[aria-label="Cambiar tarea de 21/0101/2026"]');
  await sleep(300);
  await click('[role=menuitemradio]', 'Levantar observaciones');
  await sleep(800);
  const afterTask = await db();
  const f1 = afterTask.permitFiles.find((f) => f.id === 'e1');
  const m1 = afterTask.permitFileMoves.filter((m) => m.permit_file_id === 'e1').at(-1);
  check(f1.moved_on === TODAY && (await row('21/0101/2026')).text.includes('hoy'), `al cambiar la tarea, el último movimiento pasa a hoy (${f1.moved_on})`);
  check(m1.kind === 'cambio' && m1.old_task === 'grafico_veraz' && m1.task === 'levantar_observaciones' && m1.actor_id === 'demo-admin', `el cambio queda en el historial (${JSON.stringify(m1)})`);

  // Las opciones agregadas el 26-12-2026: en la tabla, en los filtros y en el historial
  const options = async (label) => {
    await page.click(`[aria-label="${label}"]`);
    await sleep(300);
    return page.$$eval('[role=menuitemradio]', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()).join(', '));
  };
  const offices = await options('Cambiar oficina de 21/0050/2025');
  check(offices === 'Edificaciones, Planeamiento Urbano, Ordenamiento Territorial, Sin definir', `oficinas para elegir (${offices})`);
  await click('[role=menuitemradio]', 'Ordenamiento Territorial');
  await sleep(700);
  const tasks = await options('Cambiar tarea de 21/0050/2025');
  check(tasks === 'Gráfico veraz, Levantar observaciones, Inspección final, En espera, Terminado, Sin definir', `tareas para elegir (${tasks})`);
  await click('[role=menuitemradio]', 'En espera');
  await sleep(700);
  const waiting = await db();
  const e2w = waiting.permitFiles.find((f) => f.id === 'e2');
  check(e2w.office === 'ordenamiento_territorial' && e2w.task === 'en_espera' && e2w.moved_on === TODAY && waiting.permitFileMoves.at(-1).task === 'en_espera', 'Ordenamiento Territorial y En espera quedan guardados y en el historial');
  await pick('Filtrar por oficina', 'Ordenamiento Territorial');
  await pick('Filtrar por tarea', 'En espera');
  check((await rows()).length === 1 && (await row('21/0050/2025')).text.includes('Ordenamiento Territorial'), 'se puede filtrar por las opciones nuevas');
  // Con todos los textos más largos juntos
  const long = structuredClone(afterTask);
  Object.assign(long.permitFiles.find((f) => f.id === 'e2'), { client_name: 'Cooperativa De Viviendas Con Nombre Largo', service: 'Regularización y ampliación de vivienda', office: 'ordenamiento_territorial', task: 'levantar_observaciones' });
  await setDb(long);
  await openList();
  const table = await page.$eval('main table', (t) => { const c = t.closest('[data-slot=table-container]'); return [c.scrollWidth, c.clientWidth]; });
  check(table[0] <= table[1], `la tabla entra en la pantalla de la computadora (${table.join(' de ')} px)`);
  await page.screenshot({ path: path.join(OUT, 'expedientes-opciones.png') });
  await setDb(afterTask);
  await openList();

  // En "Editar": fechas, teléfono e historial
  await openEdit('21/0101/2026');
  const dlg = await page.evaluate(() => ({
    entered: document.querySelector('#ex-entered').value,
    moved: document.querySelector('#ex-moved').value,
    phone: [...document.querySelectorAll('[role=dialog] a')].map((a) => a.getAttribute('href')),
  }));
  check(dlg.entered === daysAgo(60) && dlg.moved === TODAY, `el expediente muestra la fecha de ingreso y la del último movimiento (${JSON.stringify(dlg)})`);
  check(dlg.phone.includes('tel:099000001'), 'el teléfono del cliente también está al editarlo');
  const h1 = await history();
  check(h1.length === 3 && h1[0].includes('Tarea: Gráfico veraz → Levantar observaciones') && h1[0].includes('Laura Méndez (demo)')
    && h1[1].includes('Oficina: Edificaciones → Planeamiento Urbano') && h1[1].includes('Diego Suárez (demo)') && h1[2].includes('Lo cargó: Edificaciones'),
  `historial: lo más nuevo arriba, con qué cambió y quién (${h1.join(' | ')})`);
  await page.screenshot({ path: path.join(OUT, 'expediente-historial.png') });
  await page.keyboard.press('Escape');
  await sleep(400);

  // Al cambiar la tarea en "Editar" la fecha pasa a hoy; si vuelve a la de antes, también la fecha
  await openEdit('21/0050/2025');
  check((await history()).length === 0 && (await page.$eval('[aria-label="Historial del expediente"]', (s) => s.innerText)).includes('Todavía no hay cambios anotados'), 'sin historial avisa que desde ahora se anota');
  await pick('Tarea', 'Levantar observaciones');
  const movedNow = await page.$eval('#ex-moved', (e) => e.value);
  await pick('Tarea', 'Inspección final');
  const movedBack = await page.$eval('#ex-moved', (e) => e.value);
  check(movedNow === TODAY && movedBack === daysAgo(45), `en el formulario la fecha sigue a la tarea (${movedNow} → ${movedBack})`);
  // Cambio con la fecha puesta a mano: queda esa fecha
  await pick('Tarea', 'Levantar observaciones');
  await setDate('#ex-moved', daysAgo(5));
  await save();
  const f2 = (await db()).permitFiles.find((f) => f.id === 'e2');
  const e2b = await row('21/0050/2025');
  check(f2.moved_on === daysAgo(5) && f2.task === 'levantar_observaciones' && e2b.text.includes('hace 5 días') && !e2b.quiet, `con la fecha puesta a mano queda esa fecha y deja de estar quieto (${f2.moved_on})`);
  check((await db()).permitFileMoves.filter((m) => m.permit_file_id === 'e2').length === 1, 'el cambio hecho al editar también va al historial');

  // Nuevo con fecha de ingreso: el último movimiento arranca ese día
  await click('main button', 'Expediente', true);
  await page.waitForSelector('#ex-client', { timeout: 5000 });
  await page.type('#ex-client', 'Cliente Fechas Demo');
  await page.type('#ex-file', '21/0400/2026');
  await setDate('#ex-entered', daysAgo(40));
  await save('Crear expediente');
  const f3 = (await db()).permitFiles.find((f) => f.file_number === '21/0400/2026');
  const e3 = await row('21/0400/2026');
  check(f3?.entered_on === daysAgo(40) && f3.moved_on === daysAgo(40) && e3?.quiet && e3.text.includes('hace 40 días'), `nuevo con ingreso hace 40 días: arranca ahí y queda quieto (${JSON.stringify({ e: f3?.entered_on, m: f3?.moved_on })})`);
  check((await db()).permitFileMoves.some((m) => m.permit_file_id === f3?.id && m.kind === 'creado'), 'al crearlo queda en el historial');
  // Terminado nunca está quieto
  await openEdit('21/0400/2026');
  await pick('Tarea', 'Terminado');
  await setDate('#ex-moved', daysAgo(100));
  await save();
  check(!(await row('21/0400/2026')).quiet && (await quietButton()) === 'Quietos (0)', `un terminado no aparece como quieto (${await quietButton()})`);

  // Los que ya estaban, sin fechas ni historial (como quedan en la base después de la migración)
  const legacy = await db();
  for (const f of legacy.permitFiles) if (f.id === 'e1') { delete f.entered_on; delete f.moved_on; }
  legacy.permitFileMoves = legacy.permitFileMoves.filter((m) => m.permit_file_id !== 'e1');
  await setDb(legacy);
  await openList();
  const old = await row('21/0101/2026');
  check(old && !old.quiet && /Levantar observaciones/.test(old.text), `uno viejo sin fechas se ve sin aviso de quieto (${old?.text})`);
  check(await page.$$eval('main tbody tr', (trs) => trs.find((r) => r.innerText.includes('21/0101/2026')).querySelectorAll('td')[6].innerText.trim() === '—'), 'uno viejo sin fechas muestra una raya en el último movimiento');
  await openEdit('21/0101/2026');
  check((await page.$eval('#ex-entered', (e) => e.value)) === '' && (await history()).length === 0, 'al editar uno viejo, las fechas están vacías para completarlas');
  await page.keyboard.press('Escape');
  await sleep(400);

  // Al eliminar el expediente se va su historial
  await page.click('[aria-label="Más opciones de 21/0400/2026"]');
  await sleep(300);
  await click('[role=menuitem]', 'Eliminar');
  await sleep(400);
  await click('[role=alertdialog] button', 'Eliminar', true);
  await sleep(800);
  const gone = await db();
  check(!gone.permitFiles.some((f) => f.file_number === '21/0400/2026') && !gone.permitFileMoves.some((m) => m.permit_file_id === f3?.id), 'al eliminarlo se va con su historial');

  // En el celular son tarjetas (lo demás está en e2e-celular.cjs) y el último movimiento está
  await page.setViewport({ width: 375, height: 812 });
  await page.goto(`${BASE}/expedientes`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('ul[aria-label="Expedientes"] li', { timeout: 10000 });
  check(await page.$$eval('ul[aria-label="Expedientes"] li', (els) => els.length > 0 && els.every((e) => /Último movimiento (\d{1,2} \w+ \d{4}|—)/.test(e.innerText.replace(/\s+/g, ' ')))), 'en el celular también se ve el último movimiento');

  await browser.close();
  console.log(errors.length ? 'ERRORES DE JS:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  if (errors.length) fails++;
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
