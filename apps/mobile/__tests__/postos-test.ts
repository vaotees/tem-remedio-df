import { TEXTO_RETIRADA, type Snapshot } from "@tem-remedio/shared";
import { distanciaKm, formatarDistancia } from "@/postos/distancia";
import { interpretarHorario, situacaoHorario } from "@/postos/horario";
import {
  appsDeMapa,
  formatarCep,
  linkAppleMaps,
  linkGoogleMaps,
  linkOficial,
  linkTelefone,
  linkWaze,
  linkWhatsAppApp,
  telefoneParaLeitor,
  textoCompartilhar,
} from "@/postos/links";
import {
  acharUbs,
  avisoRetirada,
  ehUnidadePrisional,
  estaForaDoDf,
  postosComEstoque,
  temOutraFarmacia,
  type Ordem,
} from "@/postos/postos";
import { EM_SAO_PAULO, NO_PLANO_PILOTO, snapshotTeste } from "../fixtures/snapshot-teste";

const real = require("../assets/dados/snapshot-inicial.json") as Snapshot;

const PERTO: Ordem = { por: "distancia", origem: NO_PLANO_PILOTO };
const POR_NOME: Ordem = { por: "nome" };

const nomes = (iProduto: number, ordem: Ordem) => postosComEstoque(snapshotTeste, iProduto, ordem).map((p) => p.ubs.nome);

describe("distância", () => {
  it("em linha reta, em km", () => {
    // Sudoeste → UBS 05 Taguatinga: uns 15 km.
    const km = distanciaKm(NO_PLANO_PILOTO, snapshotTeste.ubs[0]!);
    expect(km).toBeGreaterThan(14);
    expect(km).toBeLessThan(16);
  });

  it("formata para leitura", () => {
    expect(formatarDistancia(0.32)).toBe("300 m");
    expect(formatarDistancia(0.03)).toBe("100 m");
    expect(formatarDistancia(2.34)).toBe("2,3 km");
    expect(formatarDistancia(17.6)).toBe("18 km");
  });
});

describe("postosComEstoque", () => {
  it("ordena do mais perto para o mais longe", () => {
    expect(nomes(0, PERTO)).toEqual(["UBS 1 ASA NORTE", "UBS 05 TAGUATINGA", "UBS 01 SAMAMBAIA", "UBS 3 CEILANDIA"]);
    const distancias = postosComEstoque(snapshotTeste, 0, PERTO).map((p) => p.distanciaKm!);
    expect([...distancias].sort((a, b) => a - b)).toEqual(distancias);
  });

  it("sem localização, ordena por Região Administrativa e nome", () => {
    expect(nomes(0, POR_NOME)).toEqual(["UBS 3 CEILANDIA", "UBS 1 ASA NORTE", "UBS 01 SAMAMBAIA", "UBS 05 TAGUATINGA"]);
    expect(postosComEstoque(snapshotTeste, 0, POR_NOME).every((p) => p.distanciaKm === null)).toBe(true);
  });

  it("leva quantidade e dias de estoque da própria UBS", () => {
    const [asaNorte] = postosComEstoque(snapshotTeste, 0, PERTO);
    expect(asaNorte).toMatchObject({ quantidade: 80, dias: 3 });
  });

  it("controlado: só UBSs que entregam controlados", () => {
    // Samambaia tem clonazepam no estoque, mas não entrega controlados.
    expect(nomes(2, PERTO)).toEqual(["UBS 1 ASA NORTE", "UBS 05 TAGUATINGA"]);
  });

  it("unidade prisional nunca aparece para o público, mesmo com estoque e sendo a mais perto", () => {
    expect(nomes(0, PERTO)).not.toContain("UBS 01 DCCP");
    const prisionais = real.ubs.filter(ehUnidadePrisional).map((u) => u.nome);
    expect(prisionais.sort()).toEqual(["UBS 01 DCCP", "UBS 01 SIA CPP", "UBS 15 PFDF GAMA"]);
  });

  it("nenhum posto tem: lista vazia", () => {
    expect(nomes(9, PERTO)).toEqual([]);
    expect(nomes(99, PERTO)).toEqual([]);
  });

  it("controlado no snapshot de verdade: nunca aparece UBS que não entrega", () => {
    const iClonazepam = real.produtos.findIndex((p) => p.retirada === "controlado");
    const postos = postosComEstoque(real, iClonazepam, PERTO);
    expect(postos.length).toBeGreaterThan(0);
    expect(postos.every((p) => p.ubs.entregaControlados)).toBe(true);
  });
});

