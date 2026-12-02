"use strict";

/* TELAS: painéis, listas, planejador, acessibilidade, teclado, QR, relógio e clima.
   Liga o JavaScript aos IDs e classes que já existem no index.html e no estilo.css. */

const PAINEIS = {
    assistente: "painel-assistente",
    chegadas: "painel-chegadas",
    linhas: "painel-linhas",
    planejador: "painel-planejador",
    horarios: "painel-horarios",
    acessibilidade: "painel-acessibilidade",
    ajuda: "painel-ajuda",
    atendimento: "painel-atendimento"
};
/* Nomes usados pela IA / assistente → painel real. null = só o mapa (fecha os painéis). */
const ALIAS_PAINEL = { inicio: null, mapa: null, comochegar: "planejador" };

/* ---------- PAINÉIS ---------- */

function fecharPaineis() {
    if (estado.painel === "assistente") {
        estado.reconhecimento?.stop();
        stopSpeech();
    }
    document.querySelectorAll(".painel-funcionalidade.aberto").forEach(p => p.classList.remove("aberto"));
    document.querySelectorAll(".dock-btn, .banner-acao").forEach(b => b.classList.remove("selecionado"));
    estado.painel = null;
    fecharTeclado();
}

function ir(nome, opcoes = {}) {
    if (nome in ALIAS_PAINEL) nome = ALIAS_PAINEL[nome];
    if (!nome) return fecharPaineis();
    if (!PAINEIS[nome]) return;
    if (estado.painel && estado.painel !== nome) fecharPaineis();

    estado.painel = nome;
    $(PAINEIS[nome]).classList.add("aberto");
    document.querySelectorAll(`.dock-btn[data-painel="${nome}"], .banner-acao[data-painel="${nome}"]`)
        .forEach(b => b.classList.add("selecionado"));

    if (nome === "chegadas") renderChegadas();
    if (nome === "linhas") renderLinhas($("busca-linha").value);
    if (nome === "horarios") renderHorarios();
    if (nome === "atendimento") atualizarPainelAtendimento();
    if (nome === "assistente") $("chat-log").scrollTop = $("chat-log").scrollHeight;
}

/* ---------- STATUS (painel Ajuda) ---------- */

function setStatus(id, texto, tipo = "info") {
    const el = $(id);
    if (!el) return;
    el.textContent = texto;
    el.classList.remove("status-ok", "status-info", "status-alerta");
    el.classList.add("status-" + tipo);
}

/* ---------- PRÓXIMOS ÔNIBUS (faixa superior) ---------- */

function htmlTempo(saida) {
    if (saida.fora) return `<span>${saida.volta ? "Volta " + saida.volta : "Fora do horário"}</span>`;
    if (saida.min <= 1) return `<strong>Agora</strong>`;
    return `<strong>${saida.min}</strong><span>min</span>`;
}

function renderProximos() {
    const lista = proximasSaidas().slice(0, 6);
    $("cards-proximos-topo").innerHTML = lista.map(({ linha, saida }) => `
        <button class="item-proximo${estado.linhaAtual === linha.id ? " ativa" : ""}" type="button" data-linha="${linha.id}" title="Toque para ver a Linha ${linha.n} no mapa">
            <span class="badge-linha" style="background:${linha.cor}">${linha.n}</span>
            <div class="item-proximo-info">
                <strong>${safe(linha.nome)}</strong>
                <span>${safe(linha.freq)}</span>
            </div>
            <div class="item-proximo-tempo${!saida.fora && saida.min <= 5 ? " iminente" : ""}">${htmlTempo(saida)}</div>
        </button>`).join("");
}

function renderAviso() {
    const card = document.querySelector(".card-aviso-destaque .aviso-conteudo");
    if (!card) return;
    const a = AVISOS[0];
    card.innerHTML = a
        ? `<strong>${safe(a.titulo)}</strong><span>${safe(a.texto)}</span>`
        : `<strong>Operação normal</strong><span>Nenhum desvio ou alteração de itinerário no momento.</span>`;
}

/* ---------- CHEGADAS ---------- */

/* Lotação ESTIMADA só para demonstração (varia com a hora e a linha). */
function lotacaoDemo(g) {
    const n = (new Date().getHours() + Number(g.n)) % 3;
    return [["baixa", "Lotação baixa"], ["media", "Lotação média"], ["alta", "Lotação alta"]][n];
}

