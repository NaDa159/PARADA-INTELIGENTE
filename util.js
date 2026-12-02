"use strict";

/* UTILITÁRIOS, ESTADO E REGRAS (sem mexer na tela) */

const $ = id => document.getElementById(id);

const estado = {
    tela: "inicio",
    map: null,
    mapaPronto: false,
    mapaIniciado: false,
    linhaAtual: null,        // id da linha aberta
    rotaPlanejada: null,     // resultado de planejar(), exibido no mapa
    climaAtual: null,
    vozResposta: true,
    reconhecimento: null,
    toastTimer: null,
    idleTimer: null,
    tamanho: 0               // 0 normal, 1 grande, 2 enorme
};

function safe(valor) {
    return String(valor).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function normalize(texto) {
    return String(texto).toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function toast(mensagem) {
    const el = $("toast");
    if (!el) return;
    el.textContent = mensagem;
    el.classList.add("visivel");
    clearTimeout(estado.toastTimer);
    estado.toastTimer = setTimeout(() => el.classList.remove("visivel"), 3200);
}

function distance(a, b) {
    const rad = x => x * Math.PI / 180;
    const dlat = rad(b[1] - a[1]), dlon = rad(b[0] - a[0]);
    const x = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dlon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(x));
}

function distancePath(pontos) {
    let total = 0;
    for (let i = 1; i < pontos.length; i++) total += distance(pontos[i - 1], pontos[i]);
    return total;
}

/* ---------- locais e linhas ---------- */

function localPorId(id) {
    return locais.find(l => l.id === id);
}

function nomeParada(id) {
    return localPorId(id)?.nome || id;
}

function linhaPorId(id) {
    return grupos.find(g => g.id === id);
}

function linhasDoLocal(id) {
    return id === "terminal" ? grupos : grupos.filter(g => g.paradas.includes(id));
}

/* ---------- horários (DEMONSTRAÇÃO: calculados a partir da frequência) ---------- */

function paraMinutos(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
}

/* Retorna { min } com os minutos até a próxima saída do Terminal,
   ou { fora: true, volta: "06:15" } se a linha não estiver circulando. */
function proximaSaida(g, data = new Date()) {
    const [, ini, fim] = g.faixa.match(/(\d\d:\d\d) às (\d\d:\d\d)/) || [];
    if (!ini) return { fora: true, volta: "" };
    const agora = data.getHours() * 60 + data.getMinutes();
    const a = paraMinutos(ini), b = paraMinutos(fim);
    if (agora < a) return { fora: true, volta: ini };
    const proxima = a + Math.ceil((agora - a) / g.intervalo) * g.intervalo;
    if (proxima > b) return { fora: true, volta: ini };
    return { min: proxima - agora };
}

function textoMinutos(saida) {
    if (saida.fora) return saida.volta ? `Volta às ${saida.volta}` : "Fora do horário";
    if (saida.min <= 1) return "Saindo agora";
    return `em ${saida.min} min`;
}

function proximasSaidas() {
    const agora = new Date();
    return grupos
        .map(g => ({ linha: g, saida: proximaSaida(g, agora) }))
        .sort((x, y) => (x.saida.fora ? 9999 : x.saida.min) - (y.saida.fora ? 9999 : y.saida.min));
}

/* ---------- planejamento de trajeto ---------- */

/* a e b são itens de `locais`. Retorna a descrição do trajeto. */
function planejar(a, b) {
    const la = linhasDoLocal(a.id), lb = linhasDoLocal(b.id);
    const direta = la.find(x => lb.includes(x));
    const FATOR = 1.35, KMH = 20;

    if (direta) {
        const km = distancePath([a.c, b.c]) / 1000 * FATOR;
        return { tipo: "direta", a, b, linhas: [direta], waypoints: [a.c, b.c], km, min: Math.max(5, Math.round(km / KMH * 60)) };
    }
    const l1 = la[0] || grupos[0], l2 = lb[0] || grupos[0];
    const km = (distance(a.c, terminal.c) + distance(terminal.c, b.c)) / 1000 * FATOR;
    return { tipo: "integracao", a, b, linhas: [l1, l2], waypoints: [a.c, terminal.c, b.c], km, min: Math.round(km / KMH * 60) + 8 };
}

/* ---------- voz ---------- */

function speak(texto) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const fala = new SpeechSynthesisUtterance(texto);
    fala.lang = "pt-BR";
    fala.rate = 0.98;
    const voz = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith("pt"));
    if (voz) fala.voice = voz;
    speechSynthesis.speak(fala);
}

function stopSpeech() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
}
