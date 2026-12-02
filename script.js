"use strict";
/* Carregador: o index.html chama só este arquivo; ele carrega js/*.js na ordem certa. */
(function () {
    const ordem = ["dados", "util", "ia", "mapa", "telas", "assistente", "main"];
    function carregar(i) {
        if (i >= ordem.length) return;
        const s = document.createElement("script");
        s.src = `js/${ordem[i]}.js`;
        s.onload = () => carregar(i + 1);
        s.onerror = () => console.error("Não foi possível carregar " + s.src);
        document.body.appendChild(s);
    }
    carregar(0);
})();
