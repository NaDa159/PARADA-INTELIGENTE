"use strict";

/* CONFIGURAÇÃO E DADOS ESTÁTICOS */

const CFG = {
    centro: [-52.275, -27.635],
    limites: [
        [-52.325, -27.670],
        [-52.225, -27.605]
    ],
    estilo: "https://tiles.openfreemap.org/styles/positron",
    osrm: "https://router.project-osrm.org/route/v1/driving/",
    clima: "https://api.open-meteo.com/v1/forecast"
};

const terminal = {
    nome: "Terminal Urbano Central",
    c: [-52.27541, -27.62955]
};

const campi = [
    { nome: "URI — Câmpus I", c: [-52.26986, -27.64886], id: "uri1" },
    { nome: "URI — Câmpus II", c: [-52.23225, -27.61247], id: "uri2" }
];

const bairros = [
    ["Centro", -52.273, -27.635],
    ["Fátima", -52.267, -27.649],
    ["Bela Vista", -52.257, -27.645],
    ["Linho", -52.253, -27.638],
    ["José Bonifácio", -52.258, -27.629],
    ["Esperança", -52.262, -27.623],
    ["Morro da Cegonha", -52.270, -27.623],
    ["São Caetano", -52.271, -27.619],
    ["Ipiranga", -52.283, -27.628],
    ["Dal Molin", -52.290, -27.629],
    ["Triângulo", -52.290, -27.634],
    ["Santa Catarina", -52.291, -27.637],
    ["Espírito Santo", -52.284, -27.641],
    ["Parque dos Imigrantes", -52.280, -27.647],
    ["São Cristóvão", -52.274, -27.653],
    ["Cerâmica", -52.284, -27.654],
    ["Vitória I", -52.269, -27.659],
    ["São José", -52.263, -27.656],
    ["Presidente Castelo Branco", -52.257, -27.629],
    ["Estevam Carraro", -52.254, -27.652],
    ["Industrial", -52.248, -27.651],
    ["Atlântico", -52.239, -27.643],
    ["Morada do Sol", -52.245, -27.638],
    ["Parque Lívia", -52.241, -27.635],
    ["São Vicente de Paulo", -52.248, -27.630],
    ["Zimmer", -52.252, -27.623],
    ["Cristal", -52.247, -27.619],
    ["Vale Dourado", -52.287, -27.622],
    ["Jabuticabal", -52.305, -27.631],
    ["Três Vendas", -52.300, -27.642],
    ["Koller", -52.290, -27.645]
].map(([nome, lon, lat]) => ({ nome, c: [lon, lat] }));

const grupos = [
    {
        n: "01",
        nome: "URI Câmpus I",
        desc: "Terminal → URI Câmpus I → Terminal",
        cor: "#7c3aed",
        paradas: ["uri1"],
        min: 22
    },
    {
        n: "02",
        nome: "URI Câmpus II",
        desc: "Terminal → URI Câmpus II → Terminal",
        cor: "#9333ea",
        paradas: ["uri2"],
        min: 28
    },
    {
        n: "03",
        nome: "Centro e bairros próximos",
        desc: "Centro, Fátima, Bela Vista, Linho, José Bonifácio, Esperança e Morro da Cegonha",
        cor: "#2563eb",
        paradas: ["Centro", "Fátima", "Bela Vista", "Linho", "José Bonifácio", "Esperança", "Morro da Cegonha"],
        min: 32
    },
    {
        n: "04",
        nome: "Setor Sul",
        desc: "São Caetano, Ipiranga, Dal Molin, Triângulo, Santa Catarina e Espírito Santo",
        cor: "#dc2626",
        paradas: ["São Caetano", "Ipiranga", "Dal Molin", "Triângulo", "Santa Catarina", "Espírito Santo"],
        min: 35
    },
    {
        n: "05",
        nome: "Setor Norte",
        desc: "Parque dos Imigrantes, São Cristóvão, Cerâmica, Vitória I, São José e Presidente Castelo Branco",
        cor: "#047857",
        paradas: ["Parque dos Imigrantes", "São Cristóvão", "Cerâmica", "Vitória I", "São José", "Presidente Castelo Branco"],
        min: 34
    },
    {
        n: "06",
        nome: "Setor Leste",
        desc: "Estevam Carraro, Industrial, Atlântico, Morada do Sol, Parque Lívia e São Vicente de Paulo",
        cor: "#b45309",
        paradas: ["Estevam Carraro", "Industrial", "Atlântico", "Morada do Sol", "Parque Lívia", "São Vicente de Paulo"],
        min: 38
    },
    {
        n: "07",
        nome: "Setor Oeste",
        desc: "Zimmer, Cristal, Vale Dourado, Jabuticabal, Três Vendas e Koller",
        cor: "#0e7490",
        paradas: ["Zimmer", "Cristal", "Vale Dourado", "Jabuticabal", "Três Vendas", "Koller"],
        min: 37
    }
].map(r => ({
    ...r,
    id: "linha-" + r.n,
    coords: [],
    progress: 0,
    marker: null,
    el: null,
    cumulative: [],
    total: 1,
    km: 0
}));

/* Horários de DEMONSTRAÇÃO (não são os oficiais). Troque por dados reais da operadora. */
const FONTE_DADOS = "demonstracao";
const HORARIOS = {
    "01": ["06:15 às 23:00", "a cada 20 a 35 min"], "02": ["06:30 às 22:45", "a cada 30 min"],
    "03": ["06:00 às 23:15", "a cada 15 min"], "04": ["06:10 às 22:50", "a cada 25 min"],
    "05": ["06:10 às 22:50", "a cada 25 min"], "06": ["06:20 às 22:40", "a cada 30 min"],
    "07": ["06:20 às 22:40", "a cada 30 min"]
};
const INTERVALOS = { "01": 30, "02": 30, "03": 15, "04": 25, "05": 25, "06": 30, "07": 30 };
grupos.forEach(g => { [g.faixa, g.freq] = HORARIOS[g.n]; g.intervalo = INTERVALOS[g.n]; });

/* Mude para false quando houver horários reais: a tela deixa de avisar que são de demonstração. */
const MODO_DEMO = true;

/* Avisos ao passageiro (desvio, obra, greve...). Cada item: { titulo, texto }. Lista vazia = nenhum aviso. */
const AVISOS = [];

/* Destinos mostrados primeiro em "Como chegar" (ids de `locais`). */
const POPULARES = ["uri1", "uri2", "Centro", "Fátima", "Três Vendas", "Bela Vista"];



const locais = [
    { nome: terminal.nome, c: terminal.c, id: "terminal" },
    ...campi.map(p => ({ nome: p.nome, c: p.c, id: p.id })),
    ...bairros.map(b => ({ nome: b.nome, c: b.c, id: b.nome }))
];