function renderChegadas() {
    $("chegadas-simuladas").innerHTML = proximasSaidas().map(({ linha, saida }) => {
        const [nivel, rotulo] = lotacaoDemo(linha);
        return `
        <div class="cartao-chegada-completo">
            <div class="cartao-chegada-topo">
                <span class="badge-linha" style="background:${linha.cor}">${linha.n}</span>
                <strong>${safe(linha.nome)}</strong>
                <strong class="tempo-destaque">${safe(textoMinutos(saida))}</strong>
            </div>
            <div class="cartao-chegada-detalhes">
                <span>${safe(linha.freq)}</span>
                <span class="lotacao-badge lotacao-${nivel}">${rotulo}</span>
            </div>
        </div>`;
    }).join("");
}

/* ---------- LINHAS ---------- */

function renderLinhas(filtro = "") {
    const q = normalize(String(filtro).trim());
    const lista = grupos.filter(g =>
        !q || normalize(`${g.n} ${g.nome} ${g.desc} ${g.paradas.map(nomeParada).join(" ")}`).includes(q));

    $("rotas-lista").innerHTML = lista.length ? lista.map(g => `
        <button class="rota-item${estado.linhaAtual === g.id ? " selecionada" : ""}" type="button" data-linha="${g.id}">
            <span class="rota-cor" style="background:${g.cor}"></span>
            <span class="rota-informacao">
                <strong>Linha ${g.n} · ${safe(g.nome)}</strong>
                <span>${safe(g.faixa)} · ${safe(g.freq)}</span>
            </span>
        </button>`).join("")
        : `<p class="texto-mutado">Nenhuma linha encontrada. Tente outro nome.</p>`;
}

function selecionarLinha(id) {
    const g = linhaPorId(id);
    if (!g) return;
    destacarLinhaNoMapa(id);
    renderProximos();
    renderLinhas($("busca-linha").value);
    $("status-rota").textContent =
        `Linha ${g.n} (${g.nome}) destacada no mapa. Próxima saída: ${textoMinutos(proximaSaida(g))}. ` +
        `Toque em Simular para ver o ônibus andando.`;
}

/* Usado pelo assistente / IA */
function abrirLinha(id) {
    ir("linhas");
    selecionarLinha(id);
}

/* ---------- HORÁRIOS ---------- */

function renderHorarios() {
    $("horarios-urbanos").innerHTML = grupos.map(g => `
        <tr>
            <td>${safe(g.faixa)}</td>
            <td><b>Linha ${g.n}</b> · ${safe(g.nome)}</td>
            <td>${safe(g.freq)}</td>
        </tr>`).join("");
}


/* ---------- ATENDIMENTO HUMANO ---------- */

function atualizarPainelAtendimento() {
    const hora = new Date().getHours();
    const disponivel = hora >= 20 || hora < 6;
    const card = $("atendimento-status-card");
    const titulo = $("atendimento-status-titulo");
    const desc = $("atendimento-status-desc");
    const btnChamada = $("btn-iniciar-chamada");
    if (!card) return;

    card.classList.toggle("disponivel", disponivel);
    if (disponivel) {
        titulo.textContent = "Atendimento humano disponível agora";
        desc.textContent = "Nossa equipe está online para falar com você diretamente pela tela.";
        btnChamada.textContent = "📞 Falar com um atendente agora";
    } else {
        titulo.textContent = "Atendimento humano indisponível agora (volta às 20h)";
        desc.textContent = "No momento, a central humana opera das 20h às 06h. Você pode usar o Assistente Inteligente agora mesmo ou deixar uma solicitação.";
        btnChamada.textContent = "📞 Solicitar retorno / testar chamada";
    }
    $("atendimento-chamada-ativa").hidden = true;
}

/* ---------- QR CODE ---------- */

function abrirQr(titulo, descricao, dados, resumo) {
    $("qr-titulo").textContent = titulo;
    $("qr-descricao").textContent = descricao;
    $("qr-texto-copia").textContent = resumo;
    const img = document.createElement("img");
    img.width = img.height = 240;
    img.alt = "QR Code: " + titulo;
    img.src = "https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=0&data=" + encodeURIComponent(dados);
    img.onerror = () => { $("qr-imagem-container").textContent = "Sem internet para gerar o QR Code."; };
    $("qr-imagem-container").replaceChildren(img);
    $("modal-qrcode").hidden = false;
}

function fecharQr() {
    $("modal-qrcode").hidden = true;
}

