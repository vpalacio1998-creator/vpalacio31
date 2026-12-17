/* ============ 70 · CENTRO DE COMANDO OLI (inicio del administrador) ============
   Orden del DOM = orden móvil. En escritorio se reparte en dos columnas; lo urgente sube solo. */
const NAMES = {};
function nombreDe(uid) { return NAMES[uid] || (uid === DS.uid && DS.nombre ? DS.nombre : ""); }
async function pedirNombres(ids) {
  ids = uniq(ids.filter(i => i && i !== "local" && !(i in NAMES))); if (!ids.length) return;
  if (DS.backend === "supabase") return nombresServidor();
  if (!window.claude || !window.claude.use) return;
  try { const u = await window.claude.use("user"); if (!u) return; const ps = await u.profiles(ids); let ch = false; for (const i of ids) { NAMES[i] = (ps[i] && ps[i].name) || ""; ch = true; } if (ch) changed(); } catch (e) {}
}
// con servidor: el administrador lee los nombres de las personas de su negocio (memberships; el servidor solo se los deja ver a él).
// Una persona que no aparece se vuelve a buscar como mucho una vez por minuto (p. ej. una cuenta recién creada).
const NOMBRES_SB = {org: null, t: 0, cargando: false, lista: null};
async function nombresServidor() {
  // solo con una sesión de administrador ya verificada (no mientras se cierra o se abre otra: saldría sin sesión)
  if (!DS.isAdmin || !DS.uid || !SB.client || !SB.org || DS.needsLogin || SB.sinVerificar || SB.salio || SB.ingresando || NOMBRES_SB.cargando || (NOMBRES_SB.org === SB.org && Date.now() - NOMBRES_SB.t < 60000)) return;
  const org = SB.org, gen = SB.gen; NOMBRES_SB.cargando = true;
  try {
    const r = await withTimeout(Promise.resolve(SB.client.from("memberships").select("user_id,display_name,role,active").eq("org_id", org)), 9000);
    if (r && !r.error && Array.isArray(r.data) && org === SB.org && gen === SB.gen && DS.isAdmin) {
      let ch = false; for (const m of r.data) { const n = String(m.display_name || "").trim(); if (m.user_id && n && NAMES[m.user_id] !== n) { NAMES[m.user_id] = n; ch = true; } }
      NOMBRES_SB.org = org; NOMBRES_SB.t = Date.now(); NOMBRES_SB.lista = r.data.filter(m => m && m.user_id); changed();
    }
  } catch (e) {} finally { NOMBRES_SB.cargando = false; }
}
function olvidarNombres() { for (const k of Object.keys(NAMES)) delete NAMES[k]; NOMBRES_SB.org = null; NOMBRES_SB.t = 0; NOMBRES_SB.lista = null; }
// dic-2026: el inicio empieza sencillo (lo que entra y lo que sale); "Completa" muestra todo el análisis. Clave nueva para que todos arranquen en sencillo.
const comandoModo = () => { try { return localStorage.getItem("oli-home2") || "resumida"; } catch (e) { return "resumida"; } };
ACT.modoHome = (el, d) => { try { localStorage.setItem("oli-home2", d.v); } catch (e) {} draw(); };
ACT.comp = (el, d) => { S.comp = d.v; draw(); };
S.comp = "dow";

function eventosHoy(max = 60) {
  const t = S.today, ev = [], disp = col("dispositivos"), dn = dev => (disp[dev] || {}).nombre || "";
  for (const v of ventasAll().filter(v => v.fecha === t)) ev.push({t: v.t, k: v.anulada ? "anul" : "venta", ic: v.anulada ? "x" : "ok", a: v.anulada ? "Venta anulada" : "Nueva venta", b: (v.items || []).slice(0, 3).map(i => nombreCorto({nombre: i.n}) + " × " + i.q).join(", ") + ((v.items || []).length > 3 ? "…" : ""), c: fmt(v.total) + " · " + v.m, quien: v.uid, dev: dn(v.dev)});
  for (const c of cajasAll().filter(c => c.fecha === t)) for (const m of (c.movs || [])) if (m.t) ev.push({t: m.t, k: "caja", ic: m.tipo === "gasto" ? "finanzas" : "caja", a: m.tipo === "gasto" ? "Pago desde la caja" : m.tipo === "retiro" ? "Salió dinero de la caja" : "Entró dinero a la caja", b: m.motivo || "", c: fmt(m.monto), quien: m.uid});
  for (const c of cajasAll().filter(c => c.fecha === t)) { if (c.apertura) ev.push({t: c.apertura.t, k: "caja", ic: "caja", a: "Caja abierta", b: dn(c.dev) || c.devNombre || "", c: fmt(c.apertura.monto), quien: c.apertura.uid}); for (const ci of (c.cierres || [])) ev.push({t: ci.t, k: "caja", ic: "lock", a: "Caja cerrada", b: dn(c.dev) || c.devNombre || "", c: ci.dif === 0 ? "Cuadró" : "Diferencia " + fmt(ci.dif), quien: ci.uid}); for (const m of (c.movs || [])) ev.push({t: m.t, k: "caja", ic: "moneda", a: (m.tipo === "retiro" ? "Salió dinero de caja" : m.tipo === "ingreso" ? "Entró dinero a caja" : "Pago desde caja") + (m.sinPermiso ? " (sin permiso)" : ""), b: m.motivo, c: fmt(m.monto), quien: m.uid}); }
  for (const g of Object.values(col("gastos"))) if (g.fecha === t && g.t) ev.push({t: g.t, k: "gasto", ic: "finanzas", a: "Gasto registrado", b: (g.cat || "") + (g.desc ? " · " + g.desc : ""), c: fmt(g.valor), quien: g.uid});
  for (const m of mermasAll().filter(m => m.fecha === t)) ev.push({t: m.t, k: "merma", ic: "merma", a: "Pérdida anotada", b: ((prod(m.pid) || {}).nombre || "") + " × " + m.q, c: m.motivo, quien: m.uid});
  return ev.sort((a, b) => b.t - a.t).slice(0, max);
}
const evHTML = e => `<div class="row" style="padding:9px 0;align-items:flex-start"><span style="color:var(--marca);margin-top:2px">${ic(e.ic, 18)}</span><div class="l" style="flex:1"><b>${esc(e.a)}</b><div class="small muted">${esc(e.b || "")}${e.quien && nombreDe(e.quien) ? " · " + esc(nombreDe(e.quien)) : e.dev ? " · " + esc(e.dev) : ""}</div></div><div style="text-align:right"><div class="small" style="font-weight:700">${esc(e.c || "")}</div><div class="xs muted">${hora(e.t)}</div></div></div>`;
ACT.verTodoEventos = () => abrir(() => head("Lo que pasó hoy") + (eventosHoy().length ? eventosHoy().map(evHTML).join("") : '<p class="muted">Todavía no hay movimientos hoy.</p>'), {live: true, wide: true});

