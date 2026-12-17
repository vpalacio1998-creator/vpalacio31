/* ============ 40 · acciones (servicios) ============
   Cada acción valida permisos y reglas de negocio, escribe local primero (offline-first) y deja rastro de auditoría. */
const uidActual = () => DS.uid || "local";
async function guardar(fn, ok) { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e && e.message && e.code !== "denied" && !e.code ? e.message : errMsg(e), true); return null; } }
function errMsg(e) { const c = e && e.code; if (c === "pausa") return e.message; if (c === "denied" || c === "invalid_argument") return "No tienes permiso para hacer esto."; if (c === "quota_exceeded") return "Se llenó el espacio de datos. Avísale al administrador."; return "No se pudo guardar en este dispositivo. Libera espacio e inténtalo otra vez."; }
function exigirAdmin() { if (!esAdmin()) { const e = new Error("denied"); e.code = "denied"; throw e; } }

/* ---------- ventas ---------- */
function totalCarrito() { return sum(S.cart, c => c.p * c.q); }
const cantCarrito = () => sum(S.cart, c => c.q);
const enCarrito = pid => sum(S.cart.filter(c => c.pid === pid), c => c.q);
// demanda real del pedido por producto que lleva inventario (los combos se abren en sus componentes)
function demandaPedido(cart) {
  const m = {}; for (const c of cart) { if (!prod(c.pid)) continue; for (const x of consumoLinea(c)) m[x.pid] = (m[x.pid] || 0) + x.q; }
  return m;
}
function faltante(cart) {   // primer producto cuyo inventario no alcanza para el pedido, o null
  const d = demandaPedido(cart);
  // un insumo (barquillo, vaso…) avisa cuando se acaba, pero no frena la venta
  for (const [pid, q] of Object.entries(d)) { const p = prod(pid); if (!p || p.controla === false || p.tipo === "insumo") continue; const st = stockDe(pid); if (st != null && q > Math.max(0, st)) return {p, st: Math.max(0, st)}; }
  return null;
}
function agregarAlCarrito(p) {
  const e = estadoProd(p); if (e.k === "agotado") { toast(p.nombre + " está agotado.", true); return false; }
  const prueba = S.cart.map(c => Object.assign({}, c)), ex0 = prueba.find(c => c.pid === p.id); if (ex0) ex0.q++; else prueba.push({pid: p.id, q: 1});
  const f = faltante(prueba); if (f) { toast("Solo hay " + f.st + " de " + f.p.nombre + ".", true); return false; }
  const ex = S.cart.find(c => c.pid === p.id); if (ex) { ex.q++; if (!ex.k) ex.p = p.precio; } else S.cart.push({pid: p.id, n: p.nombre, q: 1, p: p.precio}); return true;
}
// el pedido cobra el precio de ahora (no el de cuando se agregó, ni el de un pedido guardado de otro día). Los conos con sabores
// guardan su propio precio armado: solo se actualizan si el producto no es cono. Devuelve los nombres que cambiaron.
function preciosAlDia() { const out = []; for (const c of S.cart) { const p = prod(c.pid); if (p && !p.cono && !c.k && Number(p.precio) !== Number(c.p)) { c.p = Number(p.precio) || 0; out.push(c.n); } } if (out.length) saveCart(); return out; }
const claveLinea = c => c.k || c.pid;            // un cono con sabores y presentación es una línea propia (clave k); lo demás se agrupa por producto
function cambiarCantidad(key, d) {
  const c = S.cart.find(x => claveLinea(x) === key); if (!c) return; const p = prod(c.pid);
  if (d > 0 && p) { const prueba = S.cart.map(x => Object.assign({}, x, x === c ? {q: x.q + d} : {})), f = faltante(prueba); if (f) { toast("No hay más inventario de " + f.p.nombre + ".", true); return; } }
  c.q += d; if (c.q <= 0) S.cart = S.cart.filter(x => x !== c);
}
/* impuesto de la línea: se toma del tratamiento configurado en el producto. Si no está validado, no se asume. */
function impLinea(p, precioTotalLinea) {
  const imp = p && p.imp; if (!imp || !imp.t || imp.t === "validar") return {t: "validar", r: 0, base: precioTotalLinea, imp: 0};
  // el precio al público incluye el impuesto: lo cobrado nunca cambia; se separa base e impuesto para el contador
  const r = (imp.t === "iva" || imp.t === "inc" || imp.t === "otro") ? (Number(imp.r) || 0) : 0, base = Math.round(precioTotalLinea / (1 + r));
  return {t: imp.t, r, base, imp: Math.round(precioTotalLinea) - base};
}
async function registrarVenta(opts) {
  if (!DS.canWrite) throw Object.assign(new Error("denied"), {code: "denied"});
  const rm = relojMalo(); if (rm) throw new Error(rm); hoyAlDia();
  if (!S.cart.length) throw new Error("El pedido está vacío.");
  const caja = cajaHoy();
  if (!caja || !caja.apertura) { const e = new Error("Primero abre la caja."); e.abrirCaja = true; throw e; }
  if (cajaEstado(caja) === "cerrada") throw new Error("La caja de hoy está cerrada. El administrador puede reabrirla.");
  for (const c of S.cart) { const p = prod(c.pid); if (!p || p.activo === false) throw new Error(c.n + " ya no está disponible."); }
  const cambiados = preciosAlDia(); if (cambiados.length) throw new Error("Cambió el precio de " + cambiados.join(", ") + ". Revisa el pedido: ya tiene el precio nuevo.");
  const falta = faltante(S.cart); if (falta) throw new Error("No alcanza el inventario de " + falta.p.nombre + " (hay " + falta.st + ").");
  const sub = totalCarrito(), desc = clamp(Math.round(opts.desc || 0), 0, sub), total = sub - desc, seq = await nextSeq();
  let resto = desc;   // el descuento se reparte por línea y la suma cuadra exacto con el total
  const items = S.cart.map((c, k) => { const p = prod(c.pid), bruto = c.p * c.q, d = k === S.cart.length - 1 ? resto : Math.round(sub ? desc * bruto / sub : 0); resto -= d; const i = impLinea(p, bruto - d); return Object.assign({pid: c.pid, n: c.n, q: c.q, p: c.p, d, imp: {t: i.t, r: i.r, base: i.base, v: i.imp}}, c.sab ? {sab: c.sab.slice(), pres: c.pres, det: c.det, gasta: consumoLinea(c), bc: bolasCaja()} : {}); });
  const t = Date.now(), fecha = ymd(new Date(t));
  const venta = {id: DEV.id + "-" + t.toString(36) + "-" + seq, n: seq, num: (DEV.nombre || DEV.id) + " #" + seq, t, fecha, uid: uidActual(), dev: DEV.id, m: opts.m, total, sub, desc, recibido: opts.m === "Efectivo" ? (opts.recibido || total) : total, cambio: opts.m === "Efectivo" ? Math.max(0, (opts.recibido || total) - total) : 0, ref: opts.ref || "", cliente: opts.cliente ? true : null, estado: "confirmada"};
  if (opts.confirmada && esDigital(opts.m)) venta.confirmada = true;   // la caja vio el aviso de que llegó el pago
  venta.items = items;
  await appendTo("ventas", cajaId(fecha), "ventas", venta, {fecha, dev: DEV.id, uid: uidActual(), devNombre: DEV.nombre});
  // los datos personales del cliente que pide factura no van en la venta (la leen todos los equipos): van aparte, solo para el administrador
  // la venta ya quedó guardada: si fallan los datos de la factura, se avisa (no se marca la venta como fallida, que al reintentar se duplicaría)
  if (opts.cliente) try { await appendTo("facturas", cajaId(fecha), "items", {id: "f-" + venta.id, ventaId: venta.id, t, uid: uidActual(), doc: opts.cliente.doc || "", nombre: opts.cliente.nombre || "", correo: opts.cliente.correo || ""}, {fecha, dev: DEV.id}); }
    catch (e) { toast("La venta quedó guardada, pero los datos de la factura no. Anótalos aparte: " + (opts.cliente.doc || "") + " " + (opts.cliente.nombre || ""), true); }
  if (desc > 0) audit("DESCUENTO", venta.id, fmt(desc) + " sobre " + fmt(sub));
  return venta;
}
const msgDevolucionCerrada = v => v.m === "Efectivo" ? "Si devolviste el dinero, regístralo en Caja: “Sacar dinero” → “Devolución a cliente”."
  : "Se pagó con " + v.m + ": si devolviste el dinero por ese medio, no lo saques de la caja; el administrador lo anota en Dinero → Registrar gasto (categoría Otros), con el medio por el que se devolvió" + (v.m === "QR Bancolombia" ? " (por QR: Transferencia)." : ".");
