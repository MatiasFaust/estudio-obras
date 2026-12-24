// "Pendientes de hoy" en el Panel (sin respuesta, expedientes quietos, por cobrar y tareas), en MODO DEMOSTRACIÓN.
// Es independiente de los otros e2e: usa su propio navegador, así que pueden correr a la vez.
// Variables opcionales: BASE_URL (por defecto http://localhost:3000) y BROWSER_PATH.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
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
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1440, height: 900 });

  /** Toca el primer elemento visible con ese texto */
  async function click(selector, text) {
    for (const h of await page.$$(selector)) {
      if (await h.evaluate((e, t) => e.checkVisibility() && e.textContent.includes(t), text)) { await h.click(); return; }
    }
    throw new Error(`No encontré ${selector} con "${text}"`);
  }
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  const login = async (name) => {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => { localStorage.removeItem('estudio-demo-user'); });
    await page.reload({ waitUntil: 'networkidle2' });
    await click('button', name);
    await page.waitForFunction(() => location.pathname !== '/login', { timeout: 10000 });
    await sleep(500);
    // Quien tiene los dos estudios elige primero a cuál entrar
    await page.evaluate(() => sessionStorage.setItem('estudio-area-elegida', '1'));
  };
  const panelReady = async () => {
    await page.waitForFunction(() => [...document.querySelectorAll('main h1')].some((h) => h.checkVisibility() && /Hola,/.test(h.textContent)), { timeout: 10000 });
    await sleep(600);
  };
  const openPanel = async () => { await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' }); await panelReady(); };
  /** Desde el menú, sin recargar la página */
  const menuToPanel = async () => { await click('a[href="/"]', 'Panel'); await panelReady(); };
  /** Un recuadro de los pendientes: su texto, el número de arriba y sus renglones */
  const card = (title) => page.evaluate((t) => {
    const e = [...document.querySelectorAll(`[aria-label="Pendientes de hoy"] [role=group][aria-label="${t}"]`)].find((x) => x.checkVisibility());
    if (!e) return null;
    const clean = (x) => x.innerText.replace(/\s+/g, ' ').trim();
    return {
      text: clean(e),
      count: Number(e.querySelector('[data-slot=card-title] > span:last-child').textContent),
      hint: clean(e.querySelector('[data-slot=card-header] > div:last-child')),
      rows: [...e.querySelectorAll('li a')].map((a) => ({ text: clean(a), href: a.getAttribute('href'), late: !!a.querySelector('.text-amber-700') })),
    };
  }, title);
  /** Toca un renglón y espera a que cambie la dirección */
  const follow = async (title, text) => {
    await click(`[aria-label="Pendientes de hoy"] [role=group][aria-label="${title}"] li a`, text);
    await page.waitForFunction(() => location.pathname !== '/', { timeout: 10000 });
    await sleep(900);
  };
  const activeTab = () => page.$$eval('[role=tab]', (els) => els.find((e) => e.checkVisibility() && e.getAttribute('aria-selected') === 'true')?.textContent);

  // --- Con los datos de la demo
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await login('Laura Méndez');
  await openPanel();
  let owed = await card('Por cobrar');
  check(owed?.hint === 'US$ 21.000,00 $ 230.000,00', `por cobrar: el mismo total que mostraba antes el Panel (${owed?.hint})`);
  check((await card('Sin respuesta'))?.text.includes('No hay presupuestos esperando respuesta.') && (await card('Tareas sin marcar'))?.text.includes('No quedan tareas sin marcar.'), 'si no hay nada pendiente, lo dice');

  // --- Con de todo un poco
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const ago = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x; };
    const day = (n) => { const x = ago(n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const at = new Date().toISOString();
    const base = { ...d.budgets[0], project_id: null };
    const add = (id, number, client_name, status, days, extra = {}) => d.budgets.push({ ...base, id, number, client_name, status, issued_on: day(days), service: 'Reforma', ...extra });
    add('s1', '3001', 'Cliente Reciente', 'enviado', 3);
    add('s2', '3002', 'Cliente Olvidado Con Un Nombre Larguísimo Para El Recuadro', 'enviado', 90);
    add('s3', '3003', 'Cliente Quince', 'enviado', 15);
    add('s4', '3004', 'Cliente Dieciséis', 'enviado', 16);
    add('s5', '', '', 'enviado', 20, { service: '', padron: '4321' });
    add('p1x', '3005', 'Cliente Pendiente', 'pendiente', 60);
    add('c1', '3006', 'Paga En Cuotas', 'aceptado', 100, { price: 1000, currency: 'USD' });
    add('c2', '3007', 'Ya Terminado', 'finalizado', 70, { price: 5000, currency: 'UYU' });
    add('c3', '3008', 'Pagó Todo', 'finalizado', 80, { price: 900, currency: 'USD' });
    add('c4', '3009', 'Sin Precio', 'aceptado', 80, { price: null });
    add('r1', '3010', 'Dijo Que No', 'rechazado', 80);
    const pay = (id, budget_id, amount, days) => d.payments.push({ ...d.payments[0], id, project_id: null, budget_id, amount, amount_contract: amount, currency: 'USD', exchange_rate: null, paid_on: day(days) });
    pay('y1', 'c1', 100, 95); pay('y2', 'c1', 300, 50); pay('y3', 'c3', 900, 60);
    const permit = (id, file_number, task, entered_on, moved_on) => d.permitFiles.push({ ...d.permitFiles[1], id, file_number, task, entered_on, moved_on, client_name: `Trámite ${id}`, notes: '' });
    permit('x1', '21/0001/2026', null, day(31), null); permit('x2', '21/0002/2026', null, day(30), null);
    permit('x3', '21/0003/2026', 'terminado', day(300), day(200)); permit('x4', '21/0004/2026', 'grafico_veraz', null, null); permit('x5', '21/0005/2026', 'terminado', null, null);
    const item = (id, text, done = false, heading = false) => ({ id, text, done, heading });
    const list = (id, budget_id, tab_id, days, items) => d.budgetChecklists.push({ id, budget_id, tab_id, title: `Lista ${id}`, items, created_by: null, created_at: ago(days).toISOString(), updated_at: at });
    d.budgetTabs.push({ id: 't1', budget_id: 's1', name: 'Trámites', created_by: null, created_at: at, updated_at: at });
    list('l1', 's1', null, 30, [item('a', 'Todo hecho', true)]);
    list('l2', 's1', 't1', 20, [item('b', 'PLANOS', false, true), item('c', 'Plano firmado', true), item('d', 'Comprar timbre'), item('e', 'Pedir cédula')]);
    list('l3', 'c1', null, 10, [item('f', 'Medir el terreno')]);
    list('l4', 'c2', null, 90, [item('g', 'Quedó sin marcar en uno finalizado')]);
    list('l5', 'r1', null, 90, [item('h', 'Quedó sin marcar en uno rechazado')]);
    list('l6', 's2', null, 90, [item('i', 'SOLO UN TÍTULO', false, true)]);
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });
  await openPanel();
  const before = await db();

  const wait = await card('Sin respuesta');
  check(wait.count === 5 && wait.rows.length === 4 && wait.rows[0].text.startsWith('3002 ') && wait.rows[0].text.endsWith('hace 90 días') && wait.rows[1].text === 'Sin cliente Padrón 4321 hace 20 días',
    `sin respuesta: solo los enviados, primero el que más espera (${wait.rows.map((r) => r.text).join(' | ')})`);
  check(wait.rows.map((r) => r.late).join() === 'true,true,true,false', 'sin respuesta: en ámbar los de más de 15 días');
  await click('[aria-label="Sin respuesta"] button', 'Ver todos (5)');
  check((await card('Sin respuesta')).rows.length === 5, '"Ver todos" muestra los que faltan');
  await click('[aria-label="Sin respuesta"] button', 'Ver menos');

  const quiet = await card('Expedientes quietos');
  check(quiet.count === 2 && quiet.rows[0].text === '21/0050/2025 Cliente Viejo Demo Inspección final · Edificaciones hace 45 días' && quiet.rows[1].text.startsWith('21/0001/2026') && quiet.rows[1].text.endsWith('hace 31 días'),
    `expedientes quietos: más de 30 días y sin terminar (${quiet.rows.map((r) => r.text).join(' | ')})`);
  check(quiet.text.includes('Hay 1 sin fechas'), 'expedientes quietos: avisa cuántos no tienen fechas');

  owed = await card('Por cobrar');
  await click('[aria-label="Por cobrar"] button', 'Ver todos').catch(() => {});
  const debts = (await card('Por cobrar')).rows;
  const c1 = debts.find((r) => r.text.startsWith('3006')), c2 = debts.find((r) => r.text.startsWith('3007'));
  check(c1?.text === '3006 Paga En Cuotas Último pago hace 50 días US$ 600,00' && c2?.text === '3007 Ya Terminado Sin pagos registrados $ 5.000,00' && c1.href === '/pagos/c1#pagos', `por cobrar: cliente, último pago y saldo (${debts.map((r) => r.text).join(' | ')})`);
  check(owed.hint === 'US$ 21.600,00 $ 235.000,00' && owed.count === debts.length, `por cobrar: el total suma lo de la lista (${owed.hint})`);
  check(!debts.some((r) => /3008|3009|3010|3001|3005/.test(r.text)), 'por cobrar: no están los pagados, sin precio, rechazados ni sin aceptar');

  const tasks = await card('Tareas sin marcar');
  check(tasks.count === 3 && tasks.rows.map((r) => r.text).join(' | ') === '3001 Cliente Reciente Comprar timbre 2 tareas | 3006 Paga En Cuotas Medir el terreno 1 tarea',
    `tareas: sin títulos, ni las de presupuestos finalizados o rechazados (${tasks.rows.map((r) => r.text).join(' | ')})`);
  check(await page.evaluate(() => {
    const top = (sel) => [...document.querySelectorAll(sel)].find((e) => e.checkVisibility()).getBoundingClientRect().top;
    return top('[aria-label="Pendientes de hoy"]') < top('main a[href="/ideas"]') && top('main a[href="/ideas"]') < top('[aria-label="Copia de seguridad"]');
  }), 'los pendientes van arriba de todo');
  await page.screenshot({ path: path.join(OUT, 'pendientes.png') });

  // --- Cada renglón abre lo suyo
  await follow('Sin respuesta', '3002');
  check(new URL(page.url()).pathname === '/pagos/s2', `sin respuesta: abre el presupuesto (${page.url()})`);
  await menuToPanel();
  await follow('Expedientes quietos', '21/0050/2025');
  check(page.url().includes('/expedientes') && (await page.$eval('[role=dialog]', (d) => [...d.querySelectorAll('input')].some((i) => i.value === '21/0050/2025')).catch(() => false)), 'expedientes quietos: abre ese expediente');
  await page.keyboard.press('Escape');
  await sleep(500);
  await menuToPanel();
  await follow('Por cobrar', '3006');
  check(page.url().endsWith('/pagos/c1#pagos'), `por cobrar: abre los pagos del presupuesto (${page.url()})`);
  check(isDeepStrictEqual(await db(), before), 'mirar los pendientes no cambia ningún dato');

  // Primero se entra al editor del presupuesto y después a sus tareas: tiene que abrir la pestaña de las tareas
  await menuToPanel();
  await click('[aria-label="Sin respuesta"] button', 'Ver todos').catch(() => {});
  await follow('Sin respuesta', '3001');
  check((await activeTab()) === 'Editor del presupuesto', 'desde "Sin respuesta" se abre en el editor');
  await menuToPanel();
  await follow('Tareas sin marcar', '3001');
  check((await activeTab()) === 'Trámites', `tareas: abre la pestaña donde está la que falta (${await activeTab()})`);

  // Al marcar una, el Panel se actualiza sin recargar
  const boxes = [];
  for (const h of await page.$$('[aria-label="Lista l2"] [role=checkbox]')) if (await h.evaluate((e) => e.checkVisibility())) boxes.push(h);
  await boxes[1].click();
  await sleep(1300);
  await menuToPanel();
  let now = await card('Tareas sin marcar');
  check(now.count === 2 && now.rows.some((r) => r.text === '3001 Cliente Reciente Pedir cédula 1 tarea'), `al marcar una tarea, el Panel la descuenta (${now.rows.map((r) => r.text).join(' | ')})`);
  // Si se vuelve enseguida, antes de que se guarde sola
  await follow('Tareas sin marcar', '3001');
  const last = [];
  for (const h of await page.$$('[aria-label="Lista l2"] [role=checkbox]')) if (await h.evaluate((e) => e.checkVisibility())) last.push(h);
  await last[2].click();
  await menuToPanel();
  await sleep(1200);
  now = await card('Tareas sin marcar');
  check(now.count === 1 && !now.rows.some((r) => r.text.startsWith('3001')), `y también si se vuelve enseguida (${now.rows.map((r) => r.text).join(' | ')})`);

  // --- En el celular y en una tableta
  for (const [name, width, height] of [['celular', 375, 812], ['tableta', 820, 1180]]) {
    await page.setViewport({ width, height });
    await openPanel();
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `en ${name} entra en la pantalla`);
    await page.screenshot({ path: path.join(OUT, `pendientes-${name}.png`), fullPage: false });
  }
  await page.setViewport({ width: 1440, height: 900 });

  // --- Arquitecto: no ve los pendientes (son datos de presupuestos)
  await login('Diego Suárez');
  await openPanel();
  check((await page.$('[aria-label="Pendientes de hoy"]')) === null, 'quien no es administrador no ve los pendientes');

  await browser.close();
  console.log(errors.length ? 'ERRORES DE JS:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  if (errors.length) fails++;
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
