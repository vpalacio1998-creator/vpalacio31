/* ============ 60 · punto de venta, caja e inventario (pantallas del empleado) ============
   Venta normal: tocar producto -> COBRAR -> (efectivo ya viene elegido) -> CONFIRMAR. */
const BILLETES = [2000, 5000, 10000, 20000, 50000, 100000];
let cobrando = false, doneTimer = 0;
function saveCart() { IDB.kvSet("cart", S.cart).catch(() => {}); }
async function restoreCart() { try { const c = await IDB.get("kv", "cart"); if (Array.isArray(c) && c.length) S.cart = c; } catch (e) {} }

/* ---------- vender ---------- */
function tileHTML(p) {
  const e = estadoProd(p), q = enCarrito(p.id), agot = e.k === "agotado";
  const estado = agot ? `<span class="pill bad">${ic("x", 14)}Agotado</span>` : e.k === "bajo" ? `<span class="pill warn">${ic("alerta", 14)}Quedan ${e.st}</span>` : "";
  return `<button class="tile${q ? " inc" : ""}${agot ? " out" : ""}" data-act="tile" data-id="${esc(p.id)}" aria-label="${esc(p.nombre)}, ${fmt(p.precio)}${agot ? ", agotado" : ""}">
    ${q ? `<span class="badge" aria-label="${q} en el pedido">${q}</span>` : ""}<span class="art" style="height:96px">${prodArt(p, 88)}</span>
    <span class="n">${esc(p.nombre)}</span>${estado ? `<span>${estado}</span>` : ""}<span class="p">${fmt(p.precio)}</span></button>`;
}
function gridHTML() {
  const q = (S.q || "").trim().toLowerCase(), list = vendibles().filter(p => (S.cat === "Todas" || p.cat === S.cat) && (!q || p.nombre.toLowerCase().includes(q)));
  return list.length ? list.map(tileHTML).join("") : '<div class="empty" style="grid-column:1/-1">No hay productos con ese nombre.</div>';
}
function bannerCaja() {
  const c = cajaHoy(), st = cajaEstado(c);
  if (st === "sin") return `<div class="alertrow" style="border-color:var(--marca)"><span class="sev"></span><div style="flex:1"><b>Primero abre la caja</b><span>Así queda registrado con cuánto efectivo empiezas.</span></div><button class="btn pri" data-act="abrirCaja">${ic("caja", 20)} ABRIR CAJA</button></div>`;
  if (st === "cerrada") return `<div class="notice">${ic("lock", 16)} La caja de hoy está cerrada. ${esAdmin() ? '<button class="btn sm ghost" data-act="reabrir">Reabrir caja</button>' : "Si necesitas vender más, avísale al administrador."}</div>`;
  return "";
}
VIEWS.vender = () => {
  const ps = vendibles(); if (!ps.length) return vacio("productos", "Todavía no hay productos", esAdmin() ? "Agrega tu primer producto para empezar a vender." : "Pídele al administrador que agregue los productos.", esAdmin() ? '<button class="btn pri xl" data-act="ir" data-r="productos">AGREGAR PRODUCTO</button>' : "");
  const cats = ["Todas"].concat(CATS.filter(c => ps.some(p => p.cat === c))), al = ps.filter(p => estadoProd(p).k === "agotado");
  if (!cats.includes(S.cat)) S.cat = "Todas";
  return `${bannerCaja()}${DS.canWrite ? "" : '<div class="notice">Tienes acceso de solo lectura. Pídele al administrador que te dé permiso de colaborador.</div>'}
  ${al.length ? `<div class="alertrow"><span class="sev bad"></span><div><b>Se acabó: ${esc(al.slice(0, 4).map(nombreCorto).join(", "))}${al.length > 4 ? " y " + (al.length - 4) + " más" : ""}</b><span>Estos productos no se pueden vender por ahora.</span></div></div>` : ""}
  <div class="search" style="margin-bottom:10px">${ic("buscar", 20)}<input class="in plain" id="qsearch" type="search" placeholder="Buscar producto" value="${esc(S.q)}" autocomplete="off" aria-label="Buscar producto"></div>
  <div class="chips" role="group" aria-label="Categorías">${cats.map(c => `<button class="chip" style="min-height:48px;font-size:15px" data-act="cat" data-v="${esc(c)}" aria-pressed="${c === S.cat}">${esc(c)}</button>`).join("")}</div>
  <div class="grid" id="grid">${gridHTML()}</div>`;
};
ACT.cat = (el, d) => { S.cat = d.v; draw(); };
const perdidaRecien = {};
ACT.tile = (el, d) => {
  const p = prod(d.id); if (!p) return; if (!DS.canWrite) { toast("Tienes acceso de solo lectura.", true); return; }
  if (cajaEstado(cajaHoy()) === "cerrada") { toast("La caja de hoy está cerrada.", true); return; }
  if (estadoProd(p).k === "agotado") { toast(p.nombre + " está agotado.", true); if (!perdidaRecien[p.id] || Date.now() - perdidaRecien[p.id] > 30000) { perdidaRecien[p.id] = Date.now(); anotarDemandaPerdida(p.id).catch(() => {}); } return; }
  if (p.cono) { abrirCono(p); return; }                                       // los conos piden sabor(es) y cucurucho o vaso
  if (agregarAlCarrito(p)) { saveCart(); draw(); }
};
function lineasPedido() {   // nombre arriba (ancho completo) y cantidades abajo: se lee bien también en el panel angosto de la tablet
  return S.cart.map(c => `<div class="pline"><div class="pl-top"><div class="l"><b>${esc(c.n)}</b>${c.det ? `<div class="small" style="font-weight:600">${esc(c.det)}</div>` : ""}<div class="small muted">${fmt(c.p)} c/u</div></div><button class="btn ghost sm" data-act="quitar" data-id="${esc(claveLinea(c))}" aria-label="Quitar ${esc(c.n)} del pedido">${ic("x", 16)}</button></div>
    <div class="pl-bot"><div class="qty"><button data-act="menos" data-id="${esc(claveLinea(c))}" aria-label="Quitar una unidad de ${esc(c.n)}" style="width:44px;height:44px">−</button><b style="font-size:18px">${c.q}</b><button data-act="mas1" data-id="${esc(claveLinea(c))}" aria-label="Agregar una unidad de ${esc(c.n)}" style="width:44px;height:44px">+</button></div><b class="pl-tot">${fmt(c.p * c.q)}</b></div></div>`).join("");
}
function pedidoHTML(modal) {
  if (!S.cart.length) return `<div class="tk-empty">${ic("paleta", 48)}<b style="color:var(--ink)">Tu pedido está vacío</b><p style="margin:0">Toca un producto para empezar.</p></div>`;
  return `<div style="flex:1">${lineasPedido()}</div><div class="row" style="border:0;padding-top:14px"><b style="font-size:18px">TOTAL</b><span class="big">${fmt(totalCarrito())}</span></div>
    <button class="btn pri xl wide" data-act="cobrar" style="margin-top:6px">${ic("moneda", 22)} COBRAR</button>
    <button class="btn ghost wide" style="margin-top:10px" data-act="vaciar">Cancelar venta</button>`;
}
function ticketHTML() { return `<div class="tk-head"><h3>Tu pedido</h3><span class="muted small">${cantCarrito()} ${cantCarrito() === 1 ? "producto" : "productos"}</span></div>${pedidoHTML()}`; }
function cartbarHTML() {
  if (!S.cart.length) return ""; const n = cantCarrito();
  return `<div class="cartbar"><div class="inner"><div data-act="verPedido" role="button" tabindex="0" aria-label="Ver el pedido" style="cursor:pointer"><small>${n} ${n === 1 ? "producto" : "productos"} · tocar para ver</small><b>${fmt(totalCarrito())}</b></div><button class="btn xl" data-act="cobrar" style="min-height:52px">COBRAR</button></div></div>`;
}
ACT.verPedido = () => abrir(() => head("Tu pedido", "Seguir vendiendo") + `<div style="display:flex;flex-direction:column">${pedidoHTML(true)}</div>`);
ACT.menos = (el, d) => { cambiarCantidad(d.id, -1); saveCart(); draw(); redrawSheet(true); if (!S.cart.length) cerrar(); };
ACT.mas1 = (el, d) => { cambiarCantidad(d.id, 1); saveCart(); draw(); redrawSheet(true); };
ACT.quitar = (el, d) => { S.cart = S.cart.filter(c => claveLinea(c) !== d.id); saveCart(); draw(); redrawSheet(true); if (!S.cart.length) cerrar(); };
ACT.vaciar = async () => { if (!S.cart.length) return; if (cantCarrito() >= 3 && !(await confirmar({titulo: "¿Cancelar la venta?", texto: "Se borrará todo el pedido.", si: "Sí, cancelar", no: "No, seguir", peligro: true}))) return; S.cart = []; saveCart(); cerrar(); draw(); };