async function anularVenta(v, motivo) {
  if (anuladasSet().has(v.id)) throw new Error("Esa venta ya está anulada.");
  const caja = cajaDe(v.fecha, v.dev);
  if (caja && cajaEstado(caja) === "cerrada") throw new Error("Esta venta es de una caja ya cerrada. " + msgDevolucionCerrada(v));
  const propio = v.uid === uidActual() && v.dev === DEV.id && Date.now() - v.t < 10 * 60000 && caja && cajaEstado(caja) === "abierta";
  if (!esAdmin() && !propio) throw Object.assign(new Error("denied"), {code: "denied"});
  const id = cajaId(v.fecha, DEV.id), cur = col("anulaciones")[id] || {fecha: v.fecha, dev: DEV.id, items: []};
  await put("anulaciones", id, Object.assign({}, cur, {items: cur.items.concat([{id: newId(), ventaId: v.id, t: Date.now(), uid: uidActual(), motivo: motivo || "", total: v.total}])}));
  audit("ANULACION", v.id, (motivo || "sin motivo") + " · " + fmt(v.total));
}
async function confirmarPago(v) { const id = cajaId(v.fecha, DEV.id), cur = col("confirmaciones")[id] || {fecha: v.fecha, dev: DEV.id, items: []}; await put("confirmaciones", id, Object.assign({}, cur, {items: cur.items.concat([{id: newId(), ventaId: v.id, t: Date.now(), uid: uidActual()}])})); }