function qrDaLinha() {
    const g = linhaPorId(estado.linhaAtual);
    if (!g) return toast("Escolha uma linha na lista primeiro.");
    const resumo = `Linha ${g.n} — ${g.nome}\nFunciona: ${g.faixa}\nPassa: ${g.freq}\nParadas: ${g.paradas.map(nomeParada).join(", ")}\nGaurama: (54) 3321-3637`;
    abrirQr(`Linha ${g.n}`, "Aponte a câmera do celular para levar esta linha:", resumo, resumo);
}

function qrDosHorarios() {
    const resumo = "Horários oficiais: urbanoerechim.com.br · Gaurama (54) 3321-3637";
    abrirQr("Horários no celular", "Aponte a câmera para abrir o site oficial:", "https://urbanoerechim.com.br/", resumo);
}

/* ---------- PLANEJADOR (Como chegar) ---------- */

function preencherSelects() {
    const opcoes = locais.map((l, i) => `<option value="${i}">${safe(l.nome)}</option>`).join("");
    $("origin").innerHTML = opcoes;
    $("destination").innerHTML = `<option value="">Escolha o destino…</option>` + opcoes;
    $("origin").value = "0";
    const agora = new Date();
    $("departureTime").value = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
}

function horaSomada(data, min) {
    const d = new Date(data.getTime() + min * 60000);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function tracarRota() {
    const a = locais[Number($("origin").value)];
    const b = $("destination").value === "" ? null : locais[Number($("destination").value)];
    if (!b) return toast("Escolha para onde você vai.");
    if (a.id === b.id) return toast("Origem e destino são o mesmo lugar.");

    const plano = planejar(a, b);
    const [l1, l2] = plano.linhas;

    const [hh, mm] = ($("departureTime").value || "00:00").split(":").map(Number);
    const quando = new Date();
    quando.setHours(hh || 0, mm || 0, 0, 0);
    const saida = proximaSaida(l1, quando);

    $("routeLineBadge").textContent = plano.tipo === "direta" ? `Linha ${l1.n} · ${l1.nome}` : `Linha ${l1.n} → Terminal → Linha ${l2.n}`;

    const passos = plano.tipo === "direta"
        ? [`Pegue a <b>Linha ${l1.n}</b> em <b>${safe(a.nome)}</b>.`, `Desça em <b>${safe(b.nome)}</b>.`]
        : [`Pegue a <b>Linha ${l1.n}</b> em <b>${safe(a.nome)}</b> até o <b>Terminal Urbano Central</b>.`,
            `No Terminal, troque para a <b>Linha ${l2.n}</b>.`,
            `Desça em <b>${safe(b.nome)}</b>.`];
    const proxima = saida.fora ? `Linha ${l1.n} volta às ${saida.volta}.` : `Próxima saída da Linha ${l1.n}: ${horaSomada(quando, saida.min)}.`;

    $("routeSteps").innerHTML = passos.map((p, i) => `${i + 1}. ${p}`).join("<br>") + `<br><br>${safe(proxima)}`;
    const verMapa = document.createElement("button");
    verMapa.type = "button";
    verMapa.className = "botao botao-bloco botao-destaque";
    verMapa.textContent = "🗺️ Ver trajeto no mapa";
    verMapa.onclick = fecharPaineis;
    $("routeSteps").appendChild(verMapa);

    $("routeDistance").textContent = `Distância aproximada: ${plano.km.toFixed(1).replace(".", ",")} km`;
    $("routeDuration").textContent = `Tempo estimado: ${plano.min} min${MODO_DEMO ? " (demonstração)" : ""}`;
    $("routeInfo").hidden = false;

    desenharRota(plano);
    estado.ultimoPlano = plano;
    speak(`Para ir a ${b.nome}, ${plano.tipo === "direta" ? `pegue a Linha ${l1.n}` : `pegue a Linha ${l1.n} até o Terminal e troque para a Linha ${l2.n}`}.`);
}

/* Usado pelo assistente / IA */
function abrirResultado(a, b) {
    if (!a || !b) return;
    if (a.id === b.id) return toast("Você já está nesse lugar.");
    ir("planejador");
    $("origin").value = String(locais.indexOf(locais.find(l => l.id === a.id)));
    $("destination").value = String(locais.indexOf(locais.find(l => l.id === b.id)));
    tracarRota();
}

function limparRota() {
    $("routeInfo").hidden = true;
    $("destination").value = "";
    limparSelecaoMapa();
    renderProximos();
    renderLinhas($("busca-linha").value);
    $("status-rota").textContent = "Selecione uma linha acima.";
}

/* ---------- RELÓGIO, CLIMA E REDE ---------- */

function atualizarRelogio() {
    const agora = new Date();
    $("hora-atual").textContent = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    $("data-atual").textContent = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

function descreverClima(codigo) {
    if (codigo === 0) return ["Céu limpo", "☀️"];
    if (codigo <= 2) return ["Pouco nublado", "🌤️"];
    if (codigo === 3) return ["Nublado", "☁️"];
    if (codigo === 45 || codigo === 48) return ["Neblina", "🌫️"];
    if (codigo >= 51 && codigo <= 57) return ["Garoa", "🌦️"];
    if (codigo >= 61 && codigo <= 67) return ["Chuva", "🌧️"];
    if (codigo >= 71 && codigo <= 77) return ["Frio intenso", "❄️"];
    if (codigo >= 80 && codigo <= 82) return ["Pancadas de chuva", "🌦️"];
    if (codigo >= 95) return ["Tempestade", "⛈️"];
    return ["Tempo variável", "🌡️"];
}

async function atualizarClima() {
    const url = `${CFG.clima}?latitude=-27.6296&longitude=-52.2754&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code&timezone=America%2FSao_Paulo&forecast_days=1`;
    try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error();
        const c = (await r.json()).current;
        const [texto, icone] = descreverClima(c.weather_code);
        $("temperatura-atual").textContent = `${Math.round(c.temperature_2m)}°`;
        $("detalhe-clima").textContent = texto;
        $("icone-clima").textContent = icone;
        estado.climaAtual = {
            temperatura: Math.round(c.temperature_2m), sensacao: Math.round(c.apparent_temperature),
            umidade: Math.round(c.relative_humidity_2m), descricao: texto
        };
        setStatus("status-clima", "ok", "ok");
    } catch (e) {
        $("detalhe-clima").textContent = "Sem dados";
        setStatus("status-clima", "sem internet", "alerta");
    }
}

function atualizarRede() {
    const on = navigator.onLine;
    $("status-internet").textContent = on ? "Rede: conectada" : "Rede: sem conexão (modo básico)";
    const voz = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    setStatus("status-voz-totem", voz ? "disponível" : "indisponível", voz ? "ok" : "alerta");
    const pwa = !!navigator.serviceWorker?.controller;
    setStatus("status-pwa", pwa ? "ativo" : "não instalado", pwa ? "ok" : "info");
}

/* ---------- ACESSIBILIDADE ---------- */

function setTamanho(n) {
    estado.tamanho = n;
    document.body.classList.toggle("fonte-grande", n >= 1);
    $("btn-fonte-normal").classList.toggle("active", n === 0);
    $("btn-fonte-maior").classList.toggle("active", n >= 1);
    if (estado.map) setTimeout(() => estado.map.resize(), 100);
}

function setContraste(ligado) {
    document.body.classList.toggle("alto-contraste", ligado);
    $("btn-contraste-padrao").classList.toggle("active", !ligado);
    $("btn-contraste-alto").classList.toggle("active", ligado);
}

function setLeitor(ligado) {
    estado.leitor = ligado;
    $("btn-leitor-interativo").setAttribute("aria-pressed", String(ligado));
    $("btn-leitor-interativo").textContent = `🗣️ Narrar botões ao tocar: ${ligado ? "LIGADO" : "DESLIGADO"}`;
    $("btn-leitor-interativo").classList.toggle("active", ligado);
    if (!ligado) stopSpeech();
}

const RESUMO_PARADA =
    "Você está no Terminal Urbano Central. Para saber qual ônibus pegar, toque em Como chegar e escolha seu destino. " +
    "Para ver os horários, toque em Linhas ou Horários. Se tiver dúvida, toque no botão azul Perguntar e fale com o assistente.";

/* ---------- TECLADO VIRTUAL ---------- */

const TECLADO = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ç"],
    ["z", "x", "c", "v", "b", "n", "m", "?", "⌫"],
    ["ESPAÇO", "OK"]
];
const NOMES_CAMPOS = { "chat-input": "Pergunta ao assistente", "busca-linha": "Buscar linha ou bairro" };

