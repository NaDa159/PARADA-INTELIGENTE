"use strict";

function iniciarAplicacao() {
    configurarTelas();
    configurarAssistente();
    verificarStatusIA();

    atualizarRelogio();
    atualizarRede();
    atualizarClima();
    iniciarMapa();

    setInterval(atualizarRelogio, 1000);
    setInterval(() => { renderProximos(); if (estado.painel === "chegadas") renderChegadas(); }, 20000);
    setInterval(atualizarClima, 15 * 60 * 1000);

    window.addEventListener("online", atualizarRede);
    window.addEventListener("offline", atualizarRede);
    window.addEventListener("resize", () => estado.map?.resize());

    // As vozes do navegador carregam um pouco depois
    if ("speechSynthesis" in window) speechSynthesis.getVoices();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciarAplicacao);
else iniciarAplicacao();
