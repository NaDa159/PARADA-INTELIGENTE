"use strict";

/* ASSISTENTE: conversa, voz e respostas do modo básico (sem IA) */

const BOAS_VINDAS = "Olá! Eu ajudo você a usar o ônibus. Toque no microfone e fale, ou escolha uma pergunta abaixo. Por exemplo: “Como vou para o Fátima?”";

let chatOcupado = false;

function iniciarChat() {
    bolha(BOAS_VINDAS, "assistente");
}

function limparConversa() {
    $("chat-log").innerHTML = "";
    iaEstado.historico = [];
    stopSpeech();
    iniciarChat();
}

function bolha(texto, quem, acao = null) {
    const div = document.createElement("div");
    div.className = "chat-mensagem mensagem-" + quem;
    div.textContent = texto;

    if (acao) {
        const caixa = document.createElement("div");
        caixa.className = "chat-acao-card";
        const botao = document.createElement("button");
        botao.type = "button";
        botao.textContent = acao.label;
        botao.onclick = () => executarAcao(acao);
        caixa.appendChild(botao);
        div.appendChild(caixa);
    }
    $("chat-log").appendChild(div);
    $("chat-log").scrollTop = $("chat-log").scrollHeight;
    return div;
}

function mostrarDigitando() {
    const div = bolha("Pensando…", "assistente");
    div.setAttribute("aria-label", "O assistente está escrevendo");
    return div;
}

async function enviar(texto) {
    const pergunta = String(texto ?? $("chat-input").value).trim();
    if (!pergunta || chatOcupado) return;
    chatOcupado = true;

    bolha(pergunta, "usuario");
    $("chat-input").value = "";
    stopSpeech();
    ir("assistente");      // garante que a conversa esteja visível (ex.: pergunta por voz)

    const digitando = mostrarDigitando();
    try {
        let resposta = await perguntarIA(pergunta);          // 1) GPT (via server.js)
        if (!resposta) {                                      // 2) regras locais
            resposta = responderLocalmente(pergunta);
            await new Promise(r => setTimeout(r, 350));
        }
        digitando.remove();
        bolha(resposta.text, "assistente", resposta.action);
        if (estado.vozResposta) speak(resposta.text);
    } finally {
        digitando.remove();
        chatOcupado = false;
    }
}

function executarAcao(a) {
    if (a.type === "ir") ir(a.destino);
    else if (a.type === "linha") abrirLinha(a.id);
    else if (a.type === "rota") abrirResultado(a.origem, a.destino);
    else if (a.type === "terminal") { fecharPaineis(); irParaTerminal(); }
}

/* ---------- voz ---------- */

function mostrarOuvindo(sim) {
    const barra = $("status-voz");
    barra.hidden = !sim;
    barra.style.display = sim ? "flex" : "none";   // o CSS define display:flex, que vence o atributo hidden
    $("chat-mic").classList.toggle("gravando", sim);
}

function ouvir() {
    const API = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!API) {
        toast("Este aparelho não entende voz. Escreva sua pergunta.");
        $("chat-input").focus();
        return;
    }
    if (estado.reconhecimento) { estado.reconhecimento.stop(); return; }

    stopSpeech();
    const rec = new API();
    estado.reconhecimento = rec;
    rec.lang = "pt-BR";
    rec.continuous = false;
    rec.interimResults = false;

    rec.onstart = () => mostrarOuvindo(true);
    rec.onresult = e => enviar(e.results[0][0].transcript);
    rec.onerror = () => toast("Não consegui ouvir. Fale mais perto ou escreva.");
    rec.onend = () => {
        mostrarOuvindo(false);
        estado.reconhecimento = null;
    };
    try { rec.start(); } catch (e) { estado.reconhecimento = null; mostrarOuvindo(false); }
}

function alternarVozResposta() {
    estado.vozResposta = !estado.vozResposta;
    $("chat-voz-resposta").textContent = `🔊 Resposta falada: ${estado.vozResposta ? "ON" : "OFF"}`;
    $("chat-voz-resposta").setAttribute("aria-pressed", String(estado.vozResposta));
    if (!estado.vozResposta) stopSpeech();
}

/* ---------- modo básico (sem internet / sem IA) ---------- */

function locaisCitados(q) {
    const achados = [];
    const add = (local, pos) => { if (local && pos >= 0) achados.push({ local, pos }); };
    const pos = re => q.search(re);

    add(localPorId("terminal"), pos(/terminal/));
    const uri2 = pos(/\b(uri|campus) ?(2|ii)\b/);
    add(localPorId("uri2"), uri2);
    let uri1 = pos(/\b(uri|campus) ?(1|i)\b|universidade|faculdade/);
    if (uri1 < 0 && uri2 < 0) uri1 = pos(/\buri\b/);          // "URI" sozinho = Câmpus I
    add(localPorId("uri1"), uri1);
    bairros.forEach(b => add(localPorId(b.nome), pos(new RegExp("\\b" + normalize(b.nome) + "\\b"))));

    return achados.sort((x, y) => x.pos - y.pos).map(x => x.local);
}

