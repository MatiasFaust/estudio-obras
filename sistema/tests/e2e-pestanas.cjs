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