/* ---- bloques ---- */
function bEncabezado() {
  const nm = (DS.nombre || "").split(" ")[0], ult = Math.max(DS.lastRemote || 0, SYNC.ultima || 0), off = DS.mode === "db" && !SYNC.online;
  return `<div class="full" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><div class="muted small">${diaLargo(S.today)} · <span id="reloj">${hora(Date.now())}</span></div><h2 style="margin:2px 0 0">${saludo()}${nm ? ", " + esc(nm) : ""} 🌱</h2><div class="muted small">Así va OLI hoy</div></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${off ? `<span class="pill warn">${ic("alerta", 14)} Sin conexión</span>` : `<span class="pill ok"><span class="dot"></span>EN TIEMPO REAL</span>`}
    <div class="seg"><button data-act="modoHome" data-v="resumida" aria-pressed="${comandoModo() === "resumida"}">Sencilla</button><button data-act="modoHome" data-v="completa" aria-pressed="${comandoModo() === "completa"}">Completa</button></div></div></div>
    ${off ? `<div class="full notice">Estás viendo el último estado recibido${ult ? " (" + haceTxt(ult) + ")" : ""}. Los números pueden no incluir las ventas más recientes.</div>` : ""}`;
}
function bEstado() {
  const e = estadoGeneral(), col2 = {ok: "var(--marca)", warn: "var(--warn)", bad: "var(--danger)"}[e.nivel], ico = e.nivel === "ok" ? "ok" : "alerta";
  return `<div class="full card" style="border-left:6px solid ${col2};padding:18px"><div style="display:flex;gap:12px;align-items:flex-start"><span style="color:${col2}">${ic(ico, 30)}</span><div style="min-width:0"><div style="font-family:var(--display);font-weight:600;font-size:22px">${e.titulo}</div><p style="margin:4px 0 0;font-size:16px">${esc(e.linea)}</p></div></div></div>`;
}
function bAtencion() {
  const rh = riesgoHoras(), al = alertas().filter(a => a.sev === "bad" && a.tipo === "inventario")[0], r = rh[0];
  if (!r && !al) return "";
  if (r) return `<div class="full card" style="border:2px solid var(--warn);background:var(--warn-soft)"><div class="small" style="font-weight:700;letter-spacing:.06em;color:var(--warn)">${ic("alerta", 14)} ATENCIÓN</div><h3 style="margin:6px 0">${esc(r.p.nombre)} probablemente se agotará antes de las ${hora(r.hora)}.</h3>
    <div class="kpis k3" style="margin:8px 0"><div class="kpi"><span>Inventario</span><b>${Math.max(0, r.st)}</b></div><div class="kpi"><span>Se vende</span><b>${fmtN(r.r, 1)}/h</b></div><div class="kpi"><span>Alcanza</span><b>${fmtN(r.horas, 1)} h</b></div></div>
    <p style="margin:0 0 10px"><b>Recomendación:</b> reponer ${r.rec} unidades.</p><div class="btns"><button class="btn pri" data-act="resolver" data-id="${esc(r.p.id)}" data-q="${r.rec}">RESOLVER</button><button class="btn ghost" data-act="porque" data-id="${esc(r.p.id)}">¿Por qué?</button></div></div>`;
  return `<div class="full card" style="border:2px solid var(--danger);background:var(--danger-soft)"><div class="small" style="font-weight:700;letter-spacing:.06em;color:var(--danger)">${ic("alerta", 14)} ATENCIÓN</div><h3 style="margin:6px 0">${esc(al.t)}</h3><p style="margin:0 0 10px">${esc(al.d || "")}</p><div class="btns"><button class="btn pri" data-act="ir" data-r="compras">Ver qué pedir</button></div></div>`;
}
ACT.resolver = (el, d) => { const p = prod(d.id), q = Number(d.q) || 1; abrir(() => head("Resolver: " + p.nombre) + `<p style="margin-top:0">OLI crea un pedido pendiente con <b>${q}</b> unidades. Luego puedes ajustarlo en Compras.</p>
  <label class="f">Cantidad a pedir</label>${stepper("rs-q", q)}<label class="f" for="rs-prov">Proveedor (opcional)</label><input class="in plain" id="rs-prov" value="${esc(S.ultimoProv)}" placeholder="Ej: Distribuidora">
  <button class="btn pri xl wide" style="margin-top:14px" data-act="doResolver" data-id="${esc(d.id)}">CREAR PEDIDO</button>`); };
ACT.doResolver = async (el, d) => { const q = num($("#rs-q").value), p = prod(d.id), prov = $("#rs-prov").value.trim(); S.ultimoProv = prov;
  await guardar(async () => { await crearCompra({proveedor: prov, lineas: [{pid: d.id, q, costo: costoActual(d.id), ok: false}]}); cerrar(); irA("compras"); }, "Pedido creado: " + q + " de " + p.nombre); };