function responderLocalmente(pergunta) {
    const q = normalize(pergunta);
    const demo = MODO_DEMO ? " (horários de demonstração)" : "";

    if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai|ajuda)\b/.test(q)) {
        return { text: "Estou aqui para ajudar! Diga para onde quer ir, ou pergunte quando sai o próximo ônibus.", action: { label: "Abrir Como chegar", type: "ir", destino: "comochegar" } };
    }

    if (/\bchega(m)?\b|\bsai(r|em)?\b|proximo|quanto tempo|vai passar|agora/.test(q) && !locaisCitados(q).length) {
        const lista = proximasSaidas().filter(p => !p.saida.fora).slice(0, 3);
        if (!lista.length) return { text: "Neste horário as linhas não estão circulando. Veja os horários de funcionamento.", action: { label: "Ver os horários", type: "ir", destino: "horarios" } };
        return {
            text: `Próximas saídas do Terminal${demo}:\n` + lista.map(p => `Linha ${p.linha.n}: ${textoMinutos(p.saida)}`).join("\n"),
            action: { label: "Ver todos os ônibus", type: "ir", destino: "chegadas" }
        };
    }

    const citados = locaisCitados(q);
    if (citados.length >= 2) {
        return { text: `Vou mostrar como ir de ${citados[0].nome} até ${citados[1].nome}.`, action: { label: `Ver como chegar: ${citados[1].nome}`, type: "rota", origem: citados[0], destino: citados[1] } };
    }

    const numero = q.match(/(?:linha|onibus|numero)\s*0?([1-7])\b/);
    if (numero) {
        const g = grupos.find(x => x.n === "0" + numero[1]);
        return { text: `A Linha ${g.n} (${g.nome}) funciona das ${g.faixa} e passa ${g.freq}${demo}.`, action: { label: `Ver a Linha ${g.n}`, type: "linha", id: g.id } };
    }

    if (/\b(quais|todas|lista)\b.*\b(linhas|onibus)\b|\blinhas\b/.test(q)) {
        return { text: "A cidade tem 7 linhas:\n" + grupos.map(g => `Linha ${g.n}: ${g.nome}`).join("\n"), action: { label: "Ver as linhas", type: "ir", destino: "linhas" } };
    }

    if (citados.length === 1 && citados[0].id !== "terminal") {
        const destino = citados[0];
        const linha = linhasDoLocal(destino.id)[0];
        if (linha) {
            return { text: `Para ir a ${destino.nome}, pegue a Linha ${linha.n} (${linha.nome}) aqui no Terminal.`, action: { label: `Ver como chegar: ${destino.nome}`, type: "rota", origem: localPorId("terminal"), destino } };
        }
    }

    if (/clima|tempo|chover|chuva|frio|calor|temperatura/.test(q)) {
        const c = estado.climaAtual;
        return { text: c ? `Agora em Erechim faz ${c.temperatura}°C, com ${c.descricao.toLowerCase()}. Sensação de ${c.sensacao}°C e umidade de ${c.umidade}%.` : "Não consegui buscar o clima agora. Verifique a conexão com a internet." };
    }

    if (/integracao|baldeacao|trocar|terminal|passagem|tarifa|preco/.test(q)) {
        return { text: "Todas as 7 linhas passam pelo Terminal Urbano Central, onde você pode trocar de ônibus. Sobre valores, ligue para a Gaurama: (54) 3321-3637.", action: { label: "Ver o Terminal no mapa", type: "terminal" } };
    }

    if (/horario|que horas|sabado|domingo|funciona/.test(q)) {
        return { text: `Cada linha tem seu horário e sua frequência${demo}. Para sábados, domingos e feriados, confirme com a Gaurama: (54) 3321-3637.`, action: { label: "Ver o quadro de horários", type: "ir", destino: "horarios" } };
    }

    if (/letra|pequen|enxergar|acessibilidade|contraste|ver melhor/.test(q)) {
        return { text: "Você pode aumentar as letras e ligar o alto contraste na tela de Acessibilidade.", action: { label: "Abrir a Acessibilidade", type: "ir", destino: "acessibilidade" } };
    }

    if (/telefone|contato|gaurama|emergencia|policia|samu|bombeiro|ajuda/.test(q)) {
        return { text: "Emergências: SAMU 192, Polícia 190, Bombeiros 193. Dúvidas sobre o ônibus: Gaurama, (54) 3321-3637.", action: { label: "Abrir a Ajuda", type: "ir", destino: "ajuda" } };
    }

    return { text: "Não entendi bem. Você pode dizer o nome do lugar para onde quer ir, ou escolher o destino na tela Como chegar.", action: { label: "Abrir Como chegar", type: "ir", destino: "comochegar" } };
}

function configurarAssistente() {
    mostrarOuvindo(false);
    iniciarChat();
    $("chat-enviar").onclick = () => enviar();
    $("chat-input").onkeydown = e => { if (e.key === "Enter") enviar(); };
    $("chat-mic").onclick = ouvir;
    $("chat-limpar").onclick = limparConversa;
    $("chat-voz-resposta").onclick = alternarVozResposta;
    document.querySelectorAll("[data-sugestao]").forEach(b => b.onclick = () => enviar(b.dataset.sugestao));
}