/* ---------- cobrar ---------- */
Object.assign(S, {desc: 0, descModo: "", cliente: null, mas: false});
function totalConDesc() { return totalCarrito() - clamp(S.desc, 0, totalCarrito()); }
function cobroHTML() {
  const sub = totalCarrito(), total = totalConDesc(), rec = num(S.recibido) || (S.metodo === "Efectivo" ? total : 0), cambio = S.metodo === "Efectivo" ? rec - total : 0;
  // sugerencias: exacto, redondeos útiles (siguiente mil, cinco mil y diez mil) y billetes grandes; además "Otro valor" para escribir lo que entregó
  const billetes = uniq([total, Math.ceil(total / 1000) * 1000, Math.ceil(total / 5000) * 5000, Math.ceil(total / 10000) * 10000].concat(BILLETES.filter(b => b >= total))).filter(b => b >= total).sort((a, b) => a - b).slice(0, 5);
  const otro = S.recOtro || (S.recibido !== "" && !billetes.includes(num(S.recibido)));
  return head("Cobrar", "Volver al pedido") + `
  <div style="text-align:center;margin:4px 0 14px"><span class="muted">TOTAL A PAGAR</span><div class="big" style="font-size:46px">${fmt(total)}</div>${S.desc > 0 ? `<span class="pill ok">Descuento ${fmt(S.desc)}</span>` : ""}</div>
  <label class="f">¿Cómo paga?</label>
  <div class="paygrid">${METODOS.map(m => `<button data-act="metodo" data-v="${esc(m)}" aria-pressed="${m === S.metodo}" style="min-height:58px;font-size:15px">${esc(m)}</button>`).join("")}</div>
  ${S.metodo === "Efectivo" ? `<label class="f">¿Con cuánto paga?</label><div class="btns">${billetes.map(b => `<button class="btn ${!otro && rec === b ? "pri" : "ghost"}" style="flex:1;min-width:30%" data-act="recibido" data-v="${b}">${b === total ? "Exacto" : fmt(b)}</button>`).join("")}<button class="btn ${otro ? "pri" : "ghost"}" style="flex:1;min-width:30%" data-act="recibidoOtro">Otro valor</button></div>
    ${otro ? `<label class="f" for="rc-v">Valor que entregó el cliente</label><input class="in money" id="rc-v" inputmode="numeric" autocomplete="off" value="${S.recibido !== "" ? fmt(num(S.recibido)) : ""}" placeholder="$0" style="font-size:24px;min-height:56px">${teclado("rc-v")}` : ""}
    <div class="row" style="border:0;margin-top:6px"><b>Cambio</b><span class="big" id="rc-cambio" style="font-size:30px;color:${cambio < 0 ? "var(--danger)" : "var(--marca-d)"}">${cambio < 0 ? "Faltan " + fmt(-cambio) : fmt(cambio)}</span></div>`
  : esDigital(S.metodo) ? `<label class="check" style="margin-top:12px"><input type="checkbox" id="pago-visto" ${S.pagoVisto ? "checked" : ""}> Ya vi el aviso de que llegó el pago</label><p class="xs muted" style="margin:4px 0 0">Si todavía no llega, deja la casilla sin marcar: la venta queda «por confirmar» y se confirma después en Caja («Ya llegó»).</p>` : ""}
  <details style="margin:14px 0"${S.mas ? " open" : ""}><summary class="small" style="font-weight:700;cursor:pointer;min-height:40px;display:flex;align-items:center" data-act="masOpc">Más opciones</summary>
    <label class="f">Descuento</label><div class="btns">${[0, 5, 10].map(p => `<button class="btn ${S.descModo === String(p) ? "pri" : "ghost"} sm" data-act="descuento" data-p="${p}">${p === 0 ? "Sin descuento" : p + "%"}</button>`).join("")}</div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="pidefactura" data-act-change="pideFactura" ${S.cliente ? "checked" : ""}> El cliente pide factura a su nombre</label>
    ${S.cliente ? `<div class="split" style="margin-top:8px"><div><label class="f" for="c-doc">Documento (CC o NIT)</label><input class="in plain" id="c-doc" inputmode="numeric" value="${esc(S.cliente.doc || "")}"></div><div><label class="f" for="c-nom">Nombre o razón social</label><input class="in plain" id="c-nom" value="${esc(S.cliente.nombre || "")}"></div></div><label class="f" for="c-mail">Correo para enviar la factura</label><input class="in plain" id="c-mail" type="email" value="${esc(S.cliente.correo || "")}">` : ""}
  </details>
  <button class="btn pri xl wide" data-act="confirmarVenta" ${cobrando ? "disabled" : ""}>${ic("ok", 22)} CONFIRMAR VENTA · ${fmt(total)}</button>`;
}
ACT.masOpc = () => { S.mas = !S.mas; };
ACT.cobrar = () => {
  if (!S.cart.length) { toast("Toca un producto para empezar.", true); return; }
  if (!DS.canWrite) { toast("Tienes acceso de solo lectura.", true); return; }
  const c = cajaHoy(), st = cajaEstado(c); if (st === "sin") { ACT.abrirCaja(); return; } if (st === "cerrada") { toast("La caja de hoy está cerrada.", true); return; }
  S.recibido = ""; S.recOtro = false; S.desc = 0; S.descModo = ""; S.cliente = null; S.mas = false; S.metodo = "Efectivo"; S.pagoVisto = false;   // cada venta empieza en efectivo (no hereda el método de la anterior)
  abrir(() => cobroHTML());
};
ACT.metodo = (el, d) => { S.metodo = d.v; S.pagoVisto = false; if (d.v !== "Efectivo") { S.recibido = ""; S.recOtro = false; } redrawSheet(true); };
ACT.recibido = (el, d) => { S.recibido = d.v; S.recOtro = false; redrawSheet(true); };
ACT.recibidoOtro = () => { S.recOtro = true; S.recibido = ""; redrawSheet(true); const i = $("#rc-v"); if (i) i.focus(); };
ACT.descuento = (el, d) => { const p = Number(d.p); S.descModo = String(p); S.desc = Math.round(totalCarrito() * p / 100); S.mas = true; redrawSheet(true); };
document.addEventListener("change", e => {
  if (e.target.id === "pidefactura") { S.cliente = e.target.checked ? {doc: "", nombre: "", correo: ""} : null; S.mas = true; redrawSheet(true); }
  if (e.target.id === "pago-visto") S.pagoVisto = e.target.checked;
  if (e.target.id === "c-doc" || e.target.id === "c-nom" || e.target.id === "c-mail") S.cliente = {doc: $("#c-doc").value.trim(), nombre: $("#c-nom").value.trim(), correo: $("#c-mail").value.trim()};
});
ACT.confirmarVenta = async () => {
  if (cobrando) return; const total = totalConDesc(), rec = num(S.recibido) || total;
  if (S.metodo === "Efectivo" && rec < total) { toast("El efectivo recibido no alcanza.", true); return; }
  if (S.cliente) S.cliente = {doc: ($("#c-doc") || {value: S.cliente.doc}).value.trim(), nombre: ($("#c-nom") || {value: S.cliente.nombre}).value.trim(), correo: ($("#c-mail") || {value: S.cliente.correo}).value.trim()};
  if (S.cliente && (!S.cliente.doc || !S.cliente.nombre)) { toast("Para la factura escribe el documento y el nombre.", true); return; }
  const casilla = $("#pago-visto"); if (casilla) S.pagoVisto = casilla.checked;
  const visto = esDigital(S.metodo) && !!S.pagoVisto;
  cobrando = true; redrawSheet(true);
  try {
    const v = await registrarVenta({m: S.metodo, desc: S.desc, recibido: rec, cliente: S.cliente, confirmada: visto});
    S.cart = []; saveCart(); S.cliente = null; S.desc = 0; S.recibido = ""; S.recOtro = false; S.pagoVisto = false;
    const off = DS.mode === "db" && !SYNC.online;
    abrir(() => `<div class="done" data-v="${esc(v.id)}"><div class="tick">${ic("ok", 52)}</div><h2 style="margin:14px 0 4px">Venta realizada</h2><div class="big">${fmt(v.total)}</div><p class="muted" style="margin:6px 0 0">${esc(v.m)}${v.m === "Efectivo" && v.cambio > 0 ? " · Cambio: <b>" + fmt(v.cambio) + "</b>" : ""}</p>${off ? '<p class="small muted">Guardada en este equipo. Se enviará sola cuando vuelva Internet.</p>' : ""}<button class="btn pri xl wide" style="margin-top:16px" data-act="cerrar" autofocus>Nueva venta</button><button class="btn ghost wide" style="margin-top:8px" data-act="anular" data-id="${esc(v.id)}">Fue un error: anular</button></div>`);
    clearTimeout(doneTimer); const vid = v.id; doneTimer = setTimeout(() => { const el = $("#panel .done"); if (sheetFn && el && el.dataset.v === vid) cerrar(); }, 2600); draw();
  } catch (e) {
    if (e.abrirCaja) { cerrar(); ACT.abrirCaja(); } else toast(e.message && !e.code ? e.message : errMsg(e), true);
  } finally { cobrando = false; redrawSheet(true); }
};