/* ---------- caja ---------- */
async function abrirCaja(monto) {
  const rm = relojMalo(); if (rm) throw new Error(rm); hoyAlDia();
  const f = S.today, id = cajaId(f), cur = col("cajas")[id];
  const vieja = cajasAll().find(x => x.dev === DEV.id && x.fecha < f && x.apertura && cajaEstado(x) === "abierta"); if (vieja) throw new Error("Primero cierra la caja del " + diaCorto(vieja.fecha) + ".");
  if (cur && cur.apertura && cajaEstado(Object.assign({id}, cur)) !== "cerrada") throw new Error("La caja ya está abierta.");
  await put("cajas", id, Object.assign({fecha: f, dev: DEV.id, devNombre: DEV.nombre, movs: [], cierres: []}, cur || {}, {apertura: {id: newId(), t: Date.now(), monto: Math.max(0, monto), uid: uidActual()}}));
  audit("APERTURA_CAJA", id, fmt(monto));
}
async function movimientoCaja(tipo, monto, motivo, cat) {
  const c = cajaHoy(); if (!c || cajaEstado(c) !== "abierta") throw new Error("La caja debe estar abierta.");
  if (!esAdmin() && (col("meta").permisos || {}).movimientosEmpleado === false) throw new Error("Pídele al administrador que haga este movimiento.");
  if (!(monto > 0)) throw new Error("Escribe un valor.");
  if (!motivo || !motivo.trim()) throw new Error("Escribe el motivo.");
  await put("cajas", c.id, Object.assign({}, col("cajas")[c.id], {movs: (c.movs || []).concat([{id: newId(), t: Date.now(), tipo, monto, motivo: motivo.trim(), cat: cat || "", uid: uidActual()}])}));
  audit("CAJA_" + tipo.toUpperCase(), c.id, fmt(monto) + " · " + motivo);
}
async function cerrarCaja(contado, obs, caja) {
  const c = caja || cajaHoy(); if (!c || cajaEstado(c) !== "abierta") throw new Error("No hay una caja abierta para cerrar.");
  const k = cajaCalc(c), dif = contado - k.esperado;
  if (dif !== 0 && !(obs || "").trim()) throw new Error("Hay diferencia: escribe una observación.");
  // ajustes: las correcciones de medio que este equipo ya tenía (están dentro de lo esperado); las que lleguen después explican la diferencia
  const ci = {id: newId(), t: Date.now(), uid: uidActual(), esperado: k.esperado, contado, dif, obs: (obs || "").trim(), resumen: {ventas: k.ventas, n: k.n, por: k.por, apertura: k.apertura, ingresos: k.ingresos, retiros: k.retiros, gastos: k.gastos},
    ajustes: ajustesCajaAll().filter(x => x.caja === c.id && conVentas(x)).map(x => x.id)};
  await put("cajas", c.id, Object.assign({}, col("cajas")[c.id], {cierres: (c.cierres || []).concat([ci])}));
  // «Caja cerrada» y «Efectivo contado» de la lista «Al cerrar» los hace este mismo paso
  try { const chk = col("checklists")[c.id] || {fecha: c.fecha, dev: c.dev, apertura: {}, cierre: {}}, g = Object.assign({}, chk.cierre); g.caja = g.caja || ci.t; g.efectivo = g.efectivo || ci.t; await put("checklists", c.id, Object.assign({}, chk, {cierre: g})); } catch (e) {}
  audit("CIERRE_CAJA", c.id, "Esperado " + fmt(k.esperado) + " · contado " + fmt(contado) + " · dif " + fmt(dif));
  return ci;
}
async function reabrirCaja(c) {
  exigirAdmin(); const id = "r_" + c.fecha + "_" + DEV.id, cur = col("reaperturas")[id] || {fecha: c.fecha, dev: DEV.id, items: []};
  const ult = (c.cierres || []).slice(-1)[0];   // se guarda QUÉ cierre se reabre: no depende de los relojes de cada equipo
  await put("reaperturas", id, Object.assign({}, cur, {items: cur.items.concat([{id: newId(), caja: c.id, cierre: ult ? ult.id : null, t: Date.now(), uid: uidActual()}])})); audit("REABRIR_CAJA", c.id, "");
}
async function toggleChecklist(grupo, k) {
  const id = cajaId(S.today), cur = col("checklists")[id] || {fecha: S.today, dev: DEV.id, apertura: {}, cierre: {}}, g = Object.assign({}, cur[grupo]);
  if (!g[k] && grupo === "tarde" && !yaEsHoraDeLuz()) throw new Error("Esto se marca desde las 5:30 p. m.");
  if (g[k]) delete g[k]; else g[k] = Date.now(); await put("checklists", id, Object.assign({}, cur, {[grupo]: g}));
}