function montarTeclado() {
    $("teclado-teclas").innerHTML = TECLADO.map(linha => `<div class="teclado-row">${linha.map(t => {
        if (t === "ESPAÇO") return `<button type="button" class="tecla-btn tecla-espaco" data-tecla=" ">espaço</button>`;
        if (t === "OK") return `<button type="button" class="tecla-btn tecla-acao" data-tecla="OK">OK</button>`;
        if (t === "⌫") return `<button type="button" class="tecla-btn" data-tecla="BACK" aria-label="Apagar">⌫</button>`;
        return `<button type="button" class="tecla-btn" data-tecla="${t}">${t}</button>`;
    }).join("")}</div>`).join("");

    $("teclado-virtual").addEventListener("pointerdown", e => e.preventDefault());   // não tira o foco do campo
    $("teclado-teclas").addEventListener("click", e => {
        const b = e.target.closest("[data-tecla]");
        const alvo = estado.campoTeclado;
        if (!b || !alvo) return;
        const t = b.dataset.tecla;
        if (t === "OK") {
            const eraChat = alvo.id === "chat-input";
            fecharTeclado();
            if (eraChat) enviar();
            return;
        }
        alvo.value = t === "BACK" ? alvo.value.slice(0, -1) : alvo.value + t;
        alvo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    $("fechar-teclado").onclick = fecharTeclado;
}

function abrirTeclado(campo) {
    if (!campo) return;
    estado.campoTeclado = campo;
    campo.setAttribute("inputmode", "none");           // evita o teclado nativo do tablet
    $("teclado-campo-alvo").textContent = "Digitando: " + (NOMES_CAMPOS[campo.id] || "texto");
    $("teclado-virtual").hidden = false;
    document.querySelector(".container-principal").style.paddingBottom = $("teclado-virtual").offsetHeight + "px";
    setTimeout(() => estado.map?.resize(), 50);
    campo.focus();
}

function fecharTeclado() {
    if ($("teclado-virtual").hidden) return;
    $("teclado-virtual").hidden = true;
    estado.campoTeclado?.removeAttribute("inputmode");
    estado.campoTeclado = null;
    document.querySelector(".container-principal").style.paddingBottom = "";
    setTimeout(() => estado.map?.resize(), 50);
}

function alternarTeclado(campoPadrao) {
    if (!$("teclado-virtual").hidden) return fecharTeclado();
    abrirTeclado(estado.ultimoCampo || campoPadrao);
}

/* ---------- VOLTAR AO NORMAL QUANDO NINGUÉM USA ---------- */

function reiniciarInatividade() {
    clearTimeout(estado.idleTimer);
    estado.idleTimer = setTimeout(() => {
        fecharPaineis();
        fecharQr();
        setTamanho(0);
        setContraste(false);
        setLeitor(false);
        limparConversa();
        limparRota();
        $("busca-linha").value = "";
    }, 90000);
}

/* ---------- LIGAÇÃO DOS BOTÕES ---------- */

function configurarTelas() {
    // Pontos de entrada que não existem no HTML (adicionados por script, sem mexer no index)
    const ajuda = document.querySelector("#painel-ajuda .painel-conteudo");
    ajuda.insertAdjacentHTML("afterbegin",
        `<button class="botao botao-bloco botao-destaque" type="button" data-painel="acessibilidade">♿ Acessibilidade (letras, contraste e voz)</button>`);
    document.querySelector(".telemetria-grid").insertAdjacentHTML("beforeend",
        `<div class="telemetria-item"><span>IA</span><span class="status-tag status-info" id="status-ia">Verificando</span></div>`);

    montarTeclado();
    preencherSelects();
    renderProximos();
    renderAviso();
    renderHorarios();
    renderLinhas();

    document.addEventListener("click", e => {
        // Fechar (painéis e modal)
        const fechar = e.target.closest(".fechar-painel");
        if (fechar) return fechar.id === "fechar-qrcode" ? fecharQr() : fecharPaineis();
        if (e.target === $("modal-qrcode")) return fecharQr();

        // Narrador de botões (acessibilidade)
        if (estado.leitor && !e.target.closest("#teclado-virtual")) {
            const b = e.target.closest("button");
            if (b && b.id !== "btn-leitor-interativo") speak((b.getAttribute("aria-label") || b.textContent).replace(/\s+/g, " ").trim());
        }

        // Próximos ônibus (faixa superior) -> mostra ou alterna a linha direto no mapa
        const cardProximo = e.target.closest(".item-proximo[data-linha]");
        if (cardProximo) {
            const id = cardProximo.dataset.linha;
            fecharPaineis();
            if (estado.linhaAtual === id) {
                limparSelecaoMapa();
                renderProximos();
                renderLinhas($("busca-linha").value);
                toast("Mostrando todas as linhas no mapa.");
            } else {
                const g = linhaPorId(id);
                selecionarLinha(id);
                if (g) toast(`Linha ${g.n} (${g.nome}) exibida no mapa.`);
            }
            return;
        }

        // Linhas (dentro do painel Linhas)
        const linha = e.target.closest(".rota-item");
        if (linha) return selecionarLinha(linha.dataset.linha);

        // Abrir painéis (dock, banners, cards de ônibus, aviso)
        const alvo = e.target.closest("[data-painel]");
        if (alvo) {
            const nome = alvo.dataset.painel;
            if (estado.painel === nome && alvo.matches(".dock-btn, .banner-acao")) return fecharPaineis();
            ir(nome);
            if (alvo.id === "btn-voz-direta") setTimeout(ouvir, 350);   // "Toque e fale"
        }
    });

    // Mapa
    $("btn-zoom-in").onclick = () => estado.map?.zoomIn();
    $("btn-zoom-out").onclick = () => estado.map?.zoomOut();
    $("locate").onclick = () => { fecharPaineis(); irParaTerminal(); toast("Você está no Terminal Urbano Central."); };
    $("btn-fullscreen").onclick = () => {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.();
    };
    $("btn-clima-topo").onclick = () => {
        const c = estado.climaAtual;
        toast(c ? `Agora: ${c.temperatura}° · ${c.descricao}` : "Clima indisponível no momento.");
    };

    // Linhas e simulação
    $("busca-linha").oninput = e => renderLinhas(e.target.value);
    $("btn-iniciar-onibus").onclick = () => { if (iniciarSimulacao()) { fecharPaineis(); toast("Simulando o ônibus da linha escolhida."); } };
    $("btn-pausar-onibus").onclick = () => { pausarSimulacao(); toast("Simulação pausada."); };
    $("btn-reiniciar-onibus").onclick = () => { reiniciarSimulacao(); };
    if ($("btn-qrcode-linha")) $("btn-qrcode-linha").onclick = qrDaLinha;
    if ($("btn-qrcode-horarios")) $("btn-qrcode-horarios").onclick = qrDosHorarios;
    if ($("fechar-qrcode")) $("fechar-qrcode").onclick = fecharQr;

    // Atendimento humano
    if ($("btn-iniciar-chamada")) {
        $("btn-iniciar-chamada").onclick = () => {
            $("atendimento-chamada-ativa").hidden = false;
            toast("Conectando com a central de atendimento...");
        };
    }
    if ($("btn-cancelar-chamada")) {
        $("btn-cancelar-chamada").onclick = () => {
            $("atendimento-chamada-ativa").hidden = true;
            toast("Solicitação encerrada.");
        };
    }

    // Planejador
    $("drawRoute").onclick = tracarRota;
    $("clearRoute").onclick = limparRota;
    $("swapRoute").onclick = () => {
        const o = $("origin").value, d = $("destination").value;
        if (d === "") return toast("Escolha o destino primeiro.");
        $("origin").value = d;
        $("destination").value = o;
    };

    // Acessibilidade
    $("btn-fonte-normal").onclick = () => setTamanho(0);
    $("btn-fonte-maior").onclick = () => setTamanho(1);
    $("btn-contraste-padrao").onclick = () => setContraste(false);
    $("btn-contraste-alto").onclick = () => setContraste(true);
    $("btn-leitor-interativo").onclick = () => setLeitor(!estado.leitor);
    $("btn-leitura-voz").onclick = () => speak(RESUMO_PARADA);
    $("btn-parar-voz").onclick = stopSpeech;

    // Teclado virtual
    ["chat-input", "busca-linha"].forEach(id => $(id).addEventListener("focus", () => { estado.ultimoCampo = $(id); }));
    $("btn-abrir-teclado").onclick = () => alternarTeclado($("chat-input"));
    $("btn-teclado-busca").onclick = () => alternarTeclado($("busca-linha"));
    $("btn-toggle-teclado-acess").onclick = () => alternarTeclado($("chat-input"));

    document.addEventListener("keydown", e => { if (e.key === "Escape") { fecharQr(); fecharPaineis(); } });
    ["pointerdown", "keydown"].forEach(ev => document.addEventListener(ev, reiniciarInatividade, { passive: true }));
    reiniciarInatividade();
}
