"use strict";

/* CLIENTE DA INTELIGÊNCIA ARTIFICIAL
   Verifica automaticamente se /api/status está ativo ao iniciar e tenta
   reconectar sozinho caso a conexão oscile no tablet. */

const IA_CFG = {
    endpointChat: "/api/chat",
    endpointStatus: "/api/status",
    timeoutMs: 25000,
    maxHistorico: 8,
    retryStatusMs: 20000
};
const iaEstado = { historico: [], disponivel: false, timerStatus: null };

const PAINEIS_VALIDOS = {
    inicio: "Voltar ao mapa",
    chegadas: "Ver próximas chegadas",
    linhas: "Ver as linhas",
    horarios: "Ver o quadro de horários",
    comochegar: "Abrir Como chegar",
    mapa: "Abrir o mapa",
    acessibilidade: "Abrir a Acessibilidade",
    ajuda: "Abrir a Ajuda"
};
const NOMES_ANTIGOS = { planejador: "comochegar" };

function contextoParaIA() {
    const agora = new Date().toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short" });
    const c = estado.climaAtual;
    const saidas = proximasSaidas().map(p => `Linha ${p.linha.n} (${p.linha.nome}): ${p.saida.fora ? "fora do horário, volta às " + p.saida.volta : textoMinutos(p.saida)}`).join("; ");
    return `Agora: ${agora}\nClima em Erechim: ${c ? `${c.temperatura}°C, ${c.descricao}, umidade ${c.umidade}%` : "indisponível"}\nPróximas saídas do Terminal (calculadas pelo sistema, DEMONSTRAÇÃO): ${saidas}`;
}

function agendarVerificacaoIA() {
    clearTimeout(iaEstado.timerStatus);
    iaEstado.timerStatus = setTimeout(verificarStatusIA, IA_CFG.retryStatusMs);
}

async function verificarStatusIA() {
    try {
        const r = await fetch(IA_CFG.endpointStatus, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const dados = await r.json();
        iaEstado.disponivel = !!dados.ia;
    } catch (e) {
        iaEstado.disponivel = false;
    }
    atualizarBadgeIA();
    agendarVerificacaoIA();
    return iaEstado.disponivel;
}

function atualizarBadgeIA() {
    const tag = $("status-ia");
    if (!tag) return;
    tag.textContent = iaEstado.disponivel ? "GPT ligado" : "modo básico";
    tag.classList.remove("status-ok", "status-info", "status-alerta");
    tag.classList.add(iaEstado.disponivel ? "status-ok" : "status-alerta");
}

async function perguntarIA(texto) {
    if (!iaEstado.disponivel) await verificarStatusIA();
    if (!iaEstado.disponivel) return null;

    const mensagens = [...iaEstado.historico, { role: "user", content: texto }];
    try {
        const r = await fetch(IA_CFG.endpointChat, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mensagens, contexto: contextoParaIA() }),
            signal: AbortSignal.timeout(IA_CFG.timeoutMs)
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const resposta = interpretarRespostaIA((await r.json()).texto);
        if (!resposta.text) throw new Error("vazio");

        iaEstado.historico.push({ role: "user", content: texto }, { role: "assistant", content: resposta.text });
        iaEstado.historico = iaEstado.historico.slice(-IA_CFG.maxHistorico);
        return resposta;
    } catch (erro) {
        console.warn("IA indisponível, usando modo básico:", erro);
        iaEstado.disponivel = false;
        atualizarBadgeIA();
        agendarVerificacaoIA();
        return null;
    }
}

function interpretarRespostaIA(bruto) {
    const limpo = String(bruto || "").replace(/```json|```/g, "").trim();
    try {
        const obj = JSON.parse(limpo.slice(limpo.indexOf("{"), limpo.lastIndexOf("}") + 1));
        return { text: String(obj.texto || "").trim(), action: converterAcaoIA(obj.acao) };
    } catch (e) {
        return { text: limpo, action: null };
    }
}

function acharLocal(nome) {
    const n = normalize(String(nome || ""));
    if (!n) return null;
    return locais.find(l => normalize(l.nome) === n)
        || locais.find(l => normalize(l.nome).includes(n) || n.includes(normalize(l.nome)))
        || null;
}

function converterAcaoIA(a) {
    if (!a || !a.tipo) return null;

    if (a.tipo === "abrir_painel") {
        const destino = NOMES_ANTIGOS[a.painel] || a.painel;
        if (PAINEIS_VALIDOS[destino]) return { label: PAINEIS_VALIDOS[destino], type: "ir", destino };
    }
    if (a.tipo === "linha") {
        const g = grupos.find(x => x.n === String(a.numero).padStart(2, "0"));
        if (g) return { label: `Ver a Linha ${g.n}`, type: "linha", id: g.id };
    }
    if (a.tipo === "rota") {
        const origem = acharLocal(a.origem || terminal.nome), destino = acharLocal(a.destino);
        if (origem && destino && origem.id !== destino.id) {
            return { label: `Ver como chegar: ${destino.nome}`, type: "rota", origem, destino };
        }
    }
    if (a.tipo === "terminal") return { label: "Mostrar o Terminal no mapa", type: "terminal" };
    return null;
}