describe("fora do DF", () => {
  it("percebe quando a pessoa está longe de todos os postos", () => {
    expect(estaForaDoDf(snapshotTeste, EM_SAO_PAULO)).toBe(true);
    expect(estaForaDoDf(snapshotTeste, NO_PLANO_PILOTO)).toBe(false);
  });
});

describe("avisoRetirada", () => {
  const produto = (i: number) => snapshotTeste.produtos[i]!;

  it("qualquer UBS: sem aviso", () => {
    expect(avisoRetirada(produto(0))).toBeNull();
  });

  it("controlado, UBS de referência e grupo levam o texto oficial", () => {
    expect(avisoRetirada(produto(2))).toEqual({
      titulo: "Só nas UBSs que entregam controlados",
      texto: TEXTO_RETIRADA.controlado,
      link: null,
    });
    expect(avisoRetirada(produto(4))?.titulo).toBe("Retire na UBS do seu bairro");
    expect(avisoRetirada(produto(6))?.titulo).toBe("Confirme antes de ir");
  });

  it("unidades específicas e grupo de acompanhamento trazem o link oficial", () => {
    expect(avisoRetirada(produto(8))).toMatchObject({
      titulo: "Só para quem participa do grupo",
      link: "https://www.saude.df.gov.br/tabagismo/",
    });
    expect(avisoRetirada(produto(9))).toMatchObject({
      titulo: "Só em algumas unidades",
      link: "https://www.saude.df.gov.br/medicamentos-influenza-oseltamivir/",
    });
  });
});

describe("link da lista oficial", () => {
  const produto = (i: number) => snapshotTeste.produtos[i]!;

  it("abre só o site da SES-DF", () => {
    expect(linkOficial(produto(8))).toBe("https://www.saude.df.gov.br/tabagismo/");
    expect(linkOficial(produto(0))).toBeNull();
  });

  it("snapshot adulterado (passou do schema de algum jeito): o aviso fica sem botão", () => {
    for (const linkInfo of ["javascript:alert(document.domain)", "http://www.saude.df.gov.br/tabagismo/", "https://exemplo.com/"]) {
      const adulterado = { ...produto(8), linkInfo };
      expect(linkOficial(adulterado)).toBeNull();
      expect(avisoRetirada(adulterado)).toMatchObject({ titulo: "Só para quem participa do grupo", link: null });
    }
  });
});

describe("acharUbs", () => {
  it("acha pelo CNES e, quando a UBS tem duas farmácias, pela farmácia", () => {
    expect(acharUbs(snapshotTeste, "0010626")?.nome).toBe("UBS 05 TAGUATINGA");
    expect(acharUbs(snapshotTeste, "9999999")).toBeNull();

    const duas = real.ubs.filter((u) => u.cnes === "0011010");
    expect(duas).toHaveLength(2);
    expect(acharUbs(real, "0011010", duas[1]!.farmacia)).toBe(duas[1]);
    expect(temOutraFarmacia(real, duas[0]!)).toBe(true);
    expect(temOutraFarmacia(snapshotTeste, snapshotTeste.ubs[0]!)).toBe(false);
  });

  it("unidade prisional não abre nem por link direto", () => {
    expect(acharUbs(snapshotTeste, "0263680")).toBeNull();
    // O snapshot embutido é de antes de o coletor tirar as prisionais: as 3 continuam lá.
    for (const cnes of ["0263680", "3027635", "3027651"]) {
      expect(real.ubs.some((u) => u.cnes === cnes)).toBe(true);
      expect(acharUbs(real, cnes)).toBeNull();
    }
  });
});