ACT.porque = (el, d) => abrirExplicacion(d.id, d.h || "3");
function bDinero() {
  const t = S.today, f = finanzas(t, t); let cmp = comparacion(S.comp); const modo = S.comp; if (cmp.delta == null && modo === "dow") { const alt = comparacion("7"); if (alt.delta != null) cmp = alt; }
  const m = metaHoy(), est = estimarCierre(), up = cmp.delta != null && cmp.delta >= 0;
  const prog = m ? clamp(f.ventas / m.meta, 0, 1.5) : 0, falta = m ? Math.max(0, m.meta - f.ventas) : 0, nec = m && f.ticket > 0 && falta > 0 ? Math.ceil(falta / f.ticket) : 0;
  return `<div class="full card" style="padding:18px"><div class="two wide-l" style="gap:20px">
    <div><div class="muted small" style="font-weight:700;letter-spacing:.05em">VENTAS HOY</div><div class="big" style="font-size:44px">${fmt(f.ventas)}</div>
      ${cmp.delta != null ? `<div style="margin-top:4px;font-weight:700;color:${up ? "var(--marca-d)" : "var(--danger)"}">${ic(up ? "sube" : "baja", 18)} ${up ? "↑" : "↓"} ${Math.abs(Math.round(cmp.delta * 100))}% <span class="muted" style="font-weight:500">vs ${esc(cmp.et)}</span></div><div class="small muted">Referencia: ${fmt(cmp.base)}</div>` : `<div class="small muted" style="margin-top:4px">Aún no hay suficiente historia para comparar.</div>`}
      <div class="seg" style="margin-top:10px">${MODOS_COMP.map(([k, l]) => `<button data-act="comp" data-v="${k}" aria-pressed="${S.comp === k}">${l}</button>`).join("")}</div></div>
    <div><div class="muted small" style="font-weight:700;letter-spacing:.05em">UTILIDAD ESTIMADA ${ayuda("Ventas menos el costo de lo vendido y todo lo que se registró como gasto hoy (también nómina, arriendo o servicios si se pagaron hoy). No resta la cuota diaria de los gastos fijos: esa va abajo, en «Lo que queda hoy».")}</div><div class="big" style="font-size:36px;color:${f.utilidad < 0 ? "var(--danger)" : "var(--marca-d)"}">${fmt(f.utilidad)}</div>
      <div class="small muted">Margen ${pct(f.margen, 1)}${f.sinCosto ? " · " + fmtN(f.sinCosto, 0) + " unidades sin costo" : ""}${f.sinCostoHelado ? " · falta el costo de algún sabor de helado" : ""}</div>
      <div class="row" style="padding:6px 0;margin-top:8px"><span class="small">Venta</span><b class="small">${fmt(f.ventas)}</b></div><div class="row" style="padding:6px 0"><span class="small">− Costo de lo vendido</span><b class="small">${fmt(f.cogs)}</b></div><div class="row" style="padding:6px 0"><span class="small">= Utilidad bruta</span><b class="small">${fmt(f.bruta)}</b></div>${totalFijos() ? (() => { const gv = gastosVariables(S.today, S.today), q = f.bruta - gv - fijoDia(), enFijos = f.gastos + (f.devol || 0) - gv; return `${enFijos > 0 ? `<div class="row" style="padding:6px 0"><span class="small muted">Pagado hoy que ya está en los gastos fijos ${ayuda("Nómina, arriendo o servicios registrados hoy: sí se restan en la utilidad de arriba, pero aquí no se restan otra vez porque ya están en la cuota diaria de los gastos fijos.")}</span><b class="small muted">${fmt(enFijos)}</b></div>` : ""}<div class="row" style="padding:6px 0"><span class="small">− Otros gastos de hoy ${ayuda("Gastos del día que no son arriendo, nómina ni servicios del plan (esos ya están en los gastos fijos), y devoluciones en efectivo.")}</span><b class="small">${fmt(gv)}</b></div><div class="row" style="padding:6px 0"><span class="small">− Gastos fijos del día ${ayuda("Arriendo, trabajadoras, servicios, impuestos: el total mensual dividido entre los días del mes.")}</span><b class="small">${fmt(fijoDia())}</b></div><div class="row" style="padding:6px 0"><b class="small">= Lo que queda hoy</b><b class="small" style="color:${q < 0 ? "var(--danger)" : "var(--marca-d)"}">${fmt(q)}</b></div>`; })() : `<div class="row" style="padding:6px 0"><span class="small">− Gastos de hoy${f.devol ? " y devoluciones en efectivo" : ""}</span><b class="small">${fmt(f.gastos + (f.devol || 0))}</b></div>`}</div></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
    <div class="two" style="gap:20px"><div>${bEquilibrio()}</div>
      <div><b>CIERRE ESTIMADO</b>${est.ok ? `<div class="big" style="font-size:26px;margin:4px 0">${fmtK(est.est)}</div><div class="small">Rango probable: <b>${fmtK(est.lo)} – ${fmtK(est.hi)}</b></div><div class="xs muted">Estimación basada en el comportamiento de hoy y en ${est.n} ${DOW[dowOf(S.today)]}s anteriores. No es una promesa.</div>` : `<p class="muted small" style="margin:6px 0 0">${esc(est.motivo)}</p>`}</div></div></div>`;
}
ACT.editMeta = () => abrir(() => head("Meta de hoy") + `<p class="muted" style="margin-top:0">¿Cuánto quieres vender por día?</p><input class="in money" id="mt-v" inputmode="numeric" value="${configNeg().metaDia ? fmt(configNeg().metaDia) : ""}" placeholder="$0" style="font-size:24px;min-height:58px">${teclado("mt-v")}<button class="btn pri xl wide" style="margin-top:14px" data-act="doMeta">GUARDAR META</button>`);
ACT.doMeta = async () => { await guardar(async () => { await guardarConfig({metaDia: num($("#mt-v").value)}); cerrar(); }, "Meta guardada"); };
const diasMes = () => parse(lastOfMonth(S.today)).getDate();
const fijoDia = () => Math.round(totalFijos() / diasMes());
// punto de equilibrio: cuánto de los gastos fijos del mes ya cubrió la utilidad bruta (ventas − costo) y cuánto falta
function equilibrio() {
  // el ritmo se mide desde el primer día con ventas del mes (si el negocio abrió a mitad de mes, no se cuentan días sin operar)
  const fijos = totalFijos(), mes = finanzas(firstOfMonth(S.today), S.today), hoy = finanzas(S.today, S.today), dm = diasMes(), primera = ventasOk().filter(v => v.fecha >= firstOfMonth(S.today)).map(v => v.fecha).sort()[0] || null, ini = primera || S.today, dia = diffDays(S.today, ini) + 1 + (parse(ini).getDate() - 1) * 0;
  const bruta = mes.bruta - gastosVariables(firstOfMonth(S.today), S.today), falta = Math.max(0, fijos - bruta), uds = mes.uds || 0, gU = uds ? mes.bruta / uds : 0, quedan = Math.max(1, dm - parse(S.today).getDate() + 1);   // días de calendario que quedan, contando hoy
  return {fijos, bruta, falta, avance: fijos ? clamp(bruta / fijos, 0, 1) : 0, esperado: fijos ? dia / (dm - parse(ini).getDate() + 1) : 0, diasOp: dm - parse(ini).getDate() + 1, hoyBruta: hoy.bruta - gastosVariables(S.today, S.today), cuota: Math.round(fijos / dm), porDia: Math.ceil(falta / quedan), udsDia: gU > 0 ? Math.ceil(falta / quedan / gU) : null, dia, dm, ini, primera};
}
function bEquilibrio() {
  const e = equilibrio();
  if (!e.fijos) return '<b>PUNTO DE EQUILIBRIO</b><p class="muted small">Escribe tus gastos fijos (arriendo, trabajadoras, servicios) en Ajustes y OLI te muestra cuánto falta para cubrirlos.</p><button class="btn ghost sm" data-act="ir" data-r="ajustes">Ir a Ajustes</button>';
  const adelante = e.avance >= e.esperado;
  return `<div class="row" style="border:0;padding:0"><b>PUNTO DE EQUILIBRIO DEL MES</b><button class="btn ghost sm" data-act="verFijos">Gastos</button></div>
    <div class="big" style="font-size:26px;margin:4px 0">${e.bruta < 0 ? `<span style="color:var(--danger)">− ${fmt(-e.bruta)}</span>` : fmt(e.bruta)} <span class="muted" style="font-size:16px">de ${fmt(e.fijos)}</span></div>
    <div class="bar" style="height:12px;position:relative"><i style="width:${Math.round(e.avance * 100)}%"></i><span title="Donde deberías ir hoy" style="position:absolute;top:-3px;bottom:-3px;left:${Math.round(e.esperado * 100)}%;width:2px;background:var(--ink)"></span></div>
    <div class="small" style="margin-top:6px"><b>${fmtN(e.avance * 100, 1)}%</b> de los gastos fijos cubiertos · ${e.falta > 0 ? "faltan " + fmt(e.falta) : "¡gastos del mes cubiertos! Lo que sigue es ganancia."}</div>
    ${e.bruta < 0 ? `<div class="small" style="margin-top:2px;color:var(--danger)">Este mes lo vendido todavía no cubre el costo de lo vendido y los otros gastos: va en ${fmt(e.bruta)}. Por eso faltan más que los gastos fijos.</div>` : ""}
    ${e.falta > 0 ? `<div class="small" style="margin-top:2px;color:${adelante ? "var(--marca-d)" : "var(--warn)"}">${!e.primera ? "Todavía no hay ventas este mes." : (adelante ? "Vas al día" : "Vas por debajo del ritmo") + ": " + (e.primera > firstOfMonth(S.today) ? "el negocio empezó a vender el " + parse(e.primera).getDate() + " y de esos " + e.diasOp + " días del mes van " + e.dia : "van " + e.dia + " de los " + e.diasOp + " días del mes") + ", así que a hoy deberías llevar el " + fmtN(e.esperado * 100, 0) + "%."}</div>
      <div class="small muted">Para cubrirlos este mes necesitas ~${fmt(e.porDia)} de utilidad bruta por día${e.udsDia ? " (unas " + e.udsDia + " unidades)" : ""}. Hoy llevas ${fmt(e.hoyBruta)}; la cuota normal de gastos fijos es ${fmt(e.cuota)} por día.</div>` : ""}`;
}
ACT.verFijos = () => { const e = equilibrio(); abrir(() => head("Gastos fijos del mes") + `<p class="muted" style="margin-top:0">Lo que hay que cubrir cada mes, pase lo que pase.</p>${gastosFijosPlan().map(g => `<div class="row"><span>${esc(g.n)}</span><b>${g.v ? fmt(g.v) : '<span class="pill warn">Falta el valor</span>'}</b></div>`).join("")}<div class="row"><b>Total al mes</b><b>${fmt(e.fijos)}</b></div><div class="row"><span>Por día (${e.dm} días)</span><b>${fmt(e.cuota)}</b></div>
  <p class="small muted">Punto de equilibrio: la utilidad bruta del mes (ventas − costo de lo vendido − otros gastos) debe llegar a ${fmt(e.fijos)}. Llevas ${e.bruta < 0 ? `<span style="color:var(--danger)">− ${fmt(-e.bruta)}</span>` : fmt(e.bruta)}.</p><button class="btn ghost wide" data-act="editFijos">Editar gastos fijos</button>`); };
