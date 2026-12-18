// Pestañas de un presupuesto (Editor, Tareas y las que se agregan) en MODO DEMOSTRACIÓN.
// Es independiente de e2e-demo.cjs: usa su propio navegador, así que pueden correr a la vez.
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

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  // En una prueba se corta a propósito el servicio de Catastro: el navegador lo anota, pero no es una falla
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url?.includes('sit.mvot.gub.uy')) errors.push('console: ' + m.text()); });
  // Guarda los PDF que se mandan a imprimir
  await page.evaluateOnNewDocument(() => {
    const create = URL.createObjectURL;
    window.__pdfs = [];
    URL.createObjectURL = (x) => {
      if (x.type === 'application/pdf') x.arrayBuffer().then((a) => window.__pdfs.push(Array.from(new Uint8Array(a))));
      return create.call(URL, x);
    };
  });
  // Catastro simulado: no se consulta el servicio del Estado
  const sit = { padron: 1, down: false, calls: [] };
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname !== 'sit.mvot.gub.uy') return req.continue();
    sit.calls.push(decodeURIComponent(url.pathname + url.search));
    if (sit.down) return req.abort();
    const attributes = { PADRON: sit.padron, CODDEPTO: 'I', NOMLOCCAT: 'PAYSANDU', CODLOCCAT: 'AA', NUMMANCAT: 170, NUMCARCAT: '41', REGIMEN: 'PC', 'EXT.SDE.MEF_DNC_Padrones_Urb.AREA': 5415 };
    return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ features: [{ attributes }] }) });
  });
  /** Toca "Imprimir ficha" y devuelve el texto de cada hoja del PDF que se manda a imprimir */
  async function printTasks(file) {
    const before = await page.evaluate(() => window.__pdfs.length);
    await click('main button', 'Imprimir ficha');
    await page.waitForFunction((n) => window.__pdfs.length > n, { timeout: 20000 }, before);
    const bytes = Uint8Array.from(await page.evaluate(() => window.__pdfs.at(-1)));
    fs.writeFileSync(path.join(OUT, file), bytes);
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) pages.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' '));
    return pages;
  }
  await page.setViewport({ width: 1440, height: 900 });

  /** Toca el primer elemento visible con ese texto (exacto si se pide) */
  async function click(selector, text, exact = false) {
    for (const h of await page.$$(selector)) {
      const hit = await h.evaluate((e, t, ex) => e.checkVisibility() && (ex ? e.textContent.trim() === t : e.textContent.includes(t)), text, exact);
      if (hit) { await h.click(); return; }
    }
    throw new Error(`No encontré ${selector} con "${text}"`);
  }
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  const tabNames = () => page.$$eval('[aria-label="Pestañas del presupuesto"] [role=tab]', (els) => els.map((e) => e.textContent.trim()));
  const activeTab = () => page.$eval('[aria-label="Pestañas del presupuesto"] [role=tab][aria-selected=true]', (e) => e.textContent.trim());
  const openBudget = async (query = '', id = 'b1') => {
    await page.goto(`${BASE}/pagos/${id}${query}`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[aria-label="Pestañas del presupuesto"] [role=tab]', { timeout: 10000 });
    await sleep(500);
  };
  /** Las listas que se ven, con sus ítems ("[x]" los marcados) */
  const lists = () => page.$$eval('main [role=tabpanel] [role=group]', (cards) => cards.filter((c) => c.checkVisibility()).map((c) => ({
    title: c.querySelector('[aria-label="Nombre de la lista"]').value,
    items: [...c.querySelectorAll('li')].map((li) => {
      const box = li.querySelector('[role=checkbox]');
      return li.querySelector('textarea').value + (box ? (box.getAttribute('aria-checked') === 'true' ? ' [x]' : ' [ ]') : ' (título)');
    }),
    status: c.querySelector('[role=status]').textContent,
  })));
  const allSaved = () => page.waitForFunction(() => [...document.querySelectorAll('main [role=group] [role=status]')].every((s) => s.textContent === 'Guardado'), { timeout: 8000 });

  // --- Administradora
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2' });
  await click('button', 'Laura Méndez');
  await page.waitForFunction(() => location.pathname === '/elegir', { timeout: 10000 });

  await openBudget();
  check((await tabNames()).join('|') === 'Editor del presupuesto|Tareas' && (await activeTab()) === 'Editor del presupuesto', `el presupuesto abre en el editor, con dos pestañas (${(await tabNames()).join(', ')})`);
  check((await page.$eval('h1', (e) => e.textContent)) === 'Presupuesto 2094' && await page.$eval('#bg-price', (e) => e.checkVisibility()), 'el editor sigue igual dentro de su pestaña');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-editor.png') });

  // Pasar a Tareas y volver no borra lo que se estaba escribiendo en el editor
  await page.type('#bg-note', 'Nota sin guardar');
  await click('[role=tab]', 'Tareas', true);
  await sleep(300);
  check(!(await page.$eval('#bg-price', (e) => e.checkVisibility())) && (await page.$eval('[aria-label="Listas de Tareas"]', (e) => e.textContent)).includes('Todavía no hay listas'), 'Tareas: empieza vacía y tapa al editor');
  await click('[role=tab]', 'Editor del presupuesto', true);
  await sleep(200);
  check((await page.$eval('#bg-note', (e) => e.value)).includes('Nota sin guardar'), 'al volver al editor sigue lo escrito sin guardar');
  await click('[role=tab]', 'Tareas', true);
  await sleep(300);

  // Lista nueva: se escribe el nombre, los ítems, se marca y se guarda sola
  await click('main button', 'Lista', true);
  await page.waitForSelector('[aria-label="Nombre de la lista"]', { timeout: 5000 });
  await sleep(300);
  check(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Nombre de la lista'), 'lista nueva: el cursor queda en el nombre');
  await page.keyboard.type('Para empezar');
  await page.click('[aria-label="Listas de Tareas"] textarea');
  await page.keyboard.type('Pedir cédula');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Medir el terreno');
  await page.click('[aria-label="Marcar Pedir cédula"]');
  await allSaved();
  const saved1 = (await db()).budgetChecklists;
  check(saved1.length === 1 && saved1[0].budget_id === 'b1' && saved1[0].tab_id === null && saved1[0].title === 'Para empezar'
    && saved1[0].items.map((i) => `${i.text}:${i.done}`).join() === 'Pedir cédula:true,Medir el terreno:false', 'la lista se guarda sola, sin botón');
  check(!(await db()).budgets.find((b) => b.id === 'b1').note.includes('Nota sin guardar'), 'guardar tareas no guarda ni cambia el presupuesto');

  // Al recargar queda en la misma pestaña y con lo guardado
  check(page.url().endsWith('/pagos/b1?tab=tareas'), 'la pestaña abierta queda en la dirección');
  await page.evaluate(() => { window.onbeforeunload = null; });
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('[aria-label="Nombre de la lista"]', { timeout: 10000 });
  const reloaded = await lists();
  check((await activeTab()) === 'Tareas' && reloaded.length === 1 && reloaded[0].items.join('|') === 'Pedir cédula [x]|Medir el terreno [ ]', `al recargar sigue todo (${JSON.stringify(reloaded)})`);

  // Copia de una lista de Documentos, sin marcar; la de Documentos no cambia
  const docBefore = JSON.stringify((await db()).checklists);
  await click('main button', 'Traer de Documentos');
  await page.waitForSelector('[role=menuitem]', { timeout: 5000 });
  await sleep(200);
  await click('[role=menuitem]', 'Familia Ejemplo Acosta');
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Listas de Tareas"] [role=group]').length === 2, { timeout: 8000 });
  const brought = (await lists())[1];
  check(brought.title === 'Permiso de construcción' && brought.items.length === 10 && !brought.items.some((i) => i.endsWith('[x]')) && brought.items[0] === 'Del cliente (título)', 'trae una lista de Documentos, con sus ítems sin marcar');
  await page.click('[aria-label="Marcar Título de propiedad"]');
  await allSaved();
  check(JSON.stringify((await db()).checklists) === docBefore, 'marcar la copia no cambia la lista de Documentos');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-tareas.png') });

  // Otra pestaña, con su nombre y sus propias listas
  await click('main button', 'Pestaña', true);
  await page.waitForSelector('#bt-name', { timeout: 5000 });
  await sleep(400);
  await click('[role=dialog] button', 'Agregar', true);
  await sleep(200);
  check((await page.$eval('[role=dialog]', (e) => e.textContent)).includes('Ponele un nombre'), 'pestaña nueva: pide el nombre');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-pestana-nueva.png') });
  await page.type('#bt-name', 'Intendencia');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Pestañas del presupuesto"] [role=tab]').length === 3 && !document.querySelector('[role=dialog]'), { timeout: 8000 });
  await sleep(300);
  check((await activeTab()) === 'Intendencia' && (await lists()).length === 0, 'la pestaña nueva se abre, vacía');

  // Si se sale enseguida, lo último escrito también se guarda
  await click('main button', 'Lista', true);
  await page.waitForFunction(() => document.querySelector('[aria-label="Listas de Intendencia"] [aria-label="Nombre de la lista"]') === document.activeElement, { timeout: 5000 });
  await page.keyboard.type('Trámites');
  await page.click('[aria-label="Listas de Intendencia"] textarea');
  await page.keyboard.type('Pagar timbres');
  await click('main a', 'Presupuestos', true);
  await page.waitForFunction(() => location.pathname === '/pagos', { timeout: 8000 });
  await sleep(500);
  const tabId = (await db()).budgetTabs[0]?.id;
  const left = (await db()).budgetChecklists.find((l) => l.tab_id === tabId);
  check(!!tabId && left?.title === 'Trámites' && left.items[0]?.text === 'Pagar timbres', 'al salir enseguida se guarda lo último escrito');

  // Es solo de ese presupuesto: otro (manual) tiene su editor y sus Tareas, vacías
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    d.budgets.push({ ...d.budgets[0], id: 'bm', kind: 'manual', number: '9001', client_name: 'Manual Prueba', project_id: null });
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });
  await openBudget('', 'bm');
  check((await tabNames()).join('|') === 'Editor del presupuesto|Tareas' && !!(await page.$('#mb-price')) && !!(await page.$('#pagos')), 'el presupuesto manual también tiene las pestañas');
  await click('[role=tab]', 'Tareas', true);
  await sleep(300);
  check((await activeTab()) === 'Tareas' && (await lists()).length === 0, 'las pestañas y las tareas son de cada presupuesto');

  // Cambio hecho en otra compu (acá, otra ventana): aparece solo
  await openBudget('?tab=tareas');
  const page2 = await browser.newPage();
  await page2.goto(`${BASE}/pagos/b1?tab=tareas`, { waitUntil: 'networkidle2' });
  await page2.waitForSelector('[aria-label="Marcar Medir el terreno"]', { timeout: 10000 });
  await page2.click('[aria-label="Marcar Medir el terreno"]');
  await sleep(1500);
  await page2.close();
  await page.bringToFront();
  await page.waitForFunction(() => document.querySelector('[aria-label="Marcar Medir el terreno"]')?.getAttribute('aria-checked') === 'true', { timeout: 8000 }).catch(() => {});
  check((await lists())[0].items[1] === 'Medir el terreno [x]', 'lo que marca otra persona aparece solo');

  // Ficha para imprimir: hoja membretada, datos del cliente y del padrón, y todas las listas
  check(await page.$$eval('main button', (bs) => bs.filter((b) => b.textContent.includes('Imprimir ficha')).length) === 1, 'ficha: el botón está una sola vez, en Tareas');
  await page.click('[aria-label="Ítems de Para empezar"] li:last-child textarea');
  await page.keyboard.press('End');
  await page.keyboard.type(' y el vecino');
  const [ficha, ...more] = await printTasks('ficha-tareas.pdf');
  const has = (text, parts) => parts.filter((p) => !text.includes(p));
  let missing = has(ficha, ['Estudio Demo', 'Calle Ficticia 123, Paysandú', 'estudio@demo.local', 'Paisajismo Demo', 'Ficha de tareas', 'Presupuesto 2094']);
  check(missing.length === 0 && more.length === 0, `ficha: hoja membretada del estudio, en una hoja (falta: ${missing})`);
  missing = has(ficha, ['Familia Ejemplo Acosta', '099 000 001', '0001', 'Calle Ficticia 100', 'Proyecto de vivienda', 'Laura', 'Aceptado', '21/0101/2026 · Planeamiento Urbano · Gráfico veraz']);
  check(missing.length === 0, `ficha: cliente, teléfono, padrón, dirección, servicio, responsable, estado y expediente (falta: ${missing})`);
  missing = has(ficha, ['Para empezar', 'Pedir cédula', 'Permiso de construcción', 'Título de propiedad', 'Intendencia', 'Trámites', 'Pagar timbres', 'Hechas 3 de 11 tareas']);
  check(missing.length === 0, `ficha: todas las listas, también las de las otras pestañas (falta: ${missing})`);
  check(ficha.includes('Medir el terreno y el vecino'), 'ficha: sale lo que está en pantalla, aunque falte guardarse');
  missing = has(ficha, ['Manzana 170', 'Carpeta 41', 'Superficie 5.415 m²', 'Propiedad común', 'Zona del Plan Local']);
  check(missing.length === 0, `ficha: datos del padrón en Catastro y su zona (falta: ${missing})`);
  check(!/48\.000|US\$|Honorarios|Precio/.test(ficha), 'ficha: no lleva honorarios ni pagos');
  check(sit.calls.length === 1 && !/Acosta|Ficticia|2094/.test(sit.calls.join()), 'ficha: a Catastro solo se le manda el punto del mapa');
  await allSaved();

  // Si en la ubicación de la obra hay otro padrón, o Catastro no responde, esos datos no van
  sit.padron = 777;
  await openBudget('?tab=tareas');
  const other = (await printTasks('ficha-otro-padron.pdf')).join(' ');
  check(other.includes('Pedir cédula') && !other.includes('Manzana') && !other.includes('Plan Local'), 'ficha: si el padrón no coincide con el del mapa, no pone datos de otro');
  sit.down = true;
  await openBudget('?tab=tareas');
  const down = (await printTasks('ficha-sin-catastro.pdf')).join(' ');
  await sleep(300);
  check(down.includes('Pedir cédula') && !down.includes('Manzana') && (await page.evaluate(() => document.body.innerText)).includes('Catastro no respondió'), 'ficha: si Catastro no responde, sale igual y avisa');
  sit.down = false;
  sit.padron = 1;

  // Con muchas tareas sigue en otras hojas, con el pie y de quién es; con la ficha de la zona cargada, sale su normativa
  const restore = await page.evaluate(() => localStorage.getItem('estudio-demo-db-v1'));
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const at = new Date().toISOString();
    d.budgetChecklists.push({ ...d.budgetChecklists[0], id: 'larga', title: 'Lista larga', items: Array.from({ length: 70 }, (_, i) => ({ id: 'l' + i, text: i % 9 ? `Tarea número ${i} con un texto bastante largo para ver cómo queda cuando ocupa más de un renglón en la hoja impresa del estudio` : `Etapa ${i}`, done: i % 4 === 0 && i % 9 !== 0, heading: i % 9 === 0 })) });
    for (const zone_key of ['ZUC', 'CL1', 'CL2', 'CL3', 'CL4', 'CL6', 'ZUN1', 'ZUN2', 'ZUS', 'ZUE', 'ZUSF', 'ZNR', 'ZFE', 'A', 'B1', 'B2', 'C', 'D', 'SU1', 'SU2', 'SU3', 'PLAZAS']) {
      d.zoneRules.push({ zone_key, fos: '60 %', fot: '180 %', height: '9 m', front_setback: '4 m', side_setback: '', rear_setback: '20 %', min_lot: '', uses: '', notes: '', updated_by: null, created_at: at, updated_at: at });
    }
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });
  await openBudget('?tab=tareas');
  const long = await printTasks('ficha-larga.pdf');
  check(long.length > 1 && long.every((t) => t.includes('estudio@demo.local')) && long.slice(1).every((t, i) => t.includes(`Presupuesto 2094 · Familia Ejemplo Acosta · Hoja ${i + 2} de ${long.length}`)), `ficha larga: sigue en otras hojas, con pie, cliente y número de hoja (${long.length} hojas)`);
  check(long.every((t) => !/(Lista larga 16 de 62|Trámites 0 de 1|ETAPA \d+) Estudio Demo/.test(t)), 'ficha larga: ningún título queda solo al final de una hoja');
  check(long[0].includes('FOS 60 % · FOT 180 % · Altura 9 m · Retiro frontal 4 m · Retiro de fondo 20 %'), 'ficha: normativa que el estudio anotó de la zona');
  await page.evaluate((d) => localStorage.setItem('estudio-demo-db-v1', d), restore);
  await openBudget('?tab=tareas');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-ficha-boton.png') });

  // Cambiar el nombre, eliminar una lista y eliminar la pestaña
  await openBudget(`?tab=${tabId}`);
  check((await activeTab()) === 'Intendencia', 'se puede entrar directo a una pestaña');
  await page.click('[aria-label="Opciones de la pestaña Intendencia"]');
  await sleep(300);
  await click('[role=menuitem]', 'Cambiar nombre');
  await page.waitForSelector('#bt-name', { timeout: 5000 });
  await sleep(400);
  await page.click('#bt-name', { clickCount: 3 });
  await page.keyboard.type('Intendencia y BPS');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 8000 });
  await sleep(300);
  check((await tabNames()).at(-1) === 'Intendencia y BPS' && (await lists())[0]?.title === 'Trámites', 'cambia el nombre de la pestaña y sus listas quedan');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-pestana.png') });
  await page.setViewport({ width: 390, height: 844 });
  await sleep(500);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const tabsFit = await noScroll();
  await click('[role=tab]', 'Tareas', true);
  await sleep(300);
  check(tabsFit && await noScroll(), 'en el celular no se corre la página hacia el costado');
  await page.screenshot({ path: path.join(OUT, 'presupuesto-movil.png') });
  await page.setViewport({ width: 1440, height: 900 });
  await page.click('[aria-label="Eliminar la lista Permiso de construcción"]');
  await page.waitForSelector('[role=alertdialog]', { timeout: 5000 });
  await sleep(300);
  await click('[role=alertdialog] button', 'Eliminar', true);
  await sleep(1000);
  check((await lists()).map((l) => l.title).join() === 'Para empezar' && JSON.stringify((await db()).checklists) === docBefore, 'elimina una lista y la de Documentos queda');
  await openBudget(`?tab=${tabId}`);
  await page.click('[aria-label="Opciones de la pestaña Intendencia y BPS"]');
  await sleep(300);
  await click('[role=menuitem]', 'Eliminar pestaña');
  await page.waitForSelector('[role=alertdialog]', { timeout: 5000 });
  await sleep(300);
  check((await page.$eval('[role=alertdialog]', (e) => e.textContent)).includes('con su lista'), 'al eliminar la pestaña avisa que se van sus listas');
  await click('[role=alertdialog] button', 'Eliminar', true);
  await sleep(1000);
  const end = await db();
  check((await activeTab()) === 'Tareas' && end.budgetTabs.length === 0 && end.budgetChecklists.map((l) => l.title).join() === 'Para empezar', 'elimina la pestaña con sus listas; Tareas queda');

  // El aviso al eliminar el presupuesto, y el presupuesto nuevo
  await openBudget();
  await click('main button', 'Eliminar', true);
  await page.waitForSelector('[role=alertdialog]', { timeout: 5000 });
  check((await page.$eval('[role=alertdialog]', (e) => e.textContent)).includes('Se borran también sus listas de tareas'), 'al eliminar el presupuesto avisa que se van sus tareas');
  await page.keyboard.press('Escape');
  await page.goto(`${BASE}/pagos/nuevo`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#bg-client', { timeout: 10000 });
  await click('[role=tab]', 'Tareas', true);
  await sleep(300);
  check((await page.$eval('main', (e) => e.innerText)).includes('Primero guardá el presupuesto') && !(await page.$$eval('main button', (bs) => bs.some((b) => b.textContent.trim() === 'Pestaña'))), 'presupuesto nuevo: las tareas se habilitan al guardarlo');

  await browser.close();
  console.log(errors.length ? 'ERRORES DE JS:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  if (errors.length) fails++;
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