describe("horário", () => {
  // 17/10/2026 é sábado.
  const em = (dia: number, h: number, min = 0) => new Date(2026, 9, dia, h, min);
  const SEMANA = "das 07h às 17h de segunda a sexta";
  const COM_SABADO = "das 07h às 19h de segunda a sexta, e sábado das 07h às 12h";

  it("entende os formatos do cadastro da SES-DF", () => {
    expect(interpretarHorario(SEMANA)).toEqual([{ dias: [1, 2, 3, 4, 5], inicio: 420, fim: 1020 }]);
    expect(interpretarHorario(COM_SABADO)).toEqual([
      { dias: [1, 2, 3, 4, 5], inicio: 420, fim: 1140 },
      { dias: [6], inicio: 420, fim: 720 },
    ]);
  });

  it("todos os horários do snapshot de verdade, menos os sem horário, são entendidos", () => {
    const naoEntendidos = real.ubs.filter((u) => interpretarHorario(u.horario) === null).map((u) => u.horario);
    expect(new Set(naoEntendidos)).toEqual(new Set([null, "OUTRO/PRISIONAL"]));
  });

  it("não chuta quando não entende", () => {
    expect(interpretarHorario(null)).toBeNull();
    expect(interpretarHorario("OUTRO/PRISIONAL")).toBeNull();
    expect(interpretarHorario("das 07h às 17h")).toBeNull();
    expect(interpretarHorario("de segunda a sexta")).toBeNull();
  });

  it("aberto agora e quando fecha", () => {
    const faixas = interpretarHorario(SEMANA)!;
    expect(situacaoHorario(faixas, em(19, 10))).toEqual({ aberto: true, texto: "Aberto agora, fecha às 17h" });
    expect(situacaoHorario(faixas, em(19, 7))).toMatchObject({ aberto: true });
  });

  it("fechado e quando abre (hoje, amanhã ou o dia da semana)", () => {
    const faixas = interpretarHorario(SEMANA)!;
    expect(situacaoHorario(faixas, em(19, 6, 30)).texto).toBe("Fechado agora, abre hoje às 07h");
    expect(situacaoHorario(faixas, em(19, 17)).texto).toBe("Fechado agora, abre amanhã às 07h");
    expect(situacaoHorario(faixas, em(17, 9)).texto).toBe("Fechado agora, abre segunda às 07h");
    expect(situacaoHorario(interpretarHorario(COM_SABADO)!, em(17, 9)).texto).toBe("Aberto agora, fecha às 12h");
  });
});