function bHacer() {
  const d = decisionesHoy(), n = hoyTareas(), items = [].concat(d.urgente.map(x => ({s: "bad", x})), d.importante.map(x => ({s: "warn", x})), d.oportunidad.map(x => ({s: "ok", x}))).slice(0, Math.max(5, d.urgente.length));
  return `<div class="full card"><div class="row" style="padding-top:0"><h3 style="margin:0">¿Qué deberías hacer?</h3><div class="small" style="display:flex;gap:10px"><span>${ic("alerta", 14)}<b style="color:var(--danger)"> ${n.urg}</b> urgentes</span><span><b style="color:var(--warn)">${n.imp}</b> importantes</span><span><b style="color:var(--marca)">${n.opo}</b> oportunidades</span></div></div>
  ${items.length ? items.map(({s, x}, i) => `<div class="row" style="align-items:flex-start;padding:12px 0"><span class="sev ${s === "ok" ? "" : s}" style="margin-top:7px"></span><div class="l" style="flex:1"><b>${i + 1}. ${esc(x.t)}</b><div class="small muted">${esc(x.d || "")}</div></div><button class="btn ${s === "bad" ? "pri" : "ghost"} sm" ${x.act ? `data-act="${esc(x.act)}" data-id="${esc(x.id || "")}"` : `data-act="ir" data-r="${x.tab === "hoy" ? "hoy" : x.tab}"`}>${s === "bad" ? "RESOLVER" : "Ver"}</button></div>`).join("")
    : `<div class="notice ok" style="margin:10px 0 0">${ic("ok", 16)} No hay nada urgente. OLI está en orden.</div>`}</div>`;
}
function bAhora() {
  const t = S.today, f = finanzas(t, t), r = ritmoHora(), vs = ventasOk().filter(v => v.fecha === t), ult = vs[vs.length - 1], cajas = cajasAll().filter(c => c.fecha === t), abiertasH = cajas.filter(c => cajaEstado(c) === "abierta"), cerradasH = cajas.filter(c => cajaEstado(c) === "cerrada");
  // en una caja abierta, lo que debería haber; en una cerrada, lo que se contó al cerrarla (no lo esperado)
  const efect = sum(abiertasH, c => cajaCalc(c).esperado) + sum(cerradasH, c => difCierre(c).contado), efectTxt = abiertasH.length && cerradasH.length ? "abiertas: lo esperado · cerradas: lo contado" : cerradasH.length ? "contado al cerrar" : abiertasH.length ? "lo que debería haber" : "", idCli = vs.filter(v => v.cliente).length, ev = eventosHoy(5);
  return `<div class="card"><div class="row" style="padding-top:0"><h3 style="margin:0">OLI ahora</h3><span class="pill ok"><span class="dot"></span>En vivo</span></div>
    <div class="kpis" style="grid-template-columns:repeat(2,1fr);margin:10px 0"><div class="kpi"><span>Última hora</span><b>${fmt(r.total)}</b><small>${r.n} ventas · ${r.ult10} en 10 min</small></div><div class="kpi"><span>Tickets hoy</span><b>${f.n}</b><small>Ticket promedio ${fmt(f.ticket)}</small></div><div class="kpi"><span>Productos vendidos</span><b>${f.uds}</b></div><div class="kpi"><span>Efectivo en caja</span><b>${fmt(efect)}</b>${efectTxt ? `<small>${efectTxt}</small>` : ""}</div></div>
    <div class="small muted" style="margin-bottom:6px">${ult ? "Última venta " + `<span data-ts="${ult.t}">${haceTxt(ult.t)}</span>` : "Todavía no hay ventas hoy."}${idCli ? " · " + idCli + " con cliente identificado" : ""}</div>
    <h3 style="font-size:15px;margin:10px 0 2px">EN VIVO</h3>${ev.length ? ev.map(evHTML).join("") : '<p class="muted small">Cuando se venda algo, aparece aquí.</p>'}
    <button class="btn ghost sm" style="margin-top:8px" data-act="verTodoEventos">VER TODO</button></div>`;
}
function bInventario() {
  const ps = terminados().filter(p => p.activo !== false && p.controla !== false && !p.combo), c = {agot: 0, bajo: 0, ok: 0, sin: 0}; ps.forEach(p => { const k = estadoProd(p).k; if (k === "agotado") c.agot++; else if (k === "bajo") c.bajo++; else if (k === "sin") c.sin++; else c.ok++; });
  const rs = ps.map(p => ({p, ag: agotaEn(p.id), cov: cobertura(p.id), rh: riesgoHoras().find(x => x.p.id === p.id)})).filter(x => x.rh || (x.ag && x.ag.dias <= 5 && x.cov != null && x.cov !== Infinity)).sort((a, b) => (a.rh ? a.rh.horas / 24 : a.cov) - (b.rh ? b.rh.horas / 24 : b.cov)).slice(0, 4);
  return `<div class="card"><div class="row" style="padding-top:0"><h3 style="margin:0">Inventario</h3><span class="muted small">${ps.length} productos</span></div>
    <div class="kpis k3" style="margin:8px 0"><div class="kpi"><span>${ic("x", 13)} Agotados</span><b style="color:${c.agot ? "var(--danger)" : "inherit"}">${c.agot}</b></div><div class="kpi"><span>${ic("alerta", 13)} Bajos</span><b>${c.bajo}</b></div><div class="kpi"><span>${ic("ok", 13)} Normales</span><b>${c.ok}</b></div></div>
    ${c.sin ? `<div class="small muted">${c.sin} sin contar</div>` : ""}${rs.length ? `<div class="small" style="font-weight:700;margin:8px 0 2px">Riesgo de agotarse pronto</div>${rs.map(x => `<div class="row" style="padding:8px 0"><span>${esc(x.p.nombre)}</span><b>${x.rh ? fmtN(x.rh.horas, 1) + " horas" : x.cov < 1 ? "menos de 1 día" : fmtN(x.cov, 1) + " días"}</b></div>`).join("")}` : '<p class="small muted">Nada en riesgo de agotarse pronto.</p>'}
    <button class="btn ghost sm" style="margin-top:8px" data-act="ir" data-r="inventario">VER INVENTARIO</button></div>`;
}
function bSemanal() {
  const ps = pedidoSemanalResumen(); if (!ps) return "";
  return `<div class="${ps.horas <= 24 && !ps.hecho && ps.paquetes ? "notice warn" : "card flat"}" style="margin:0 0 10px"><b>Pedido de ${esc(ps.cats)} · llega el ${esc(diaCorto(ps.L.llega))}</b>
    <div class="small">${ps.hecho ? "Ya está pedido." : ps.paquetes ? (ps.yaPedido ? "Ya hay un pedido, pero faltan " : "") + ps.paquetes + (ps.paquetes === 1 ? " paquete" : " paquetes") + " (" + ps.unidades + " unidades) · pídelo hasta el " + esc(diaCorto(ps.L.cierre)) + ", " + horaTxt(ps.cierreHora) : ps.sinDatos ? "Todavía no hay suficientes ventas para calcular el pedido." : "Con lo que hay alcanza hasta la llegada siguiente."}</div>
    ${ps.agotan.length ? `<div class="small" style="color:var(--danger)">Se pueden acabar antes de que llegue: ${esc(ps.agotan.slice(0, 3).map(r => r.p.nombre).join(", "))}${ps.agotan.length > 3 ? " y " + (ps.agotan.length - 3) + " más" : ""}.</div>` : ""}</div>`;
}
function bCompra() {
  const cr = compraResumen(), sem = bSemanal(); if (!cr.rows.length) return `<div class="card"><h3>${ic("compras", 18)} Compra recomendada</h3>${sem}${sem ? `<button class="btn ghost sm" data-act="ir" data-r="compras">VER EL PEDIDO</button>` : `<p class="muted" style="margin:0">Por ahora no hace falta comprar. El inventario cubre la demanda de los próximos días.</p>`}</div>`;
  return `<div class="card"><h3>${ic("compras", 18)} Compra recomendada</h3>${sem}<p class="small muted" style="margin-top:-4px">${cr.rows.length} productos críticos · fecha recomendada: <b>HOY</b></p>
    ${cr.rows.slice(0, 5).map(r => `<div class="row" style="padding:8px 0"><span>${esc(r.p.nombre)}</span><b>${r.comprar}</b></div>`).join("")}${cr.rows.length > 5 ? `<div class="small muted">y ${cr.rows.length - 5} más</div>` : ""}
    <div class="row" style="border:0"><b>Total</b><b>${cr.total} unidades${cr.costo ? " · " + fmt(cr.costo) : ""}</b></div><p class="xs muted" style="margin:0 0 10px">Calculado según ventas históricas, inventario actual, demanda esperada y stock de seguridad.${cr.sinCosto ? " " + cr.sinCosto + " productos sin costo: el total es incompleto." : ""}</p>
    <button class="btn pri" data-act="ir" data-r="compras">VER LISTA DE COMPRA</button></div>`;
}
function bPrepara() {
  const pr = preparacion(); if (!pr.rows.length) return "";
  return `<div class="card"><h3>${ic("receta", 18)} Preparación recomendada</h3><p class="small muted" style="margin-top:-4px">Para mañana, ${diaCorto(pr.fecha)}</p>${pr.rows.slice(0, 4).map(r => `<div class="row" style="padding:8px 0"><span>${esc(r.p.nombre)}</span><b>${r.rec}</b></div>`).join("")}
    ${pr.insumos.length ? `<div class="small" style="font-weight:700;margin:8px 0 2px">Insumos necesarios</div>${pr.insumos.slice(0, 5).map(i => `<div class="row" style="padding:6px 0"><span class="small">${esc(i.n)}</span><span class="small" style="font-weight:700;color:${i.falta ? "var(--danger)" : "inherit"}">${fmtN(i.need, 1)} ${esc(i.u || "")}${i.falta ? " · falta" : ""}</span></div>`).join("")}` : `<p class="xs muted">Agrega recetas a tus productos para ver los insumos necesarios.</p>`}
    ${pr.cuellos.length ? `<div class="notice bad" style="margin-top:8px">Cuello de botella: ${esc(pr.cuellos.slice(0, 3).map(i => i.n).join(", "))}.</div>` : ""}
    <button class="btn ghost sm" style="margin-top:8px" data-act="ir" data-r="compras">VER PRODUCCIÓN</button></div>`;
}
function bFinde() {
  if (!finDeSemanaRelevante() || !histInfo().ok) return ""; const pf = prepararFinde(), f = dowFactors(), d = dowOf(S.today), fuerte = d === 4 || d === 5 || d === 6;
  const ups = [f.f[6], f.f[0]].filter(x => x > 0), up = ups.length ? sum(ups) / ups.length - 1 : null, cr = sum(pf.rows, r => (costoActual(r.pid) || 0) * (r.comprar || 0)), prod2 = sum(pf.rows, r => r.comprar || 0);
  return `<div class="card" style="${fuerte && pf.enRiesgo.length ? "border:2px solid var(--marca)" : ""}"><h3>${ic("rayo", 18)} Preparar fin de semana</h3><div class="kpis" style="grid-template-columns:repeat(2,1fr)"><div class="kpi"><span>Demanda esperada</span><b>${up != null ? (up >= 0 ? "+" : "") + Math.round(up * 100) + "%" : "–"}</b><small>vs un día normal</small></div><div class="kpi"><span>Riesgo de agotarse</span><b>${pf.enRiesgo.length}</b><small>productos</small></div><div class="kpi"><span>Compra recomendada</span><b>${cr ? fmtK(cr) : prod2 + " uds"}</b></div><div class="kpi"><span>Ventas esperadas</span><b>${fmtK(pf.ventasEsp)}</b></div></div><button class="btn ${fuerte && pf.enRiesgo.length ? "pri" : "ghost"} sm" style="margin-top:8px" data-act="finde">VER PLAN DEL FIN DE SEMANA</button></div>`;
}
ACT.finde = () => { S.comprasTab = "finde"; irA("compras"); };
/* ---- inicio sencillo: lo que entró y lo que salió (hoy y en el mes), y la utilidad neta solo si la piden ---- */
S.verUtil = false;
ACT.verUtil = () => { S.verUtil = !S.verUtil; draw(); };
ACT.irBalance = () => { S.verBalance = true; irA("finanzas"); };
function bFlujo() {
  const t = S.today, m0 = firstOfMonth(t), H = liquidez({a: t, b: t}), M = liquidez({a: m0, b: t}), signo = v => (v < 0 ? "− " : "") + fmt(Math.abs(v));
  if (H.cargando) return `<div class="full card"><h3>Lo que entra y lo que sale</h3><p class="muted" style="margin:0">Cargando ventas y gastos…</p></div>`;
  const bloque = (tit, L) => { const sale = L.gastos + L.devol, queda = L.ventas - sale; return `<div><div class="muted small" style="font-weight:700;letter-spacing:.05em;margin-bottom:4px">${tit}</div>
    <div class="row"><span>Entró <span class="small muted">(ventas)</span></span><b>${fmt(L.ventas)}</b></div>
    <div class="row"><span>Salió <span class="small muted">(gastos y pagos)</span></span><b>${sale ? "− " + fmt(sale) : fmt(0)}</b></div>
    <div class="row"><span><b>Quedó</b></span><b style="font-size:20px;color:${queda < 0 ? "var(--danger)" : "var(--marca-d)"}">${signo(queda)}</b></div>
    ${L.rep ? `<div class="row"><span class="small muted">Utilidades repartidas</span><span class="small">${fmt(L.rep)}</span></div>` : ""}</div>`; };
  let util = "";
  if (S.verUtil) { const f = finanzas(m0, t);
    util = `<div style="background:var(--marca-soft);border-radius:12px;padding:14px;margin-top:12px"><div class="small" style="font-weight:700;letter-spacing:.05em;color:var(--marca-d)">UTILIDAD NETA DEL MES</div>
      <div class="row"><span>Ventas</span><b>${fmt(f.ventas)}</b></div><div class="row"><span>− Lo que costó lo vendido</span><b>${fmt(f.cogs)}</b></div><div class="row"><span>− Gastos del negocio</span><b>${fmt(f.gastos + f.devol)}</b></div>
      <div class="row"><span><b>= Utilidad neta</b></span><b style="font-size:22px;color:${f.utilidad < 0 ? "var(--danger)" : "var(--marca-d)"}">${signo(f.utilidad)}</b></div>
      ${(fl => fl ? `<p class="small" style="margin:6px 0 0;color:var(--warn)">Faltan por anotar gastos fijos por <b>${fmt(fl)}</b> (arriendo, nómina…). Cuando se anoten, la utilidad baja.</p>` : "")(sum(fijosMes(m0, t), x => x.falta))}
      <p class="xs muted" style="margin:6px 0 0">Es lo que de verdad ganó el negocio este mes. Es distinto de “Quedó”: la materia prima se cuenta según lo que se vendió, no cuando se compró.</p>
      <button class="lnk" style="margin-top:6px" data-act="irBalance">Ver el balance de utilidad completo</button></div>`; }
  return `<div class="full card" style="padding:18px"><h3 style="margin-top:0">Lo que entra y lo que sale</h3><div class="two" style="gap:20px">${bloque("HOY", H)}${bloque("ESTE MES", M)}</div>
    <div class="btns" style="margin-top:12px"><button class="btn ${S.verUtil ? "pri" : "ghost"} sm" data-act="verUtil">${S.verUtil ? "Ocultar la utilidad neta" : "Ver la utilidad neta del mes"}</button><button class="btn ghost sm" data-act="ir" data-r="finanzas">${ic("moneda", 16)} Plata y gastos</button></div>${util}</div>`;
}
function bNovedades() {
  const ns = novedadesAll().filter(n => n.fecha >= addDays(S.today, -6)).slice(0, 8); if (!ns.length) return ""; pedirNombres(ns.map(n => n.uid));
  return `<div class="full card"><h3>${ic("editar", 18)} Novedades de la semana</h3>${ns.map(n => { const p = n.pid ? prod(n.pid) : null; return `<div class="row" style="align-items:flex-start;padding:8px 0"><div class="l" style="flex:1"><b>${esc(n.obs || n.motivo || "")}</b>${p ? `<div class="small">${esc(p.nombre)} × ${fmtN(Number(n.q) || 0, 0)} · ${esc(n.motivo || "")}</div>` : ""}<div class="xs muted">${n.fecha === S.today ? "Hoy" : diaCorto(n.fecha)} ${hora(n.t)}${nombreDe(n.uid) ? " · " + esc(nombreDe(n.uid)) : ""}</div></div></div>`; }).join("")}</div>`;
}
function bProductos() {
  const e = estrellas(), t = S.today, hoyR = rentabilidad(t, t).sort((a, b) => b.uds - a.uds)[0], mes = rentabilidad(addDays(t, -29), t).filter(r => r.ing > 0).sort((a, b) => b.util - a.util).slice(0, 5), pb = problematico();
  const ch = (ico, tit, p, sub) => p ? `<div class="row" style="padding:8px 0"><span>${ic(ico, 18)} <span class="small muted">${tit}</span></span><b>${esc(typeof p === "string" ? p : nombreCorto(p))}${sub ? ` <span class="small muted">${sub}</span>` : ""}</b></div>` : "";
  let star = ""; if (hoyR) { const avg = avgDaily(hoyR.pid), vs = avg ? hoyR.uds / avg - 1 : null; star = `<div class="card" style="background:var(--marca-soft);border-color:transparent"><div class="small" style="font-weight:700;letter-spacing:.06em;color:var(--marca-d)">${ic("estrella", 14)} PRODUCTO ESTRELLA DE HOY</div><h3 style="margin:6px 0">${esc(hoyR.n)}</h3><div class="kpis k3" style="margin:0"><div class="kpi"><span>Vendidos</span><b>${hoyR.uds}</b></div><div class="kpi"><span>Ventas</span><b>${fmtK(hoyR.ing)}</b></div><div class="kpi"><span>Utilidad</span><b>${hoyR.sinCosto ? "–" : fmtK(hoyR.util)}</b></div></div>${vs != null && isFinite(vs) ? `<div class="small" style="margin-top:6px">${vs >= 0 ? "+" : ""}${Math.round(vs * 100)}% vs lo normal</div>` : ""}</div>`; }
  return star + (e ? `<div class="card"><h3>Productos destacados <span class="xs muted">(últimos 30 días)</span></h3>${ch("estrella", "Más vendido", e.masV ? e.masV.n : null, e.masV ? e.masV.uds + " uds" : "")}${ch("moneda", "Más rentable", e.masR ? e.masR.n : null, e.masR ? fmtK(e.masR.util) : "")}${ch("sube", "Mayor crecimiento", e.crec ? e.crec.p : null, e.crec ? "+" + Math.round((e.crec.t - 1) * 100) + "%" : "")}${ch("lento", "Baja rotación", e.lento ? e.lento.p : null, "")}${ch("alerta", "Riesgo de agotarse", e.riesgo ? (prod(e.riesgo.pid) || {nombre: ""}) : null, "")}</div>` : "")
    + (pb ? `<div class="card" style="border-color:var(--warn)"><div class="small" style="font-weight:700;color:var(--warn)">${ic("alerta", 14)} REVISAR · ${esc(pb.tag)}</div><p style="margin:6px 0 4px"><b>${esc(pb.txt)}</b></p>${pb.extra ? `<p class="small muted" style="margin:0">${esc(pb.extra)}</p>` : ""}</div>` : "")
    + (mes.length ? `<div class="card"><h3>¿Dónde estoy ganando?</h3>${tablaVista([{h: "Producto", f: r => esc(r.n)}, {h: "Ventas", n: 1, f: r => fmtK(r.ing)}, {h: "Utilidad", n: 1, f: r => r.sinCosto ? "–" : fmtK(r.util)}, {h: "Margen", n: 1, f: r => isFinite(r.margen) ? pct(r.margen) : "–"}], mes)}</div>` : "");
}
function bCaja() {
  const cajas = cajasAll().filter(c => c.fecha === S.today && c.apertura); if (!cajas.length) return `<div class="card"><h3>${ic("caja", 18)} Caja</h3><p class="muted" style="margin:0">Todavía no se ha abierto ninguna caja hoy.</p></div>`;
  // cada cifra compara las mismas cajas: las abiertas (también las reabiertas) con lo que debería haber; las cerradas con lo esperado y lo contado al cerrarlas.
  // Si el administrador ya revisó la diferencia de un cierre (61-difcaja), cuenta la que queda.
  const ab = cajas.filter(c => cajaEstado(c) === "abierta"), cerr = cajas.filter(c => cajaEstado(c) === "cerrada"), ci = c => c.cierres.slice(-1)[0], rs = cerr.map(c => ({c, r: difCierre(c)}));
  const esp = sum(ab, c => cajaCalc(c).esperado), espC = sum(cerr, c => ci(c).esperado != null ? Number(ci(c).esperado) : cajaCalc(c).esperado), dif = sum(rs, x => x.r.orig), fin = sum(rs, x => x.r.final), abiertas = ab.length, ult = cerr.map(ci).sort((a, b) => b.t - a.t)[0];
  const pend = rs.filter(x => !x.r.revisada), revisadas = rs.some(x => x.r.conAjustes), ok = !pend.length;
  return `<div class="card"><h3>${ic("caja", 18)} Caja</h3>${ab.length ? `<div class="row"><span>Debería haber en ${ab.length === 1 ? "la caja abierta" : "las " + ab.length + " cajas abiertas"}</span><b>${fmt(esp)}</b></div>` : ""}${cerr.length ? `<div class="row"><span>Esperado al cerrar${cerr.length > 1 ? " (" + cerr.length + " cajas)" : ""}</span><b>${fmt(espC)}</b></div><div class="row"><span>Contado al cerrar</span><b>${fmt(sum(cerr, c => Number(ci(c).contado) || 0))}</b></div><div class="row"><span>Diferencia${revisadas ? " al cerrar" : ""}</span><b style="color:${Math.abs(dif) < 1 || revisadas ? "inherit" : "var(--danger)"}">${fmt(dif)}</b></div>${revisadas ? `<div class="row"><span>Después de revisarla</span><b style="color:${ok ? "inherit" : "var(--danger)"}">${fmt(fin)}</b></div>` : ""}` : ""}
    <div style="margin-top:8px">${ok ? `<span class="pill ok">${ic("ok", 14)} ${cerr.length ? (revisadas ? "REVISADA" : "CUADRA") + (abiertas ? " · " + abiertas + " abierta" + (abiertas === 1 ? "" : "s") : "") : abiertas + " abierta" + (abiertas === 1 ? "" : "s")}</span>` : `<span class="pill bad">${ic("alerta", 14)} DIFERENCIA ${fmt(sum(pend, x => x.r.final))}</span> ${esAdmin() ? `<button class="btn ghost sm" data-act="resolverDif" data-id="${esc(pend[0].c.id)}">RESOLVER</button>` : ""}`}</div>
    ${ult ? `<div class="small muted" style="margin-top:8px">Último cierre: ${hora(ult.t)}${nombreDe(ult.uid) ? " · " + esc(nombreDe(ult.uid)) : ""}</div>` : ""}</div>`;
}
function bEquipo() {
  const eq = equipoAhora(); if (!eq.length) return ""; pedirNombres(eq.map(x => x.uid));
  return `<div class="card"><h3>${ic("equipo", 18)} Equipo y dispositivos</h3>${eq.map(x => { const d = x.d, on = d.online; return `<div class="row" style="align-items:flex-start;padding:10px 0"><span class="dot ${on ? "" : "off"}" style="margin-top:8px;${on ? "" : "background:var(--warn)"}"></span><div class="l" style="flex:1"><b>${esc(d.nombre)}</b>${nombreDe(x.uid) ? " · " + esc(nombreDe(x.uid)) : ""}<div class="small muted">${on ? "En línea · última señal " + haceTxt(d.vis) : "Sin conexión · última vez " + haceTxt(d.vis)}</div>${!on && d.ventasPend ? `<div class="small" style="color:var(--warn)">Ventas pendientes: ${d.ventasPend}</div>` : ""}</div><div style="text-align:right"><span class="pill ${x.caja === "abierta" ? "ok" : ""}">${x.caja === "abierta" ? "Caja abierta" : x.caja === "cerrada" ? "Caja cerrada" : "Sin abrir"}</span><div class="small muted" style="margin-top:4px">${x.n} ventas · ${fmtK(x.total)}</div></div></div>`; }).join("")}</div>`;
}
function bVentasHora() {
  const t = S.today, hs = new Array(24).fill(0); for (const v of ventasOk()) if (v.fecha === t) hs[horaDe(v.t)] += v.total;
  const fs = diasSimilares(6), ref = new Array(24).fill(0); for (const f of fs) for (const v of ventasOk().filter(x => x.fecha === f)) ref[horaDe(v.t)] += v.total / fs.length;
  const h0 = Math.min(...[...hs.keys()].filter(h => hs[h] > 0 || ref[h] > 0), 9), h1 = Math.max(...[...hs.keys()].filter(h => hs[h] > 0 || ref[h] > 0), new Date().getHours()), horas = []; for (let h = Math.min(h0, new Date().getHours()); h <= Math.max(h1, new Date().getHours()); h++) horas.push(h);
  const hNow = new Date().getHours(), por = porClave(t, t, v => v.m), tot = sum(por, x => x[1]);
  return `<div class="card"><h3>Ventas por hora <span class="xs muted">${fs.length >= 3 ? "· la línea punteada es un " + DOW[dowOf(t)] + " normal" : ""}</span></h3>${tot ? barras(horas.map(h => ({l: (h % 12 || 12) + (h < 12 ? "a" : "p"), v: hs[h], hi: h === hNow, tip: fHora(h) + "<br>" + fmt(hs[h]) + (fs.length >= 3 ? "<br>Normal: " + fmt(ref[h]) : "")})), {aria: "Ventas de hoy por hora"}) : '<p class="muted small">Cuando haya ventas, verás a qué hora se vende más.</p>'}
    ${tot ? `<h3 style="font-size:15px;margin-top:12px">Por forma de pago</h3>${hbarras(por.map(([m, v]) => ({n: m, v, txt: Math.round(v / tot * 100) + "% · " + fmtK(v)})))}` : ""}</div>`;
}
function bPerdidas() { const p = ventasPerdidas(); if (!p.n) return ""; return `<div class="card" style="border-color:var(--warn)"><h3>${ic("alerta", 18)} Ventas que puedes estar perdiendo</h3><p style="margin:0 0 6px"><b>${p.n}</b> ${p.n === 1 ? "vez" : "veces"} intentaron vender algo agotado hoy.</p>${p.rows.slice(0, 4).map(r => `<div class="row" style="padding:6px 0"><span>${esc(r.p.nombre)}</span><b>${r.n}</b></div>`).join("")}<p class="small" style="margin:8px 0 0">Ventas potenciales no atendidas (estimado): <b>${fmt(p.valor)}</b></p><p class="xs muted" style="margin:4px 0 0">Se cuenta cada vez que alguien toca un producto agotado en la caja.</p></div>`; }
function bDetecto() {
  const an = anomalias().filter(a => a.sev !== "bad").slice(0, 3); const ph = horasProx(), est = estimarCierre(), op = oportunidades(), av = avisos();
  return (an.length ? `<div class="card"><h3>${ic("buscar", 18)} OLI detectó</h3>${an.map(a => `<div class="row" style="align-items:flex-start"><div class="l"><b>${esc(a.t)}</b><div class="small muted">${esc(a.d)}</div></div><span class="pill warn">REVISAR</span></div>`).join("")}<p class="xs muted" style="margin:8px 0 0">Son señales para revisar, no acusaciones.</p></div>` : "")
    + (ph ? `<div class="card"><h3>🔮 Próximas horas</h3>${ph.map(x => `<div class="row"><span>${fHora(x.h)}–${fHora(x.h + 1)}</span><span class="pill ${x.nivel === "alta" ? "warn" : ""}">${x.nivel === "alta" ? "Demanda alta" : x.nivel === "baja" ? "Demanda baja" : x.nivel === "cerrado" ? "Normalmente sin ventas" : "Demanda moderada"}</span></div>`).join("")}${riesgoHoras()[0] ? `<p class="small" style="margin:8px 0 0">Riesgo: ${esc(riesgoHoras()[0].p.nombre)}</p>` : ""}${est.ok ? `<p class="small" style="margin:6px 0 0">Proyección de cierre: <b>${fmtK(est.lo)} – ${fmtK(est.hi)}</b></p>` : ""}<p class="xs muted" style="margin:6px 0 0">Basado en los últimos ${diasSimilares(8).length} ${DOW[dowOf(S.today)]}s.</p></div>` : "")
    + (op.length ? `<div class="card"><h3>💡 Oportunidades</h3>${op.map(o => `<div class="row" style="align-items:flex-start"><div class="l"><b>${esc(o.t)}</b><div class="small muted">${esc(o.d)}</div></div></div>`).join("")}<p class="xs muted" style="margin:8px 0 0">OLI solo recomienda. Tú decides.</p></div>` : "")
    + (av.length ? `<div class="card"><h3>OLI te avisa</h3>${av.map(a => `<p style="margin:0 0 8px">• ${esc(a)}</p>`).join("")}</div>` : "");
}
function bResumen() {
  const r = resumenDia(), c = cajasAll().filter(x => x.fecha === S.today && (x.cierres || []).length), e = estadoGeneral(), inv = alertas().filter(a => a.tipo === "inventario").length;
  return `<div class="full card"><h3>Resumen del día</h3><div class="kpis k3" style="margin-bottom:10px"><div class="kpi"><span>Ventas</span><b>${fmtK(r.f.ventas)}</b></div><div class="kpi"><span>Utilidad</span><b>${fmtK(r.f.utilidad)}</b></div><div class="kpi"><span>Productos vendidos</span><b>${r.uds}</b></div><div class="kpi"><span>Ticket</span><b>${fmtK(r.f.ticket)}</b></div><div class="kpi"><span>Caja</span><b>${c.length ? (Math.abs(r.dif) < 1 ? "✓" : fmtK(r.dif)) : "Abierta"}</b></div><div class="kpi"><span>Inventario</span><b>${inv ? inv + " críticos" : "✓"}</b></div></div>
    <div style="background:var(--marca-soft);border-radius:12px;padding:14px"><div class="small" style="font-weight:700;letter-spacing:.05em;color:var(--marca-d)">OLI TE RECOMIENDA</div><p style="margin:4px 0 0">${esc(resumenInteligente())}</p></div>
    <div class="btns" style="margin-top:10px"><button class="btn ghost sm" data-act="copiarResumen">${ic("copiar", 16)} Copiar resumen</button><button class="btn ghost sm" data-act="ir" data-r="reportes">${ic("descargar", 16)} Generar informe</button></div></div>`;
}
ACT.copiarResumen = async () => { const txt = resumenTexto(resumenDia()); try { await navigator.clipboard.writeText(txt); toast("Resumen copiado"); } catch (e) { abrir(() => head("Resumen") + `<textarea class="in" readonly style="min-height:220px">${esc(txt)}</textarea>`); } };
function bAcciones() {
  return `<div class="full"><div class="btns" style="gap:10px"><button class="btn pri" data-act="ir" data-r="vender">${ic("plus", 18)} Nueva venta</button><button class="btn ghost" data-act="nuevoProducto">${ic("plus", 18)} Producto</button><button class="btn ghost" data-act="nuevaCompra">${ic("compras", 18)} Compra</button><button class="btn ghost" data-act="nuevoGasto">${ic("finanzas", 18)} Gasto</button><button class="btn ghost" data-act="ir" data-r="caja">${ic("caja", 18)} Caja</button><button class="btn ghost" data-act="novedad">${ic("editar", 18)} Novedad</button><button class="btn ghost" data-act="ir" data-r="reportes">${ic("descargar", 18)} Informe</button></div></div>`;
}
const puestaEnMarcha = () => `<div class="card" style="border-color:var(--marca);border-width:2px"><h3 style="margin-top:0">${ic("paleta", 20)} Deja OLI lista en un minuto</h3><p class="muted" style="margin-top:-4px">Todavía no hay productos. Elige cómo empezar:</p>
  <div class="btns"><button class="btn pri xl" data-act="empezarOLI">${ic("paleta", 20)} Cargar el catálogo de OLI</button><button class="btn ghost xl" data-act="cargarDemo">${ic("analisis", 20)} Explorar con datos de demostración</button><button class="btn ghost" data-act="nuevoProducto">${ic("plus", 18)} Agregar un producto</button></div>
  <p class="xs muted" style="margin:10px 0 0">El catálogo trae las paletas, bebidas y precios de OLI. Los datos de demostración incluyen un mes de ventas de ejemplo y se pueden borrar en Ajustes.</p></div>`;