/* ---------- caja ---------- */
// el detalle de cada entrada, salida o pago de la caja (hora, para qué, cuánto y quién), para encontrarlo sin ir a otra pantalla
const detMovs = (c, tipo) => (c.movs || []).filter(m => m.tipo === tipo).sort((a, b) => (a.t || 0) - (b.t || 0)).map(m => `<div class="small muted">${m.t ? hora(m.t) + " · " : ""}${esc(m.motivo || "Sin detalle")} · ${fmt(m.monto)}${nombreDe(m.uid) ? " · " + esc(nombreDe(m.uid)) : ""}</div>`).join("");
function cajaCardHTML(c, mia) {
  const st = cajaEstado(c), ci = (c.cierres || []).slice(-1)[0], adm = esAdmin(), k = st === "cerrada" && ci ? cajaAlCerrar(c, ci) : cajaCalc(c);   // cerrada: tal como se cerró (lo revisado después va abajo)
  return `<div class="card"><div class="row" style="padding-top:0"><div class="l"><h3 style="margin:0">${esc(c.devNombre || (col("dispositivos")[c.dev] || {}).nombre || "Caja")}</h3><div class="small muted">${st === "abierta" ? "Abierta " + hora(c.apertura.t) : st === "cerrada" ? "Cerrada " + (ci ? hora(ci.t) : "") : "Sin abrir"}</div></div>
    <span class="pill ${st === "abierta" ? "ok" : st === "cerrada" ? "" : "warn"}">${st === "abierta" ? "Abierta" : st === "cerrada" ? "Cerrada" : "Sin abrir"}</span></div>
    ${c.apertura ? `<div class="row"><div class="l">Empezó con</div><div class="r">${fmt(k.apertura)}</div></div>
    <div class="row"><div class="l">Ventas en efectivo</div><div class="r">+ ${fmt(k.efectivo)}</div></div>
    ${k.ingresos ? `<div class="row"><div class="l">Entró dinero${detMovs(c, "ingreso")}</div><div class="r">+ ${fmt(k.ingresos)}</div></div>` : ""}
    ${k.retiros ? `<div class="row"><div class="l">Salió dinero${detMovs(c, "retiro")}</div><div class="r">− ${fmt(k.retiros)}</div></div>` : ""}
    ${k.gastos ? `<div class="row"><div class="l">Pagos hechos${detMovs(c, "gasto")}</div><div class="r">− ${fmt(k.gastos)}</div></div>` : ""}
    <div class="row"><div class="l"><b>Debería haber en efectivo</b></div><div class="r big" style="font-size:26px">${fmt(k.esperado)}</div></div>
    ${Object.entries(k.por).filter(([m]) => m !== "Efectivo").map(([m, v]) => `<div class="row"><div class="l">${esc(m)}</div><div class="r">${fmt(v)}</div></div>`).join("")}
    ${ci ? (() => { const r = difCierre(c), ok = Math.abs(r.final) < 1, rev = r.revisada && !ok;   // la diferencia que queda después de lo que revisó el administrador
      return `<div class="notice ${ok ? "ok" : rev ? "" : "bad"}" style="margin:10px 0 0"><b>${Math.abs(r.orig) < 1 ? "La caja cuadró" : r.orig > 0 ? "Sobraban " + fmt(r.orig) + " al cerrar" : "Faltaban " + fmt(-r.orig) + " al cerrar"}</b><br>Contado: ${fmt(ci.contado)}${ci.obs ? " · " + esc(ci.obs) : ""}
        ${r.items.length ? `<div class="small" style="margin-top:6px">${r.items.map(x => "• " + esc(ajusteTxt(x))).join("<br>")}</div><div style="margin-top:4px"><b>${ok ? "Con lo revisado, cuadra." : rev ? "Revisada: se aceptó " + (r.final < 0 ? "el faltante de " + fmt(-r.final) : "el sobrante de " + fmt(r.final)) + "." : "Queda: " + (r.final < 0 ? "faltan " + fmt(-r.final) : "sobran " + fmt(r.final)) + "."}</b></div>` : ""}</div>
        ${adm && st === "cerrada" && Math.abs(r.orig) >= 1 ? `<button class="btn ${ok || rev ? "ghost" : "pri"} sm" style="margin-top:10px" data-act="resolverDif" data-id="${esc(c.id)}">${ok || rev ? "Ver la revisión" : "Resolver la diferencia"}</button>` : ""}`; })() : ""}` : ""}
    ${adm && st === "cerrada" ? `<button class="btn ghost sm" style="margin-top:10px" data-act="reabrir" data-id="${esc(c.id)}">Reabrir caja</button>` : ""}</div>`;
}
const CHECK_AP = [["caja", "Caja abierta con el efectivo inicial"], ["inv", "Revisé el inventario"], ["neveras", "Las neveras funcionan"], ["luces", "Prendí todas las luces"], ["musica", "Puse la música"], ["prods", "Los productos están disponibles"], ["limpieza", "El local está limpio"]];
const CHECK_TARDE = [["luzAfuera", "Prendí la luz de afuera (a las 5:30 p. m.)"]];
const CHECK_CI = [["caja", "Caja cerrada"], ["efectivo", "Efectivo contado"], ["inv", "Revisé el inventario"], ["mermas", "Anoté lo que se dañó"], ["novedades", "Anoté las novedades"]];
/* listas plegables: queda abierta la que toca a esta hora y aún no está completa (o la que la persona abrió) */
S.chkOpen = {};
document.addEventListener("toggle", e => { const d = e.target; if (d && d.classList && d.classList.contains("chk")) S.chkOpen[d.dataset.g] = d.open; }, true);
const chkToca = g => { const h = new Date().getHours(); return g === "apertura" ? h < 14 : g === "tarde" ? yaEsHoraDeLuz() : h >= 18; };
function checklistHTML(grupo, items) {
  const cl = checklistDe(S.today)[grupo] || {}, hechos = items.filter(([k]) => cl[k]).length, completa = hechos === items.length;
  const abierta = grupo in S.chkOpen ? S.chkOpen[grupo] : !completa && chkToca(grupo);
  return `<details class="card chk" data-g="${grupo}"${abierta ? " open" : ""}><summary><h3 style="margin:0">${({apertura: "Al abrir", tarde: "En la tarde", cierre: "Al cerrar"})[grupo] || ""}</h3><span class="pill ${completa ? "ok" : ""}">${completa ? ic("ok", 13) + " " : ""}${hechos}/${items.length}</span></summary><div class="chk-items">${items.map(([k, t]) => { const antes = grupo === "tarde" && !cl[k] && !yaEsHoraDeLuz();   // la luz de afuera se marca desde las 5:30 p. m. (si no, la alerta no saldría)
    return `<label class="check" style="width:100%;padding:6px 0;min-height:48px${antes ? ";opacity:.6" : ""}"><input type="checkbox" data-act-change="check" data-g="${grupo}" data-k="${k}" ${cl[k] ? "checked" : ""} ${antes ? "disabled" : ""}> ${esc(t)}${antes ? ' <span class="xs muted">· se marca desde las 5:30 p. m.</span>' : ""}</label>`; }).join("")}</div></details>`;
}
document.addEventListener("change", e => { const t = e.target; if (t.dataset && t.dataset.actChange === "check") toggleChecklist(t.dataset.g, t.dataset.k).catch(err => toast(errMsg(err), true)); });
const cajaPendiente = () => cajasAll().filter(x => x.dev === DEV.id && x.fecha < S.today && x.apertura && cajaEstado(x) === "abierta").sort((a, b) => b.fecha.localeCompare(a.fecha))[0] || null;
const cajaSel = () => cajasAll().find(x => x.id === S.cierreId) || cajaHoy();
const avisoCajaPendiente = () => { const p = cajaPendiente(); return p ? `<div class="alertrow" style="border-color:var(--warn)"><span class="sev warn"></span><div style="flex:1"><b>La caja del ${esc(diaLargo(p.fecha).toLowerCase())} quedó abierta.</b><span>Cuenta el efectivo y ciérrala antes de abrir la de hoy.</span></div><button class="btn pri sm" data-act="cerrarCaja" data-id="${esc(p.id)}">Cerrar esa caja</button></div>` : ""; };
VIEWS.caja = () => {
  const c = cajaHoy(), st = cajaEstado(c), todas = cajasAll().filter(x => x.fecha === S.today && x.id !== (c && c.id));
  let principal = "";
  if (st === "sin") principal = `<div class="card" style="text-align:center;padding:26px 16px">${ic("caja", 56)}<h3 style="margin:10px 0 6px">La caja está cerrada</h3><p class="muted" style="margin:0 0 16px">Ábrela para empezar a vender. Te preguntamos con cuánto efectivo empiezas.</p><button class="btn pri xl wide" data-act="abrirCaja">${ic("caja", 22)} ABRIR CAJA</button></div>`;
  else principal = cajaCardHTML(c, true) + (st === "abierta" ? `<div class="btns" style="margin-bottom:14px"><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="retiro">Sacar dinero</button><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="ingreso">Entró dinero</button><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="gasto">Pagué algo</button></div><button class="btn pri xl wide" data-act="cerrarCaja">${ic("lock", 22)} CERRAR CAJA</button>` : "");
  const adm = esAdmin();
  // el administrador ve todos los pagos por confirmar (la alerta los cuenta todos); la caja, los de los últimos 3 días
  const pend = ventasOk().filter(v => v.pend && (adm || v.fecha >= addDays(S.today, -3)));
  if (adm && S.cajaVista === "mes") return cabecera("Caja", "Acumulado del mes") + vistaCajaSeg() + cajaMesHTML();
  const btnNovedad = `<button class="btn ghost wide" style="margin-bottom:14px" data-act="novedad">${ic("editar", 18)} Reportar una novedad</button>`;
  return cabecera("Caja", "Hoy · " + diaLargo(S.today) + (DEV.nombre ? " · " + esc(DEV.nombre) : "")) + (adm ? vistaCajaSeg() : "") + avisoCajaPendiente() + (st === "sin" ? principal : cajaCardHTML(c, true)) +
    (st === "abierta" ? `<div class="btns caja-movs" style="margin-bottom:10px"><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="retiro">Sacar dinero</button><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="ingreso">Entró dinero</button><button class="btn ghost" style="flex:1" data-act="movCaja" data-t="gasto">Pagué algo</button></div>` : "") + btnNovedad +
    (st !== "sin" ? checklistHTML("apertura", CHECK_AP) : "") + (st === "abierta" ? checklistHTML("tarde", CHECK_TARDE) + checklistHTML("cierre", CHECK_CI) : st === "cerrada" ? checklistHTML("cierre", CHECK_CI) : "") +
    (pend.length ? `<div class="card"><h3>Pagos por confirmar</h3><p class="small muted" style="margin-top:-4px">Mira el aviso de tu banco o billetera. Si ya llegó, toca “Ya llegó”.</p>${(adm ? pend : pend.slice(-8)).slice().reverse().map(v => `<div class="row"><div class="l"><b>${fmt(v.total)}</b> <span class="pill">${esc(v.m)}</span><div class="small muted">${v.fecha !== S.today ? diaCorto(v.fecha) + " " : ""}${hora(v.t)}${v.ref ? " · " + esc(v.ref) : ""}</div></div><button class="btn pri sm" data-act="ya" data-id="${esc(v.id)}">Ya llegó</button></div>`).join("")}</div>` : "") +
    (st === "abierta" ? `<button class="btn pri xl wide" style="margin-bottom:14px" data-act="cerrarCaja">${ic("lock", 22)} CERRAR CAJA</button>` : "") +
    ventasHoyHTML() +
    (adm && todas.length ? `<h3>Otras cajas de hoy</h3>${todas.map(x => cajaCardHTML(x, false)).join("")}` : "");
};
ACT.ya = async (el, d) => { const v = ventasOk().find(x => x.id === d.id); if (v) { await guardar(() => confirmarPago(v), "Pago confirmado"); } };
const SUGERIDOS_APERTURA = [0, 50000, 100000, 200000];
ACT.abrirCaja = () => { const p = cajaPendiente(); if (p) { toast("Primero cierra la caja del " + diaCorto(p.fecha) + ".", true); ACT.cerrarCaja(null, {id: p.id}); return; } ACT.abrirCajaHoy(); };
ACT.abrirCajaHoy = () => abrir(() => `${head("Abrir caja")}<p style="margin-top:0">¿Con cuánto efectivo empiezas?</p>
  <div class="btns" style="margin-bottom:10px">${SUGERIDOS_APERTURA.map(m => `<button class="btn ghost" style="flex:1;min-width:45%" data-act="aperturaMonto" data-v="${m}">${m === 0 ? "$0 (sin base)" : fmt(m)}</button>`).join("")}</div>
  <label class="f" for="ap-monto">Otro valor</label><input class="in money" id="ap-monto" inputmode="numeric" value="${S.apMonto ? fmt(S.apMonto) : ""}" placeholder="$0">${teclado("ap-monto")}
  <button class="btn pri xl wide" style="margin-top:14px" data-act="doAbrir">${ic("ok", 22)} ABRIR CAJA</button>`, {});
