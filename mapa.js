"use strict";

/* MAPA — mapa único em tela cheia (div #map), pinos, linhas, trajeto e simulação do ônibus */

const DURACAO_SIMULACAO_MS = 45000;   // tempo de uma volta completa na simulação
const sim = { raf: 0, g: null, marker: null, prog: 0, rodando: false, ultimo: 0, cum: [], total: 1 };
let rotulosBairro = [];

function iniciarMapa() {
    if (estado.mapaIniciado) return;
    estado.mapaIniciado = true;

    if (!window.maplibregl) {
        setStatus("status-mapa", "sem internet", "alerta");
        toast("O mapa precisa de internet para carregar.");
        return;
    }

    const limites = new maplibregl.LngLatBounds(CFG.limites[0], CFG.limites[1]);
    const map = new maplibregl.Map({
        container: "map",
        style: CFG.estilo,
        center: CFG.centro,
        zoom: 12.6,
        maxBounds: limites,
        minZoom: 11.5,
        maxZoom: 18,
        pitchWithRotate: false,
        dragRotate: false,
        attributionControl: false
    });
    map.touchZoomRotate.disableRotation();
    estado.map = map;

    map.on("error", () => setStatus("status-mapa", "instável", "alerta"));

    map.on("load", async () => {
        estado.mapaPronto = true;
        setStatus("status-mapa", "ativo", "ok");
        map.resize();

        const rotulos = () => {
            const mostrar = map.getZoom() >= 13.8;
            rotulosBairro.forEach(r => { r.style.display = mostrar ? "block" : "none"; });
        };
        map.on("zoom", rotulos);

        map.fitBounds(limites, { padding: 30, maxZoom: 13, duration: 0 });

        marcadoresFixos();
        rotulos();
        camadasDasLinhas();
        mostrarSelecao();
        if (estado.rotaPlanejada) desenharRota(estado.rotaPlanejada);
        await carregarPercursos();
        mostrarSelecao();
        if (estado.linhaAtual) enquadrar(linhaPorId(estado.linhaAtual)?.coords);
    });
}

/* Pino usando as classes que já existem no CSS (.map-pin, .terminal, .universidade, .parada-bairro, .referencia) */
function marcador(classe, texto, rotulo, ehBairro = false) {
    const el = document.createElement("div");
    el.className = "map-pin " + classe;
    if (texto) el.textContent = texto;
    if (rotulo) {
        const r = document.createElement("span");
        r.textContent = rotulo;
        r.style.cssText = "position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;" +
            "white-space:nowrap;pointer-events:none;font-size:12px;font-weight:700;color:#070b14;" +
            "background:rgba(255,255,255,.92);padding:1px 7px;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.25);";
        if (ehBairro) { r.style.display = "none"; rotulosBairro.push(r); }
        el.appendChild(r);
    }
    return el;
}

function marcadoresFixos() {
    const map = estado.map;
    new maplibregl.Marker({ element: marcador("terminal", "🚌", "Você está aqui"), anchor: "center" })
        .setLngLat(terminal.c).addTo(map);
    campi.forEach(p => {
        new maplibregl.Marker({ element: marcador("universidade", "🎓", p.nome), anchor: "center" })
            .setLngLat(p.c).addTo(map);
    });
    bairros.forEach(b => {
        new maplibregl.Marker({ element: marcador("parada-bairro", "", b.nome, true), anchor: "center" })
            .setLngLat(b.c).addTo(map);
    });
}

function camadasDasLinhas() {
    const map = estado.map;
    grupos.forEach(g => {
        map.addSource(g.id + "-src", {
            type: "geojson",
            data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [terminal.c, terminal.c] } }
        });
        map.addLayer({
            id: g.id + "-line", type: "line", source: g.id + "-src",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": g.cor, "line-width": 4, "line-opacity": 0.35 }
        });
    });
    map.addSource("rota-src", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
        id: "rota-line", type: "line", source: "rota-src",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#0a3cff", "line-width": 9, "line-opacity": 0.9 }
    });
}

async function carregarPercursos() {
    await Promise.all(grupos.map(async g => {
        const paradas = [
            terminal.c,
            ...g.paradas.map(id => localPorId(id)?.c).filter(Boolean),
            terminal.c
        ];
        g.coords = paradas;
        try {
            const caminho = paradas.map(c => c.join(",")).join(";");
            const r = await fetch(`${CFG.osrm}${caminho}?overview=full&geometries=geojson&steps=false`, { signal: AbortSignal.timeout(15000) });
            const d = await r.json();
            if (d.code !== "Ok" || !d.routes?.length) throw new Error();
            g.coords = d.routes[0].geometry.coordinates;
            g.km = d.routes[0].distance / 1000;
        } catch (e) {
            g.km = distancePath(paradas) / 1000;
        }
        estado.map.getSource(g.id + "-src")?.setData({
            type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: g.coords }
        });
    }));
}

function enquadrar(coords, folga = 70) {
    if (!estado.mapaPronto || !coords?.length) return;
    const b = new maplibregl.LngLatBounds();
    coords.forEach(c => b.extend(c));
    estado.map.fitBounds(b, { padding: { top: folga + 50, bottom: folga + 40, left: folga, right: folga + 70 }, maxZoom: 15, duration: 600 });
}

