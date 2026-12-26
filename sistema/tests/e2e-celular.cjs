// Presupuestos y Expedientes en el celular (tarjetas y botón "Filtros"), y que en la computadora sigan como tabla, en MODO DEMOSTRACIÓN.
// Es independiente de los otros e2e: usa su propio navegador, así que pueden correr a la vez.
// Variables opcionales: BASE_URL (por defecto http://localhost:3000) y BROWSER_PATH.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (c, msg) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + msg); };
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };

(async () => {
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-e2e-'));
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport(PHONE);
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

  const visible = async (selector, text) => {
    for (const h of await page.$$(selector)) {
      if (await h.evaluate((e, t) => e.checkVisibility() && e.textContent.includes(t), text)) return h;
    }
    return null;
  };
  /** Toca con el dedo el primer elemento visible con ese texto */
  async function tap(selector, text = '') {
    const h = await visible(selector, text);
    if (!h) throw new Error(`No encontré ${selector} con "${text}"`);
    await h.tap();
    await sleep(400);
  }
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  const open = async (section, list) => {
    await page.goto(`${BASE}/${section}`, { waitUntil: 'networkidle2' });
    await page.waitForSelector(list, { timeout: 10000 });
    await sleep(500);
  };
  const cards = (list) => page.$$eval(`ul[aria-label="${list}"] > li`, (els) => els.filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const filterButton = async () => (await visible('main button', 'Filtros'))?.evaluate((e) => e.textContent.trim());
  const sheet = () => page.$$eval('[data-slot=sheet-content]', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ')).join() || null);
  /** Elige una opción de un filtro ya abierto */
  async function pick(label, option) {
    await tap(`[aria-label="${label}"]`);
    await tap('[role=option]', option);
  }
  /** Lo que se toca adentro de las tarjetas y mide menos de 32 px de alto (sin contar lo que abre la tarjeta entera) */
  const small = (list) => page.$$eval(`ul[aria-label="${list}"] > li`, (els) => els.flatMap((li) => [...li.querySelectorAll('button, a')]
    .filter((e) => getComputedStyle(e, '::after').position !== 'absolute' && !/^Presupuesto /.test(e.textContent) && e.getBoundingClientRect().height < 32).map((e) => e.getAttribute('aria-label') ?? e.textContent)));

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2' });
  await tap('button', 'Laura Méndez');
  await page.waitForFunction(() => location.pathname !== '/login', { timeout: 10000 });
  await sleep(500);
  await page.evaluate(() => {
    sessionStorage.setItem('estudio-area-elegida', '1');
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const b = d.budgets[0], f = d.permitFiles[0];
    d.budgets.push(
      { ...b, id: 'm1', number: '2120', client_name: 'Cooperativa De Viviendas Con Un Nombre Larguísimo Del Barrio', service: 'Regularización, ampliación y reforma de vivienda con local comercial al frente y galpón', padron: '7788', project_id: null, status: 'enviado', kind: 'manual', responsible: '', price: 1234567.89, currency: 'UYU', issued_on: '2025-03-05' },
      { ...b, id: 'm2', number: '', client_name: '', service: '', padron: '', project_id: null, status: 'rechazado', responsible: '', price: null, issued_on: '2025-03-06' },
    );
    d.permitFiles.push(
      { ...f, id: 'x1', file_number: '21/0300/2026', client_name: 'Trámite Terminado', task: 'terminado', office: null, budget_id: null, budget_number: '1999' },
      { ...f, id: 'x2', file_number: '', client_name: '', service: '', padron: '', office: 'edificaciones', task: 'levantar_observaciones', budget_id: null, budget_number: '', entered_on: null, moved_on: null },
    );
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });

  // --- Presupuestos
  const BUDGETS = 'ul[aria-label="Presupuestos"] > li';
  await open('pagos', BUDGETS);
  const before = await db();
  let list = await cards('Presupuestos');
  check(list.length === 3 && !(await page.$('main table')), `presupuestos: tarjetas en lugar de tabla (${list.length})`);
  const b1 = list.find((t) => t.startsWith('2094'));
  check(['Aceptado', 'Familia Ejemplo Acosta', 'Padrón 0001', 'Proyecto de vivienda', 'US$ 48.000', '56%', 'Laura', 'Membretado'].every((x) => b1?.includes(x)), `presupuestos: está todo a la vista (${b1})`);
  check(list[0].startsWith('2120') && list[0].includes('Padrón 7788') && list[2].startsWith('Sin número'), 'presupuestos: del número más alto al más bajo, y al final los sin número');
  check((await overflow()) <= 0, 'presupuestos: no hay que correr la pantalla al costado');
  check((await small('Presupuestos')).length === 0, `presupuestos: los botones entran bien en el dedo (chicos: ${(await small('Presupuestos')).join(', ') || 'ninguno'})`);
  check(await page.$eval(BUDGETS, (e) => e.getBoundingClientRect().top < 320), 'presupuestos: la lista empieza arriba, no a media pantalla');
  await page.screenshot({ path: path.join(OUT, 'celular-presupuestos.png') });

  await tap('[aria-label="Cambiar estado de 2120"]');
  await tap('[role=menuitemradio]', 'Aceptado');
  await sleep(500);
  check((await db()).budgets.find((b) => b.id === 'm1').status === 'aceptado' && page.url().endsWith('/pagos'), 'presupuestos: el estado se cambia desde la tarjeta, sin abrirla');
  await tap('[aria-label="Cambiar responsables de 2120"]');
  await tap('[role=menuitemcheckbox]');
  await page.keyboard.press('Escape');
  await sleep(600);
  const who = (await db()).budgets.find((b) => b.id === 'm1').responsible;
  check(!!who && (await cards('Presupuestos'))[0].includes(who), `presupuestos: los responsables se marcan desde la tarjeta (${who})`);
  await tap('[aria-label="Más opciones de 2094"]');
  const menu = await page.$$eval('[role=menuitem]', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()));
  check(['Descargar PDF', 'Duplicar', 'Eliminar'].every((x) => menu.includes(x)), `presupuestos: opciones de la tarjeta (${menu.join(', ')})`);
  await tap('[role=menuitem]', 'Descargar PDF');
  let pdf;
  for (let i = 0; i < 60 && !pdf; i++) { await sleep(250); pdf = fs.readdirSync(downloads).find((f) => f.endsWith('.pdf')); }
  check(pdf === '2094.PRES.pdf', `presupuestos: descarga el PDF (${pdf})`);

  // Filtros
  check((await filterButton()) === 'Filtros' && !(await visible('[aria-label="Filtrar por estado"]', '')), 'filtros: un solo botón');
  await tap('main button', 'Filtros');
  await sleep(300);
  await pick('Filtrar por año', '2025');
  await pick('Filtrar por estado', 'Rechazado');
  check((await sheet())?.includes('Ver 1 presupuesto') , `filtros: dice cuántos quedan (${await sheet()})`);
  await page.screenshot({ path: path.join(OUT, 'celular-filtros.png') });
  await tap('[data-slot=sheet-content] button', 'Ver 1 presupuesto');
  await sleep(400);
  check((await filterButton()) === 'Filtros (2)' && (await sheet()) === null && (await cards('Presupuestos')).length === 1, `filtros: el botón dice cuántos hay puestos (${await filterButton()})`);
  await tap('main button', 'Filtros');
  await sleep(300);
  await tap('[data-slot=sheet-content] button', 'Borrar filtros');
  await pick('Ordenar', 'de menor a mayor');
  await tap('[data-slot=sheet-content] button', 'Ver 3 presupuestos');
  await sleep(400);
  list = await cards('Presupuestos');
  check((await filterButton()) === 'Filtros' && list.length === 3 && list[0].startsWith('2094'), 'filtros: se borran todos juntos, y se puede dar vuelta el orden');
  await page.type('[aria-label="Buscar presupuestos"]', '7788');
  await sleep(300);
  check((await cards('Presupuestos')).length === 1, 'el buscador queda a mano');

  // La tarjeta entera abre el presupuesto
  await open('pagos', BUDGETS);
  await tap(`${BUDGETS} p`, 'Familia Ejemplo Acosta');
  await page.waitForFunction(() => location.pathname !== '/pagos', { timeout: 10000 });
  check(page.url().endsWith('/pagos/b1'), `presupuestos: tocando la tarjeta se abre (${page.url()})`);
  await open('pagos', BUDGETS);
  await tap('[aria-label^="Pagos de 2094"]');
  await page.waitForFunction(() => location.pathname !== '/pagos', { timeout: 10000 });
  check(page.url().endsWith('/pagos/b1#pagos'), 'presupuestos: la barrita lleva a los pagos');
  await open('pagos', BUDGETS);
  await tap('[aria-label="Más herramientas de presupuestos"]');
  const tools = await page.$$eval('[role=menuitem]', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()));
  check(tools.join() === 'Calculadora,Plantilla,Historial de pagos,Balance' && !!(await visible('main button', 'Registrar pago')), `presupuestos: lo que menos se usa está en "⋯" (${tools.join(', ')})`);
  await tap('[role=menuitem]', 'Balance');
  await page.waitForFunction(() => location.pathname === '/pagos/balance', { timeout: 10000 }).catch(() => {});
  check(page.url().endsWith('/pagos/balance'), 'presupuestos: "⋯" abre el Balance');

  // --- Expedientes
  const PERMITS = 'ul[aria-label="Expedientes"] > li';
  await open('expedientes', PERMITS);
  list = await cards('Expedientes');
  const e1 = list.find((t) => t.startsWith('21/0101/2026'));
  check(list.length === 4 && ['Familia Ejemplo Acosta', 'Padrón 0001', 'Presupuesto 2094', 'WhatsApp', 'Planeamiento Urbano', 'Gráfico veraz', 'hace 10 días'].every((x) => e1?.includes(x)), `expedientes: está todo a la vista (${e1})`);
  check((await overflow()) <= 0 && (await small('Expedientes')).length === 0, `expedientes: entra en la pantalla y los botones no son chicos (${(await small('Expedientes')).join(', ') || 'ninguno'})`);
  check(await page.$$eval(`${PERMITS} dd button > span`, (els) => els.every((e) => e.scrollWidth <= e.clientWidth)), 'expedientes: la oficina y la tarea se leen completas');
  const colors = await page.$$eval(PERMITS, (els) => els.map((e) => [e.innerText.trim().split('\n')[0], e.dataset.color ?? '']));
  check(isDeepStrictEqual(Object.fromEntries(colors), { '21/0101/2026': '', '21/0300/2026': 'terminado', '21/0050/2025': 'inspeccion_final', 'Sin n.º de expediente': '' }), 'expedientes: los colores de Julia (rojo y amarillo)');
  const contact = await page.$$eval(`${PERMITS} a[href^="tel:"], ${PERMITS} a[href*="wa.me"]`, (as) => as.map((a) => a.getAttribute('href')));
  check(contact.length >= 2, `expedientes: llamar y WhatsApp (${contact.join(', ')})`);
  await page.screenshot({ path: path.join(OUT, 'celular-expedientes.png') });
  check(isDeepStrictEqual((await db()).permitFiles, before.permitFiles), 'mirar las listas no cambia ningún dato');

  await tap('[aria-label="Cambiar oficina de 21/0101/2026"]');
  await tap('[role=menuitemradio]', 'Edificaciones');
  await sleep(500);
  check((await db()).permitFiles.find((f) => f.id === 'e1').office === 'edificaciones' && !(await page.$('[role=dialog]')), 'expedientes: la oficina se cambia desde la tarjeta, sin abrirla');
  await tap('main button', 'Filtros');
  await sleep(300);
  await tap('[data-slot=sheet-content] button', 'Quietos (1)');
  await tap('[data-slot=sheet-content] button', 'Ver 1 expediente');
  await sleep(400);
  list = await cards('Expedientes');
  check((await filterButton()) === 'Filtros (1)' && list.length === 1 && list[0].startsWith('21/0050/2025'), `expedientes: "Quietos" está en los filtros (${list.join(' | ').slice(0, 60)})`);
  await tap(`${PERMITS} p`, 'Cliente Viejo Demo');
  await page.waitForSelector('#ex-moved', { timeout: 5000 }).catch(() => {});
  check(!!(await page.$('#ex-moved')), 'expedientes: tocando la tarjeta se abre');
  await page.keyboard.press('Escape');
  await sleep(400);

  // --- El celular más angosto, y acostado
  for (const [name, view] of [['angosto', { ...PHONE, width: 320, height: 640 }], ['acostado', { ...PHONE, width: 740, height: 360 }]]) {
    await page.setViewport(view);
    for (const [section, items] of [['pagos', BUDGETS], ['expedientes', PERMITS]]) {
      await open(section, items);
      check((await overflow()) <= 0, `${section}: entra en un celular ${name}`);
    }
  }

  // --- En la computadora sigue la tabla, con los filtros a la vista
  await page.setViewport({ width: 1440, height: 900 });
  for (const [section, title, filters, heads] of [['pagos', 'Presupuestos', 5, 9], ['expedientes', 'Expedientes', 2, 9]]) {
    await open(section, 'main tbody tr');
    const now = await page.evaluate((t) => {
      const shown = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility());
      return { filters: shown('main [aria-label^="Filtrar por"]').length, cards: shown(`ul[aria-label="${t}"]`).length, button: shown('main button').some((b) => b.textContent.includes('Filtros')), heads: shown('main thead tr:first-child th').length };
    }, title);
    check(now.filters === filters && now.cards === 0 && !now.button && now.heads === heads, `${section}: en la computadora sigue igual (${JSON.stringify(now)})`);
    await page.screenshot({ path: path.join(OUT, `computadora-${section}.png`) });
  }
  // Al achicar la ventana pasa a tarjetas sin recargar
  await page.setViewport({ width: 600, height: 800 });
  await sleep(500);
  check((await cards('Expedientes')).length === 4, 'al achicar la ventana pasa a tarjetas');

  await browser.close();
  fs.rmSync(downloads, { recursive: true, force: true });
  console.log(errors.length ? 'ERRORES DE JS:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  if (errors.length) fails++;
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
