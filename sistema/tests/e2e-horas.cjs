// Horas de trabajo: el calendario para marcar horas por presupuesto, con color, costo y conteo, en MODO DEMOSTRACIÓN.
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

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1440, height: 1000 });

  const visible = async (selector, text = '') => {
    for (const h of await page.$$(selector)) {
      if (await h.evaluate((e, t) => e.checkVisibility() && e.textContent.includes(t), text)) return h;
    }
    return null;
  };
  async function click(selector, text = '') {
    const h = await visible(selector, text);
    if (!h) throw new Error(`No encontré ${selector} con "${text}"`);
    await h.click();
    await sleep(350);
  }
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('estudio-demo-db-v1')));
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const text = async (selector) => clean(await page.$$eval(selector, (els) => els.filter((e) => e.checkVisibility()).map((e) => e.innerText).join(' ')));
  const login = async (who) => {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
    await click('button', who);
    await page.waitForFunction(() => location.pathname !== '/login', { timeout: 10000 });
    await page.evaluate(() => sessionStorage.setItem('estudio-area-elegida', '1'));
    await sleep(400);
  };
  const open = async (url = '/horas') => {
    await page.goto(BASE + url, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-slot=work-grid]', { timeout: 10000 });
    await sleep(500);
  };
  /** Punto de la pantalla de un día y un horario (en minutos) */
  const at = (day, min) => page.$eval(`[data-slot=work-grid] [data-day="${day}"]`, (e, m) => {
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + (m / 60) * 48 + 3 };
  }, min);
  /** Arrastra desde un horario hasta otro; el último cuarto de hora incluido termina en `to` */
  async function drag(day, from, to, peek) {
    const a = await at(day, from);
    const b = await at(day, to - 15);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    if (peek) await peek();
    await page.mouse.up();
    await sleep(500);
  }
  const blocks = (day) => page.$$eval(`[data-slot=work-grid] [data-day="${day}"] [data-block]`, (els) => els.map((e) => ({
    id: e.dataset.block, text: e.innerText.replace(/\s+/g, ' ').trim(), label: e.getAttribute('aria-label'), bg: getComputedStyle(e).backgroundColor, h: Math.round(e.getBoundingClientRect().height),
  })));
  const count = () => page.$$eval('[aria-label="Conteo de horas"] tbody tr, [aria-label="Conteo de horas"] tfoot tr', (rows) => rows.filter((r) => r.checkVisibility()).map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
  const head = () => text('main h1 + p');
  async function pick(label, option) {
    await click(`[aria-label="${label}"]`);
    const h = await visible('[role=option]', option);
    if (!h) throw new Error(`No está la opción "${option}" en ${label}`);
    // La lista de horarios es larga y se acomoda al correrla: se espera a que quede quieta
    await h.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(300);
    await h.click();
    await sleep(350);
  }
  async function budgetInBar(query) {
    await click('[aria-label="Presupuesto para marcar"] button', 'presupuesto');
    await page.type('[data-slot=popover-content] input', query);
    await sleep(250);
    await click('[data-slot=popover-content] [role=option]');
  }
  const type = async (selector, value) => {
    await page.click(selector, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type(selector, value);
  };

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await login('Laura Méndez');
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('estudio-demo-db-v1'));
    const b = d.budgets[0];
    d.budgets.push({ ...b, id: 'h2', number: '2120', client_name: 'Ana Prueba', service: 'Regularización', project_id: null, status: 'en_ejecucion', price: 20000, currency: 'UYU' });
    localStorage.setItem('estudio-demo-db-v1', JSON.stringify(d));
  });

  // --- Vacío
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await sleep(500);
  const nav = await page.$$eval('aside nav a', (as) => as.map((a) => a.textContent.trim()));
  check(nav.slice(0, 7).join('|') === 'Panel|Presupuestos|Expedientes|Documentos|Obras|Mapa de obras|Clientes' && nav[7] === 'Horas de trabajo', `en el menú, después de lo que ya estaba (${nav.join(', ')})`);
  await click('aside nav a', 'Horas de trabajo');
  await page.waitForSelector('[data-slot=work-grid]', { timeout: 10000 });
  await sleep(500);
  const days = await page.$$eval('[data-slot=work-grid] [data-day]', (els) => els.map((e) => e.dataset.day));
  const TODAY = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [mon, tue, wed] = days;
  check(days.length === 7 && days.includes(TODAY) && new Date(`${mon}T12:00`).getDay() === 1, `muestra la semana de hoy, de lunes a domingo (${mon} a ${days[6]})`);
  check((await head()) === 'Laura Méndez · 0 h esta semana' && (await text('[aria-label="Conteo de horas"]')).includes('no tiene horas marcadas esta semana'), `arranca con quien entró y sin horas (${await head()})`);

  // --- Pintar con un presupuesto
  await budgetInBar('2094');
  let live = '';
  await drag(mon, 9 * 60, 11 * 60 + 30, async () => { live = await text('[data-slot=work-grid] .pointer-events-none'); });
  check(live === '9:00 – 11:30 · 2 h 30 min', `mientras se arrastra dice el horario (${live})`);
  const b1 = (await blocks(mon))[0];
  const d1 = await db();
  check(b1?.text === '2094 · Familia Ejemplo Acosta 9:00 – 11:30' && b1.h === 119, `al soltar queda marcado, con el presupuesto y el horario (${b1?.text})`);
  check(d1.workHours.length === 1 && d1.workHours[0].person === 'Laura Méndez' && d1.workHours[0].work_date === mon && d1.workHours[0].start_min === 540 && d1.workHours[0].end_min === 690 && d1.workHours[0].hourly_cost === null, 'se guarda con la persona, el día y el horario');
  check((await count())[0].includes('2 h 30 min sin costo'), `sin costo puesto, el conteo lo avisa (${(await count())[0]})`);

  // Costo por hora: lo toman las horas que no tenían
  await click('main button', 'Costo por hora');
  check((await text('[role=dialog]')).includes('Diego Suárez'), 'costo por hora: están las personas del estudio');
  await type('[aria-label="Costo por hora de Laura Méndez"]', '800');
  await click('[role=dialog] button', 'Guardar');
  await sleep(500);
  check((await head()) === 'Laura Méndez · 2 h 30 min esta semana · $ 2.000' && !!(await visible('main button', '$ 800 la hora')), `2 h 30 min a $ 800 son $ 2.000 (${await head()})`);

  // No se pisa lo que ya está: el arrastre frena en el borde
  await drag(mon, 8 * 60, 10 * 60);
  const m2 = await blocks(mon);
  check(m2.length === 2 && m2.some((b) => b.text.includes('8:00 – 9:00')), `arrastrando sobre algo marcado frena en el borde (${m2.map((b) => b.text).join(' | ')})`);
  await click('[data-sonner-toast] button', 'Deshacer');
  await sleep(500);
  check((await blocks(mon)).length === 1, '"Deshacer" lo saca');
  await drag(mon, 10 * 60, 12 * 60);
  check((await blocks(mon)).length === 1, 'arrastrando desde algo marcado no se agrega nada');
  if (await visible('[role=dialog]')) { await page.keyboard.press('Escape'); await sleep(300); }

  // --- Otro presupuesto, otro color
  await budgetInBar('ana');
  await drag(tue, 14 * 60, 16 * 60);
  const b2 = (await blocks(tue))[0];
  const colors = (await db()).workColors;
  check(b2.text.startsWith('2120 · Ana Prueba') && b2.bg !== b1.bg && new Set(colors.map((c) => c.color)).size === 2, `cada presupuesto tiene su color (${colors.map((c) => c.color).join(', ')})`);
  await click('main button', 'Cambiar color');
  await click('[data-slot=popover-content] button[aria-label="Violeta"]');
  await sleep(400);
  check((await blocks(tue))[0].bg === 'rgb(124, 58, 237)' && (await db()).workColors.find((c) => c.budget_id === 'h2').color === 'violeta', 'el color se cambia y lo marcado lo toma');

  // --- Sin presupuesto elegido: se abre la ventana
  await click('[aria-label="Presupuesto para marcar"] button[aria-pressed=true]');
  await drag(wed, 10 * 60, 11 * 60);
  check((await text('[role=dialog] [data-slot=dialog-description]')).includes('de 10:00 a 11:00'), `sin presupuesto elegido, abre la ventana con ese horario (${await text('[role=dialog] [data-slot=dialog-description]')})`);
  await click('[role=dialog] button', 'Marcar');
  check((await text('[role=dialog] [role=alert]')).includes('Elegí un presupuesto'), 'pide el presupuesto o la tarea');
  await page.type('#wk-title', 'Reunión del estudio');
  await page.type('#wk-notes', 'Con la contadora');
  await click('[role=dialog] button', 'Marcar');
  await sleep(500);
  const b3 = (await blocks(wed))[0];
  check(b3?.text.startsWith('Reunión del estudio') && b3.bg === 'rgb(100, 116, 139)', `otra tarea, sin presupuesto, va en gris (${b3?.text})`);

  // Un clic en un horario vacío: una hora desde ahí. Elegir un horario ocupado no se puede
  const p = await at(wed, 12 * 60 + 40);
  await page.mouse.click(p.x, p.y);
  await sleep(400);
  check((await text('[role=dialog] [data-slot=dialog-description]')).includes('de 12:30 a 13:30'), 'con un clic abre la ventana con una hora desde ahí');
  await click('[role=dialog] [role=option]', '2120');
  await pick('Desde', '10:30');
  check((await text('[role=dialog] [data-slot=dialog-description]')).includes('de 10:30 a 11:30'), 'al correr el comienzo se mantiene cuánto dura');
  await click('[role=dialog] button', 'Marcar');
  await sleep(400);
  check((await text('[data-sonner-toaster]')).includes('Ya hay horas marcadas en ese horario') && !!(await visible('[role=dialog]')) && (await blocks(wed)).length === 1, 'si se pisa con otras horas avisa y no guarda');
  await pick('Desde', '15:00');
  await click('[role=dialog] button', 'Marcar');
  await sleep(500);
  check((await blocks(wed)).some((b) => b.text.includes('15:00 – 16:00')), 'en un horario libre se guarda');
  check((await page.$$eval('[aria-label="Presupuesto para marcar"] button[aria-pressed=true]', (e) => e.map((x) => x.textContent))).join().includes('2120'), 'ese presupuesto queda elegido para seguir marcando');

  // --- Cambiar y borrar
  await click(`[data-block="${b1.id}"]`);
  await pick('Hasta', '12:00 (3 h)');
  check((await text('[role=dialog]')).includes('3 h: $ 2.400'), 'en la ventana se ve cuánto cuesta');
  await click('[role=dialog] button', 'Guardar');
  await sleep(500);
  check((await blocks(mon))[0].text.includes('9:00 – 12:00') && (await db()).workHours.length === 4, 'se cambia el horario de lo marcado');
  const extra = (await blocks(wed)).find((b) => b.text.includes('15:00'));
  await click(`[data-block="${extra.id}"]`);
  await click('[role=dialog] button', 'Borrar');
  await sleep(500);
  check((await blocks(wed)).length === 1, 'se borran horas');

  // --- Conteo de la semana
  const c1 = await count();
  check(c1.length === 4 && c1[0] === '2094 · Familia Ejemplo Acosta 3 h $ 2.400 3 h $ 2.400' && c1[1] === '2120 · Ana Prueba 2 h $ 1.600 2 h $ 1.600' && c1[2] === 'Reunión del estudio 1 h $ 800 — —' && c1[3] === 'Total 6 h $ 4.800',
    `conteo por presupuesto, de más a menos horas (${c1.join(' | ')})`);
  check((await text(`[data-day-head="${mon}"]`)).endsWith('3 h'), 'arriba de cada día, cuántas horas');
  check((await text('[aria-label="Presupuesto para marcar"]')).includes('2094 · Familia Ejemplo Acosta 3 h'), 'y al lado de cada presupuesto también');
  await page.screenshot({ path: path.join(OUT, 'horas-semana.png') });

  // Soltando de golpe, sin que llegue a dibujarse el recorrido, cuenta donde se soltó
  const fast = await page.evaluate(async (day) => {
    const col = document.querySelector(`[data-slot=work-grid] [data-day="${day}"]`);
    const r = col.getBoundingClientRect();
    const send = (type, min) => col.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: r.left + 20, clientY: r.top + (min / 60) * 48 + 3 }));
    col.setPointerCapture = () => {};
    send('pointerdown', 17 * 60);
    await new Promise((done) => setTimeout(done, 100));
    // Estos dos llegan juntos: el recorrido no alcanza a dibujarse
    send('pointermove', 17 * 60 + 30);
    send('pointerup', 18 * 60 + 45);
    delete col.setPointerCapture;
    await new Promise((done) => setTimeout(done, 700));
    return JSON.parse(localStorage.getItem('estudio-demo-db-v1')).workHours.at(-1);
  }, tue);
  if (fast.start_min !== 1020) throw new Error(`El arrastre rápido no se marcó: ${JSON.stringify(fast)}`);
  check(fast.work_date === tue && fast.end_min === 1140, `soltando rápido no se pierde el final (${fast.start_min / 60} a ${fast.end_min / 60} h)`);
  await click(`[data-block="${fast.id}"]`);
  await click('[role=dialog] button', 'Borrar');
  await sleep(500);

  // --- Otra persona: su calendario y su costo; el total del presupuesto suma a todos
  await pick('Horas de', 'Diego Suárez');
  check((await head()) === 'Diego Suárez · 0 h esta semana', 'cada persona tiene su calendario');
  await click('main button', 'Costo por hora');
  await type('[aria-label="Costo por hora de Diego Suárez"]', '1.000,50');
  await type('[aria-label="Costo por hora de Laura Méndez"]', '900');
  await click('[role=dialog] button', 'Guardar');
  await sleep(500);
  await drag(mon, 9 * 60, 11 * 60);
  const c2 = await count();
  check((await blocks(mon)).length === 1 && c2[0] === '2120 · Ana Prueba 2 h $ 2.001 4 h $ 3.601', `dos personas a la misma hora sí; el total suma las de todos (${c2[0]})`);
  const kept = (await db()).workHours.filter((b) => b.person === 'Laura Méndez');
  check(kept.length === 3 && kept.every((b) => b.hourly_cost === 800), 'al cambiar el costo por hora, lo ya marcado no cambia');
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('[data-block]', { timeout: 10000 });
  check((await head()).startsWith('Diego Suárez · 2 h'), 'al volver a entrar recuerda la persona');
  await pick('Horas de', 'Laura Méndez');

  // --- Semanas y mes
  await click('[aria-label="Semana anterior"]');
  await sleep(400);
  check((await page.$$('[data-block]')).length === 0 && (await head()).includes('0 h esa semana'), 'semana anterior: vacía');
  await click('main button', 'Hoy');
  await sleep(400);
  await click('[aria-label="Ver por"] button', 'Mes');
  await sleep(500);
  const cell = await page.$eval(`[data-slot=work-month] [data-day="${mon}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim());
  check(cell.endsWith('3 h 2094 · Familia Ejemplo Acosta'), `en el mes, cada día dice horas y presupuesto (${cell})`);
  await page.screenshot({ path: path.join(OUT, 'horas-mes.png') });
  await page.click(`[data-slot=work-month] [data-day="${tue}"]`);
  await sleep(500);
  check((await blocks(tue)).length === 1, 'tocando un día se vuelve a esa semana');

  // --- En el presupuesto
  await page.goto(`${BASE}/pagos/h2`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('[aria-label="Horas de trabajo"] ul', { timeout: 10000 });
  const own = await text('main [aria-label="Horas de trabajo"]');
  check(own.includes('4 h · $ 3.601') && own.includes('Es el 18 % de los honorarios ($ 20.000)') && own.includes('Laura Méndez 2 h · $ 1.600') && own.includes('Diego Suárez 2 h · $ 2.001'), `en el presupuesto: horas, costo, parte de los honorarios y quién (${own})`);
  check((await page.$$eval('main [role=tab]', (e) => e.map((x) => x.textContent.trim()))).slice(0, 2).join('|') === 'Editor del presupuesto|Tareas', 'las pestañas del presupuesto siguen igual');
  await click('main a', 'Marcar horas');
  await page.waitForSelector('[data-slot=work-grid]', { timeout: 10000 });
  await sleep(500);
  check((await page.$$eval('[aria-label="Presupuesto para marcar"] button[aria-pressed=true]', (e) => e.filter((x) => x.checkVisibility()).map((x) => x.textContent))).join().includes('2120'), '"Marcar horas" abre el calendario con ese presupuesto elegido');

  // Eliminar un presupuesto no borra las horas
  await page.goto(`${BASE}/pagos/h2`, { waitUntil: 'networkidle2' });
  await sleep(700);
  await click('main button', 'Eliminar');
  check((await text('[role=alertdialog]')).includes('Sus horas de trabajo quedan en el calendario'), 'al eliminar un presupuesto avisa que las horas quedan');
  await click('[role=alertdialog] button', 'Eliminar');
  await sleep(700);
  await open();
  const gone = (await blocks(tue))[0];
  check(gone?.text.startsWith('2120 · Ana Prueba') && gone.bg === 'rgb(100, 116, 139)' && (await db()).workHours.length === 4, `las horas quedan, con el nombre que tenía (${gone?.text})`);

  // --- Celular
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await open();
  check((await page.$$('[data-slot=work-grid] [data-day]')).length === 1 && (await page.$$('[data-pick-day]')).length === 7, 'en el celular se ve un día, con la semana arriba para elegir');
  await (await page.$(`[data-pick-day="${mon}"]`)).tap();
  await sleep(400);
  check((await blocks(mon)).length === 1, 'tocando otro día se ven sus horas');
  const t = await at(mon, 14 * 60);
  await page.touchscreen.tap(t.x, t.y);
  await sleep(500);
  check((await text('[role=dialog] [data-slot=dialog-description]')).includes('de 14:00 a 15:00'), 'tocando un horario vacío se abre la ventana');
  await page.screenshot({ path: path.join(OUT, 'horas-celular-ventana.png') });
  await (await visible('[role=dialog] [role=option]', '2094')).tap();
  await sleep(300);
  await (await visible('[role=dialog] button[type=submit]')).tap();
  await sleep(600);
  check((await blocks(mon)).length === 2, 'se marcan horas desde el celular');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(wide <= 0, `nada queda más ancho que la pantalla (${wide} px)`);
  await page.screenshot({ path: path.join(OUT, 'horas-celular.png'), fullPage: true });
  const list = await page.$$eval('[aria-label="Conteo de horas"] li', (els) => els.filter((e) => e.checkVisibility()).map((e) => ({ t: e.innerText.replace(/\s+/g, ' ').trim(), cut: e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right > window.innerWidth })));
  check(list.length === 4 && list.every((x) => !x.cut) && list[0].t.startsWith('2094 · Familia Ejemplo Acosta 4 h Total del presupuesto: 4 h · $ 3.300') && list.at(-1).t === 'Total esta semana 7 h · $ 5.700', `el conteo entra entero en el celular (${list.map((x) => x.t).join(' | ')})`);
  await (await visible('[aria-label="Ver por"] button', 'Mes')).tap();
  await sleep(500);
  check((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'el mes también entra en el celular');
  await page.screenshot({ path: path.join(OUT, 'horas-celular-mes.png') });

  // --- Permisos
  await page.setViewport({ width: 1440, height: 1000 });
  await page.evaluate(() => localStorage.removeItem('estudio-demo-user'));
  await login('Diego Suárez');
  await page.goto(`${BASE}/horas`, { waitUntil: 'networkidle2' });
  await sleep(500);
  check((await text('main')).includes('Sin permiso') && !(await page.$$eval('aside nav a', (as) => as.map((a) => a.textContent))).join().includes('Horas'), 'quien no es administrador no las ve');

  console.log(errors.length ? `FAIL errores: ${errors.slice(0, 5).join(' || ')}` : 'Sin errores de JS');
  if (errors.length) fails++;
  await browser.close();
  console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ABORT', e); process.exit(1); });