function mostrarSelecao() {
    if (!estado.mapaPronto) return;
    const map = estado.map;
    const rota = estado.rotaPlanejada;
    const linha = estado.linhaAtual;

    grupos.forEach(g => {
        const ativa = linha === g.id || (rota && rota.linhas.includes(g));
        const algumaEscolha = !!(linha || rota);
        map.setPaintProperty(g.id + "-line", "line-width", ativa ? 8 : 4);
        map.setPaintProperty(g.id + "-line", "line-opacity", ativa ? 0.95 : (algumaEscolha ? 0.15 : 0.55));
    });

    if (estado.marcadorDestino) { estado.marcadorDestino.remove(); estado.marcadorDestino = null; }
    if (rota) {
        estado.marcadorDestino = new maplibregl.Marker({ element: marcador("referencia", "📍", rota.b.nome), anchor: "center" })
            .setLngLat(rota.b.c).addTo(map);
    }
}

async function desenharRota(plano) {
    estado.rotaPlanejada = plano;
    estado.linhaAtual = null;
    pararSimulacao();
    mostrarSelecao();
    if (!estado.mapaPronto) return;

    let geometria = { type: "LineString", coordinates: plano.waypoints };
    try {
        const caminho = plano.waypoints.map(c => c.join(",")).join(";");
        const r = await fetch(`${CFG.osrm}${caminho}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(12000) });
        const d = await r.json();
        if (d.code === "Ok" && d.routes?.length) geometria = d.routes[0].geometry;
    } catch (e) { /* usa a linha reta */ }

    if (estado.rotaPlanejada !== plano) return;
    estado.map.getSource("rota-src").setData({ type: "Feature", properties: {}, geometry: geometria });
    enquadrar(geometria.coordinates);
}

function limparSelecaoMapa() {
    estado.rotaPlanejada = null;
    estado.linhaAtual = null;
    pararSimulacao();
    if (estado.mapaPronto) {
        estado.map.getSource("rota-src")?.setData({ type: "FeatureCollection", features: [] });
        mostrarSelecao();
        estado.map.fitBounds(new maplibregl.LngLatBounds(CFG.limites[0], CFG.limites[1]), { padding: 30, maxZoom: 13, duration: 600 });
    }
}

function destacarLinhaNoMapa(id) {
    estado.rotaPlanejada = null;
    estado.linhaAtual = id;
    if (sim.g && sim.g.id !== id) pararSimulacao();
    if (!estado.mapaPronto) return;
    estado.map.getSource("rota-src")?.setData({ type: "FeatureCollection", features: [] });
    mostrarSelecao();
    enquadrar(linhaPorId(id)?.coords);
}

function irParaTerminal() {
    estado.map?.flyTo({ center: terminal.c, zoom: 15, duration: 700 });
}

/* ---------- SIMULAÇÃO DO ÔNIBUS (percorre o trajeto da linha escolhida) ---------- */

function prepararSimulacao(g) {
    const c = g.coords;
    sim.cum = [0];
    for (let i = 1; i < c.length; i++) sim.cum.push(sim.cum[i - 1] + distance(c[i - 1], c[i]));
    sim.total = sim.cum[sim.cum.length - 1] || 1;
}

function posicaoSimulacao(dist) {
    const c = sim.g.coords;
    let i = 1;
    while (i < sim.cum.length - 1 && sim.cum[i] < dist) i++;
    const d0 = sim.cum[i - 1], d1 = sim.cum[i];
    const t = d1 > d0 ? (dist - d0) / (d1 - d0) : 0;
    return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t];
}

function passoSimulacao(ts) {
    if (!sim.rodando) return;
    const dt = sim.ultimo ? ts - sim.ultimo : 0;
    sim.ultimo = ts;
    sim.prog += dt / DURACAO_SIMULACAO_MS;
    if (sim.prog >= 1) sim.prog = 0;
    sim.marker.setLngLat(posicaoSimulacao(sim.prog * sim.total));
    sim.raf = requestAnimationFrame(passoSimulacao);
}

function iniciarSimulacao() {
    const g = linhaPorId(estado.linhaAtual);
    if (!g) { toast("Escolha uma linha na lista primeiro."); return false; }
    if (!estado.mapaPronto || g.coords.length < 2) { toast("O mapa ainda está carregando. Tente em instantes."); return false; }

    if (sim.g !== g || !sim.marker) {
        pararSimulacao();
        sim.g = g;
        prepararSimulacao(g);
        const el = document.createElement("div");
        el.className = "bus-animated-marker";
        el.style.background = g.cor;
        el.textContent = "🚌";
        sim.marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(g.coords[0]).addTo(estado.map);
        sim.prog = 0;
    }
    sim.rodando = true;
    sim.ultimo = 0;
    cancelAnimationFrame(sim.raf);
    sim.raf = requestAnimationFrame(passoSimulacao);
    return true;
}

function pausarSimulacao() {
    sim.rodando = false;
    cancelAnimationFrame(sim.raf);
}

function reiniciarSimulacao() {
    if (!estado.linhaAtual) return toast("Escolha uma linha na lista primeiro.");
    sim.prog = 0;
    if (iniciarSimulacao()) { fecharPaineis(); toast("Simulação reiniciada."); }
}

function pararSimulacao() {
    pausarSimulacao();
    sim.marker?.remove();
    sim.marker = null;
    sim.g = null;
    sim.prog = 0;
}