/* ---------- inventario ---------- */
async function registrarNovedad(txt) {
  txt = String(txt || "").trim(); if (!txt) throw new Error("Escribe qué pasó."); const f = S.today, id = cajaId(f), cur = col("mermas")[id] || {fecha: f, dev: DEV.id, items: []};
  await put("mermas", id, Object.assign({}, cur, {items: cur.items.concat([{id: newId(), t: Date.now(), pid: "", q: 1, motivo: "Novedad", obs: txt.slice(0, 500), uid: uidActual(), nota: true}])}));   // q: 1 porque el servidor pide cantidad; sin producto no toca el inventario
  audit("NOVEDAD", "", txt.slice(0, 120));
}
async function registrarMerma(pid, q, motivo, obs) {
  if (!(q > 0)) throw new Error("Escribe la cantidad."); const f = S.today, id = cajaId(f), cur = col("mermas")[id] || {fecha: f, dev: DEV.id, items: []};
  await put("mermas", id, Object.assign({}, cur, {items: cur.items.concat([{id: newId(), t: Date.now(), pid, q, motivo, obs: obs || "", uid: uidActual()}])}));
  audit("MERMA", pid, q + " · " + motivo);
}
/* movimientos de inventario (kardex): cada cambio de existencias deja registro con antes y después */
async function movInv(items) {
  if (!items.length) return; const f = S.today, id = cajaId(f), cur = col("movinv")[id] || {fecha: f, dev: DEV.id, items: []};
  await put("movinv", id, Object.assign({}, cur, {items: cur.items.concat(items.map(x => Object.assign({id: newId(), t: Date.now(), uid: uidActual()}, x)))}));
}
async function fijarStock(pid, nuevo, mov) {
  const antes = stockDe(pid); await put("stock", pid, {base: nuevo, t: Date.now()});
  await movInv([Object.assign({pid, antes: antes == null ? null : antes, despues: nuevo, q: antes == null ? nuevo : nuevo - antes}, mov)]);
  return antes;
}
// entradas, compras, producción y consumo: movimiento con signo. NO reescribe la base del inventario, así nunca se
// pierden ventas de otros equipos que aún no sincronizan. Si el producto nunca se contó, la primera entrada fija la base.
async function sumarStock(pid, q, mov) {
  const antes = stockDe(pid); if (antes == null) return fijarStock(pid, Math.max(0, q), mov);
  await movInv([Object.assign({pid, delta: true, q, antes, despues: Math.round((antes + q) * 1000) / 1000}, mov)]);
  return antes;
}
// Antes, si un inventario no se contaba en 80 días, este equipo lo "fijaba" solo con su propio cálculo: congelaba un número al que le podían
// faltar ventas de otros equipos sin Internet (y las que llegaban después ya no se restaban). Ya no escribe nada: OLI pide contar
// (conteosViejos, en las alertas) antes de que el equipo deje de tener todas las ventas desde el último conteo.
async function rebaseStockViejo() {}
// productos que no se cuentan hace mucho: con servidor, cada equipo guarda HIST_DIAS días de ventas; pasado ese tiempo su cálculo ya no es confiable
function conteosViejos() {
  if (DS.mode !== "db") return [];
  const out = []; for (const [pid, s0] of Object.entries(stockDocs())) { const p = prod(pid); if (!p || p.activo === false || p.controla === false || p.combo || !s0 || s0.base == null) continue;
    const dias = Math.floor((Date.now() - (s0.t || 0)) / 864e5); if (dias >= 70) out.push({p, dias}); }
  return out.sort((a, b) => b.dias - a.dias);
}
async function contarStock(pid, cantidad, motivo) {
  exigirAdmin(); const p = prod(pid), antes = await fijarStock(pid, cantidad, {tipo: "conteo", motivo: motivo || "Conteo"});
  audit("AJUSTE_INVENTARIO", pid, (p ? p.nombre : pid) + ": " + (antes == null ? "sin contar" : antes) + " → " + cantidad + (motivo ? " · " + motivo : ""));
}
async function entradaStock(pid, q, o = {}) {
  exigirAdmin(); if (!(q > 0)) throw new Error("Escribe cuántas llegaron."); const st = stockDe(pid), p = prod(pid);
  await sumarStock(pid, q, {tipo: "entrada", motivo: o.motivo || "Llegó mercancía"});   // el proveedor no va al kardex (lo leen los equipos de empleados)
  if (o.costo > 0 && (costos()[pid] || {}).costo !== o.costo) await fijarCosto(pid, o.costo, "entrada de mercancía");
  audit("ENTRADA_INVENTARIO", pid, (p ? p.nombre : pid) + ": +" + q + (o.proveedor ? " · " + o.proveedor : ""));
}
async function fijarCosto(pid, costo, motivo) {
  exigirAdmin(); const cur = costos()[pid] || {hist: []}, h = (cur.hist || []).slice();
  if (cur.costo === costo) return; h.push({t: Date.now(), c: costo}); await put("costos", pid, {costo, hist: h.slice(-40)});
  audit("CAMBIO_COSTO", pid, (cur.costo == null ? "sin costo" : fmt(cur.costo)) + " → " + fmt(costo) + (motivo ? " · " + motivo : ""));
}

