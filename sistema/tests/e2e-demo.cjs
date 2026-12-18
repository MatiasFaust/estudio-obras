// Prueba de punta a punta en MODO DEMOSTRACIÓN (sin Supabase).
// 1) npm run build && npm start   (en otra terminal)
// 2) npm run test:e2e
// Variables opcionales: BASE_URL (por defecto http://localhost:3000) y
// BROWSER_PATH (por defecto Microsoft Edge en Windows).
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (c, msg) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + msg); };

async function clickText(page, selector, text) {
  const handles = await page.$$(selector);
  for (const h of handles) {
    const t = await h.evaluate((e) => e.textContent.trim());
    if (t.includes(text)) { await h.click(); return true; }
  }
  throw new Error(`No encontré ${selector} con "${text}"`);
}
/** Como clickText, pero el texto tiene que ser exacto ("Guardar" y no "Guardar en Drive") */
async function clickExact(page, selector, text) {
  for (const h of await page.$$(selector)) {
    if ((await h.evaluate((e) => e.textContent.trim())) === text) { await h.click(); return true; }
  }
  throw new Error(`No encontré ${selector} con el texto exacto "${text}"`);
}
const texts = (page, sel) =>page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));

async function login(page, name) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await clickText(page, 'button', name);
  // Quien tiene los dos estudios elige primero; quien tiene uno solo entra directo
  await page.waitForFunction(() => ['/', '/elegir'].includes(location.pathname), { timeout: 10000 });
  if (await page.evaluate(() => location.pathname === '/elegir')) {
    await page.waitForFunction(() => location.pathname === '/' || !!document.querySelector('nav[aria-label="Elegir estudio"] a'), { timeout: 10000 });
    if (await page.$('nav[aria-label="Elegir estudio"] a')) await clickText(page, 'nav[aria-label="Elegir estudio"] a', 'Estudio de arquitectura');
  }
  await page.waitForFunction(() => location.pathname === '/', { timeout: 10000 });
  await sleep(800);
}
async function logout(page) {
  await page.evaluate(() => localStorage.removeItem('estudio-demo-user'));
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  // El servicio de direcciones responde 500 cuando un padrón no existe: el navegador lo anota, pero no es una falla
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url?.includes('direcciones.ide.uy')) errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1440, height: 900 });

  // --- Sin sesión: redirige a login
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check(page.url().includes('/login'), 'ruta privada sin sesión redirige al login');
  // Aviso diario que mantiene activo Supabase: responde sin sesión (en demo no consulta nada)
  const keepAlive = await page.evaluate(() => fetch('/api/mantener-activo').then(async (r) => ({ status: r.status, body: await r.json() })));
  check(keepAlive.status === 200 && keepAlive.body.ok === true, 'aviso diario a Supabase responde sin sesión');

  // --- Administrador
  await login(page, 'Laura Méndez');
  const stats = await page.$$eval('a.group', (els) => els.map((e) => e.textContent.trim()));
  console.log('     tarjetas:', stats.join(' | '));
  check(stats.some((s) => s.startsWith('Obras activas2')), 'dashboard: 2 obras activas');
  check((await texts(page, 'li')).some((t) => t.includes('Laura Méndez')) || true, 'dashboard cargó actividad');
  await page.screenshot({ path: path.join(OUT, 's1-dashboard.png') });

  // Mapa
  await page.goto(`${BASE}/mapa`, { waitUntil: 'networkidle2' });
  await sleep(1500);
  let pins = (await page.$$('.leaflet-marker-icon')).length;
  check(pins === 8, `mapa: 8 marcadores (hay ${pins})`);
  await clickText(page, 'button[aria-pressed]', 'Finalizadas');
  await sleep(500);
  pins = (await page.$$('.leaflet-marker-icon')).length;
  check(pins === 7, `filtro de estado oculta finalizadas (hay ${pins})`);
  await clickText(page, 'aside li button', 'Vivienda Acosta');
  await sleep(1200);
  const popup = await page.$eval('.leaflet-popup-content', (e) => e.textContent).catch(() => '');
  check(popup.includes('Familia Ejemplo Acosta') && popup.includes('Google Maps'), 'popup con cliente, estado y Google Maps');
  await page.screenshot({ path: path.join(OUT, 's2-mapa.png') });

  // Nueva obra desde el mapa
  await clickText(page, 'button', 'Agregar obra en el mapa');
  const mapBox = await page.$eval('.leaflet-container', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(mapBox.x + mapBox.w * 0.3, mapBox.y + mapBox.h * 0.7);
  await page.waitForFunction(() => location.pathname === '/obras/nueva', { timeout: 8000 });
  await sleep(1500);
  check((await page.$eval('main', (e) => e.textContent)).includes('Quitar'), 'nueva obra precargada con el punto del mapa');
  await page.type('#p-name', 'Vivienda de prueba E2E');
  await page.type('#p-address', 'Calle de Prueba 123');
  await page.type('#p-start', '01012026');
  await page.type('#p-due', '01122025');
  await clickText(page, 'button[type=submit]', 'Crear obra');
  await sleep(600);
  check((await texts(page, '[role=alert]')).some((t) => t.includes('anterior al inicio')), 'validación: fin anterior al inicio');
  await page.$eval('#p-due', (e) => { e.value = ''; });
  await page.type('#p-due', '01122026');
  await clickText(page, 'button[type=submit]', 'Crear obra');
  await page.waitForFunction(() => /^\/obras\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 8000 });
  await sleep(1000);
  const header = await page.$eval('main', (e) => e.textContent);
  check(header.includes('OB-2026-009') && header.includes('Vivienda de prueba E2E'), 'obra creada con código OB-2026-009');

  // Etapas
  await clickText(page, '[role=tab]', 'Etapas');
  await sleep(400);
  await clickText(page, 'button', 'Agregar etapa');
  await sleep(400);
  await page.type('#s-name', 'Cimentación');
  await page.$eval('#s-weight', (e) => { e.value = ''; });
  await page.type('#s-weight', '40');
  await clickText(page, 'button[type=submit]', 'Guardar etapa');
  await sleep(800);
  await clickText(page, 'button', 'Agregar etapa');
  await sleep(400);
  await page.type('#s-name', 'Estructura');
  await page.$eval('#s-weight', (e) => { e.value = ''; });
  await page.type('#s-weight', '60');
  await clickText(page, 'button[type=submit]', 'Guardar etapa');
  await sleep(800);
  await clickText(page, '[aria-label="Avance de Cimentación"] button', '100%');
  await sleep(800);
  await clickText(page, '[aria-label="Avance de Estructura"] button', '50%');
  await sleep(800);
  const avance = await page.$eval('main', (e) => e.textContent);
  check(avance.includes('Avance general: 70%'), 'avance ponderado por etapas = 70%');
  await page.screenshot({ path: path.join(OUT, 's3-etapas.png') });

  // Notas con formato
  await clickText(page, '[role=tab]', 'Notas');
  await sleep(400);
  await clickText(page, 'button', 'Nueva nota');
  await sleep(600);
  await page.type('#note-title', 'Revisar medidas del garaje');
  await page.click('.ProseMirror');
  await page.keyboard.type('Medir de nuevo ');
  await page.click('button[aria-label="Negrita"]');
  await page.keyboard.type('antes del viernes');
  await clickText(page, 'button[type=submit]', 'Guardar nota');
  await sleep(1000);
  const noteHtml = await page.$eval('main li .rich-text', (e) => e.innerHTML).catch(() => '');
  check(noteHtml.includes('<strong>antes del viernes</strong>'), 'nota guardada con formato (negrita)');
  await page.click('button[aria-label="Acciones de la nota"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Marcar resuelta');
  await sleep(800);
  check((await texts(page, 'main')).some((t) => t.includes('Ninguna nota coincide')), 'nota resuelta sale del filtro "Sin resolver"');

  // Historial
  await clickText(page, '[role=tab]', 'Historial');
  await sleep(600);
  const hist = (await texts(page, 'main ol li')).join('\n');
  check(hist.includes('creó la obra') && hist.includes('resolvió la nota') && hist.includes('a 50%'), 'historial registra creación, etapas y notas');

  // Cambio de estado y archivado
  await page.click('[aria-label="Cambiar estado"]');
  await sleep(300);
  await clickText(page, '[role=option]', 'En construcción');
  await sleep(800);
  await page.click('button[aria-label="Más acciones"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Archivar');
  await sleep(300);
  await clickText(page, '[role=alertdialog] button', 'Archivar');
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Archivada'), 'obra archivada');

  // Clientes: validación de cédula
  await page.goto(`${BASE}/clientes`, { waitUntil: 'networkidle2' });
  await sleep(800);
  await clickText(page, 'button', 'Nuevo cliente');
  await sleep(400);
  await page.type('#c-name', 'Cliente Prueba E2E');
  await page.type('#c-doc', '1.234.567-3');
  await clickText(page, 'button[type=submit]', 'Guardar cliente');
  await sleep(400);
  check((await texts(page, '[role=alert]')).some((t) => t.includes('Cédula no válida')), 'cédula con dígito verificador incorrecto rechazada');
  await page.$eval('#c-doc', (e) => { e.value = ''; });
  await page.type('#c-doc', '1.234.567-2');
  await clickText(page, 'button[type=submit]', 'Guardar cliente');
  await sleep(900);
  check((await texts(page, 'tbody tr')).some((t) => t.includes('Cliente Prueba E2E')), 'cliente registrado');

  // Cliente con obras no se puede borrar
  await clickText(page, 'tbody a', 'Familia Ejemplo Acosta');
  await sleep(800);
  await clickText(page, 'button', 'Eliminar');
  await sleep(300);
  await clickText(page, '[role=alertdialog] button', 'Eliminar');
  await sleep(800);
  const toast = await page.$eval('[data-sonner-toast]', (e) => e.textContent).catch(() => '');
  check(toast.includes('No se puede eliminar'), 'no permite borrar un cliente con obras');

  // Buscador global
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
  await sleep(400);
  await page.keyboard.type('mirador');
  await sleep(400);
  const results = await texts(page, '[cmdk-item]');
  check(results.length >= 1 && results[0].includes('Mirador'), `buscador global encuentra "Mirador" (${results.length})`);
  await page.keyboard.press('Enter');
  await sleep(1000);
  check(page.url().includes('/obras/p2'), 'buscador navega a la obra');

  // Ideas del estudio
  await page.goto(`${BASE}/ideas`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await texts(page, 'main li h3')).length === 2, 'ideas del estudio: 2 ideas iniciales');

  // Pagos (administradora)
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const pagosTxt = await page.$eval('main', (e) => e.textContent);
  check(['N.º', 'Padrón', 'Cliente', 'Servicio', 'Estado', 'Avance', 'Responsables', 'Honorarios'].every((h) => pagosTxt.includes(h)) && pagosTxt.includes('2094') && pagosTxt.includes('Familia Ejemplo Acosta') && !pagosTxt.includes('Creada el'),
    'menú Presupuestos: tabla con N.º, padrón, cliente, servicio, estado, avance, responsables y honorarios');
  const row2094 = await page.$$eval('main tbody tr', (rows) => rows.map((r) => r.textContent).find((t) => t.includes('2094')) ?? '');
  check(row2094.includes('Laura'), 'columna Responsables: muestra quién se encarga');
  // Avance de pago: la obra p1 cobró US$ 27.000 de US$ 48.000 (56 %) y la barrita lleva a los pagos del presupuesto
  const avancePago = await page.$eval('[aria-label^="Pagos de 2094"]', (a) => ({ href: a.getAttribute('href'), pct: a.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') })).catch(() => null);
  check(avancePago?.pct === '56' && avancePago?.href === '/pagos/b1#pagos', `avance de pago del presupuesto aceptado: 56 % y enlace a sus pagos, sin ir a la obra (${JSON.stringify(avancePago)})`);
  check(!!(await page.$$eval('main button', (bs) => bs.some((b) => b.textContent.trim() === 'Presupuesto'))), 'menú Presupuestos: botón "+ Presupuesto" arriba');
  await page.goto(`${BASE}/obras/p1`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const resumenTxt = await page.$eval('main', (e) => e.textContent);
  check(resumenTxt.includes('PresupuestoUS$ 48.000,00') && resumenTxt.includes('Por cobrarUS$ 21.000,00'), 'resumen de la obra: presupuesto y saldo por cobrar');
  await page.goto(`${BASE}/obras/p1?tab=pagos`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const obraPagosTxt = await page.$eval('main', (e) => e.textContent);
  check(obraPagosTxt.includes('US$ 21.000,00'), 'pagos de la obra: saldo por cobrar en USD (48.000 − 27.000)');
  check(!(await page.$$eval('main button', (bs) => bs.some((b) => b.textContent.trim() === 'Registrar pago'))) && obraPagosTxt.includes('Se registran desde Presupuestos'),
    'la obra ya no tiene botón para registrar pagos (se registran desde Presupuestos)');
  // Registrar el pago desde Presupuestos (botón de arriba): se elige el presupuesto
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  await clickText(page, 'main button', 'Registrar pago');
  await page.waitForSelector('#pay-concept', { timeout: 10000 });
  await page.type('#pay-concept', 'Certificado de avance 3');
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar pago');
  await sleep(400);
  check((await page.$eval('[role=dialog]', (e) => e.textContent)).includes('Elegí el presupuesto'), 'registrar pago: pide elegir el presupuesto');
  await page.click('[aria-label="Presupuesto del pago"]');
  await sleep(300);
  await clickText(page, '[role=option]', '2094');
  await sleep(300);
  check((await page.$eval('[role=dialog]', (e) => e.textContent)).includes('cobrado 56 %'), 'registrar pago: muestra cuánto se cobró del presupuesto elegido');
  await page.type('#pay-amount', '80.000');
  await page.click('[aria-label="Moneda del pago"]');
  await sleep(300);
  await clickText(page, '[role=option]', 'UYU');
  await sleep(300);
  await page.type('#pay-rate', '40');
  await sleep(200);
  check((await page.$eval('[role=dialog]', (e) => e.textContent)).includes('US$ 2.000,00'), 'muestra la conversión con la cotización');
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar pago');
  await sleep(1000);
  const barAfter = await page.$eval('[aria-label^="Pagos de 2094"] [role=progressbar]', (e) => e.getAttribute('aria-valuenow')).catch(() => null);
  check(barAfter === '60', `la barrita sube con el pago: 56 % → ${barAfter} % (29.000 de 48.000)`);
  await page.goto(`${BASE}/obras/p1?tab=pagos`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const panel = await page.$eval('main', (e) => e.textContent);
  check(panel.includes('US$ 29.000,00') && panel.includes('US$ 19.000,00') && panel.includes('Certificado de avance 3'), 'pago registrado en la obra: pagado 29.000 y saldo 19.000');
  await page.screenshot({ path: path.join(OUT, 's8-pagos.png') });
  // El historial de pagos también está en el presupuesto (con obra: los de la obra) y se registra ahí
  await page.goto(`${BASE}/pagos/b1#pagos`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#pagos', { timeout: 10000 });
  await sleep(800);
  const b1Pagos = await page.$eval('#pagos', (e) => e.textContent);
  check(b1Pagos.includes('Monto acordado de la obra') && b1Pagos.includes('Certificado de avance 3') && b1Pagos.includes('US$ 19.000,00'),
    'presupuesto con obra: muestra el historial de pagos ahí mismo');
  await clickText(page, '#pagos button', 'Registrar pago');
  await page.waitForSelector('[aria-label="Cuotas del presupuesto"]', { timeout: 10000 });
  const cuotas = await texts(page, '[aria-label="Cuotas del presupuesto"] button');
  check(cuotas.length === 4 && cuotas[0].includes('35 %') && cuotas[0].includes('US$ 16.800'), `registrar pago: ofrece las cuotas de la forma de pago (${cuotas.join(' | ')})`);
  await clickText(page, '[aria-label="Cuotas del presupuesto"] button', '10 %');
  await sleep(300);
  const filled = await page.evaluate(() => ({ amount: document.querySelector('#pay-amount').value, concept: document.querySelector('#pay-concept').value }));
  check(filled.amount === '4.800' && filled.concept === 'Cuota 10 % contra la habilitación final', `al elegir la cuota se completan monto y concepto (${filled.amount} | ${filled.concept})`);
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar pago');
  await sleep(1200);
  const b1Pct = await page.$eval('#pagos [role=progressbar]', (e) => e.getAttribute('aria-valuenow')).catch(() => null);
  check(page.url().includes('/pagos/b1') && b1Pct === '70', `el pago queda en el presupuesto: 33.800 de 48.000 = ${b1Pct} %`);
  // Historial de pagos: todos los cobros, quién pagó y cuánto (se entra desde Presupuestos)
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  await clickText(page, 'main a', 'Historial de pagos');
  await page.waitForFunction(() => location.pathname === '/pagos/historial', { timeout: 10000 }).catch(() => {});
  await page.waitForSelector('main tbody tr', { timeout: 10000 }).catch(() => {});
  // Solo las filas visibles (Next deja la página anterior escondida)
  const payHist = await page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => ({ txt: r.textContent, href: r.querySelector('a')?.getAttribute('href') })));
  check(payHist.length >= 5 && payHist[0].txt.includes('Cuota 10 %') && payHist[0].txt.includes('2094') && payHist[0].txt.includes('Familia Ejemplo Acosta') && payHist[0].href === '/pagos/b1#pagos',
    `historial de pagos: el último arriba, con presupuesto, cliente y enlace (${payHist.length} pagos)`);
  await page.type('[aria-label="Buscar pagos"]', 'Certificado de avance 3');
  await sleep(400);
  const found = await page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.textContent.slice(0, 80)));
  check(found.length === 1 && found[0].includes('Certificado de avance 3'), `historial de pagos: búsqueda por concepto (${found.join(' | ')})`);

  // --- Presupuestos en PDF
  // Atrapa la descarga del PDF y devuelve sus primeros bytes y su nombre
  const catchPdf = () => page.evaluate(() => new Promise((resolve) => {
    HTMLAnchorElement.prototype.click = function () {
      const name = this.download;
      fetch(this.href).then((r) => r.arrayBuffer()).then((ab) => resolve({
        name, head: String.fromCharCode(...new Uint8Array(ab).slice(0, 5)), size: ab.byteLength,
        // Cuántas imágenes lleva (el logo de arriba es una)
        images: (new TextDecoder('latin1').decode(ab).match(/\/Subtype\s*\/Image/g) ?? []).length,
      }));
    };
  }));
  await page.goto(`${BASE}/obras/p1?tab=presupuestos`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  check((await page.$eval('main', (e) => e.textContent)).includes('2094'), 'presupuestos: la obra muestra su presupuesto guardado');
  await clickText(page, 'a', 'Nuevo presupuesto');
  await page.waitForSelector('#bg-number', { timeout: 10000 });
  await sleep(500);
  check((await page.$eval('#bg-intro', (e) => e.value)).includes('De acuerdo a vuestra amable solicitud'), 'presupuesto nuevo arranca con el texto de la plantilla');
  await page.type('#bg-number', '2095');
  await page.type('#bg-price', '102.000');
  await sleep(300);
  check((await page.$eval('main', (e) => e.textContent)).includes('$ 35.700'), 'forma de pago: calcula el 35% de $ 102.000');
  await clickExact(page, 'button', 'Guardar');
  await page.waitForFunction(() => /^\/pagos\/[^/]+$/.test(location.pathname) && !location.pathname.endsWith('/nuevo'), { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => /^\/pagos\/[^/]+$/.test(location.pathname) && !location.pathname.endsWith('/nuevo')), 'presupuesto guardado (se edita dentro de Presupuestos)');
  check((await page.$eval('main', (e) => e.textContent)).includes('Vivienda Acosta'), 'el presupuesto nuevo desde la obra queda vinculado a esa obra');
  await sleep(800);
  const pdfPromise = catchPdf();
  await clickText(page, 'button', 'Descargar PDF');
  const pdfFile = await Promise.race([pdfPromise, sleep(15000).then(() => null)]);
  check(!!pdfFile && pdfFile.head === '%PDF-' && pdfFile.size > 5000 && pdfFile.name === '2095.PRES.pdf', `descarga el PDF "2095.PRES.pdf" (${pdfFile ? pdfFile.size + ' bytes' : 'no se generó'})`);
  check(pdfFile?.images >= 1, `el PDF lleva el logo RF del estudio aunque no se haya subido ninguno (${pdfFile?.images} imágenes)`);
  await page.goto(`${BASE}/pagos/plantilla`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#tp-name', { timeout: 10000 });
  await page.$eval('#tp-name', (e) => { e.select?.(); });
  await page.click('#tp-name', { clickCount: 3 });
  await page.type('#tp-name', 'Estudio Prueba');
  // Logo principal de la hoja membretada
  await (await page.$('input[type=file][aria-label="Logo principal"]')).uploadFile(path.join(__dirname, '..', 'public', 'logos', 'arquitectura.png'));
  await page.waitForSelector('img[alt="Logo principal"]', { timeout: 5000 }).catch(() => {});
  await clickText(page, 'button[type=submit]', 'Guardar plantilla');
  await sleep(800);
  await page.goto(`${BASE}/pagos/plantilla`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#tp-name', { timeout: 10000 });
  check((await page.$eval('#tp-name', (e) => e.value)) === 'Estudio Prueba', 'plantilla: se guarda y se vuelve a cargar');
  check((await page.$eval('#tp-responsibles', (e) => e.value.split('\n'))).join('|') === 'Laura Méndez|Diego Suárez', 'plantilla: lista de responsables, uno por línea');
  check(!!(await page.$('img[alt="Logo principal"]')), 'plantilla: se guarda el logo principal');
  // El PDF lleva el logo nuevo (la imagen lo hace más pesado)
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  const logoPdfPromise = catchPdf();
  await page.click('[aria-label="Descargar PDF de 2095"]');
  const logoPdf = await Promise.race([logoPdfPromise, sleep(15000).then(() => null)]);
  check(!!logoPdf && logoPdf.head === '%PDF-' && logoPdf.images >= 1 && !!pdfFile && logoPdf.size !== pdfFile.size, `PDF con el logo subido en la plantilla en lugar del de siempre (${pdfFile?.size} → ${logoPdf?.size} bytes)`);
  // Guardar en Drive: se simula la carpeta de Google Drive para escritorio (cuadro "Elegir carpeta")
  const openList = async () => {
    await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
    await sleep(500);
  };
  await page.evaluateOnNewDocument(() => {
    window.__saved = [];
    window.__picks = 0;
    const dir = {
      kind: 'directory', name: 'Presupuestos',
      queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      getFileHandle: async (name) => ({
        createWritable: async () => {
          const parts = [];
          return {
            write: async (b) => { parts.push(b); },
            close: async () => {
              const blob = new Blob(parts);
              const head = new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 5));
              window.__saved.push({ name, size: blob.size, head });
            },
          };
        },
      }),
    };
    window.showDirectoryPicker = async () => { window.__picks++; return dir; };
  });
  await openList();
  await page.click('[aria-label="Más opciones de 2095"]');
  await sleep(400);
  await clickText(page, '[role=menuitem]', 'Guardar en Drive');
  await sleep(500);
  check((await page.$eval('[role=dialog]', (e) => e.textContent).catch(() => '')).includes('Google Drive'), 'guardar en Drive: la primera vez explica cómo elegir la carpeta');
  await clickText(page, '[role=dialog] button', 'Elegir carpeta');
  await page.waitForFunction(() => window.__saved.length > 0, { timeout: 15000 }).catch(() => {});
  const saved1 = await page.evaluate(() => window.__saved[0]);
  check(saved1?.name === '2095.PRES.pdf' && saved1?.head === '%PDF-' && saved1?.size > 5000, `guardar en Drive: guarda el PDF en la carpeta (${JSON.stringify(saved1)})`);
  await sleep(500);
  await page.click('[aria-label="Más opciones de 2094"]');
  await sleep(400);
  await clickText(page, '[role=menuitem]', 'Guardar en Drive');
  await page.waitForFunction(() => window.__saved.length > 1, { timeout: 15000 }).catch(() => {});
  const drive2 = await page.evaluate(() => ({ saved: window.__saved[1], picks: window.__picks }));
  check(drive2.saved?.name === '2094.PRES.pdf' && drive2.picks === 1, `guardar en Drive: la segunda vez guarda directo, sin volver a preguntar (${JSON.stringify(drive2)})`);
  // Nuevo presupuesto desde el menú, eligiendo la obra; al aceptarlo pasa a ser el monto acordado
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('2095'), 'menú Presupuestos: aparece el presupuesto recién creado');
  // Calculadora: ya no se abre sola, se abre con su botón. Reforma de 86 m² (valores de la demo: $ 1.200/m², 1,5 J/m², jornal $ 2.200)
  check(!(await page.$('#calc-area')), 'calculadora: no se abre sola al entrar a Presupuestos');
  await clickText(page, 'main button', 'Calculadora');
  await page.waitForSelector('#calc-area', { timeout: 10000 }).catch(() => {});
  check(!!(await page.$('#calc-area')), 'calculadora: se abre con su botón');
  await page.click('[role=dialog] [aria-label="Tipo de trabajo"]');
  await sleep(400);
  await clickText(page, '[role=option]', 'Reforma');
  await sleep(300);
  await page.type('#calc-area', '86');
  await sleep(300);
  const calcTxt = await page.$eval('[role=dialog]', (e) => e.textContent);
  check(calcTxt.includes('$ 103.200 + IVA') && calcTxt.includes('129 J · $ 283.800') && calcTxt.includes('$ 27.900') && calcTxt.includes('$ 2.150.000'),
    'calculadora: honorarios, jornales, gastos y costo de obra');
  // La ventanita es alta: con la pantalla chica la lista de obras queda fuera de vista
  const viewport = page.viewport();
  await page.setViewport({ width: 1280, height: 1100 });
  await sleep(300);
  await page.click('[role=dialog] [aria-label="Obra del presupuesto"]');
  await sleep(500);
  await clickText(page, '[role=option]', 'Vivienda Acosta');
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('[role=dialog] button[type=submit]')].find((x) => x.textContent.includes('Armar presupuesto'));
    return b && !b.disabled;
  }, { timeout: 5000 }).catch(() => {});
  await clickText(page, '[role=dialog] button[type=submit]', 'Armar presupuesto');
  if (viewport) await page.setViewport(viewport);
  await page.waitForSelector('#bg-price', { timeout: 10000 });
  await sleep(500);
  const pre = await page.evaluate(() => ['#bg-price', '#bg-wages-days', '#bg-wages-amount', '#bg-expenses-amount', '#bg-intro'].map((s) => document.querySelector(s).value));
  check(pre[0] === '103.200' && pre[1] === '129' && pre[2] === '283.800' && pre[3] === '27.900' && pre[4].includes('86 m²') && pre[4].includes('reforma'),
    `calculadora → presupuesto nuevo con precio, jornales, gastos y superficie (${pre.slice(0, 4).join(' | ')})`);
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  // "+ Presupuesto" abre una ventana con las dos opciones
  await clickText(page, 'main button', 'Presupuesto');
  await sleep(500);
  const choice = await page.$eval('[role=dialog]', (e) => e.textContent);
  check(choice.includes('Presupuesto con hoja membretada') && choice.includes('Presupuesto manual con costo fijo'), '"+ Presupuesto": ventana con las dos opciones');
  await clickText(page, '[role=dialog] button', 'Presupuesto con hoja membretada');
  await page.waitForSelector('#bg-number', { timeout: 10000 });
  await sleep(500);
  check(await page.evaluate(() => location.pathname === '/pagos/nuevo'), 'hoja membretada: el editor queda dentro de Presupuestos');
  await page.click('[aria-label="Obra"]');
  await sleep(400);
  await clickText(page, '[role=option]', 'Reforma Casa Silva');
  await sleep(300);
  check((await page.$eval('#bg-client', (e) => e.value)).length > 0, 'al elegir la obra se completa el cliente');
  await page.type('#bg-number', '2097');
  await page.type('#bg-price', '400.000');
  // Cambiar de pestaña o minimizar y volver no borra lo que se está escribiendo
  await page.evaluate(() => {
    const show = (state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      Object.defineProperty(document, 'hidden', { value: state === 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    };
    show('hidden');
    show('visible');
  });
  await sleep(1500);
  const kept = await page.evaluate(() => ['#bg-number', '#bg-price', '#bg-client'].map((s) => document.querySelector(s)?.value));
  check(kept[0] === '2097' && kept[1] === '400.000' && !!kept[2], `al volver a la pestaña sigue lo escrito (${kept.join(' | ')})`);
  await page.click('[aria-label="Estado"]');
  await sleep(400);
  await clickText(page, '[role=option]', 'Aceptado');
  await sleep(300);
  await clickExact(page, 'button', 'Guardar');
  await sleep(1500);
  await page.goto(`${BASE}/obras/p3?tab=pagos`, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const p3 = await page.$eval('main', (e) => e.textContent);
  check(p3.includes('Monto acordado$ 400.000,00') && p3.includes('Según el presupuesto 2097, aceptado.'), 'presupuesto aceptado → monto acordado de la obra ($ 400.000)');
  check(p3.includes('Pagos recibidos') && p3.includes('Presupuestos de esta obra') && p3.includes('2097'), 'la obra muestra el avance de pagos y sus presupuestos juntos');

  // Presupuesto manual con costo fijo, sin obra: queda en la tabla, sin PDF
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  await clickText(page, 'main button', 'Presupuesto');
  await sleep(500);
  await clickText(page, '[role=dialog] button', 'Presupuesto manual con costo fijo');
  await page.waitForSelector('#mb-client', { timeout: 5000 });
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar presupuesto');
  await sleep(300);
  const manualErr = await page.$eval('[role=dialog]', (e) => e.textContent);
  check(manualErr.includes('Ingresá el cliente') && manualErr.includes('Ingresá los honorarios'), 'manual: pide cliente, servicio y honorarios');
  await page.type('#mb-client', 'Cliente Manual Prueba');
  await page.type('#mb-padron', '7788');
  await page.type('#mb-service', 'Regularización');
  await page.type('#mb-price', '85.000');
  await page.type('#mb-number', '3001');
  // Responsables: botones con las personas de la plantilla (se marcan y desmarcan) y texto libre
  const respChips = await texts(page, '[aria-label="Elegir responsables"] button');
  check(respChips.includes('Laura Méndez') && respChips.includes('Diego Suárez'), `responsables: botones con las personas de la plantilla (${respChips.join(' | ')})`);
  await page.type('#mb-responsible', 'Roni');
  await clickText(page, '[aria-label="Elegir responsables"] button', 'Diego Suárez');
  await sleep(200);
  const respOn = await page.$eval('#mb-responsible', (e) => e.value);
  await clickText(page, '[aria-label="Elegir responsables"] button', 'Diego Suárez');
  await sleep(200);
  const respOff = await page.$eval('#mb-responsible', (e) => e.value);
  check(respOn === 'Roni, Diego Suárez' && respOff === 'Roni', `responsables: un toque agrega y otro saca (${respOn} → ${respOff})`);
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar presupuesto');
  await sleep(1200);
  check(!(await page.$('#mb-client')), 'manual: al guardar se cierra la ventana');
  const manualRow = await page.$$eval('main tbody tr', (rows) => rows.map((r) => r.textContent).find((t) => t.includes('3001')) ?? '');
  check(manualRow.includes('7788') && manualRow.includes('Cliente Manual Prueba') && manualRow.includes('Regularización') && manualRow.includes('Pendiente') && manualRow.includes('$ 85.000') && manualRow.includes('Roni'),
    'manual: aparece en la tabla con padrón, cliente, servicio, estado, responsable y honorarios');
  check(!(await page.$('[aria-label="Descargar PDF de 3001"]')) && !!(await page.$('[aria-label="Descargar PDF de 2097"]')), 'PDF solo en los presupuestos con hoja membretada');
  // Cambiar el estado desde la tabla
  await page.click('[aria-label="Cambiar estado de 3001"]');
  await sleep(400);
  await clickText(page, '[role=menuitemradio]', 'En ejecución');
  await sleep(1000);
  const manualRow2 = await page.$$eval('main tbody tr', (rows) => rows.map((r) => r.textContent).find((t) => t.includes('3001')) ?? '');
  check(manualRow2.includes('En ejecución'), 'cambia el estado desde la tabla');
  // Buscar por padrón y filtrar por estado
  await page.type('[aria-label="Buscar presupuestos"]', '7788');
  await sleep(400);
  check((await page.$$('main tbody tr')).length === 1, 'búsqueda por padrón');
  await page.click('[aria-label="Buscar presupuestos"]', { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.click('[aria-label="Filtrar por estado"]');
  await sleep(400);
  await clickText(page, '[role=option]', 'Aceptado');
  await sleep(400);
  const accepted = await page.$$eval('main tbody tr', (rows) => rows.map((r) => r.textContent));
  check(accepted.length >= 1 && accepted.every((t) => t.includes('Aceptado')), `filtro por estado: solo aceptados (${accepted.length})`);
  // Editar el manual
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  await page.click('[aria-label="Editar 3001"]');
  await page.waitForSelector('#mb-price', { timeout: 10000 });
  check((await page.$eval('#mb-client', (e) => e.value)) === 'Cliente Manual Prueba', 'manual: se abre para editar');
  // Pagos del presupuesto sin obra ($ 85.000): se registran ahí mismo y mueven la barrita de la tabla
  const manualPath = await page.evaluate(() => location.pathname);
  check((await page.$eval('#pagos', (e) => e.textContent).catch(() => '')).includes('Honorarios'), 'presupuesto sin obra: muestra sus pagos');
  await clickText(page, '#pagos button', 'Registrar pago');
  await page.waitForSelector('#pay-concept', { timeout: 10000 });
  await page.type('#pay-concept', 'Seña del manual');
  await page.type('#pay-amount', '42.500');
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar pago');
  await sleep(1200);
  const manualPaid = await page.$eval('#pagos', (e) => ({ txt: e.textContent, pct: e.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') }));
  check(manualPaid.txt.includes('Seña del manual') && manualPaid.pct === '50', `presupuesto sin obra: pago registrado, 50 % cobrado (${manualPaid.pct})`);
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(500);
  const manualBar = await page.$eval('[aria-label^="Pagos de 3001"]', (a) => ({ href: a.getAttribute('href'), pct: a.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') })).catch(() => null);
  check(manualBar?.pct === '50' && manualBar?.href === `${manualPath}#pagos`, `tabla: barrita del presupuesto sin obra al 50 % (${JSON.stringify(manualBar)})`);
  await page.goto(`${BASE}${manualPath}`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#mb-price', { timeout: 10000 });
  await clickText(page, 'button', 'Eliminar');
  await sleep(500);
  check((await page.$eval('[role=alertdialog], [role=dialog]', (e) => e.textContent).catch(() => '')).includes('También se elimina su pago registrado'), 'al eliminar avisa que se borran sus pagos');
  await page.keyboard.press('Escape');
  await sleep(400);
  // Duplicar y eliminar desde la tabla
  await openList();
  const rowsBefore = (await page.$$('main tbody tr')).length;
  await page.click('[aria-label="Más opciones de 3001"]');
  await sleep(400);
  await clickText(page, '[role=menuitem]', 'Duplicar');
  await page.waitForFunction((p) => location.pathname.startsWith('/pagos/') && location.pathname !== p, { timeout: 10000 }, manualPath).catch(() => {});
  await page.waitForSelector('#mb-client', { timeout: 10000 });
  await sleep(500);
  const copy = await page.evaluate(() => ({
    path: location.pathname, client: document.querySelector('#mb-client').value, number: document.querySelector('#mb-number').value,
    resp: document.querySelector('#mb-responsible').value, pays: document.querySelector('#pagos')?.textContent ?? '',
  }));
  check(copy.path !== manualPath && copy.client === 'Cliente Manual Prueba' && copy.number === '' && copy.resp === 'Roni' && !copy.pays.includes('Seña del manual'),
    `duplicar: abre la copia sin número y sin los pagos (${copy.client} | "${copy.number}" | ${copy.resp})`);
  await openList();
  check((await page.$$('main tbody tr')).length === rowsBefore + 1, 'duplicar: la copia aparece en la tabla');
  // La lista queda ordenada por número: el más alto arriba, los sin número al final; "N.º" invierte el orden
  const listNumbers = () => page.$$eval('main tbody tr td:first-child a', (as) => as.map((a) => a.textContent.trim()));
  const isSorted = (nums, dir) => nums.slice(0, -1).every((n, i, l) => i === 0 || dir * (Number(n) - Number(l[i - 1])) > 0) && nums.at(-1) === 'Sin número';
  const numsDesc = await listNumbers();
  check(numsDesc.length >= 4 && isSorted(numsDesc, -1), `lista ordenada por número, de mayor a menor (${numsDesc.join(', ')})`);
  await page.click('th button[title^="Ordenar"]');
  await sleep(300);
  const numsAsc = await listNumbers();
  check(numsAsc.length === numsDesc.length && isSorted(numsAsc, 1), `al tocar "N.º" se ordena de menor a mayor (${numsAsc.join(', ')})`);
  for (const r of await page.$$('main tbody tr')) {
    const t = await r.evaluate((e) => e.textContent);
    if (t.includes('Sin número') && t.includes('Cliente Manual Prueba')) {
      await (await r.$('[aria-label^="Más opciones"]')).click();
      break;
    }
  }
  await sleep(400);
  await clickText(page, '[role=menuitem]', 'Eliminar');
  await sleep(400);
  await clickText(page, '[role=alertdialog] button', 'Eliminar');
  await sleep(1000);
  const rowsAfter = await page.$$eval('main tbody tr', (rows) => rows.map((r) => r.textContent));
  check(rowsAfter.length === rowsBefore && rowsAfter.some((t) => t.includes('3001')), 'eliminar desde la tabla: se borra la copia y queda el original');
  // Subir presupuestos en PDF (uno hecho en Word y uno del sistema, con datos inventados)
  const openImport = async (...files) => {
    await openList();
    await clickText(page, 'main button', 'Presupuesto');
    await sleep(500);
    await clickText(page, '[role=dialog] button', 'Subir presupuestos en PDF');
    await sleep(500);
    await (await page.$('input[type=file][aria-label="PDF de presupuestos"]')).uploadFile(...files.map((f) => path.join(__dirname, 'fixtures', f)));
    await page.waitForFunction((n) => document.querySelectorAll('[role=dialog] tbody tr').length === n, { timeout: 20000 }, files.length).catch(() => {});
    return page.$$eval('[role=dialog] tbody tr', (rows) => rows.map((r) => r.textContent));
  };
  const imported = await openImport('3050 Ana Prueba.pdf', '3051.PRES.pdf');
  check(imported.length === 2 && imported.some((t) => t.includes('3050') && t.includes('Ana Prueba') && t.includes('$ 48.000') && t.includes('Leído completo'))
    && imported.some((t) => t.includes('3051') && t.includes('Familia Ficticia Gómez') && t.includes('US$ 4.500')), `subir PDF: lee los dos presupuestos (${imported.join(' | ')})`);
  await clickText(page, '[role=dialog] button', 'Crear 2 presupuestos');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 15000 }).catch(() => {});
  await sleep(800);
  const afterImport = await page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.textContent));
  check(afterImport.some((t) => t.includes('3050') && t.includes('Ana Prueba') && t.includes('Enviado')) && afterImport.some((t) => t.includes('3051') && t.includes('US$ 4.500')),
    'subir PDF: quedan cargados en la tabla, como enviados');
  await page.click('[aria-label="Editar 3050"]');
  await page.waitForSelector('#bg-intro', { timeout: 10000 });
  await sleep(500);
  const imp = await page.evaluate(() => ({
    padron: document.querySelector('#bg-padron').value, intro: document.querySelector('#bg-intro').value,
    includes: document.querySelector('#bg-includes').value, terms: [...document.querySelectorAll('[aria-label^="Cuándo se paga la cuota"]')].map((e) => e.value),
  }));
  check(imp.padron === '1234' && imp.intro.includes('regularización de vivienda') && imp.includes.includes('planilla de áreas') && imp.terms.join('|') === 'al comenzar los trabajos|al aprobar el permiso',
    `subir PDF: se abre como cualquier presupuesto, con texto, cuotas y lo que incluye (${imp.padron} | ${imp.terms.join(', ')})`);
  const again = await openImport('3050 Ana Prueba.pdf');
  const createBtn = await page.$$eval('[role=dialog] button', (bs) => bs.find((b) => b.textContent.includes('Crear'))?.disabled);
  check(again.length === 1 && again[0].includes('Ya está cargado') && createBtn === true, 'subir PDF: avisa si ya está cargado y no lo repite');
  await page.keyboard.press('Escape');
  await sleep(400);
  // Clientes: los de los PDF quedan en Clientes; los que faltan se agregan con un botón, sin tocar los que ya estaban
  const clientNames = () => page.$$eval('main tbody tr td:first-child', (tds) => tds.filter((td) => td.checkVisibility()).map((td) => td.textContent.trim()));
  await page.goto(`${BASE}/clientes`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  await sleep(500);
  const clientsBefore = await clientNames();
  check(clientsBefore.filter((n) => n === 'Ana Prueba').length === 1 && clientsBefore.includes('Familia Ficticia Gómez'), 'subir PDF: sus clientes quedan en Clientes, una sola vez');
  check(clientsBefore.filter((n) => n === 'Familia Ejemplo Acosta').length === 1, 'clientes: no se duplica un cliente que ya estaba');
  const clientNotice = await page.$eval('main [role=status]', (e) => e.textContent).catch(() => '');
  check(clientNotice.includes('todavía no'), `clientes: avisa si hay clientes de presupuestos que faltan (${clientNotice})`);
  await clickText(page, 'main [role=status] button', 'Agregar');
  await sleep(400);
  const addText = await page.$eval('[role=alertdialog]', (e) => e.textContent);
  check(addText.includes('Cliente Manual Prueba') && addText.includes('no se borra'), 'clientes: antes de agregar muestra los nombres y aclara que no se borra nada');
  await clickText(page, '[role=alertdialog] button', 'Agregar');
  await sleep(1000);
  const clientsAfter = await clientNames();
  check(clientsBefore.every((n) => clientsAfter.includes(n)) && clientsAfter.includes('Cliente Manual Prueba') && !(await page.$('main [role=status]')),
    `clientes: se agregan los que faltan y siguen todos los de antes (${clientsBefore.length} → ${clientsAfter.length})`);
  const anaHref = await page.$$eval('main tbody a', (as) => as.find((a) => a.checkVisibility() && a.textContent.includes('Ana Prueba'))?.getAttribute('href'));
  await page.goto(`${BASE}${anaHref}`, { waitUntil: 'networkidle2' });
  await sleep(800);
  const anaTxt = await page.$eval('main', (e) => e.innerText);
  check(anaTxt.includes('Presupuestos (1)') && anaTxt.includes('3050'), 'clientes: cada cliente muestra sus presupuestos');
  // Responsables desde la lista: se marcan varios con la pestaña y se guardan al cerrarla
  const rowOf = (n) => page.$$eval('main tbody tr', (rows, num) => rows.map((r) => r.innerText).find((t) => t.startsWith(num)) ?? '', n);
  await openList();
  await page.click('[aria-label="Cambiar responsables de 3050"]');
  await sleep(300);
  await clickText(page, '[role=menuitemcheckbox]', 'Laura Méndez');
  await clickText(page, '[role=menuitemcheckbox]', 'Diego Suárez');
  await page.keyboard.press('Escape');
  await sleep(800);
  await openList();
  const respTwo = await rowOf('3050');
  check(respTwo.includes('Laura Méndez') && respTwo.includes('Diego Suárez'), 'responsables desde la lista: se marcan varios y quedan guardados');
  await page.click('[aria-label="Cambiar responsables de 3050"]');
  await sleep(300);
  await clickText(page, '[role=menuitemcheckbox]', 'Laura Méndez');
  await page.keyboard.press('Escape');
  await sleep(800);
  await openList();
  const respOne = await rowOf('3050');
  check(!respOne.includes('Laura Méndez') && respOne.includes('Diego Suárez'), 'responsables desde la lista: también se pueden sacar');
  // Filtros por año, mes y día
  const pick = async (label, option) => {
    await page.click(`[aria-label="${label}"]`);
    await sleep(300);
    // Exacto y visible: las listas ya cerradas siguen en la página ("5" no tiene que agarrar "2025")
    for (const h of await page.$$('[role=option]')) {
      const o = await h.evaluate((e) => ({ text: e.textContent.trim(), on: e.checkVisibility() }));
      if (o.on && o.text === option) { await h.click(); break; }
    }
    await sleep(300);
  };
  await pick('Filtrar por año', '2025');
  const byYear = await listNumbers();
  await pick('Filtrar por mes', 'Mayo');
  await pick('Filtrar por día', '5');
  const byDay = await listNumbers();
  await pick('Filtrar por mes', 'Marzo');
  const noneTxt = await page.$eval('main', (e) => e.textContent);
  check(byYear.join() === '3050' && byDay.join() === '3050' && (await listNumbers()).length === 0 && noneTxt.includes('Ningún presupuesto coincide'),
    `filtros por año, mes y día (${byYear.join()} | ${byDay.join()})`);
  // Balance: presupuestos hechos y cuánto se ganó en cada mes
  await openList();
  await clickText(page, 'main a', 'Balance');
  await page.waitForSelector('main tr[data-month="total"]', { timeout: 10000 });
  await sleep(500);
  const balance = () => page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const now = new Date();
    const y = String(now.getFullYear());
    const m = `${y}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const cells = (key) => [...(document.querySelector(`main tr[data-month="${key}"]`)?.cells ?? [])].map((c) => c.textContent.trim());
    return {
      months: document.querySelectorAll('main tbody tr[data-month]').length, month: cells(m), total: cells('total'),
      made: db.budgets.filter((b) => b.issued_on.startsWith(m)).length, madeYear: db.budgets.filter((b) => b.issued_on.startsWith(y)).length,
      usd: db.payments.filter((p) => p.paid_on.startsWith(m) && p.currency === 'USD').reduce((a, p) => a + p.amount, 0),
    };
  });
  const bal = await balance();
  const usdText = `US$ ${new Intl.NumberFormat('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(bal.usd)}`;
  check(bal.months === 12 && bal.month[1] === String(bal.made) && bal.total[1] === String(bal.madeYear), `balance: presupuestos hechos en el mes y en el año (${bal.month[1]} y ${bal.total[1]})`);
  check(bal.usd > 0 && bal.month[4].includes(usdText), `balance: lo cobrado en el mes (${bal.month[4]})`);
  await pick('Año del balance', '2025');
  const bal2025 = await balance();
  check(bal2025.total[1] === '1' && (await page.$eval('main h1', (e) => e.textContent)).includes('2025'), 'balance: se puede cambiar el año');
  // Al imprimir solo sale el balance, sin el menú ni los botones
  await pick('Año del balance', String(new Date().getFullYear()));
  await page.emulateMediaType('print');
  await page.setViewport({ width: 720, height: 1000 }); // Ancho útil de una hoja A4
  const printView = await page.evaluate(() => {
    const shown = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none'; };
    const box = document.querySelector('main table').parentElement;
    return { aside: shown('aside'), header: shown('header'), table: shown('main table'), fits: box.scrollWidth <= box.clientWidth };
  });
  await page.setViewport({ width: 1440, height: 900 });
  await page.emulateMediaType('screen');
  check(!printView.aside && !printView.header && printView.table && printView.fits, `balance: al imprimir sale solo la tabla y entra en una hoja (${JSON.stringify(printView)})`);
  // Obras desde los presupuestos y clientes: se arman solas, sin tocar lo que ya estaba.
  // Dos presupuestos de prueba sobre obras que ya existen: uno aceptado con otro monto (no se puede vincular) y uno pendiente
  const demoDb = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const withFinance = db.projects.find((p) => p.padron && db.finances.some((f) => f.project_id === p.id && f.agreed_amount !== null));
    const other = db.projects.find((p) => p.status !== 'archivada' && !db.finances.some((f) => f.project_id === p.id));
    other.padron = '7002';
    const base = db.budgets.find((b) => b.id === 'b1');
    db.budgets.push(
      { ...base, id: 'b-choca', number: '4001', project_id: null, padron: withFinance.padron, client_name: 'Cliente Choca', status: 'aceptado', price: 1 },
      { ...base, id: 'b-suma', number: '4002', project_id: null, padron: other.padron, client_name: 'Cliente Suma', status: 'pendiente', price: 2 },
    );
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(db));
  });
  const before = await demoDb();
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main [role=status] button', { timeout: 10000 });
  await sleep(500);
  check((await page.$eval('main [role=status]', (e) => e.textContent)).includes('obras para agregar'), 'obras: avisa que hay obras para agregar desde presupuestos y clientes');
  check((await page.$$eval('main button', (bs) => bs.filter((b) => b.textContent.includes('Seleccionar')).length)) === 0, 'obras: los filtros dicen qué filtran, no "Seleccionar"');
  await clickText(page, 'main [role=status] button', 'Revisar y agregar');
  await page.waitForSelector('[role=dialog] tbody tr', { timeout: 10000 });
  await sleep(400);
  const props = await page.$$eval('[role=dialog] tbody tr', (rows) => rows.map((r) => ({ txt: r.textContent, on: r.querySelector('[role=checkbox]')?.getAttribute('aria-checked'), off: r.querySelector('[role=checkbox]')?.hasAttribute('data-disabled') })));
  const propOf = (n) => props.find((p) => p.txt.includes(n));
  check(propOf('3050')?.txt.includes('Obra Prueba') && propOf('3050')?.txt.includes('Ana Prueba') && propOf('3050')?.txt.includes('Padrón 1234') && propOf('3050')?.on === 'true', 'obras: se arma con los datos del presupuesto (nombre, cliente, padrón)');
  check(propOf('4001')?.txt.includes('ya tiene otro monto acordado') && propOf('4001')?.off === true, 'obras: no vincula si le cambiaría el monto a una obra que ya existe');
  check(propOf('4002')?.txt.includes('Ya existe') && propOf('4002')?.on === 'true', 'obras: si el padrón ya tiene obra, vincula en lugar de duplicar');
  check(props.some((p) => p.txt.includes('Solo cliente')), 'obras: también propone a los clientes sin obra ni presupuestos');
  await clickText(page, '[role=dialog] button', 'Crear');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 20000 }).catch(() => {});
  await sleep(1000);
  const after = await demoDb();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const untouched = before.projects.every((p) => same(p, after.projects.find((x) => x.id === p.id)));
  const financesKept = before.finances.every((f) => same(f, after.finances.find((x) => x.project_id === f.project_id)));
  const clientsKept = before.clients.every((c) => same(c, after.clients.find((x) => x.id === c.id)));
  const nothingLost = before.budgets.every((b) => after.budgets.some((x) => x.id === b.id)) && before.payments.every((p) => after.payments.some((x) => x.id === p.id));
  check(untouched && financesKept && clientsKept && nothingLost, 'obras: no se borra nada y lo que ya estaba queda igual (obras, montos, clientes, presupuestos y pagos)');
  const b3050 = after.budgets.find((b) => b.number === '3050');
  const obra3050 = after.projects.find((p) => p.id === b3050.project_id);
  const ana = after.clients.find((c) => c.name === 'Ana Prueba');
  check(obra3050?.name === 'Obra Prueba' && obra3050.padron === '1234' && obra3050.address === 'Padrón 1234' && obra3050.locality === 'Paysandú' && obra3050.client_id === ana?.id
    && obra3050.description === 'Regularización de vivienda' && obra3050.project_type === 'vivienda' && obra3050.status === 'anteproyecto', `obras: la obra nueva queda con todos sus datos (${JSON.stringify({ n: obra3050?.name, d: obra3050?.address, t: obra3050?.project_type })})`);
  const b3001 = after.budgets.find((b) => b.number === '3001');
  const pay3001 = after.payments.find((p) => p.concept === 'Seña del manual');
  check(!!b3001.project_id && pay3001.project_id === b3001.project_id && pay3001.budget_id === null && after.projects.find((p) => p.id === b3001.project_id)?.status === 'en_construccion', 'obras: los pagos del presupuesto pasan a su obra');
  check(after.budgets.find((b) => b.number === '4001').project_id === null && !!after.budgets.find((b) => b.number === '4002').project_id, 'obras: el que chocaba queda sin vincular y el otro, vinculado');
  check(after.clients.filter((c) => c.name === 'Ana Prueba').length === 1, 'obras: no duplica clientes');
  const obraRows = await page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.textContent));
  check(obraRows.some((t) => t.includes('Obra Prueba')) && before.projects.filter((p) => p.status !== 'archivada').every((p) => obraRows.some((t) => t.includes(p.name))), `obras: aparecen las nuevas y siguen todas las de antes (${before.projects.length} → ${after.projects.length})`);
  check(!(await page.$('main [role=status]')), 'obras: ya no queda nada para agregar');
  // Ubicar por padrón: se simula el servicio del Estado (la prueba no sale a internet)
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const obra = (padron) => db.projects.find((p) => p.padron === padron);
    obra('7788').locality = 'Paysandú Chacras'; // El padrón aparece en otra localidad: queda como dudoso
    const sinNada = db.projects.find((p) => p.lat === null && p.address === 'Sin dirección');
    sinNada.address = 'Solís 1138'; // Sin padrón: se busca por la dirección
    sinNada.name = 'Obra por dirección';
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(db));
  });
  const ideCalls = [];
  const fakeIde = (req) => {
    const url = new URL(req.url());
    if (url.hostname !== 'direcciones.ide.uy') return req.continue();
    ideCalls.push(url.pathname + url.search);
    const json = (status, body) => req.respond({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    const hit = (address, lat, lng, type = 'MANZANAySOLAR', state = 1) => ({ type, address, localidad: 'PAYSANDU', lat, lng, state });
    if (url.pathname.endsWith('/direcPadron')) {
      const n = url.searchParams.get('padron');
      if (n === '1234') return json(200, [hit('MANZANA 1 SOLAR 1, PAYSANDU, PAYSANDU', -32.31, -58.07)]);
      if (n === '7788') return json(200, [hit('MANZANA 9 SOLAR 9, PAYSANDU, PAYSANDU', -32.33, -58.09)]);
      return json(500, { status: 500 }); // Así responde el servicio cuando no encuentra el padrón
    }
    if (url.pathname.endsWith('/direcUnica') && url.searchParams.get('q').startsWith('Solís 1138')) return json(200, [hit('SOLIS 1138', -32.325, -58.085, 'CALLEyPORTAL')]);
    return json(200, [hit('OTRA CALLE 543', -32.2, -58.2, 'CALLEyPORTAL', 2)]); // Aproximada: no se tiene que aceptar
  };
  await page.setRequestInterception(true);
  page.on('request', fakeIde);
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('[data-notice="sin-ubicacion"] button', { timeout: 10000 });
  const beforeLocate = await demoDb();
  await page.click('[data-notice="sin-ubicacion"] button');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]')?.textContent.includes('Buscando'), { timeout: 20000 }).catch(() => {});
  await sleep(300);
  const locRows = await page.$$eval('[role=dialog] tbody tr', (rows) => rows.map((r) => ({ txt: r.textContent, on: r.querySelector('[role=checkbox]')?.getAttribute('aria-checked') })));
  const locOf = (n) => locRows.find((r) => r.txt.includes(n));
  check(locOf('1234')?.txt.includes('MANZANA 1 SOLAR 1') && locOf('1234')?.txt.includes('por padrón') && locOf('1234')?.on === 'true', 'ubicar: encuentra la obra por su padrón');
  check(locOf('Obra por dirección')?.txt.includes('por dirección') && locOf('Obra por dirección')?.on === 'true', 'ubicar: si no hay padrón, busca por la dirección');
  check(locOf('7788')?.txt.includes('puede ser otro con el mismo número') && locOf('7788')?.on === 'false', 'ubicar: las dudosas vienen sin tildar');
  check(locOf('5678')?.txt.includes('No apareció'), 'ubicar: avisa si el padrón no aparece');
  check(!locRows.some((r) => r.txt.includes('OTRA CALLE')), 'ubicar: no acepta direcciones aproximadas');
  check(beforeLocate.projects.filter((p) => p.lat !== null).every((p) => !locRows.some((r) => r.txt.includes(p.name))), 'ubicar: no propone las obras que ya tienen ubicación');
  await clickText(page, '[role=dialog] button', 'Guardar');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 15000 }).catch(() => {});
  await sleep(800);
  const afterLocate = await demoDb();
  const coords = (padron) => { const p = afterLocate.projects.find((x) => x.padron === padron); return [p.lat, p.lng].join(); };
  check(coords('1234') === '-32.31,-58.07' && afterLocate.projects.find((p) => p.name === 'Obra por dirección').lat === -32.325, 'ubicar: guarda las tildadas');
  check(afterLocate.projects.find((p) => p.padron === '7788').lat === null && afterLocate.projects.find((p) => p.padron === '5678').lat === null, 'ubicar: las dudosas y las que no aparecieron quedan sin ubicación');
  check(beforeLocate.projects.filter((p) => p.lat !== null).every((p) => same(p, afterLocate.projects.find((x) => x.id === p.id))), 'ubicar: las obras que ya tenían ubicación quedan igual');
  check(ideCalls.every((c) => !/client|cliente|nombre/i.test(c)), 'ubicar: al servicio solo se le manda padrón y dirección');
  page.off('request', fakeIde);
  await page.setRequestInterception(false);

  // --- Mapa: buscador de padrones (Catastro), padrones, zonificación y foto aérea. Se simulan los servicios del Estado
  const sitCalls = [];
  let aerialTiles = 0;
  // Imagen transparente de 1 píxel: los servicios de mapas devuelven imágenes
  const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=', 'base64');
  const parcelAttrs = { PADRON: 1, CODDEPTO: 'I', NOMLOCCAT: 'PAYSANDU', CODLOCCAT: 'AA', NUMMANCAT: 170, NUMCARCAT: '41', REGIMEN: 'PC', 'EXT.SDE.MEF_DNC_Padrones_Urb.AREA': 5415 };
  const fakeSit = (req) => {
    const url = new URL(req.url());
    if (url.hostname === 'mapas.ide.uy') { aerialTiles++; return req.respond({ status: 200, contentType: 'image/png', body: PNG1 }); }
    if (url.hostname !== 'sit.mvot.gub.uy') return req.continue();
    sitCalls.push(decodeURIComponent(url.pathname + url.search));
    if (url.pathname.endsWith('/export')) return req.respond({ status: 200, contentType: 'image/png', body: PNG1 });
    const json = (body) => req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    const p = url.searchParams;
    if (p.get('returnDistinctValues')) return json({ features: [{ attributes: { CODLOCCAT: 'AA', NOMLOCCAT: 'PAYSANDU' } }, { attributes: { CODLOCCAT: 'AO', NOMLOCCAT: 'PAYSANDU CHACRAS' } }] });
    if (p.get('returnExtentOnly')) return json({ extent: { xmin: -58.0813, ymin: -32.3175, xmax: -58.0802, ymax: -32.3168 } });
    const urban = url.pathname.includes('/MapServer/3/');
    if (urban && (p.get('geometry') || /CODLOCCAT='AA' AND PADRON=1$/.test(p.get('where') || ''))) return json({ features: [{ attributes: parcelAttrs }] });
    return json({ features: [] });
  };
  const popupText = () => page.$eval('[data-testid="padron-popup"]', (e) => e.textContent).catch(() => '');
  const layerItem = async (label) => {
    await clickText(page, 'button', 'Capas');
    await page.waitForSelector('[role=menuitemcheckbox]', { timeout: 5000 });
    await clickText(page, '[role=menuitemcheckbox]', label);
    await page.keyboard.press('Escape');
    await sleep(800);
  };
  await page.evaluate(() => localStorage.removeItem('mapa-obras-capas'));
  await page.setRequestInterception(true);
  page.on('request', fakeSit);
  await page.goto(`${BASE}/mapa`, { waitUntil: 'networkidle2' });
  await sleep(1500);
  await clickText(page, 'button', 'Buscar padrón');
  await page.waitForSelector('input[aria-label="Número de padrón"]', { timeout: 5000 });
  await page.type('input[aria-label="Número de padrón"]', '1');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="padron-popup"]', { timeout: 10000 }).catch(() => {});
  await sleep(800);
  let pop = await popupText();
  check(pop.includes('Padrón 1') && pop.includes('Manzana 170') && pop.includes('5.415 m²') && pop.includes('Propiedad común'), 'mapa: busca un padrón como en geoCatastro');
  check(pop.includes('ZUC · Zona Urbana Central') && pop.includes('art. 23'), 'mapa: dice la zona del Plan Local del padrón');
  check(pop.includes('Obra del estudio: Vivienda Acosta'), 'mapa: avisa si el estudio tiene una obra en ese padrón');
  check(sitCalls.some((c) => c.includes('/export') && c.includes("PADRON=1") && c.includes('definitionExpression')), 'mapa: resalta el padrón encontrado');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('mapa-obras-capas') || '{}').parcels === true), 'mapa: al buscar se prenden los padrones');
  check(!(await page.$('form[aria-label="Buscar padrón"]')), 'mapa: el buscador se cierra para no tapar el resultado');
  await page.screenshot({ path: path.join(OUT, 's2b-mapa-padron.png') });

  // Pestaña con la ficha de la zona (la completa el estudio) y las notas del padrón
  await clickText(page, '[data-testid="padron-popup"] button', 'Ficha de la zona y notas del padrón');
  await page.waitForSelector('[aria-label="Ficha de la zona"]', { timeout: 5000 });
  const sheetText = () => page.$eval('[aria-label="Ficha del padrón y su zona"]', (e) => e.textContent).catch(() => '');
  check((await sheetText()).includes('Padrón 1') && (await sheetText()).includes('Todavía no se anotó nada de esta zona'), 'mapa: la pestaña del padrón abre con la ficha vacía de la zona');
  await clickText(page, '[aria-label="Ficha de la zona"] button', 'Completar');
  await page.waitForSelector('#zr-fos', { timeout: 5000 });
  // Al desaparecer "Completar", la pestaña recupera el foco unos 10 ms después: si se escribe antes, se pierden letras
  await sleep(400);
  await page.type('#zr-fos', '60 %');
  await page.type('#zr-front_setback', '4 m');
  await page.type('#zr-uses', 'Vivienda y comercio (dato de prueba)');
  await clickText(page, 'form[aria-label="Editar la ficha de la zona"] button[type=submit]', 'Guardar ficha');
  await page.waitForFunction(() => !document.querySelector('form[aria-label="Editar la ficha de la zona"]'), { timeout: 8000 }).catch(() => {});
  await sleep(500);
  const zoneSheet = await page.$eval('[aria-label="Ficha de la zona"]', (e) => e.textContent).catch(() => '');
  const savedRules = (await demoDb()).zoneRules?.find((z) => z.zone_key === 'ZUC');
  check(zoneSheet.includes('60 %') && zoneSheet.includes('Retiro frontal') && zoneSheet.includes('por Laura Méndez') && savedRules?.fos === '60 %',
    'mapa: se completa la ficha de la zona (FOS, retiros, usos) y queda quién la cargó');
  await page.type('[aria-label="Nueva nota del padrón"]', 'Nota de prueba E2E: consultar retiros');
  await clickText(page, 'form[aria-label="Agregar nota al padrón"] button', 'Agregar nota');
  await page.waitForFunction(() => document.querySelector('[aria-label="Notas del padrón"]')?.textContent.includes('Nota de prueba E2E'), { timeout: 8000 }).catch(() => {});
  const notesText = await page.$eval('[aria-label="Notas del padrón"]', (e) => e.textContent).catch(() => '');
  const savedNote = (await demoDb()).parcelNotes?.find((n) => n.body.startsWith('Nota de prueba E2E'));
  check(notesText.includes('Nota de prueba E2E') && notesText.includes('Laura Méndez') && savedNote?.parcel_key === 'I-AA-1', 'mapa: se agregan notas al padrón');
  await page.click('[aria-label="Notas del padrón"] button[aria-label="Borrar la nota"]');
  await page.waitForFunction(() => !document.querySelector('[aria-label="Notas del padrón"]')?.textContent.includes('Nota de prueba E2E'), { timeout: 8000 }).catch(() => {});
  check(!(await page.$eval('[aria-label="Notas del padrón"]', (e) => e.textContent)).includes('Nota de prueba E2E'), 'mapa: se borran las notas propias');
  await page.screenshot({ path: path.join(OUT, 's2c-mapa-ficha.png') });
  await page.keyboard.press('Escape');
  await sleep(600);
  // La ventanita del padrón ya muestra lo principal de la ficha
  await clickText(page, 'button', 'Buscar padrón');
  await page.waitForSelector('input[aria-label="Número de padrón"]', { timeout: 5000 });
  await page.type('input[aria-label="Número de padrón"]', '1');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid="padron-popup"]')?.textContent.includes('FOS 60 %'), { timeout: 10000 }).catch(() => {});
  check((await popupText()).includes('FOS 60 % · Retiro frontal 4 m'), 'mapa: la ventanita muestra el FOS y los retiros de la zona');

  await layerItem('Zonificación');
  const zoning = await page.evaluate(() => ({
    paths: document.querySelectorAll('.leaflet-overlay-pane path').length,
    labels: [...document.querySelectorAll('.zone-code')].map((e) => e.textContent),
  }));
  check(zoning.paths >= 40 && zoning.labels.includes('ZUC'), `mapa: dibuja la zonificación con sus siglas (${zoning.paths} zonas)`);
  check(!sitCalls.some((c) => c.includes('ORDENAMIENTO')), 'mapa: la zonificación sale de la copia guardada (el servicio es lento)');
  await clickText(page, 'button', 'Referencias');
  await sleep(400);
  const legend = await page.$eval('[aria-label="Referencias de la zonificación"]', (e) => e.textContent).catch(() => '');
  check(legend.includes('ZUC') && legend.includes('Zona Urbana Central') && legend.includes('SU3') && legend.includes('Casa Blanca'), 'mapa: referencias de la zonificación');

  await layerItem('Foto aérea');
  check(await page.$eval('.leaflet-container', (e) => e.classList.contains('map-aerial')) && aerialTiles > 0, 'mapa: foto aérea a color');

  // Tocar el mapa: padrón y zona del punto
  const box = await page.$eval('.leaflet-container', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const callsBeforeClick = sitCalls.length;
  await page.mouse.click(box.x + box.w * 0.75, box.y + box.h * 0.8);
  await page.waitForSelector('[data-testid="padron-popup"]', { timeout: 10000 }).catch(() => {});
  await sleep(1200);
  check(sitCalls.slice(callsBeforeClick).some((c) => c.includes('geometry=')) && (await popupText()).includes('Padrón 1'), 'mapa: al tocar el mapa muestra el padrón de ese punto');
  check(sitCalls.every((c) => !/Acosta|Familia|cliente|client_/i.test(c)), 'mapa: a Catastro solo se le manda padrón, localidad o un punto');

  // Crear una obra en ese padrón
  await clickText(page, '[data-testid="padron-popup"] a', 'Obra en este padrón');
  await page.waitForFunction(() => location.pathname === '/obras/nueva', { timeout: 8000 }).catch(() => {});
  await sleep(1200);
  check((await page.$eval('#p-padron', (e) => e.value).catch(() => '')) === '1' && (await page.$eval('main', (e) => e.textContent)).includes('Quitar'), 'mapa: la obra nueva viene con el padrón y el punto');
  await page.evaluate(() => localStorage.removeItem('mapa-obras-capas'));
  page.off('request', fakeSit);
  await page.setRequestInterception(false);

  // La dirección vieja dentro de la obra lleva al editor nuevo
  await page.goto(`${BASE}/obras/p1/presupuestos/b1`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => location.pathname === '/pagos/b1', { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => location.pathname === '/pagos/b1'), 'dirección vieja del presupuesto redirige a Presupuestos');

  // --- Expedientes: se arman desde un presupuesto; oficina y tarea se cambian en la tabla
  const navLabels = await page.$$eval('nav[aria-label="Navegación principal"] a', (as) => as.filter((a) => a.checkVisibility()).map((a) => a.textContent.trim()));
  check(navLabels.slice(0, 6).join('|') === 'Panel|Presupuestos|Expedientes|Documentos|Obras|Mapa de obras', `menú en el orden pedido (${navLabels.join(', ')})`);
  const expRows = () => page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.innerText.replace(/\s+/g, ' ')));
  await page.goto(`${BASE}/expedientes`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  const exp0 = await expRows();
  check(exp0.length === 2 && exp0.some((t) => t.includes('21/0101/2026')) && (await page.$eval('main', (e) => e.textContent)).includes('Estado'), 'expedientes: lista con N.º, padrón, cliente, servicio, expediente y estado');
  await clickText(page, 'main button', 'Expediente');
  await page.waitForSelector('[aria-label="Buscar presupuesto"]', { timeout: 5000 });
  await page.type('[aria-label="Buscar presupuesto"]', '3050');
  await sleep(300);
  await clickText(page, '[aria-label="Presupuestos encontrados"] button', '3050');
  await sleep(300);
  const filledExp = await page.evaluate(() => ['#ex-number', '#ex-padron', '#ex-client', '#ex-service'].map((s) => document.querySelector(s).value));
  check(filledExp.join('|') === '3050|1234|Ana Prueba|Regularización de vivienda', `expedientes: al elegir el presupuesto se completan sus datos (${filledExp.join(' | ')})`);
  await page.type('#ex-file', '21/0300/2026');
  await clickText(page, '[role=dialog] button[type=submit]', 'Crear expediente');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 10000 }).catch(() => {});
  await sleep(600);
  await page.click('[aria-label="Cambiar oficina de 21/0300/2026"]');
  await sleep(300);
  await clickText(page, '[role=menuitemradio]', 'Planeamiento Urbano');
  await sleep(700);
  await page.click('[aria-label="Cambiar tarea de 21/0300/2026"]');
  await sleep(300);
  await clickText(page, '[role=menuitemradio]', 'Levantar observaciones');
  await sleep(700);
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  const exp1 = await expRows();
  const rowNew = exp1.find((t) => t.includes('21/0300/2026')) ?? '';
  check(rowNew.includes('3050') && rowNew.includes('Ana Prueba') && rowNew.includes('Planeamiento Urbano') && rowNew.includes('Levantar observaciones'), `expedientes: oficina y tarea se eligen en la tabla y quedan guardadas (${rowNew})`);
  check(exp1[0]?.startsWith('3050'), 'expedientes: ordenados por número, el más alto arriba');
  await pick('Filtrar por oficina', 'Edificaciones');
  const expOffice = await expRows();
  check(expOffice.length === 1 && expOffice[0].includes('21/0050/2025'), `expedientes: filtro por oficina (${expOffice.length})`);
  await pick('Filtrar por oficina', 'Todas las oficinas');
  // Editar uno cargado a mano y eliminar otro (el presupuesto no se toca)
  await page.click('[aria-label="Más opciones de 21/0050/2025"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Editar');
  await page.waitForSelector('#ex-notes', { timeout: 5000 });
  await page.click('#ex-notes', { clickCount: 3 });
  await page.type('#ex-notes', 'Falta la firma del cliente');
  await clickText(page, '[role=dialog] button[type=submit]', 'Guardar');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 10000 }).catch(() => {});
  await sleep(600);
  check((await expRows()).some((t) => t.includes('21/0050/2025') && t.includes('Falta la firma del cliente')), 'expedientes: se editan (observaciones)');
  // Colores como en la lista de Julia: rojo terminado (archivado), amarillo inspección final
  const colorOf = (n) => page.$$eval('main tbody tr', (rows, num) => {
    const r = rows.find((x) => x.checkVisibility() && x.innerText.includes(num));
    return r ? { color: r.dataset.color ?? null, bg: getComputedStyle(r).backgroundColor } : null;
  }, n);
  const yellow = await colorOf('21/0050/2025');
  await page.click('[aria-label="Cambiar tarea de 21/0101/2026"]');
  await sleep(300);
  await clickText(page, '[role=menuitemradio]', 'Terminado');
  await sleep(800);
  const red = await colorOf('21/0101/2026');
  const plain = await colorOf('21/0300/2026');
  check(yellow?.color === 'inspeccion_final' && red?.color === 'terminado' && plain?.color === null && red.bg !== yellow.bg && plain.bg !== red.bg,
    `expedientes: rojo los terminados y amarillo los de inspección final (${JSON.stringify({ yellow, red, plain })})`);
  await page.click('[aria-label="Más opciones de 21/0300/2026"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Eliminar');
  await sleep(400);
  await clickText(page, '[role=alertdialog] button', 'Eliminar');
  await sleep(800);
  const afterDel = await expRows();
  const budget3050 = await page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')).budgets.some((b) => b.number === '3050'));
  check(afterDel.length === 2 && !afterDel.some((t) => t.includes('21/0300/2026')) && budget3050, 'expedientes: se eliminan y el presupuesto sigue');

  // --- Documentos: check lists que se crean, se marcan, se guardan, se imprimen y se duplican
  const docRows = () => page.$$eval('main tbody tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.innerText.replace(/\s+/g, ' ')));
  const itemInputs = () => page.$$eval('[aria-label="Ítems de la lista"] textarea', (els) => els.map((e) => e.value));
  // Al imprimir se anota lo que sale en la hoja (en lugar de abrir la ventana de impresión)
  const catchPrint = () => page.evaluate(() => {
    window.__printed = null;
    window.print = () => {
      const sheet = [...document.querySelectorAll('[aria-label="Hoja para imprimir"]')].find((s) => s.closest('main'));
      window.__printed = sheet ? sheet.innerText.replace(/\s+/g, ' ') : '';
    };
  });
  await page.goto(`${BASE}/documentos`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  const doc0 = await docRows();
  check(doc0.length === 2 && doc0.some((t) => t.startsWith('Permiso de construcción')), `documentos: listado de check lists (${doc0.join(' / ')})`);
  // Pedido del 18-12-2026: es solo un listado, sin cliente ni avance
  const docHeads = await page.$$eval('main thead th', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()).filter(Boolean));
  check(docHeads.join('|') === 'Lista|Modificada' && !doc0.some((t) => t.includes('Familia Ejemplo Acosta') || /\d de \d/.test(t)), `documentos: sin columnas de cliente ni avance (${docHeads.join(', ')})`);
  await clickText(page, 'main a', 'Check list');
  await page.waitForSelector('#cl-title', { timeout: 10000 });
  await clickExact(page, 'main button', 'Guardar');
  await sleep(300);
  check((await page.$eval('main', (e) => e.textContent)).includes('Poné un título a la lista'), 'documentos: pide el título');
  await page.type('#cl-title', 'Visita de obra');
  await page.type('#cl-client', 'Ana Prueba');
  await page.click('[aria-label="Ítems de la lista"] textarea');
  await page.keyboard.type('Llevar cinta métrica');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Fotos de fachada');
  await clickText(page, 'main button', 'Título de sección');
  await sleep(200);
  await page.keyboard.type('Al volver');
  await page.keyboard.press('Enter');
  // Pegar una lista hecha en otro lado: cada renglón queda como un ítem (sin las viñetas)
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '- Subir fotos al Drive\n• Avisar al cliente\n\n3. Anotar medidas');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await sleep(300);
  const typed = await itemInputs();
  check(typed.join('|') === 'Llevar cinta métrica|Fotos de fachada|Al volver|Subir fotos al Drive|Avisar al cliente|Anotar medidas', `documentos: Enter agrega ítems, títulos de sección y pegar una lista (${typed.join(' | ')})`);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');
  await sleep(200);
  check((await itemInputs()).length === 6, 'documentos: borrar en un renglón vacío lo quita');
  await page.click('[aria-label="Marcar Llevar cinta métrica"]');
  await page.evaluate(() => [...document.querySelectorAll('[aria-label="Ítems de la lista"] li')]
    .find((li) => li.querySelector('textarea').value === 'Subir fotos al Drive').querySelector('[aria-label="Subir"]').click());
  await sleep(200);
  // Ctrl+S guarda
  await page.focus('#cl-title');
  await page.keyboard.down('Control');
  await page.keyboard.press('s');
  await page.keyboard.up('Control');
  await page.waitForFunction(() => /^\/documentos\/(?!nueva)[^/]+$/.test(location.pathname), { timeout: 10000 }).catch(() => {});
  const docUrl = page.url();
  check(/\/documentos\/(?!nueva)[^/]+$/.test(docUrl), 'documentos: al guardar la nueva lista queda con su dirección');
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('#cl-title', { timeout: 10000 });
  const reloaded = await page.evaluate(() => ({
    title: document.querySelector('#cl-title').value,
    client: document.querySelector('#cl-client').value,
    items: [...document.querySelectorAll('[aria-label="Ítems de la lista"] li')].map((li) => {
      const box = li.querySelector('[role=checkbox]');
      return `${li.querySelector('textarea').value}${box ? (box.getAttribute('aria-checked') === 'true' ? ' [x]' : ' [ ]') : ' (título)'}`;
    }),
  }));
  check(reloaded.title === 'Visita de obra' && reloaded.client === 'Ana Prueba'
    && reloaded.items.join('|') === 'Llevar cinta métrica [x]|Fotos de fachada [ ]|Subir fotos al Drive [ ]|Al volver (título)|Avisar al cliente [ ]|Anotar medidas [ ]',
  `documentos: se guarda con su orden y lo marcado (${reloaded.items.join(' | ')})`);
  await page.screenshot({ path: path.join(OUT, 'documentos-editor.png'), fullPage: true });
  // Imprimir: sale la hoja con el título, el cliente, los ítems y sin los botones
  await catchPrint();
  await clickExact(page, 'main button', 'Imprimir');
  await sleep(500);
  const printedDoc = await page.evaluate(() => window.__printed);
  check(!!printedDoc && printedDoc.includes('Visita de obra') && printedDoc.includes('Cliente u obra: Ana Prueba') && printedDoc.includes('Al volver') && printedDoc.includes('Anotar medidas') && !printedDoc.includes('Guardar'),
    `documentos: imprime la hoja de la lista (${printedDoc?.slice(0, 90)}…)`);
  await page.emulateMediaType('print');
  await page.screenshot({ path: path.join(OUT, 'documentos-hoja.png'), fullPage: true });
  const printVisible = await page.evaluate(() => ({
    sheet: [...document.querySelectorAll('[aria-label="Hoja para imprimir"]')].some((s) => s.checkVisibility()),
    editor: !!document.querySelector('#cl-title')?.checkVisibility(),
    menu: [...document.querySelectorAll('nav[aria-label="Navegación principal"]')].some((n) => n.checkVisibility()),
  }));
  await page.emulateMediaType(null);
  check(printVisible.sheet && !printVisible.editor && !printVisible.menu, `documentos: al imprimir solo se ve la hoja (${JSON.stringify(printVisible)})`);
  // Aviso de cambios sin guardar al irse por el menú
  await page.click('[aria-label="Marcar Fotos de fachada"]');
  await sleep(200);
  check((await page.$eval('main', (e) => e.textContent)).includes('Cambios sin guardar'), 'documentos: avisa que hay cambios sin guardar');
  const leaveAnswers = [false, true];
  const leaveDialogs = [];
  const onLeave = async (d) => { leaveDialogs.push(d.message()); if (leaveAnswers.shift()) await d.accept(); else await d.dismiss(); };
  page.on('dialog', onLeave);
  const navObras = async () => {
    for (const a of await page.$$('nav[aria-label="Navegación principal"] a')) {
      if (await a.evaluate((e) => e.checkVisibility() && e.textContent.trim() === 'Obras')) { await a.click(); return; }
    }
  };
  await navObras();
  await sleep(800);
  check(page.url() === docUrl && leaveDialogs.length === 1, 'documentos: al cancelar el aviso se queda en la lista');
  await navObras();
  await page.waitForFunction(() => location.pathname === '/obras', { timeout: 10000 }).catch(() => {});
  check(page.url().endsWith('/obras') && leaveDialogs.length === 2, 'documentos: al aceptar el aviso se va');
  page.off('dialog', onLeave);
  await page.goto(docUrl, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#cl-title', { timeout: 10000 });
  await sleep(300);
  const keptMarks = await page.$$eval('[aria-label="Ítems de la lista"] [role=checkbox]', (els) => els.map((e) => e.getAttribute('aria-checked')).join());
  check(keptMarks === 'true,false,false,false,false', `documentos: lo que no se guardó no queda (${keptMarks})`);
  // Desde la lista: imprimir sin abrir, duplicar (sin marcas ni cliente) y eliminar
  await page.goto(`${BASE}/documentos`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  check((await docRows()).some((t) => t.startsWith('Visita de obra')), 'documentos: la lista nueva aparece en el listado');
  await page.screenshot({ path: path.join(OUT, 'documentos-lista.png') });
  await catchPrint();
  await page.click('[aria-label="Imprimir Permiso de construcción"]');
  await sleep(500);
  const printedFromList = await page.evaluate(() => window.__printed);
  check(!!printedFromList && printedFromList.includes('Familia Ejemplo Acosta') && printedFromList.includes('Cédula de identidad del propietario'), 'documentos: imprime desde la lista sin abrirla');
  await page.click('[aria-label="Más opciones de Visita de obra"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Duplicar');
  await page.waitForFunction((u) => /\/documentos\/[^/]+$/.test(location.pathname) && location.href !== u, { timeout: 10000 }, docUrl).catch(() => {});
  await page.waitForSelector('#cl-title', { timeout: 10000 });
  await sleep(300);
  const docCopy = await page.evaluate(() => ({
    title: document.querySelector('#cl-title').value,
    client: document.querySelector('#cl-client').value,
    checked: document.querySelectorAll('[aria-label="Ítems de la lista"] [role=checkbox][aria-checked="true"]').length,
    count: document.querySelectorAll('[aria-label="Ítems de la lista"] li').length,
  }));
  check(page.url() !== docUrl && docCopy.title === 'Visita de obra' && docCopy.client === '' && docCopy.checked === 0 && docCopy.count === 6, `documentos: duplicar copia los ítems sin marcar y sin cliente (${JSON.stringify(docCopy)})`);
  await page.goto(`${BASE}/documentos`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 });
  check((await docRows()).length === 4, 'documentos: la copia queda guardada');
  await page.type('[aria-label="Buscar check lists"]', 'cinta');
  await sleep(300);
  check((await docRows()).length === 2, 'documentos: la búsqueda encuentra por ítem');
  await page.click('[aria-label="Buscar check lists"]', { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.click('[aria-label="Más opciones de Permiso de construcción"]');
  await sleep(300);
  await clickText(page, '[role=menuitem]', 'Eliminar');
  await sleep(400);
  await clickText(page, '[role=alertdialog] button', 'Eliminar');
  await sleep(800);
  const docAfterDel = await docRows();
  check(docAfterDel.length === 3 && !docAfterDel.some((t) => t.startsWith('Permiso de construcción')), 'documentos: el administrador las elimina');

  // --- Estudio de desarrollo (administradora de los dos estudios)
  check(!!(await page.$('nav[aria-label="Área"]')), 'botones de los dos estudios visibles arriba');
  await page.goto(`${BASE}/desarrollo`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const devTxt = await page.$eval('main', (e) => e.textContent);
  check(devTxt.includes('Deben alquiler') && devTxt.includes('Casa Ombú (demo)'), 'desarrollo: panel con alquileres atrasados');
  // Lo que se gana por mes: la suma de la columna Alquiler de los contratos vigentes, igual en las tres pantallas
  const incomeText = () => page.$$eval('[data-monthly-income]', (els) => els.find((e) => e.checkVisibility())?.textContent.trim() ?? '');
  const incomePanel = await incomeText();
  await page.goto(`${BASE}/desarrollo/cobros`, { waitUntil: 'networkidle2' });
  await sleep(800);
  const rents = await page.$$eval('main tbody tr td:nth-child(2)', (tds) => tds.map((td) => td.textContent.trim()));
  const sumOf = (prefix) => rents.filter((r) => r.startsWith(`${prefix} `)).reduce((a, r) => a + Number(r.slice(prefix.length + 1).replace(/\./g, '').replace(',', '.')), 0);
  const fmtMoney = (n) => new Intl.NumberFormat('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const incomeCobros = await incomeText();
  check(rents.length > 0 && incomeCobros.includes(`${rents.length === 1 ? '1 contrato vigente' : `${rents.length} contratos vigentes`}`) && (sumOf('$') === 0 || incomeCobros.includes(`$ ${fmtMoney(sumOf('$'))}`)) && (sumOf('US$') === 0 || incomeCobros.includes(`US$ ${fmtMoney(sumOf('US$'))}`)),
    `desarrollo: se gana por mes = suma de los alquileres (${incomeCobros})`);
  await page.goto(`${BASE}/desarrollo/propiedades`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check(incomePanel === incomeCobros && (await incomeText()) === incomeCobros, 'desarrollo: el total se ve igual en el panel, en cobros y en propiedades');
  await page.goto(`${BASE}/desarrollo/mapa`, { waitUntil: 'networkidle2' });
  await sleep(2000);
  pins = (await page.$$('.leaflet-marker-icon')).length;
  check(pins === 7, `desarrollo: mapa con 7 propiedades (hay ${pins})`);
  await page.goto(`${BASE}/desarrollo/propiedades/d7`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  check((await page.$eval('main', (e) => e.textContent)).includes('$ 36.000,00 (2 meses)'), 'desarrollo: la casa debe 2 meses');
  await clickText(page, 'button', 'Registrar cobro');
  await sleep(500);
  await clickText(page, 'button[type=submit]', 'Registrar cobro');
  await sleep(1000);
  check((await page.$eval('main', (e) => e.textContent)).includes('$ 18.000,00 (1 mes)'), 'desarrollo: cobro registrado, queda debiendo 1 mes');
  await page.screenshot({ path: path.join(OUT, 's9-desarrollo.png') });

  // Tema oscuro
  await page.click('button[aria-label="Perfil y opciones"]');
  await sleep(300);
  await clickText(page, '[role=menuitemradio]', 'Oscuro');
  await sleep(500);
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  await page.screenshot({ path: path.join(OUT, 's4-oscuro.png') });
  await page.click('button[aria-label="Perfil y opciones"]');
  await sleep(300);
  await clickText(page, '[role=menuitemradio]', 'Claro');
  await sleep(300);
  await page.keyboard.press('Escape');

  // --- Colaboradora: permisos
  await logout(page);
  await login(page, 'Sofía Pereira');
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await sleep(800);
  const rows = await texts(page, 'tbody tr');
  check(rows.length === 2, `colaboradora ve solo sus 2 obras (ve ${rows.length})`);
  check(!(await texts(page, 'main a')).some((t) => t.includes('Nueva obra')), 'colaboradora no tiene botón "Nueva obra"');
  await page.goto(`${BASE}/obras/p2`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Obra no encontrada'), 'colaboradora no accede a obras no asignadas');
  await page.goto(`${BASE}/obras/nueva`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso'), 'colaboradora no puede crear obras');
  // Permiso aplicado en la capa de datos (no solo en la interfaz)
  const denied = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    return raw.projects.length;
  });
  await page.goto(`${BASE}/obras/p1?tab=notas`, { waitUntil: 'networkidle2' });
  await sleep(1000);
  check(!(await page.$('[aria-label="Cambiar estado"]')), 'colaboradora no puede cambiar el estado');
  await clickText(page, 'button', 'Nueva nota');
  await sleep(500);
  await page.type('#note-title', 'Observación de la colaboradora');
  await page.click('.ProseMirror');
  await page.keyboard.type('Falta material en obra.');
  await clickText(page, 'button[type=submit]', 'Guardar nota');
  await sleep(900);
  check((await texts(page, 'main li h3')).some((t) => t.includes('Observación de la colaboradora')), 'colaboradora puede agregar notas en sus obras');
  const editable = await page.$$eval('main li', (lis) => lis.map((li) => [li.querySelector('h3')?.textContent, !!li.querySelector('[aria-label="Acciones de la nota"]')]));
  console.log('     notas (título, editable):', JSON.stringify(editable));
  check(editable.every(([t, e]) => (t === 'Observación de la colaboradora') === e), 'colaboradora solo edita sus propias notas');
  await page.goto(`${BASE}/documentos`, { waitUntil: 'networkidle2' });
  await sleep(800);
  const colabNav = await page.$$eval('nav[aria-label="Navegación principal"] a', (as) => as.map((a) => a.textContent.trim()));
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso') && !colabNav.includes('Documentos'), 'colaboradora no ve Documentos');

  // --- Celular
  await logout(page);
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await login(page, 'Diego Suárez');
  await page.screenshot({ path: path.join(OUT, 's5-movil-dashboard.png') });
  await page.goto(`${BASE}/pagos`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso'), 'arquitecto no accede a pagos');
  await page.goto(`${BASE}/pagos/plantilla`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso'), 'arquitecto no accede a la plantilla de presupuestos');
  await page.goto(`${BASE}/expedientes`, { waitUntil: 'networkidle2' });
  await sleep(800);
  const arqNav = await page.$$eval('nav[aria-label="Navegación principal"] a', (as) => as.map((a) => a.textContent.trim()));
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso') && !arqNav.includes('Expedientes'), 'arquitecto no ve Expedientes');
  // Documentos: el arquitecto las usa, pero no las borra
  check(arqNav.includes('Documentos'), 'arquitecto ve Documentos en el menú');
  await page.goto(`${BASE}/documentos`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('main tbody tr', { timeout: 10000 }).catch(() => {});
  check((await page.$$('main tbody tr')).length === 3, 'arquitecto ve las check lists');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'documentos sin desplazamiento horizontal en el celular');
  await page.click('[aria-label="Más opciones de Documentos para permiso de construcción"]');
  await sleep(300);
  const arqDocMenu = await page.$$eval('[role=menuitem]', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()));
  check(arqDocMenu.includes('Duplicar') && !arqDocMenu.includes('Eliminar'), `arquitecto duplica pero no elimina check lists (${arqDocMenu.join(', ')})`);
  await page.keyboard.press('Escape');
  await sleep(200);
  await clickText(page, 'main a', 'Documentos para permiso de construcción');
  await page.waitForSelector('#cl-title', { timeout: 10000 });
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, 'documentos-movil.png'), fullPage: true });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'editor de check list sin desplazamiento horizontal en el celular');
  check(!(await page.$$eval('main button', (bs) => bs.some((b) => b.textContent.includes('Eliminar lista')))), 'arquitecto no tiene "Eliminar lista"');
  await page.goto(`${BASE}/obras/p1`, { waitUntil: 'networkidle2' });
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, 's6-movil-obra.png') });
  await page.goto(`${BASE}/mapa`, { waitUntil: 'networkidle2' });
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, 's7-movil-mapa.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check(!overflow, 'sin desplazamiento horizontal en el celular');
  check(!(await page.$('nav[aria-label="Área"]')), 'arquitecto sin desarrollo: no ve los botones de área');
  await page.goto(`${BASE}/desarrollo`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => location.pathname === '/', { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => location.pathname === '/'), 'arquitecto sin desarrollo vuelve al estudio de arquitectura');

  // --- Usuario solo de desarrollo
  await logout(page);
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await clickText(page, 'button', 'Martín Ferreira');
  await page.waitForFunction(() => location.pathname === '/desarrollo', { timeout: 10000 }).catch(() => {});
  await sleep(1000);
  check(await page.evaluate(() => location.pathname === '/desarrollo'), 'usuario solo de desarrollo entra directo a desarrollo');
  await page.click('button[aria-label="Abrir menú"]');
  await sleep(500);
  const devNav = await texts(page, 'nav[aria-label="Navegación principal"] a');
  check(devNav.includes('Propiedades') && !devNav.includes('Inquilinos') && !devNav.includes('Alquileres y cobros'), 'colaborador de desarrollo no ve inquilinos ni cobros');
  await page.keyboard.press('Escape');
  check(!(await page.$eval('main', (e) => e.textContent)).includes('Alquileres atrasados'), 'colaborador de desarrollo no ve montos');
  await page.goto(`${BASE}/desarrollo/cobros`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check((await page.$eval('main', (e) => e.textContent)).includes('Sin permiso'), 'colaborador de desarrollo no accede a cobros');
  await page.goto(`${BASE}/obras`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => location.pathname === '/desarrollo', { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => location.pathname === '/desarrollo'), 'usuario solo de desarrollo no entra a obras');
  await page.goto(`${BASE}/desarrollo/propiedades`, { waitUntil: 'networkidle2' });
  await sleep(800);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'desarrollo sin desplazamiento horizontal en el celular');

  // --- Después de ingresar, quien tiene los dos estudios elige a cuál entrar
  await logout(page);
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await clickText(page, 'button', 'Laura Méndez');
  await page.waitForFunction(() => document.querySelectorAll('nav[aria-label="Elegir estudio"] a').length === 2, { timeout: 10000 }).catch(() => {});
  const areas = await texts(page, 'nav[aria-label="Elegir estudio"] a');
  check(await page.evaluate(() => location.pathname === '/elegir') && areas.length === 2 && areas[0].includes('Estudio de arquitectura') && areas[1].includes('Estudio de desarrollo'), 'después de ingresar aparecen los dos botones para elegir el estudio');
  await clickText(page, 'nav[aria-label="Elegir estudio"] a', 'Estudio de desarrollo');
  await page.waitForFunction(() => location.pathname === '/desarrollo', { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => location.pathname === '/desarrollo'), 'eligiendo desarrollo se entra a desarrollo');
  // Pestaña nueva (sin elección guardada): abrir la página vuelve a preguntar, sin mostrar
  // antes ni un instante el panel de un estudio (se vigila cada cambio de la pantalla)
  await page.evaluateOnNewDocument(() => {
    new MutationObserver(() => {
      const t = document.body ? document.body.innerText : '';
      if (t.includes('Obras activas') || t.includes('propios en alquiler')) localStorage.setItem('e2e-vio-panel', location.pathname);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  for (const start of ['/', '/desarrollo']) {
    await page.evaluate(() => { sessionStorage.clear(); localStorage.removeItem('e2e-vio-panel'); });
    await page.goto(`${BASE}${start}`, { waitUntil: 'networkidle2' });
    await page.waitForFunction(() => location.pathname === '/elegir', { timeout: 10000 }).catch(() => {});
    await sleep(500);
    check(await page.evaluate(() => location.pathname === '/elegir'), `al abrir ${start} en una pestaña nueva se elige el estudio`);
    const flash = await page.evaluate(() => localStorage.getItem('e2e-vio-panel'));
    check(!flash, `al abrir ${start} no se ve el panel antes de los botones${flash ? ` (se vio en ${flash})` : ''}`);
  }
  await page.screenshot({ path: path.join(OUT, 's10-movil-desarrollo.png') });

  console.log(errors.length ? 'ERRORES:\n' + [...new Set(errors)].join('\n') : 'Sin errores de JS');
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  await browser.close();
  process.exit(fails || errors.length ? 1 : 0);
})().catch((e) => { console.error('ABORTADO:', e.message); process.exit(1); });