VIEWS.hoy = () => {
  if (!prods().length) return bEncabezado() + puestaEnMarcha();
  const comp = comandoModo() === "completa", cajaProblema = cajasAll().some(c => c.fecha >= addDays(S.today, -1) && cajaEstado(c) === "cerrada" && (r => r && !r.revisada && Math.abs(r.final) >= 1000)(difCierre(c))), findeFuerte = [4, 5, 6].includes(dowOf(S.today)) && histInfo().ok;
  if (!comp) return `<div class="cc">${[bEncabezado(), bFlujo(), cajaProblema ? bCaja() : "", bNovedades(), bAcciones()].join("")}</div>`;   // sencilla: lo básico
  const partes = [bEncabezado(), bEstado(), bAtencion()];
  if (cajaProblema) partes.push(bCaja());
  partes.push(bDinero(), bHacer());
  if (findeFuerte) partes.push(bFinde()); partes.push(bAhora(), bInventario(), bCompra(), bPrepara()); if (!findeFuerte) partes.push(bFinde()); if (!cajaProblema) partes.push(bCaja()); partes.push(bEquipo(), bProductos(), bVentasHora(), bPerdidas(), bDetecto());
  partes.push(bNovedades(), bResumen(), bAcciones());
  return `<div class="cc">${partes.join("")}</div>`;
};
/* actualiza horas relativas y el reloj sin volver a dibujar */
setInterval(() => { const r = $("#reloj"); if (r) r.textContent = hora(Date.now()); document.querySelectorAll("[data-ts]").forEach(e => { e.textContent = haceTxt(Number(e.dataset.ts)); }); }, 5000);
/* aviso en vivo cuando otro dispositivo registra una venta */
// dic-2026: sin aviso por cada venta (los dueños pidieron menos alertas)
window.onNuevaVenta = (v, d) => { if (!esAdmin() || true) return; pedirNombres([v.uid || d.uid]); toast("Nueva venta: " + fmt(v.total) + " · " + v.m + (nombreDe(v.uid || d.uid) ? " · " + nombreDe(v.uid || d.uid) : "")); };
