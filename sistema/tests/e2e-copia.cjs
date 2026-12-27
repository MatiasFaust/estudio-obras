// Copia de seguridad (Excel con todos los datos) y buscador de presupuestos y expedientes, en MODO DEMOSTRACIÓN.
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
/** Días de Excel (desde el 30-12-1899) de una fecha "2026-12-23" */
const excelDay = (iso) => String(Date.parse(`${iso}T00:00:00Z`) / 86400000 + 25569);

(async () => {
  const { readBackup, readSheets } = await import('../scripts/restaurar-copia.mjs');
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'copia-e2e-'));
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1440, height: 900 });
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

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
  const openPanel = async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
    await page.waitForFunction(() => [...document.querySelectorAll('main h1')].some((h) => h.checkVisibility() && /Hola,/.test(h.textContent)), { timeout: 10000 });
    await sleep(500);
  };
  const card = () => page.$eval('[aria-label="Copia de seguridad"]', (e) => e.innerText.replace(/\s+/g, ' ')).catch(() => null);
  const openSearch = async (text) => {
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
    await page.waitForSelector('[cmdk-input]', { timeout: 5000 });
    await sleep(300);
    if (text) await page.keyboard.type(text);
    await sleep(400);
  };
  /** Resultados a la vista, con su grupo */
  const results = () => page.$$eval('[cmdk-item]', (els) => els.filter((e) => e.checkVisibility()).map((e) => ({
    group: e.closest('[cmdk-group]').querySelector('[cmdk-group-heading]').textContent,
    text: e.innerText.replace(/\s+/g, ' '),
  })));

  // --- Administradora, con datos difíciles de guardar en un Excel
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await login('Laura Méndez');
  await openPanel();
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const at = new Date().toISOString();
    const base = d.budgets[0];
    const item = (id, text, heading = false, done = false) => ({ id, text, heading, done });
    d.budgets.push(
      { ...base, id: 'b2', number: '2120', padron: '7788', client_name: 'Ñandú & Cía. <"SRL"> 🏠', service: "Ampliación 'fondo'", project_id: null, status: 'enviado', price: 1234.56, note: 'Línea 1\nLínea 2\t=SUMA(A1) _x0041_x0042_ \u0007 fin 🏗️' },
      { ...base, id: 'b3', number: '12094', padron: '555', client_name: 'Otro Cliente Demo', service: 'Reforma', project_id: null, status: 'pendiente' },
    );
    // Una imagen grande: no entra en una sola celda de Excel
    d.budgetSettings.logo = 'data:image/png;base64,' + Array.from({ length: 9000 }, (_, i) => (i * 7919 % 1679616).toString(36).padStart(4, '0')).join('') + '==';
    d.budgetTabs.push({ id: 't1', budget_id: 'b2', name: 'Trámites', created_by: null, created_at: at, updated_at: at });
    d.budgetChecklists.push({ id: 'l1', budget_id: 'b2', tab_id: 't1', title: 'Intendencia', items: [item('i1', 'Planos', true), item('i2', 'Plano firmado', false, true), item('i3', 'Timbre')], created_by: null, created_at: at, updated_at: at });
    d.zoneRules.push({ zone_key: 'ZUC', fos: '80 %', fot: '', height: '9 m', front_setback: '', side_setback: '', rear_setback: '', min_lot: '', uses: '', notes: '', updated_by: null, created_at: at, updated_at: at });
    d.parcelNotes.push({ id: 'n1', parcel_key: 'I-AA-3305', body: 'Nota del padrón', author_id: 'demo-admin', created_at: at, updated_at: at });
    d.workRates.push({ person: 'Laura Méndez', hourly_cost: 800, currency: 'UYU', updated_at: at });
    d.workColors.push({ budget_id: 'b2', color: 'azul', updated_at: at });
    d.workHours.push({ id: 'w1', person: 'Laura Méndez', work_date: '2026-12-21', start_min: 540, end_min: 690, budget_id: 'b2', title: '2120', hourly_cost: 800, currency: 'UYU', notes: 'Plantas', created_by: null, created_at: at, updated_at: at });
    // Más de 1000 filas en una tabla
    for (let i = 0; i < 1500; i++) d.activity.push({ ...d.activity[0], id: 100000 + i, summary: `Movimiento ${i}` });
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });
  await openPanel();
  const before = await db();

  // --- Copia de seguridad
  check((await card())?.includes('Todavía no hiciste ninguna'), `el Panel avisa que no hay ninguna copia (${await card()})`);
  await click('[aria-label="Copia de seguridad"] button', 'Descargar copia');
  let file;
  for (let i = 0; i < 60 && !file; i++) { await sleep(250); file = fs.readdirSync(downloads).find((f) => f.endsWith('.xlsx')); }
  check(/^Copia Estudio RF \d{4}-\d{2}-\d{2} \d{4}\.xlsx$/.test(file ?? ''), `descarga un Excel con la fecha en el nombre (${file})`);
  const bytes = fs.readFileSync(path.join(downloads, file));
  fs.writeFileSync(path.join(OUT, 'copia-prueba.xlsx'), bytes);
  await sleep(400);
  check((await card())?.includes('La última fue hoy'), `después muestra cuándo fue la última (${await card()})`);
  check(isDeepStrictEqual(await db(), before), 'hacer la copia no cambia ningún dato');

  // La última hoja tiene cada registro completo, igual que en el sistema
  const saved = readBackup(bytes);
  const expected = {
    profiles: before.profiles, clients: before.clients, projects: before.projects, project_members: before.members, project_stages: before.stages,
    notes: before.notes, project_finances: before.finances, budget_settings: [before.budgetSettings], budgets: before.budgets, budget_tabs: before.budgetTabs,
    budget_checklists: before.budgetChecklists, payments: before.payments, permit_files: before.permitFiles, permit_file_moves: before.permitFileMoves,
    work_rates: before.workRates, work_colors: before.workColors, work_hours: before.workHours,
    zone_rules: before.zoneRules, parcel_notes: before.parcelNotes, checklists: before.checklists, activity_log: before.activity,
    dev_properties: before.devProperties, dev_tenants: before.devTenants, dev_leases: before.devLeases, dev_rent_payments: before.devPayments,
  };
  const wrong = Object.keys(expected).filter((t) => !isDeepStrictEqual(saved[t] ?? [], expected[t]));
  const total = Object.values(saved).reduce((a, r) => a + r.length, 0);
  check(wrong.length === 0 && Object.values(expected).every((r) => r.length), `la copia tiene todo, igual que en el sistema: ${Object.keys(saved).length} tablas y ${total} registros (distinto: ${wrong.join(', ') || 'nada'})`);

  // Las hojas para leer
  const sheets = readSheets(bytes);
  const names = Object.keys(sheets);
  check(names[0] === 'Resumen' && ['Presupuestos', 'Pagos', 'Expedientes', 'Tareas de presupuestos', 'Clientes', 'Obras', 'Inquilinos', 'Cobros de alquileres'].every((x) => names.includes(x)) && names.at(-1) === 'Datos para restaurar',
    `una hoja por sección (${names.join(', ')})`);
  const table = (name) => sheets[name].slice(1).map((r) => Object.fromEntries(sheets[name][0].map((h, i) => [h, r[i] ?? ''])));
  const b1 = table('Presupuestos').find((r) => r['N.º'] === '2094');
  const issued = before.budgets.find((b) => b.id === 'b1').issued_on;
  check(b1?.Estado === 'Aceptado' && b1.Honorarios === '48000' && b1.Fecha === excelDay(issued) && b1.Responsables === 'Laura' && !!b1.Obra, `hoja Presupuestos: datos con sus nombres (${b1?.Cliente}, ${b1?.Estado}, ${b1?.Moneda} ${b1?.Honorarios}, ${b1?.Obra})`);
  const b2 = table('Presupuestos').find((r) => r['N.º'] === '2120');
  check(b2?.Cliente === 'Ñandú & Cía. <"SRL"> 🏠' && b2.Honorarios === '1234.56' && b2.Nota === 'Línea 1\nLínea 2\t=SUMA(A1) _x0041_x0042_  fin 🏗️', `hoja Presupuestos: tildes, comillas y emojis quedan bien (${b2?.Cliente})`);
  const tasks = table('Tareas de presupuestos');
  check(tasks.length === 2 && tasks[0].Pestaña === 'Trámites' && tasks[0].Sección === 'Planos' && tasks[0].Hecho === 'Sí' && tasks[1].Hecho === 'No', `hoja Tareas: un renglón por ítem, con su pestaña y sección (${JSON.stringify(tasks[0])})`);
  const e2 = table('Expedientes').find((r) => r.Expediente === '21/0050/2025');
  check(e2?.Tarea === 'Inspección final' && e2.Movimiento === excelDay(before.permitFiles.find((f) => f.id === 'e2').moved_on), `hoja Expedientes: tarea y último movimiento (${JSON.stringify(e2)})`);
  check(table('Pagos').length === before.payments.length && table('Pagos').every((r) => r.Concepto && Number(r.Monto) > 0 && Number(r.Fecha) > 40000), `hoja Pagos: ${table('Pagos').length} pagos con fecha y monto`);
  const h1 = table('Horas de trabajo')[0];
  check(h1?.Persona === 'Laura Méndez' && h1.Desde === '9:00' && h1.Hasta === '11:30' && h1.Horas === '2.5' && h1.Trabajo.startsWith('2120 · Ñandú') && h1.Costo === '2000', `hoja Horas de trabajo: horario, presupuesto y costo (${JSON.stringify(h1)})`);
  check(sheets.Resumen.some((r) => r.join(' ') === `Clientes ${before.clients.length} filas`), 'la hoja Resumen dice cuántas filas hay de cada cosa');

  // Una copia vieja: el aviso cambia
  await page.evaluate(() => localStorage.setItem('estudio-ultima-copia', new Date(Date.now() - 8 * 86400000).toISOString()));
  await openPanel();
  check((await card())?.includes('hace 8 días: conviene hacer otra'), `si pasó más de una semana, lo avisa (${await card()})`);
  await page.screenshot({ path: path.join(OUT, 'copia-panel.png') });

  // Guardar en Drive: en su propia carpeta, adentro de la de los presupuestos
  await page.evaluate(() => {
    window.__saved = [];
    const folder = (trail) => ({
      name: trail.at(-1), queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      getDirectoryHandle: async (name) => folder([...trail, name]),
      getFileHandle: async (name) => ({ createWritable: async () => { let blob; return { write: async (b) => { blob = b; }, close: async () => { window.__saved.push({ path: [...trail, name].join('/'), size: blob.size }); } }; } }),
    });
    window.showDirectoryPicker = async () => folder(['Presupuestos']);
  });
  await click('[aria-label="Copia de seguridad"] button', 'Guardar en Drive');
  await sleep(500);
  check((await page.$eval('[role=dialog]', (e) => e.textContent).catch(() => '')).includes('Copias de seguridad'), 'guardar en Drive: la primera vez explica en qué carpeta queda');
  await click('[role=dialog] button', 'Elegir carpeta');
  await page.waitForFunction(() => window.__saved.length > 0, { timeout: 15000 }).catch(() => {});
  const drive = await page.evaluate(() => window.__saved[0]);
  check(/^Presupuestos\/Copias de seguridad\/Copia Estudio RF .+\.xlsx$/.test(drive?.path ?? '') && drive.size > 5000, `guardar en Drive: queda en "Copias de seguridad" (${JSON.stringify(drive)})`);
  await sleep(500);
  check((await card())?.includes('La última fue hoy'), 'guardar en Drive también cuenta como copia hecha');

  // --- Buscador
  await openSearch();
  const preview = await results();
  check(['Presupuestos', 'Expedientes', 'Obras', 'Clientes', 'Notas e ideas'].every((g) => { const c = preview.filter((r) => r.group === g).length; return c > 0 && c <= 5; }), `sin escribir muestra algunos de cada tipo (${preview.length})`);
  await page.keyboard.type('2094');
  await sleep(400);
  const byNumber = await results();
  check(byNumber[0]?.group === 'Presupuestos' && byNumber[0].text.startsWith('2094') && byNumber.some((r) => r.text.startsWith('12094')) && byNumber.some((r) => r.group === 'Expedientes'),
    `por número: primero el presupuesto exacto, y también su expediente (${byNumber.map((r) => r.text).join(' | ')})`);
  await page.screenshot({ path: path.join(OUT, 'buscador.png') });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.pathname === '/pagos/b1', { timeout: 10000 }).catch(() => {});
  check(page.url().endsWith('/pagos/b1'), `Enter abre el presupuesto (${page.url()})`);
  await sleep(800);

  await openSearch('7788');
  const byPadron = await results();
  check(byPadron.length === 1 && byPadron[0].text.includes('2120') && byPadron[0].text.includes('Enviado'), `por padrón (${byPadron.map((r) => r.text).join(' | ')})`);
  await page.keyboard.press('Escape');
  await sleep(400);
  await openSearch('nandu ampliacion');
  check((await results())[0]?.text.includes('2120'), 'por cliente y servicio, sin tildes');
  await page.keyboard.press('Escape');
  await sleep(400);

  const dialogNumber = () => page.evaluate(() => [...document.querySelectorAll('[role=dialog] input')].find((i) => /^\d+\/\d+\/\d+$/.test(i.value))?.value);
  await openSearch('0050/2025');
  const byFile = await results();
  check(byFile.length === 1 && byFile[0].group === 'Expedientes', `por número de expediente (${byFile.map((r) => r.text).join(' | ')})`);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#ex-moved', { timeout: 10000 }).catch(() => {});
  await sleep(500);
  check((await dialogNumber()) === '21/0050/2025', `abre ese expediente directamente (${await dialogNumber()})`);
  await page.keyboard.press('Escape');
  await sleep(600);
  check(!(await page.$('[role=dialog]')) && page.url().endsWith('/expedientes'), `al cerrarlo queda la lista de expedientes (${page.url()})`);
  // Estando en Expedientes, otra búsqueda abre el otro
  await openSearch('0101/2026');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#ex-moved', { timeout: 10000 }).catch(() => {});
  await sleep(500);
  check((await dialogNumber()) === '21/0101/2026', `desde Expedientes también abre el que se busca (${await dialogNumber()})`);
  await page.keyboard.press('Escape');
  await sleep(500);
  check(isDeepStrictEqual((await db()).permitFiles, before.permitFiles), 'abrir expedientes desde el buscador no los cambia');
  await openSearch('zzzz');
  check((await results()).length === 0, 'si no hay nada, no muestra resultados');
  await page.keyboard.press('Escape');

  // En el celular
  await page.setViewport({ width: 375, height: 812 });
  await openPanel();
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && !!(await card())?.includes('Descargar copia'), 'en el celular la copia entra en la pantalla');
  await page.screenshot({ path: path.join(OUT, 'copia-celular.png') });
  await page.setViewport({ width: 1440, height: 900 });

  // --- Arquitecto: ni copia, ni presupuestos ni expedientes en el buscador
  await login('Diego Suárez');
  await openPanel();
  check((await card()) === null, 'quien no es administrador no ve la copia de seguridad');
  await openSearch('2094');
  check((await results()).every((r) => r.group !== 'Presupuestos' && r.group !== 'Expedientes'), 'quien no es administrador no encuentra presupuestos ni expedientes');
  await page.keyboard.press('Escape');

  await browser.close();
  fs.rmSync(downloads, { recursive: true, force: true });
  console.log(errors.length ? 'ERRORES DE JS:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  if (errors.length) fails++;
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