ACT.aperturaMonto = (el, d) => { $("#ap-monto").value = Number(d.v) ? fmt(Number(d.v)) : "$0"; };
ACT.doAbrir = async () => { if (!$("#ap-monto").value.trim()) { toast("Escribe con cuánto efectivo empiezas, o toca «$0 (sin base)».", true); return; } const v = num($("#ap-monto").value); await guardar(async () => { await abrirCaja(v); cerrar(); draw(); }, "Caja abierta. ¡A vender!"); };
const MOT_MOV = {retiro: ["Retiro del dueño", "Consignación", "Devolución a cliente", "Cambio de billetes", "Otro"], ingreso: ["Base adicional", "Cambio de billetes", "Otro"], gasto: ["Insumos", "Domicilio", "Aseo", "Transporte", "Otro"]};
const TIT_MOV = {retiro: "Sacar dinero de la caja", ingreso: "Entró dinero a la caja", gasto: "Pagué algo con dinero de la caja"};
const permisoMov = () => esAdmin() || ((col("meta").permisos || {}).movimientosEmpleado !== false);
ACT.movCaja = (el, d) => { if (!permisoMov()) { toast("Pídele al administrador que haga este movimiento.", true); return; } S.movTipo = d.t;
  abrir(() => `${head(TIT_MOV[S.movTipo])}<label class="f" for="mv-monto">¿Cuánto?</label><input class="in money" id="mv-monto" inputmode="numeric" placeholder="$0">${teclado("mv-monto")}
  <label class="f">¿Para qué?</label>${sel("mv-mot", MOT_MOV[S.movTipo], "")}${S.movTipo === "retiro" ? `<p class="xs muted" style="margin:4px 0 0">¿Devolución de una venta con la caja todavía abierta? Mejor anula la venta en «Ventas de hoy»: la caja se ajusta sola. «Devolución a cliente» es para ventas de cajas ya cerradas.</p>` : ""}${S.movTipo === "gasto" && esAdmin() ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="mv-mp"> Es mercancía que se vende y ya tiene costo en OLI (helado, paletas, cucuruchos, barquillos…)</label><p class="xs muted" style="margin:2px 0 0 30px">Así no se resta dos veces: ya se resta en el costo de cada venta. Servilletas, jabón o transporte: déjalo sin marcar.</p>` : ""}<label class="f" for="mv-nota">Detalle (opcional)</label><input class="in plain" id="mv-nota" placeholder="Ej: compra de vasos">
  <button class="btn pri xl wide" style="margin-top:14px" data-act="doMov">GUARDAR</button>`); };
ACT.doMov = async () => { const m = num($("#mv-monto").value), mot = selVal("mv-mot"), nota = $("#mv-nota").value.trim(); if (!mot) { toast("Elige para qué fue.", true); return; }
  const mp = S.movTipo === "gasto" && esAdmin() && !!($("#mv-mp") || {}).checked;   // mercancía con costo: categoría «Materia prima» (Dinero no la resta dos veces)
  // la categoría sale del motivo: los insumos (barquillos, vasos, servilletas…) tienen costo y ya se restan en el costo de lo vendido
  const cat = S.movTipo !== "gasto" ? "" : mp ? BASE_COSTO : ({Transporte: "Transporte", Domicilio: "Transporte"})[mot] || "Otros";   // materia prima solo si el administrador lo marca: «Insumos» puede ser leche, vasos o una jarra, que sí se restan
  await guardar(async () => { await movimientoCaja(S.movTipo, m, mot + (nota ? " · " + nota : ""), cat); cerrar(); draw(); }, "Guardado"); };
ACT.cerrarCaja = (el, d) => { S.cierreId = (d && d.id) || (cajaHoy() || {}).id || ""; const c = cajaSel(); if (!c) return; const k = cajaCalc(c); S.cierreVal = ""; abrir(() => {
  return `${head(c.fecha === S.today ? "Cerrar caja" : "Cerrar la caja del " + diaCorto(c.fecha))}<div class="card flat"><div class="row" style="padding-top:0"><div class="l">Ventas ${c.fecha === S.today ? "de hoy" : "de ese día"}</div><div class="r">${fmt(k.ventas)}</div></div>${Object.entries(k.por).map(([m, v]) => `<div class="row"><div class="l">${esc(m)}</div><div class="r">${fmt(v)}</div></div>`).join("")}
    <div class="row"><div class="l"><b>Efectivo que debería haber</b></div><div class="r big" style="font-size:26px">${fmt(k.esperado)}</div></div></div>
  <label class="f" for="ci-monto">¿Cuánto efectivo hay realmente en la caja?</label><input class="in money" id="ci-monto" inputmode="numeric" placeholder="$0" style="font-size:24px;min-height:58px">${teclado("ci-monto")}
  <div id="ci-dif" style="margin:10px 0"></div><div id="ci-obs"></div>
  <button class="btn pri xl wide" data-act="doCerrar">${ic("lock", 22)} CERRAR CAJA</button>`; }); };
document.addEventListener("input", e => {
  if (e.target.id === "rc-v") { S.recibido = e.target.value.trim() === "" ? "" : String(num(e.target.value)); const total = totalConDesc(), rec = num(S.recibido) || total, c = rec - total, el = $("#rc-cambio");
    if (el) { el.textContent = c < 0 ? "Faltan " + fmt(-c) : fmt(c); el.style.color = c < 0 ? "var(--danger)" : "var(--marca-d)"; } return; }
  if (e.target.id === "ci-monto") { const cs = cajaSel(); if (!cs) return; const k = cajaCalc(cs), v = num(e.target.value), dif = v - k.esperado, has = e.target.value.trim() !== "";
    $("#ci-dif").innerHTML = has ? `<div class="notice ${dif === 0 ? "ok" : "bad"}"><b>${dif === 0 ? "La caja cuadra" : dif > 0 ? "Sobran " + fmt(dif) : "Faltan " + fmt(-dif)}</b></div>` : "";
    $("#ci-obs").innerHTML = has && dif !== 0 ? `<label class="f">¿Qué pasó?</label>${sel("ci-mot", (dif < 0 ? ["Error de cambio", "Gasto sin anotar", "Retiro sin anotar", "Pagaron por transferencia o QR"] : ["Error de cambio", "Retiro sin anotar"]).concat(["No sé"]), "")}${dif < 0 ? `<p class="xs muted" style="margin:4px 0 0">«Pagaron por transferencia o QR»: una venta se marcó como efectivo pero la pagaron por otro medio. Esa plata está en la cuenta, no en la caja.</p>` : ""}<label class="f" for="ci-nota">Detalle (opcional)</label><input class="in plain" id="ci-nota">` : ""; }
  if (e.target.id === "qsearch") { S.q = e.target.value; const g = $("#grid"); if (g) g.innerHTML = gridHTML(); }
});
ACT.doCerrar = async () => { const raw = $("#ci-monto").value; if (!raw.trim()) { toast("Escribe cuánto efectivo hay en la caja.", true); return; } const mot = selVal("ci-mot"), nota = ($("#ci-nota") || {value: ""}).value.trim();
  const cs = cajaSel(); if (!cs) { toast("No hay una caja abierta para cerrar.", true); return; } const k = cajaCalc(cs), dif = num(raw) - k.esperado; if (dif !== 0 && !mot) { toast("Elige qué pasó con la diferencia.", true); return; }
  await guardar(async () => { const ci = await cerrarCaja(num(raw), (mot ? mot : "") + (nota ? " · " + nota : ""), cs); S.cierreId = ""; abrir(() => `<div class="done"><div class="tick">${ic("ok", 52)}</div><h2 style="margin:14px 0 4px">Caja cerrada</h2><p class="muted">Vendiste ${fmt(ci.resumen.ventas)} en ${ci.resumen.n} ventas.<br>${ci.dif === 0 ? "La caja cuadró." : ci.dif > 0 ? "Sobraron " + fmt(ci.dif) + "." : "Faltaron " + fmt(-ci.dif) + "."}</p><button class="btn pri xl wide" data-act="cerrar">Listo</button></div>`); draw(); }); };
ACT.reabrir = async (el, d) => { const c = d.id ? cajasAll().find(x => x.id === d.id) : cajaHoy(); if (c && await confirmar({titulo: "¿Reabrir la caja?", texto: "Quedará registrado quién la reabrió.", si: "Sí, reabrir", no: "No"})) await guardar(() => reabrirCaja(c), "Caja reabierta"); };

// plata de la caja: un doble toque mientras se guarda no anota dos veces el mismo movimiento ni cierra dos veces
for (const k of ["doMov", "doCerrar"]) { const f = ACT[k]; if (f) ACT[k] = (el, d) => unaVez("act:" + k, () => f(el, d)); }