describe("links", () => {
  const ubs = snapshotTeste.ubs[0]!;

  it("como chegar no Google Maps, no Mapas da Apple e no Waze", () => {
    expect(linkGoogleMaps(ubs)).toBe("https://www.google.com/maps/dir/?api=1&destination=-15.851049,-48.047118");
    expect(linkAppleMaps(ubs)).toBe("https://maps.apple.com/?daddr=-15.851049,-48.047118&q=UBS%2005%20Taguatinga");
    expect(linkWaze(ubs)).toBe("https://waze.com/ul?ll=-15.851049,-48.047118&navigate=yes");
  });

  it("apps de mapa oferecidos: o Mapas da Apple só no iPhone", () => {
    expect(appsDeMapa(ubs, "ios").map((a) => a.nome)).toEqual(["Mapas", "Google Maps", "Waze"]);
    expect(appsDeMapa(ubs, "android").map((a) => a.nome)).toEqual(["Google Maps", "Waze"]);
    expect(appsDeMapa(ubs, "web").map((a) => a.nome)).toEqual(["Google Maps", "Waze"]);
  });

  it("WhatsApp do celular com a mensagem pronta", () => {
    expect(linkWhatsAppApp("UBS 05 Taguatinga\nLigue antes")).toBe("whatsapp://send?text=UBS%2005%20Taguatinga%0ALigue%20antes");
  });

  it("telefone com +55, de qualquer jeito que veio no cadastro", () => {
    expect(linkTelefone("(61) 3563-9176")).toBe("tel:+556135639176");
    expect(linkTelefone("61 2017 2074")).toBe("tel:+556120172074");
    expect(linkTelefone("061 3449-5849")).toBe("tel:+556134495849");
    expect(linkTelefone("3449-5849")).toBe("tel:+556134495849");
    expect(linkTelefone("123")).toBeNull();
  });

  it("telefone para o leitor de tela: dígito por dígito, em grupos, de qualquer jeito que veio no cadastro", () => {
    expect(telefoneParaLeitor("(61) 3563-9176")).toBe("6 1, 3 5 6 3, 9 1 7 6");
    expect(telefoneParaLeitor("61 2017 2074")).toBe("6 1, 2 0 1 7, 2 0 7 4");
    expect(telefoneParaLeitor("6134497490")).toBe("6 1, 3 4 4 9, 7 4 9 0");
    expect(telefoneParaLeitor("61991234567")).toBe("6 1, 9 9 1 2 3, 4 5 6 7");
    expect(telefoneParaLeitor("61 3449-5849 (2074)")).toBe("6 1, 3 4 4 9, 5 8 4 9, 2 0 7 4");
    expect(telefoneParaLeitor("RAMAL 2074")).toBe("ramal, 2 0 7 4");
  });

  it("todo telefone do snapshot de verdade vira só dígitos e palavras para o leitor", () => {
    for (const { telefone } of real.ubs) {
      if (telefone) expect(telefoneParaLeitor(telefone)).toMatch(/^(\d( \d)*|\p{L}+)(, (\d( \d)*|\p{L}+))*$/u);
    }
  });

  it("CEP formatado", () => {
    expect(formatarCep("72155000")).toBe("72155-000");
  });

  it("mensagem para o WhatsApp com o remédio, o posto e o aviso de ligar antes", () => {
    const texto = textoCompartilhar({ ubs, remedio: "Losartana potassica, comprimido 50 mg", atualizacao: "hoje às 00h16" });
    expect(texto.split("\n")).toEqual([
      "Losartana potassica, comprimido 50 mg",
      "UBS 05 Taguatinga",
      "SETOR D SUL AE 23, TAGUATINGA SUL",
      "Telefone: (61) 3563-9176",
      "Horário: das 07h às 22h de segunda a sexta",
      "Como chegar: https://www.google.com/maps/dir/?api=1&destination=-15.851049,-48.047118",
      "O que levar:",
      "• Receita",
      "• Documento oficial com foto",
      "• Cartão do SUS (físico ou digital) ou número SES-DF",
      "Estoque de hoje às 00h16 (SES-DF). Ligue antes de ir.",
    ]);
  });

  it("mensagem do remédio controlado: a receita especial entra no que levar", () => {
    const texto = textoCompartilhar({ ubs, remedio: "Clonazepam", atualizacao: "hoje às 00h16", retirada: "controlado" });
    expect(texto).toContain("• Receita de controle especial em 2 vias (não aceitam xerox)\nEstoque de hoje");
  });

  it("mensagem sem remédio (posto aberto pelo mapa): o que levar continua, sem a linha do estoque", () => {
    const linhas = textoCompartilhar({ ubs, remedio: null, atualizacao: "hoje às 00h16" }).split("\n");
    expect(linhas[0]).toBe("UBS 05 Taguatinga");
    expect(linhas.at(-1)).toBe("• Cartão do SUS (físico ou digital) ou número SES-DF");
  });
});