/* ---------- productos ---------- */
async function guardarProducto(id, d, costo) {
  exigirAdmin(); const ant = id ? prod(id) : null; id = id || "p" + newId(); const nuevo = Object.assign({}, ant ? deepClone(col("productos")[id]) : {orden: prods().length + 1}, d);
  delete nuevo.id; await put("productos", id, nuevo);
  if (!ant) audit("PRODUCTO_CREADO", id, nuevo.nombre); else if (ant.precio !== nuevo.precio) audit("CAMBIO_PRECIO", id, ant.nombre + ": " + fmt(ant.precio) + " → " + fmt(nuevo.precio));
  else if ((ant.activo !== false) !== (nuevo.activo !== false)) audit(nuevo.activo === false ? "PRODUCTO_DESACTIVADO" : "PRODUCTO_REACTIVADO", id, ant.nombre);
  else audit("PRODUCTO_EDITADO", id, nuevo.nombre);
  if (costo !== undefined && costo !== null && costo !== "") await fijarCosto(id, costo);
  return id;
}
async function guardarReceta(pid, lineas, rinde) { exigirAdmin(); await put("recetas", pid, {lineas, rinde: rinde || 1}); audit("RECETA", pid, lineas.length + " ingredientes"); }
async function producir(pid, q) {
  exigirAdmin(); if (!(q > 0)) throw new Error("Escribe la cantidad."); const r = col("recetas")[pid], p = prod(pid), st = stockDe(pid);
  await sumarStock(pid, q, {tipo: "produccion", motivo: "Producción"});
  if (r) for (const l of r.lineas) { const s = stockDe(l.iid); if (s != null) await sumarStock(l.iid, -Math.round(l.q * q / (r.rinde || 1) * 1000) / 1000, {tipo: "consumo", motivo: "Producción de " + q + " " + p.nombre}); }
  audit("PRODUCCION", pid, q + " de " + p.nombre);
}

/* ---------- gastos, compras, terceros ---------- */
/* ---------- diferencias de caja: el administrador las explica o corrige (ver difCierre en 20-domain). Nada se borra: todo queda en el historial ---------- */
async function ajustarCaja(c, x) {
  exigirAdmin(); const ci = (c.cierres || []).slice(-1)[0], id = c.id || cajaId(c.fecha, c.dev), cur = col("ajustescaja")[id] || {fecha: c.fecha, dev: c.dev, items: []};
  // se liga al cierre vigente si la caja está cerrada; si está abierta (una corrección de medio antes de cerrar), a ninguno: cambia lo esperado
  const it = Object.assign({id: "aj" + newId(), t: Date.now(), uid: uidActual(), cierre: ci && cajaEstado(Object.assign({id}, c)) === "cerrada" ? ci.id : null}, x);
  await put("ajustescaja", id, Object.assign({}, cur, {fecha: c.fecha, dev: c.dev, items: (cur.items || []).concat([it])}));
  audit("CAJA_AJUSTE", id, diaCorto(c.fecha) + " · " + ajusteTxt(it));
  return it;
}
async function deshacerAjuste(c, itemId) {
  exigirAdmin(); const id = c.id || cajaId(c.fecha, c.dev), x = ajustesCajaAll().find(y => y.id === itemId && y.caja === id); if (!x) throw new Error("Ese ajuste ya no está.");
  const cur = col("ajustescaja")[id] || {fecha: c.fecha, dev: c.dev, items: []};
  await put("ajustescaja", id, Object.assign({}, cur, {items: (cur.items || []).concat([{id: "aj" + newId(), t: Date.now(), uid: uidActual(), anula: itemId}])}));
  if (x.tipo === "gasto" && x.gasto && !x.vinculado && col("gastos")[x.gasto]) await borrarGasto(x.gasto);   // el gasto que se creó al explicar la diferencia (uno que ya estaba anotado en Dinero se queda)
  audit("CAJA_AJUSTE_DESHECHO", id, diaCorto(c.fecha) + " · " + ajusteTxt(x));
}
// corregir cómo pagaron una o varias ventas de la misma caja (p. ej. quedó en efectivo y fue por QR). Si la caja ya cerró, explica su diferencia.
async function corregirMedio(ventas, a, conf, nota) {
  exigirAdmin(); if (!ventas.length) throw new Error("Elige la venta.");
  const v0 = ventas[0], de = v0.m;
  if (ventas.some(v => v.fecha !== v0.fecha || v.dev !== v0.dev)) throw new Error("Corrige las ventas de una caja a la vez.");
  if (ventas.some(v => v.anulada)) throw new Error("Una venta anulada no se corrige.");
  if (ventas.some(v => v.m !== de)) throw new Error("Esas ventas quedaron con medios distintos: corrígelas por separado.");
  if (!a || a === de) throw new Error("Elige el medio con el que de verdad pagaron.");
  const c = cajasAll().find(x => x.fecha === v0.fecha && x.dev === v0.dev) || {id: cajaId(v0.fecha, v0.dev), fecha: v0.fecha, dev: v0.dev, cierres: []};   // la caja de esas ventas (también las de la demostración, con otro id)
  return ajustarCaja(c, {tipo: "medio", ventas: ventas.map(v => v.id), de, a, monto: sum(ventas, v => Number(v.total) || 0), conf: !!conf, nota: nota || ""});
}
// un pago desde la caja que no se anotó: se registra el gasto (en efectivo, con la fecha de esa caja) y explica la diferencia
async function gastoDeCaja(c, monto, cat, desc) {
  exigirAdmin(); if (!(monto > 0)) throw new Error("Escribe cuánto se pagó."); if (!cat) throw new Error("Elige en qué fue.");
  const gid = await guardarGasto({fecha: c.fecha, cat, desc: desc || "Pagado con plata de la caja (anotado al revisar el cierre)", valor: monto, m: "Efectivo", cajaAjuste: c.id});
  return ajustarCaja(c, {tipo: "gasto", monto, gasto: gid});
}
async function guardarGasto(g) { exigirAdmin(); const id = g.id || "g" + newId(), data = Object.assign({estado: "registrado", uid: uidActual(), t: Date.now()}, g); delete data.id; await put("gastos", id, data); audit("GASTO", id, g.cat + " · " + fmt(g.valor)); return id; }   // sin "id: undefined": en este equipo taparía el id del gasto
async function cambiarFechaGasto(id, fecha) {
  exigirAdmin(); const g = col("gastos")[id]; if (!g) throw new Error("Ese gasto ya no está.");
  const data = Object.assign({}, g, {fecha}); delete data.antesConteo; delete data.sede;   // el aviso "ya estaba pagado al contar" era para el día de antes
  await put("gastos", id, data); audit("GASTO_FECHA", id, (g.cat || "") + " · " + fmt(g.valor) + " · " + g.fecha + " → " + fecha);
}
async function borrarGasto(id) {
  exigirAdmin(); await remove("gastos", id); audit("GASTO_BORRADO", id, "");
  // si ese gasto explicaba una diferencia de caja, ese ajuste se deshace (así lo ven también los equipos de caja, que no leen los gastos)
  for (const x of ajustesCajaAll().filter(y => y.tipo === "gasto" && y.gasto === id)) { const cur = col("ajustescaja")[x.caja]; if (cur) await put("ajustescaja", x.caja, Object.assign({}, cur, {items: (cur.items || []).concat([{id: "aj" + newId(), t: Date.now(), uid: uidActual(), anula: x.id}])})); }
}
async function guardarTercero(id, d) { exigirAdmin(); id = id || "t" + newId(); await put("terceros", id, Object.assign({}, col("terceros")[id] || {}, d)); audit("TERCERO", id, d.nombre); return id; }
async function crearCompra(c) { exigirAdmin(); const id = "c" + newId(); await put("compras", id, Object.assign({estado: "pedido", fecha: S.today, t: Date.now(), uid: uidActual()}, c)); audit("COMPRA_PEDIDO", id, (c.lineas || []).length + " líneas"); return id; }
async function actualizarCompra(id, patch) { exigirAdmin(); await put("compras", id, Object.assign({}, col("compras")[id], patch)); }
/* una acción que suma o resta inventario no se ejecuta dos veces a la vez (doble toque mientras se guarda) */
const EN_CURSO = new Set();
async function unaVez(clave, fn) { if (EN_CURSO.has(clave)) return null; EN_CURSO.add(clave); try { return await fn(); } finally { EN_CURSO.delete(clave); } }
const recibirCompra = (id, lineas, datos) => unaVez("recibir:" + id, () => recibirCompraYa(id, lineas, datos));
async function recibirCompraYa(id, lineas, datos) {
  exigirAdmin(); const c = col("compras")[id]; if (!c) throw new Error("No existe la compra.");
  if (c.estado === "recibido") throw new Error("Esta compra ya se registró como recibida.");                 // no suma dos veces
  // proveedor y factura quedan en la compra (solo administrador): el movimiento de inventario lo ven también los empleados
  for (const l of lineas) { if (!(l.q > 0)) continue; await sumarStock(l.pid, l.q, {tipo: "compra", motivo: "Compra recibida", compra: id}); if (l.costo != null && l.costo > 0) { const unit = l.costo; if ((costos()[l.pid] || {}).costo !== unit) await fijarCosto(l.pid, unit, "compra " + id); } }
  await put("compras", id, Object.assign({}, c, datos || {}, {lineas, estado: "recibido", recT: Date.now(), recFecha: S.today}));
  audit("COMPRA_RECIBIDA", id, fmt(sum(lineas, l => (l.costo || 0) * (l.q || 0))));
}
async function guardarConfig(patch) { exigirAdmin(); const cur = configNeg(); await put("config", "negocio", Object.assign({}, cur, patch)); audit("CONFIG", "negocio", Object.keys(patch).join(",")); }
