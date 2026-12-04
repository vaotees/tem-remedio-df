import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import type { Snapshot } from "@tem-remedio/shared";
import { AccessibilityInfo, Linking, ScrollView, Share, StyleSheet, TextInput } from "react-native";
import { queryClient } from "@/dados/consultas";
import { carregarPreferencias, reiniciarPreferencias } from "@/preferencias/preferencias";
import { ALVO_MINIMO } from "@/tema";
import { comMaisPostosDeLosartana, NO_PLANO_PILOTO, snapshotTeste } from "../fixtures/snapshot-teste";

// As telas leem o snapshot pequeno de teste (ou outro, quando o teste troca).
const mockDados: { snapshot: Snapshot | null } = { snapshot: null };
jest.mock("@/dados/useSnapshot", () => {
  const { snapshotTeste: padrao } = jest.requireActual<typeof import("../fixtures/snapshot-teste")>(
    "../fixtures/snapshot-teste",
  );
  return {
    useSnapshot: () => ({
      snapshot: mockDados.snapshot ?? padrao,
      origem: "embutido",
      carregando: false,
      erro: null,
      procurandoNovos: false,
      erroRede: null,
      temRede: false,
      procurarNovos: () => {},
    }),
  };
});

// Arquivos do aparelho (região escolhida, Meus remédios) em memória.
const mockArquivos = new Map<string, string>();
jest.mock("@/dados/armazenamento", () => ({
  armazenamento: {
    ler: async (nome: string) => mockArquivos.get(nome) ?? null,
    gravar: async (nome: string, conteudo: string) => void mockArquivos.set(nome, conteudo),
  },
}));
const regiaoSalva = () => JSON.parse(mockArquivos.get("regiao.json") ?? "null") as unknown;
const meusRemediosSalvos = () =>
  JSON.parse(mockArquivos.get("meus-remedios.json") ?? "null") as { remedios: { codigo: string }[] } | null;

// O mapa de verdade (com o react-native-maps simulado no jest.setup) ou o substituto da web.
const mockMapa = { web: false };
type MockModulo = typeof import("@/componentes/MapaPostos");
jest.mock("@/componentes/MapaPostos", () => {
  const nativo = jest.requireActual<MockModulo>("@/componentes/MapaPostos");
  const web = jest.requireActual<MockModulo>("@/componentes/MapaPostos.web");
  return {
    get MAPA_DISPONIVEL() {
      return mockMapa.web ? web.MAPA_DISPONIVEL : nativo.MAPA_DISPONIVEL;
    },
    get AVISO_SEM_MAPA() {
      return mockMapa.web ? web.AVISO_SEM_MAPA : nativo.AVISO_SEM_MAPA;
    },
    MapaPostos: (props: Parameters<MockModulo["MapaPostos"]>[0]) =>
      mockMapa.web ? <web.MapaPostos {...props} /> : <nativo.MapaPostos {...props} />,
  };
});

// GPS de mentira: cada teste diz se há permissão, onde a pessoa está e se o GPS responde.
// Funções comuns (não jest.fn) para o restoreAllMocks não apagar a implementação.
type Permissao = { granted: boolean; canAskAgain: boolean; status: string };
const PERMITIDO: Permissao = { granted: true, canAskAgain: true, status: "granted" };
const mockGps = {
  permissao: PERMITIDO,
  /** O que a pessoa responde quando o celular pergunta. */
  resposta: PERMITIDO,
  /** Quantas vezes o celular mostrou o pedido de permissão. */
  pedidos: 0,
  posicao: { coords: { latitude: -15.7801, longitude: -47.9292 } },
  desligado: false,
};
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  PermissionStatus: { GRANTED: "granted", UNDETERMINED: "undetermined", DENIED: "denied" },
  getForegroundPermissionsAsync: async () => mockGps.permissao,
  requestForegroundPermissionsAsync: async () => {
    mockGps.pedidos += 1;
    mockGps.permissao = mockGps.resposta;
    return mockGps.permissao;
  },
  getLastKnownPositionAsync: async () => (mockGps.desligado ? null : mockGps.posicao),
  getCurrentPositionAsync: async () => {
    if (mockGps.desligado) throw new Error("GPS desligado");
    return mockGps.posicao;
  },
}));

const APP = "src/app";

// Renderiza o app inteiro (o primeiro teste carrega o Expo Router): mais lento que um teste de componente.
jest.setTimeout(30_000);

beforeEach(() => {
  // O Linking do React Native já é um mock único: sem limpar, as chamadas de um teste passam para o outro.
  jest.clearAllMocks();
  mockArquivos.clear();
  // Letra, cores e nome do Perfil ficam na memória do módulo: cada teste começa do padrão.
  reiniciarPreferencias();
  mockDados.snapshot = null;
  mockMapa.web = false;
  mockGps.permissao = PERMITIDO;
  mockGps.resposta = PERMITIDO;
  mockGps.pedidos = 0;
  mockGps.posicao = { coords: { latitude: NO_PLANO_PILOTO.lat, longitude: NO_PLANO_PILOTO.lng } };
  mockGps.desligado = false;
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  // A localização fica guardada no React Query: cada teste começa do zero.
  queryClient.clear();
  jest.restoreAllMocks();
});

async function buscarPor(termo: string) {
  await fireEvent.changeText(screen.getByLabelText("Nome do remédio"), termo);
}

/** O resumo ("4 postos têm hoje") aparece antes da lista, que espera a localização ou a região. */
const esperarPostos = () => screen.findAllByRole("button", { name: /^UBS / });

/** Nomes dos postos na ordem da lista (o item inteiro é um botão com o nome primeiro). */
function postosNaTela(): string[] {
  return screen
    .getAllByRole("button", { name: /^UBS / })
    .map((b) => String(b.props.accessibilityLabel).split(".")[0]!);
}

describe("busca", () => {
  it("acha pelo nome e vai direto para os postos quando só há uma dose", async () => {
    const r = await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("lozartana");

    const resultado = await screen.findByRole("button", { name: /^Losartana potassica/ });
    expect(within(resultado).getByText("Comprimido 50 mg")).toBeOnTheScreen();
    expect(screen.getByText("1 remédio encontrado")).toBeOnTheScreen();

    await fireEvent.press(resultado);
    expect(r.getPathname()).toBe("/postos/8944");
    expect(await screen.findByText("4 postos têm hoje")).toBeOnTheScreen();
  });

  it("diz quando não acha nada", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("xyzwq");
    expect(await screen.findByText("Não achei “xyzwq”")).toBeOnTheScreen();
  });

  it("pelo nome comercial, mostra a substância", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("rivotril");
    expect(await screen.findByText("Mesma substância de Rivotril")).toBeOnTheScreen();
    expect(screen.getByText("Clonazepam")).toBeOnTheScreen();
  });
});

describe("Qual destes?", () => {
  it("lista as formas e doses, com quantos postos têm cada uma", async () => {
    const r = await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("prednisona");
    await fireEvent.press(await screen.findByRole("button", { name: /^Prednisona/ }));

    expect(r.getPathname()).toBe("/remedio/90648");
    expect(await screen.findByText("Qual destes?")).toBeOnTheScreen();
    const opcoes = screen.getAllByRole("button", { name: /^Comprimido/ });
    expect(opcoes).toHaveLength(3);
    // As duas "Comprimido 5 mg" se diferenciam pela descrição da SES-DF.
    expect(screen.getByText("PREDNISONA COMPRIMIDO 5 MG - HANSENIASE")).toBeOnTheScreen();
    expect(screen.getAllByText("Em 1 posto hoje")).toHaveLength(3);

    await fireEvent.press(screen.getByRole("button", { name: /^Comprimido 20 mg/ }));
    expect(r.getPathname()).toBe("/postos/90649");
    expect(await screen.findByText("1 posto tem hoje")).toBeOnTheScreen();
  });

  it("marca de liberação prolongada: avisa que não é o mesmo remédio", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("glifage xr");
    await fireEvent.press(await screen.findByRole("button", { name: /^Metformina/ }));

    expect(await screen.findByText("Mesma substância, mas não é o mesmo remédio")).toBeOnTheScreen();
    expect(screen.getByText(/Glifage XR é de liberação prolongada.*O remédio do SUS não é.*médico ou farmacêutico/)).toBeOnTheScreen();
  });

  it("marca comum: sem aviso", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("glifage");
    await fireEvent.press(await screen.findByRole("button", { name: /^Metformina.*Glifage\./ }));
    expect(await screen.findByText("2 postos têm hoje")).toBeOnTheScreen();
    expect(screen.queryByText("Mesma substância, mas não é o mesmo remédio")).toBeNull();
  });
});

describe("lista de postos", () => {
  it("do mais perto para o mais longe, com distância, semáforo e horário", async () => {
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(await screen.findByText("Do mais perto para o mais longe de você, em linha reta.")).toBeOnTheScreen();
    expect(postosNaTela()).toEqual(["UBS 1 Asa Norte", "UBS 05 Taguatinga", "UBS 01 Samambaia", "UBS 3 Ceilandia"]);

    // O mais perto vem no alto, em destaque, com "Como chegar" embaixo.
    const asaNorte = screen.getByRole("button", { name: /^UBS 1 Asa Norte/ });
    expect(asaNorte.props.accessibilityHint).toBe("Mais perto de você. Mostra endereço, telefone e como chegar");
    expect(within(asaNorte).getByText("Mais perto de você")).toBeOnTheScreen();
    // A distância em número grande, ao lado do título; a região embaixo do nome.
    expect(within(asaNorte).getByText("4,0 km")).toBeOnTheScreen();
    expect(within(asaNorte).getByText("Plano Piloto")).toBeOnTheScreen();
    expect(within(asaNorte).getByText("Quase acabando, ligue antes")).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: "Como chegar" })).toHaveLength(1);
    // Os outros, na lista: a distância num selo ao lado do nome, embaixo a região e o medidor dos dias.
    const taguatinga = screen.getByRole("button", { name: /^UBS 05 Taguatinga/ });
    expect(within(taguatinga).getByText(/^\d+(,\d)? km$/)).toBeOnTheScreen();
    expect(within(taguatinga).getByText("Taguatinga")).toBeOnTheScreen();
    expect(asaNorte.props.accessibilityLabel).toMatch(/a 4,0 km em linha reta\. Estoque: Quase acabando, ligue antes\. (Aberto|Fechado) agora/);
    // UBS sem horário no cadastro: sem "Aberto agora".
    expect(screen.getByRole("button", { name: /^UBS 3 Ceilandia/ }).props.accessibilityLabel).not.toMatch(/agora/);
  });

  it("Como chegar do mais perto: pergunta o app de mapa e abre o caminho até ele", async () => {
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    await esperarPostos();
    await fireEvent.press(screen.getByRole("button", { name: "Como chegar" }));
    expect(screen.getByText("Abrir o caminho com qual app?")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Waze" }));
    expect(Linking.openURL).toHaveBeenCalledWith("https://waze.com/ul?ll=-15.773349675527177,-47.89260685443878&navigate=yes");
  });

  describe("filtros", () => {
    // Só o relógio é de mentira: sábado, 17/10/2026, às 10h. Só a UBS 1 Asa Norte abre no sábado (das 07h às 12h).
    const SO_O_RELOGIO = [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ] as const;
    beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 9, 17, 10, 0), doNotFake: [...SO_O_RELOGIO] }));
    afterEach(() => jest.useRealTimers());

    it("Aberto agora e Tem bastante mostram só os postos que servem; sem nenhum, um botão volta a mostrar todos", async () => {
      await renderRouter(APP, { initialUrl: "/postos/8944" });
      await esperarPostos();
      expect(postosNaTela()).toHaveLength(4);

      await fireEvent.press(screen.getByRole("button", { name: "Aberto agora" }));
      expect(screen.getByRole("button", { name: "Aberto agora" }).props.accessibilityState).toEqual({ selected: true });
      expect(postosNaTela()).toEqual(["UBS 1 Asa Norte"]);
      // A contagem do remédio continua a mesma: o filtro muda só a lista.
      expect(screen.getByText("4 postos têm hoje")).toBeOnTheScreen();

      // A Asa Norte está quase acabando: com "Tem bastante" também, nenhum serve.
      await fireEvent.press(screen.getByRole("button", { name: "Tem bastante" }));
      expect(screen.getByText("Nenhum posto com esses filtros agora")).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole("button", { name: "Mostrar todos os postos" }));
      expect(postosNaTela()).toHaveLength(4);
      expect(screen.getByRole("button", { name: "Aberto agora" }).props.accessibilityState).toEqual({ selected: false });
    });
  });

  it("sem permissão de localização: por Região Administrativa, com aviso", async () => {
    mockGps.permissao = { granted: false, canAskAgain: false, status: "denied" };
    await renderRouter(APP, { initialUrl: "/postos/8944" });

    expect(await screen.findByText("Sem a sua localização")).toBeOnTheScreen();
    expect(screen.getByText(/por Região Administrativa\. Escolha a sua para ver primeiro os postos perto de você/)).toBeOnTheScreen();
    expect(postosNaTela()).toEqual(["UBS 3 Ceilandia", "UBS 1 Asa Norte", "UBS 01 Samambaia", "UBS 05 Taguatinga"]);
    expect(screen.getByRole("header", { name: "Ceilândia" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Escolher minha região" })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Permitir nos ajustes" }));
    expect(Linking.openSettings).toHaveBeenCalled();
    expect(mockGps.pedidos).toBe(0);
  });

  it("GPS desligado: por região, com botão de tentar de novo", async () => {
    mockGps.desligado = true;
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(await screen.findByText("Não consegui achar sua localização")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeOnTheScreen();
  });

  it("remédio controlado: só UBSs que entregam controlados", async () => {
    await renderRouter(APP, { initialUrl: "/postos/90007" });
    expect(await screen.findByText("2 postos têm hoje")).toBeOnTheScreen();
    expect(screen.getByText("Só nas UBSs que entregam controlados")).toBeOnTheScreen();
    await esperarPostos();
    expect(postosNaTela()).toEqual(["UBS 1 Asa Norte", "UBS 05 Taguatinga"]);
  });

  it("UBS de referência: avisa para retirar na UBS do bairro", async () => {
    await renderRouter(APP, { initialUrl: "/postos/5996" });
    expect(await screen.findByText("Retire na UBS do seu bairro")).toBeOnTheScreen();
    expect(screen.getByText("Retire na UBS de referência do seu bairro.")).toBeOnTheScreen();
  });

  it("grupo de acompanhamento: aviso com o link oficial", async () => {
    await renderRouter(APP, { initialUrl: "/postos/MSE765" });
    expect(await screen.findByText("Só para quem participa do grupo")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Ver a lista oficial" }));
    expect(Linking.openURL).toHaveBeenCalledWith("https://www.saude.df.gov.br/tabagismo/");
  });

  it("nenhum posto tem: diz isso e oferece guardar em Meus remédios", async () => {
    await renderRouter(APP, { initialUrl: "/postos/MSE24551" });
    expect(await screen.findByText("Nenhum posto tem Oseltamivir (fosfato) cápsula 75 mg hoje")).toBeOnTheScreen();
    expect(screen.getByText("Só em algumas unidades")).toBeOnTheScreen();
    // Um botão só, no cartão da tela vazia.
    expect(await screen.findAllByRole("button", { name: "Guardar em Meus remédios" })).toHaveLength(1);
    // E, para reclamar da falta, a Ouvidoria do GDF.
    await fireEvent.press(screen.getByRole("button", { name: "Ligar para a Ouvidoria (162)" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:162");
  });

  it("remédio que saiu da lista", async () => {
    await renderRouter(APP, { initialUrl: "/postos/000000" });
    expect(await screen.findByText("Não achei esse remédio")).toBeOnTheScreen();
  });
});

describe("região escolhida", () => {
  const NUNCA_PERGUNTADO: Permissao = { granted: false, canAskAgain: true, status: "undetermined" };

  it("primeira vez: pergunta antes de pedir a localização ao celular", async () => {
    mockGps.permissao = NUNCA_PERGUNTADO;
    await renderRouter(APP, { initialUrl: "/postos/8944" });

    expect(await screen.findByText("Como achar os postos perto de você?")).toBeOnTheScreen();
    expect(screen.getByText("A localização e a região ficam só neste celular.")).toBeOnTheScreen();
    expect(screen.queryAllByRole("button", { name: /^UBS / })).toHaveLength(0);
    expect(mockGps.pedidos).toBe(0);

    await fireEvent.press(screen.getByRole("button", { name: "Usar minha localização" }));
    expect(await screen.findByText("Do mais perto para o mais longe de você, em linha reta.")).toBeOnTheScreen();
    expect(mockGps.pedidos).toBe(1);
    expect(postosNaTela()[0]).toBe("UBS 1 Asa Norte");
  });

  it("navegador sem localização: não pergunta, oferece a região", async () => {
    mockGps.permissao = { granted: false, canAskAgain: false, status: "undetermined" };
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(await screen.findByText("Sem a sua localização")).toBeOnTheScreen();
    expect(screen.queryByText("Como achar os postos perto de você?")).toBeNull();
    expect(screen.getByRole("button", { name: "Escolher minha região" })).toBeOnTheScreen();
  });

  it("primeira vez: escolhe a região numa lista grande e volta com a região primeiro", async () => {
    mockGps.permissao = NUNCA_PERGUNTADO;
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("button", { name: "Escolher minha região" }));

    expect(r.getPathname()).toBe("/regiao");
    expect(await screen.findByText("Qual é a sua região?")).toBeOnTheScreen();
    const regioes = screen.getAllByRole("button").filter((b) => b.props.accessibilityState?.selected !== undefined);
    expect(regioes).toHaveLength(35);
    expect(screen.getByRole("button", { name: /^Plano Piloto\. Asa Norte, Asa Sul/ })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Taguatinga" }));
    expect(r.getPathname()).toBe("/postos/8944");
    expect(await screen.findByText("Sua região: Taguatinga")).toBeOnTheScreen();
    expect(postosNaTela()).toEqual(["UBS 05 Taguatinga", "UBS 3 Ceilandia", "UBS 01 Samambaia", "UBS 1 Asa Norte"]);
    expect(within(screen.getByRole("button", { name: /^UBS 05 Taguatinga/ })).getByText("Na sua região")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Outras regiões, da mais perto para a mais longe" })).toBeOnTheScreen();
    // Sem localização, a distância não aparece (o centro da região não é onde a pessoa está).
    expect(screen.queryByText(/ km$/)).toBeNull();
    // Guardada só no aparelho, e o celular nem chegou a pedir a localização.
    expect(regiaoSalva()).toEqual({ ra: "Taguatinga", usarRegiao: true });
    expect(mockGps.pedidos).toBe(0);
  });

  it("região salva: abre já por ela, mesmo com GPS; dá para trocar e para voltar à localização", async () => {
    mockArquivos.set("regiao.json", JSON.stringify({ ra: "Samambaia", usarRegiao: true }));
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });

    expect(await screen.findByText("Sua região: Samambaia")).toBeOnTheScreen();
    expect(postosNaTela()[0]).toBe("UBS 01 Samambaia");

    await fireEvent.press(screen.getByRole("button", { name: "Trocar minha região" }));
    expect(r.getPathname()).toBe("/regiao");
    const atual = await screen.findByRole("button", { name: "Samambaia. Sua região agora" });
    expect(atual.props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "Plano Piloto. Asa Norte, Asa Sul, Noroeste, Vila Planalto" }));
    expect(await screen.findByText("Sua região: Plano Piloto")).toBeOnTheScreen();
    expect(postosNaTela()[0]).toBe("UBS 1 Asa Norte");

    await fireEvent.press(screen.getByRole("button", { name: "Usar minha localização" }));
    expect(await screen.findByText("Do mais perto para o mais longe de você, em linha reta.")).toBeOnTheScreen();
    expect(regiaoSalva()).toEqual({ ra: "Plano Piloto", usarRegiao: false });
  });

  it("GPS falhou: usa a região guardada", async () => {
    mockGps.desligado = true;
    mockArquivos.set("regiao.json", JSON.stringify({ ra: "Taguatinga", usarRegiao: false }));
    await renderRouter(APP, { initialUrl: "/postos/8944" });

    expect(await screen.findByText("Não consegui achar sua localização")).toBeOnTheScreen();
    expect(screen.getByText("Sua região: Taguatinga. Primeiro os postos dela, depois os das regiões mais perto.")).toBeOnTheScreen();
    expect(postosNaTela()[0]).toBe("UBS 05 Taguatinga");
    expect(screen.getByRole("button", { name: "Trocar minha região" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeOnTheScreen();
  });

  it("região sem posto com o remédio: avisa e mostra os mais perto dela", async () => {
    mockArquivos.set("regiao.json", JSON.stringify({ ra: "Sol Nascente/Pôr do Sol", usarRegiao: true }));
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(
      await screen.findByText("Nenhum posto da sua região (Sol Nascente/Pôr do Sol) tem hoje. Abaixo, os das regiões mais perto."),
    ).toBeOnTheScreen();
    expect(postosNaTela()[0]).toBe("UBS 3 Ceilandia");
  });

  it("pela aba Ajuda: escolhe a região e volta para a Ajuda", async () => {
    const r = await renderRouter(APP, { initialUrl: "/ajuda" });
    expect(await screen.findByText("Postos perto de você")).toBeOnTheScreen();
    expect(screen.getByText(/Sem ela, você pode escolher a sua região\./)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Escolher minha região" }));
    expect(r.getPathname()).toBe("/regiao");
    await fireEvent.press(await screen.findByRole("button", { name: "Gama" }));

    expect(r.getPathname()).toBe("/ajuda");
    expect(await screen.findByText("Sua região: Gama.")).toBeOnTheScreen();
    expect(regiaoSalva()).toEqual({ ra: "Gama", usarRegiao: true });

    await fireEvent.press(screen.getByRole("button", { name: "Usar minha localização" }));
    expect(await screen.findByText(/Sem ela, primeiro os da sua região \(Gama\)\./)).toBeOnTheScreen();
    expect(regiaoSalva()).toEqual({ ra: "Gama", usarRegiao: false });
  });
});

describe("mapa", () => {
  const pinos = () => screen.getAllByTestId(/^pino-\d{7}$/);

  it("a dica de como mexer no mapa some com Entendi e fica guardada", async () => {
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("tab", { name: "Mapa" }));
    expect(screen.getByText(/Com dois dedos, aproxime ou afaste o mapa/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByText(/Com dois dedos/)).toBeNull();
    expect(JSON.parse(mockArquivos.get("preferencias.json") ?? "null")).toMatchObject({ dicas: ["mapa-gestos"] });
  });

  it("alterna entre lista e mapa, com os mesmos postos e o cartão do mais perto", async () => {
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    const lista = await screen.findByRole("tab", { name: "Lista" });
    expect(lista.props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(screen.getByRole("tab", { name: "Mapa" }));
    expect(screen.getByRole("tab", { name: "Mapa" }).props.accessibilityState).toEqual({ selected: true });
    const mapa = screen.getByLabelText("Mapa com 4 postos que têm hoje.");
    expect(mapa).toBeOnTheScreen();
    // Arrastar com um dedo desce a tela, não o mapa: quem rola não fica preso nele.
    expect(mapa.props.scrollEnabled).toBe(false);
    // A legenda vem antes do mapa, para quem desce a tela.
    const naOrdemDaTela = screen.getAllByLabelText(/^(Cores dos pinos: |Mapa com 4 postos)/);
    expect(naOrdemDaTela.map((e) => String(e.props.accessibilityLabel).slice(0, 15))).toEqual(["Cores dos pinos", "Mapa com 4 post"]);
    expect(pinos()).toHaveLength(4);
    expect(screen.queryAllByRole("button", { name: /^UBS / })).toHaveLength(0);
    // O leitor de tela anuncia quantos postos há no mapa.
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Mapa com 4 postos que têm hoje. Embaixo do mapa, o mais perto de você.",
    );

    // Pino com o ícone do semáforo; o cartão tem cor, ícone e texto.
    expect(within(screen.getByTestId("pino-0010707")).getByTestId("icone-warning", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("O mais perto de você")).toBeOnTheScreen();
    expect(screen.getByText("UBS 1 Asa Norte")).toBeOnTheScreen();
    expect(screen.getByLabelText("Estoque: Quase acabando, ligue antes")).toBeOnTheScreen();
    // Legenda com os quatro níveis que aparecem no mapa.
    for (const texto of ["Tem bastante", "Tem pouco, ligue antes", "Quase acabando, ligue antes", "Tem"]) {
      expect(screen.getAllByText(texto).length).toBeGreaterThan(0);
    }

    await fireEvent.press(screen.getByRole("tab", { name: "Lista" }));
    expect(postosNaTela()).toEqual(["UBS 1 Asa Norte", "UBS 05 Taguatinga", "UBS 01 Samambaia", "UBS 3 Ceilandia"]);
  });

  it("tocar no pino mostra o posto; Ver o próximo anda pela lista; Ver posto abre o detalhe", async () => {
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("tab", { name: "Mapa" }));

    await fireEvent.press(screen.getByTestId("pino-0010642"));
    expect(screen.getByText("3º mais perto de você")).toBeOnTheScreen();
    expect(screen.getByText("UBS 01 Samambaia")).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Ver o próximo mais perto" }));
    expect(screen.getByText("4º mais perto de você")).toBeOnTheScreen();
    expect(screen.getByText("UBS 3 Ceilandia")).toBeOnTheScreen();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(expect.stringMatching(/^UBS 3 Ceilandia\. Ceilândia/));

    await fireEvent.press(screen.getByRole("button", { name: "Voltar ao primeiro" }));
    expect(screen.getByText("O mais perto de você")).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId("pino-0010626"));
    await fireEvent.press(screen.getByRole("button", { name: "Ver posto" }));
    expect(r.getPathname()).toBe("/posto/0010626");
    expect(await screen.findByText("UBS 05 Taguatinga")).toBeOnTheScreen();

    // Voltar volta para o mapa, que continua escolhido.
    await fireEvent.press(screen.getByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/postos/8944");
    expect((await screen.findByRole("tab", { name: "Mapa" })).props.accessibilityState).toEqual({ selected: true });
  });

  it("mesmo filtro de retirada da lista: controlado só nas UBSs que entregam", async () => {
    await renderRouter(APP, { initialUrl: "/postos/90007" });
    await fireEvent.press(await screen.findByRole("tab", { name: "Mapa" }));
    expect(pinos().map((p) => p.props.testID)).toEqual(["pino-0010707", "pino-0010626"]);
    expect(screen.getByLabelText("Mapa com 2 postos que têm hoje.")).toBeOnTheScreen();
  });

  it("pela região: o cartão diz a posição na lista", async () => {
    mockArquivos.set("regiao.json", JSON.stringify({ ra: "Taguatinga", usarRegiao: true }));
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("tab", { name: "Mapa" }));
    expect(screen.getByText("Posto 1 de 4")).toBeOnTheScreen();
    expect(screen.getByText("UBS 05 Taguatinga")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Ver o próximo da lista" })).toBeOnTheScreen();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Mapa com 4 postos que têm hoje. Embaixo do mapa, o primeiro da lista.",
    );
  });

  it("na web: só a lista, com um aviso discreto, e a navegação continua funcionando", async () => {
    mockMapa.web = true;
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(await screen.findByText("O mapa dos postos aparece no app do celular. Aqui no navegador, só a lista.")).toBeOnTheScreen();
    expect(screen.queryByRole("tab", { name: "Mapa" })).toBeNull();
    expect(postosNaTela()).toHaveLength(4);

    await fireEvent.press(screen.getByRole("button", { name: /^UBS 05 Taguatinga/ }));
    expect(r.getPathname()).toBe("/posto/0010626");
    await fireEvent.press(await screen.findByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/postos/8944");
  });
});

describe("detalhe do posto", () => {
  it("abre pela lista, com o estoque do remédio e o aviso de ligar antes", async () => {
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("button", { name: /^UBS 1 Asa Norte/ }));

    expect(r.getPathname()).toBe("/posto/0010707");
    expect(await screen.findByText("UBS 1 Asa Norte")).toBeOnTheScreen();
    expect(screen.getByText("Losartana potassica, comprimido 50 mg")).toBeOnTheScreen();
    expect(screen.getByText("Quase acabando, ligue antes")).toBeOnTheScreen();
    expect(screen.getByText(/^Estoque de .+ às 00h16, ligue antes de ir\.$/)).toBeOnTheScreen();
    expect(screen.getByText("Pode retirar em qualquer UBS que tenha o remédio.")).toBeOnTheScreen();
    expect(screen.getByText("SGAN, ASA NORTE")).toBeOnTheScreen();
    expect(screen.getByText("Plano Piloto · CEP 70790-054")).toBeOnTheScreen();
    expect(screen.getByText("Das 07h às 18h de segunda a sexta, e sábado das 07h às 12h")).toBeOnTheScreen();
    expect(screen.getByText("Documento oficial com foto")).toBeOnTheScreen();
  });

  it("Como chegar pergunta qual app de mapa usar", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });
    const comoChegar = await screen.findByRole("button", { name: "Como chegar" });

    // No iPhone: Mapas, Google Maps e Waze.
    await fireEvent.press(comoChegar);
    expect(screen.getByText("Abrir o caminho com qual app?")).toBeOnTheScreen();
    expect(Linking.openURL).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Waze" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("https://waze.com/ul?ll=-15.851049,-48.047118&navigate=yes");
    expect(screen.queryByText("Abrir o caminho com qual app?")).toBeNull();

    await fireEvent.press(comoChegar);
    await fireEvent.press(screen.getByRole("button", { name: "Mapas" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith(
      "https://maps.apple.com/?daddr=-15.851049,-48.047118&q=UBS%2005%20Taguatinga",
    );

    await fireEvent.press(comoChegar);
    await fireEvent.press(screen.getByRole("button", { name: "Google Maps" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith(
      "https://www.google.com/maps/dir/?api=1&destination=-15.851049,-48.047118",
    );

    await fireEvent.press(comoChegar);
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(Linking.openURL).toHaveBeenCalledTimes(3);
    expect(screen.queryByText("Abrir o caminho com qual app?")).toBeNull();
  });

  it("Ligar e Enviar no WhatsApp (abre o WhatsApp direto, já com a mensagem)", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });

    await fireEvent.press(await screen.findByRole("button", { name: "Ligar" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:+556135639176");

    await fireEvent.press(screen.getByRole("button", { name: "Enviar no WhatsApp" }));
    const url = (Linking.openURL as jest.Mock).mock.lastCall[0] as string;
    expect(url).toMatch(/^whatsapp:\/\/send\?text=/);
    const mensagem = decodeURIComponent(url.split("text=")[1]!);
    expect(mensagem).toContain("Losartana potassica, comprimido 50 mg\nUBS 05 Taguatinga\nSETOR D SUL AE 23");
    expect(mensagem).toContain("Ligue antes de ir.");
    expect(Share.share).not.toHaveBeenCalled();
  });

  it("sem WhatsApp no celular: oferece a folha de compartilhar", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("Unable to open URL"));
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });

    await fireEvent.press(await screen.findByRole("button", { name: "Enviar no WhatsApp" }));
    expect(Share.share).toHaveBeenCalledWith({ message: expect.stringContaining("UBS 05 Taguatinga") });
  });

  it("O que levar vem logo depois do remédio, antes de horário, endereço e telefone", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });
    await screen.findByText("O que levar");
    const titulos = screen.getAllByText(/^(O que levar|Horário|Endereço|Telefone)$/).map((t) => t.props.children as string);
    expect(titulos).toEqual(["O que levar", "Horário", "Endereço", "Telefone"]);
    expect(screen.getByText("Cartão do SUS (físico ou digital) ou número SES-DF")).toBeOnTheScreen();

    // A mensagem do WhatsApp leva a mesma lista.
    await fireEvent.press(screen.getByRole("button", { name: "Enviar no WhatsApp" }));
    const url = (Linking.openURL as jest.Mock).mock.lastCall[0] as string;
    expect(decodeURIComponent(url.split("text=")[1]!)).toContain("O que levar:\n• Receita\n• Documento oficial com foto");
  });

  it("sem telefone oficial: guarda um número só neste celular, liga por ele e apaga", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010634?produto=8829" });
    expect(await screen.findByText("Se você conhece um número deste posto, guarde aqui para ligar depois.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Ligar" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar um número deste posto" }));
    expect(screen.getByText("Guardar um número")).toBeOnTheScreen();

    // Número que não é telefone do Brasil: explica e não guarda.
    await fireEvent.changeText(screen.getByLabelText("Número de telefone"), "12345");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText("Esse número não parece um telefone do Brasil. Confira os dígitos e o DDD.")).toBeOnTheScreen();
    expect(mockArquivos.get("meus-numeros.json")).toBeUndefined();

    await fireEvent.changeText(screen.getByLabelText("Número de telefone"), "61 99123 4567");
    await fireEvent.press(screen.getByRole("radio", { name: /^Equipe de Saúde da Família\./ }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.queryByText("Guardar um número")).toBeNull();

    expect(await screen.findByText("Equipe de Saúde da Família · você guardou")).toBeOnTheScreen();
    expect(screen.getAllByText("(61) 99123-4567").length).toBeGreaterThan(0);
    expect(JSON.parse(mockArquivos.get("meus-numeros.json")!)).toEqual({
      numeros: [{ cnes: "0010634", rotulo: "equipe", numero: "(61) 99123-4567", guardadoEm: expect.any(String) }],
    });

    // O botão do número e o Ligar do alto ligam para ele.
    await fireEvent.press(screen.getByRole("button", { name: "Ligar para a sua equipe" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:+5561991234567");
    // O Ligar do alto fica em outro pedaço da tela: aparece quando a lista guardada avisa a tela toda.
    const ligar = await screen.findByRole("button", { name: "Ligar" });
    expect(ligar.props.accessibilityHint).toBe("Liga para o número que você guardou, 6 1, 9 9 1 2 3, 4 5 6 7");

    // O mesmo número de novo: avisa.
    await fireEvent.press(screen.getByRole("button", { name: "Guardar outro número" }));
    await fireEvent.changeText(screen.getByLabelText("Número de telefone"), "(61) 99123-4567");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText("Você já guardou esse número neste posto.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));

    await fireEvent.press(screen.getByRole("button", { name: "Apagar este número" }));
    // Apagar lê o arquivo antes de gravar: a tela muda logo depois do toque, não no mesmo instante.
    await waitFor(() => expect(screen.queryByText("Equipe de Saúde da Família · você guardou")).toBeNull());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Ligar" })).toBeNull());
    expect(JSON.parse(mockArquivos.get("meus-numeros.json")!)).toEqual({ numeros: [] });
  });

  it("com telefone oficial: o número oficial não é guardado de novo, e o Ligar do alto continua nele", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar um número deste posto" }));
    await fireEvent.changeText(screen.getByLabelText("Número de telefone"), "6135639176");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText("Esse é o telefone oficial do posto, que já aparece aqui.")).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText("Número de telefone"), "(61) 3563-0000");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Farmácia · você guardou")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Ligar" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:+556135639176");
  });

  it("controlado: lembra a receita especial; sem telefone, não mostra Ligar", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010634?produto=8829" });
    expect(await screen.findByText("Receita de controle especial em 2 vias (não aceitam xerox)")).toBeOnTheScreen();
    expect(screen.getByText("A SES-DF não informou o telefone deste posto.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Ligar" })).toBeNull();
  });

  it("posto que saiu da lista", async () => {
    await renderRouter(APP, { initialUrl: "/posto/9999999" });
    expect(await screen.findByText("Não achei esse posto")).toBeOnTheScreen();
  });

  it("unidade prisional não abre por link direto", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0263680?produto=8944" });
    expect(await screen.findByText("Não achei esse posto")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Ligar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Como chegar" })).toBeNull();
  });

  it("Ver a lista oficial abre o site da SES-DF", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=MSE765" });
    await fireEvent.press(await screen.findByRole("button", { name: "Ver a lista oficial" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("https://www.saude.df.gov.br/tabagismo/");
  });

  it("Voltar volta para a lista", async () => {
    const r = await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("button", { name: /^UBS 05 Taguatinga/ }));
    expect(r.getPathname()).toBe("/posto/0010626");
    await fireEvent.press(await screen.findByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/postos/8944");
  });
});

describe("Meus remédios", () => {
  const NUNCA_PERGUNTADO: Permissao = { granted: false, canAskAgain: true, status: "undetermined" };
  const EM = "2026-10-18T12:00:00.000Z";
  const LOSARTANA = { codigo: "8944", nome: "Losartana potassica", apresentacao: "Comprimido 50 mg", marca: null, guardadoEm: EM };
  const CLONAZEPAM = { codigo: "90007", nome: "Clonazepam", apresentacao: "Comprimido 2 mg", marca: "RIVOTRIL", guardadoEm: EM };
  const OSELTAMIVIR = { codigo: "MSE24551", nome: "Oseltamivir (fosfato)", apresentacao: "Cápsula 75 mg", marca: null, guardadoEm: EM };
  const SUMIU = { codigo: "000000", nome: "Remédio antigo", apresentacao: "Comprimido 10 mg", marca: null, guardadoEm: EM };
  const guardados = (...remedios: object[]) => mockArquivos.set("meus-remedios.json", JSON.stringify({ remedios }));
  const abaMeusRemedios = () => screen.getByRole("button", { name: "Meus remédios" });

  it("guarda pela lista de postos e mostra na aba, com o mais perto; Voltar volta para a aba", async () => {
    const r = await renderRouter(APP, { initialUrl: "/postos/8944?marca=COZAAR" });
    expect(await screen.findByText("4 postos têm hoje")).toBeOnTheScreen();

    await fireEvent.press(await screen.findByRole("button", { name: "Guardar em Meus remédios" }));
    expect(await screen.findByRole("button", { name: "Guardado em Meus remédios" })).toBeOnTheScreen();
    expect(screen.getByText("Está na aba Meus remédios.")).toBeOnTheScreen();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith("Guardado em Meus remédios");
    // Só no aparelho: o código SES-DF, o nome, a marca buscada e a data.
    expect(meusRemediosSalvos()).toEqual({
      remedios: [
        { codigo: "8944", nome: "Losartana potassica", apresentacao: "Comprimido 50 mg", marca: "COZAAR", guardadoEm: expect.any(String) },
      ],
    });

    await fireEvent.press(abaMeusRemedios());
    expect(r.getPathname()).toBe("/meus-remedios");
    expect(await screen.findByText("O posto mais perto de você, em linha reta.")).toBeOnTheScreen();
    const item = screen.getByRole("button", { name: /^Losartana potassica/ });
    expect(within(item).getByText("Mesma substância de Cozaar")).toBeOnTheScreen();
    expect(within(item).getByText("Em 4 postos hoje")).toBeOnTheScreen();
    expect(within(item).getByText("Mais perto de você:")).toBeOnTheScreen();
    expect(within(item).getByText("UBS 1 Asa Norte")).toBeOnTheScreen();
    expect(within(item).getByText("Plano Piloto · 4,0 km")).toBeOnTheScreen();
    // Semáforo com cor, ícone e texto; o leitor de tela lê o item inteiro.
    expect(within(item).getByLabelText("Estoque: Quase acabando, ligue antes")).toBeOnTheScreen();
    expect(item.props.accessibilityLabel).toMatch(
      /^Losartana potassica\. Comprimido 50 mg\. Mesma substância de Cozaar\. Em 4 postos hoje\. Mais perto de você: UBS 1 Asa Norte\. Plano Piloto, a 4,0 km em linha reta\. Estoque: Quase acabando, ligue antes/,
    );

    // Aberto pela aba Meus remédios, o remédio fica nela: Voltar volta para a lista guardada.
    await fireEvent.press(item);
    expect(r.getPathname()).toBe("/postos/8944");
    expect(await screen.findByRole("button", { name: "Guardado em Meus remédios" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/meus-remedios");
  });

  it("tela vazia: guarda o remédio que nenhum posto tem, e a aba diz isso", async () => {
    await renderRouter(APP, { initialUrl: "/postos/MSE24551" });
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar em Meus remédios" }));
    expect(await screen.findByRole("button", { name: "Guardado em Meus remédios" })).toBeOnTheScreen();

    await fireEvent.press(abaMeusRemedios());
    const item = await screen.findByRole("button", { name: /^Oseltamivir \(fosfato\)/ });
    expect(within(item).getByText("Nenhum posto tem hoje")).toBeOnTheScreen();
    expect(within(item).getByText("Só em algumas unidades")).toBeOnTheScreen();
    expect(within(item).queryByText(/Mais perto/)).toBeNull();
  });

  it("tira da lista pelo mesmo botão", async () => {
    guardados(LOSARTANA, OSELTAMIVIR);
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("button", { name: "Guardado em Meus remédios" }));

    expect(await screen.findByRole("button", { name: "Guardar em Meus remédios" })).toBeOnTheScreen();
    expect(screen.queryByText(/Está na aba Meus remédios/)).toBeNull();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith("Tirado de Meus remédios");
    expect(meusRemediosSalvos()?.remedios.map((r) => r.codigo)).toEqual(["MSE24551"]);
  });

  it("remédio que não aparece nos dados de hoje: avisa, não apaga sozinho, e a pessoa pode tirar", async () => {
    guardados(LOSARTANA, SUMIU);
    await renderRouter(APP, { initialUrl: "/meus-remedios" });

    expect(await screen.findByText("Não aparece nos dados de hoje")).toBeOnTheScreen();
    expect(screen.getByText("Remédio antigo")).toBeOnTheScreen();
    expect(screen.getByText("Comprimido 10 mg")).toBeOnTheScreen();
    expect(meusRemediosSalvos()?.remedios).toHaveLength(2);

    await fireEvent.press(screen.getByRole("button", { name: "Tirar de Meus remédios" }));
    await waitFor(() => expect(screen.queryByText("Remédio antigo")).toBeNull());
    expect(screen.getByRole("button", { name: /^Losartana potassica/ })).toBeOnTheScreen();
    expect(meusRemediosSalvos()?.remedios.map((r) => r.codigo)).toEqual(["8944"]);
  });

  it("primeira vez: não pede a localização sozinha e, até a pessoa escolher, mostra só quantos postos", async () => {
    mockGps.permissao = NUNCA_PERGUNTADO;
    guardados(LOSARTANA);
    await renderRouter(APP, { initialUrl: "/meus-remedios" });

    expect(await screen.findByText("Como achar os postos perto de você?")).toBeOnTheScreen();
    expect(mockGps.pedidos).toBe(0);
    const item = screen.getByRole("button", { name: /^Losartana potassica/ });
    expect(within(item).getByText("Em 4 postos hoje")).toBeOnTheScreen();
    expect(within(item).queryByText(/Mais perto/)).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Usar minha localização" }));
    expect(await screen.findByText("Mais perto de você:")).toBeOnTheScreen();
    expect(mockGps.pedidos).toBe(1);
  });

  it("sem permissão e sem região: oferece escolher a região, sem posto 'mais perto'", async () => {
    mockGps.permissao = { granted: false, canAskAgain: false, status: "denied" };
    guardados(LOSARTANA);
    await renderRouter(APP, { initialUrl: "/meus-remedios" });

    expect(await screen.findByText("Sem a sua localização")).toBeOnTheScreen();
    expect(screen.getByText("Escolha a sua região para ver o posto mais perto de cada remédio.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Escolher minha região" })).toBeOnTheScreen();
    expect(screen.queryByText(/Mais perto/)).toBeNull();
  });

  it("pela região escolhida, em ordem alfabética; controlado só nas UBSs que entregam", async () => {
    mockArquivos.set("regiao.json", JSON.stringify({ ra: "Samambaia", usarRegiao: true }));
    guardados(LOSARTANA, CLONAZEPAM);
    await renderRouter(APP, { initialUrl: "/meus-remedios" });

    expect(await screen.findByText("Pela sua região: Samambaia.")).toBeOnTheScreen();
    const itens = screen.getAllByRole("button", { name: /^(Losartana|Clonazepam)/ });
    expect(itens.map((b) => String(b.props.accessibilityLabel).split(".")[0])).toEqual(["Clonazepam", "Losartana potassica"]);

    const [clonazepam, losartana] = itens as [typeof itens[0], typeof itens[0]];
    expect(within(losartana).getByText("Na sua região:")).toBeOnTheScreen();
    expect(within(losartana).getByText("UBS 01 Samambaia")).toBeOnTheScreen();
    // A UBS de Samambaia não entrega controlados: o primeiro é o mais perto da região que entrega.
    expect(within(clonazepam).getByText("Mesma substância de Rivotril")).toBeOnTheScreen();
    expect(within(clonazepam).getByText("Em 2 postos hoje")).toBeOnTheScreen();
    expect(within(clonazepam).getByText("Mais perto da sua região:")).toBeOnTheScreen();
    expect(within(clonazepam).getByText("UBS 05 Taguatinga")).toBeOnTheScreen();
    expect(within(clonazepam).getByText("Só nas UBSs que entregam controlados")).toBeOnTheScreen();
    // Pela região, a distância não aparece (o centro da região não é onde a pessoa está).
    expect(screen.queryByText(/ km$/)).toBeNull();
    expect(mockGps.pedidos).toBe(0);
  });

  it("marca de liberação prolongada: lembra que não é o mesmo remédio, e a tela de postos também avisa", async () => {
    guardados({ codigo: "90226", nome: "Metformina (cloridrato)", apresentacao: "Comprimido 850 mg", marca: "GLIFAGE XR", guardadoEm: EM });
    const r = await renderRouter(APP, { initialUrl: "/meus-remedios" });

    const item = await screen.findByRole("button", { name: /^Metformina/ });
    expect(within(item).getByText("Mesma substância de Glifage XR")).toBeOnTheScreen();
    expect(within(item).getByText(/^Glifage XR é de liberação prolongada; este não é\. Confirme com seu médico ou farmacêutico\.$/)).toBeOnTheScreen();

    await fireEvent.press(item);
    expect(r.getPathname()).toBe("/postos/90226");
    expect(await screen.findByText("Mesma substância, mas não é o mesmo remédio")).toBeOnTheScreen();
  });

  it("arquivo estragado: lista vazia, com o convite", async () => {
    mockArquivos.set("meus-remedios.json", "{estragado");
    const r = await renderRouter(APP, { initialUrl: "/meus-remedios" });
    expect(await screen.findByText("Guarde os remédios que você usa")).toBeOnTheScreen();
    expect(screen.getByText("Sua lista fica só neste celular.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Buscar um remédio" }));
    expect(r.getPathname()).toBe("/");
  });

  it("no Início, antes de digitar: Hoje para você, com o mais perto, Como chegar e um toque até os postos", async () => {
    guardados(LOSARTANA, OSELTAMIVIR, SUMIU, CLONAZEPAM);
    const r = await renderRouter(APP, { initialUrl: "/" });

    expect(await screen.findByText("Hoje para você")).toBeOnTheScreen();
    // Os três primeiros em ordem alfabética, um embaixo do outro; o resto na aba.
    expect(
      await screen.findByRole("button", { name: /^Clonazepam\. Comprimido 2 mg\. Em 2 postos hoje\. Mais perto de você: UBS / }),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Oseltamivir (fosfato). Cápsula 75 mg. Nenhum posto tem hoje" })).toBeOnTheScreen();
    expect(screen.queryByText("Remédio antigo")).toBeNull();

    // A resposta no cartão: o mais perto, o semáforo dele e a barra de como está o estoque nos postos que têm.
    const losartana = screen.getByRole("button", { name: /^Losartana potassica\. Comprimido 50 mg\. Em 4 postos hoje/ });
    expect(within(losartana).getByText("Mais perto de você")).toBeOnTheScreen();
    expect(within(losartana).getByText("UBS 1 Asa Norte")).toBeOnTheScreen();
    expect(within(losartana).getByLabelText("Estoque: Quase acabando, ligue antes")).toBeOnTheScreen();
    expect(within(losartana).getByLabelText(/\d+ quase acabando/)).toBeOnTheScreen();

    // "Como chegar" fica fora do cartão (sem botão dentro de botão) e pergunta o app de mapa.
    const caminhos = screen.getAllByRole("button", { name: "Como chegar" });
    expect(caminhos).toHaveLength(2);
    await fireEvent.press(caminhos[1]!);
    await fireEvent.press(await screen.findByRole("button", { name: "Google Maps" }));
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining("destination=-15.773349675527177,-47.89260685443878"));

    await fireEvent.press(screen.getByRole("button", { name: /^Losartana potassica\. Comprimido 50 mg\. Em 4 postos hoje/ }));
    expect(r.getPathname()).toBe("/postos/8944");
    await fireEvent.press(await screen.findByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/");

    await fireEvent.press(await screen.findByRole("button", { name: "Ver os 4 em Meus remédios" }));
    expect(r.getPathname()).toBe("/meus-remedios");

    // Digitando, a busca toma o lugar.
    await fireEvent.press(screen.getByRole("button", { name: "Início, buscar remédio" }));
    await buscarPor("losartana");
    expect(await screen.findByText("1 remédio encontrado")).toBeOnTheScreen();
    expect(screen.queryByText("Hoje para você")).toBeNull();
  });
});

// O snapshot de teste não muda sem querer.
it("fixture tem 6 postos e 10 produtos", () => {
  expect([snapshotTeste.ubs.length, snapshotTeste.produtos.length]).toEqual([6, 10]);
});

describe("acessibilidade", () => {
  const NUNCA_PERGUNTADO: Permissao = { granted: false, canAskAgain: true, status: "undetermined" };
  const NEGADO: Permissao = { granted: false, canAskAgain: false, status: "denied" };
  const LOSARTANA = {
    codigo: "8944",
    nome: "Losartana potassica",
    apresentacao: "Comprimido 50 mg",
    marca: null,
    guardadoEm: "2026-10-18T12:00:00.000Z",
  };
  const guardarLosartana = () => mockArquivos.set("meus-remedios.json", JSON.stringify({ remedios: [LOSARTANA] }));
  /** Espera o VoiceOver anunciar (o anúncio sai depois que a tela para de mudar). */
  const anunciou = (texto: string) =>
    waitFor(() => expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(texto), { timeout: 3000 });

  /**
   * Na tela de agora: nenhum ícone aparece para o leitor de tela (ele pararia num caractere sem sentido)
   * e tudo que é tocável tem pelo menos 56 de altura. As abas da barra de baixo ficam de fora (são as que
   * mostram o rótulo grande ao segurar): a altura delas é a da barra (`alturaBarraAbas`, no teste do tema).
   */
  function conferirTela() {
    expect(screen.queryAllByTestId(/^icone-/).map((i) => i.props.testID)).toEqual([]);
    const pequenos = [...screen.queryAllByRole("button"), ...screen.queryAllByRole("tab")]
      .filter((alvo) => !alvo.props.accessibilityShowsLargeContentViewer)
      .map((alvo) => {
        const estilo = StyleSheet.flatten(alvo.props.style) ?? {};
        const altura = Math.max(Number(estilo.minHeight ?? 0), Number(estilo.height ?? 0));
        return { rotulo: String(alvo.props.accessibilityLabel), altura };
      })
      .filter(({ altura }) => altura < ALVO_MINIMO);
    expect(pequenos).toEqual([]);
  }

  interface Caso {
    tela: string;
    url: string;
    /** Espera a tela ficar pronta (e faz o que for preciso nela). */
    esperar: () => Promise<unknown>;
    /** Antes de abrir: permissão de localização, remédios guardados... */
    preparar?: () => void;
  }
  it.each<Caso>([
    { tela: "busca, antes de digitar", url: "/", esperar: () => screen.findByText("A rede agora") },
    { tela: "Início, com Hoje para você", url: "/", esperar: () => screen.findByText("Mais perto de você"), preparar: guardarLosartana },
    {
      tela: "busca, com resultados",
      url: "/",
      esperar: async () => {
        await buscarPor("losartana");
        return screen.findByText("1 remédio encontrado");
      },
    },
    { tela: "Qual destes?", url: "/remedio/90648", esperar: () => screen.findByText("Qual destes?") },
    {
      tela: "postos, primeira vez",
      url: "/postos/8944",
      esperar: () => screen.findByText("Como achar os postos perto de você?"),
      preparar: () => (mockGps.permissao = NUNCA_PERGUNTADO),
    },
    {
      tela: "postos, sem permissão",
      url: "/postos/8944",
      esperar: () => screen.findByText("Sem a sua localização"),
      preparar: () => (mockGps.permissao = NEGADO),
    },
    { tela: "postos, lista", url: "/postos/8944", esperar: () => screen.findByText("4 postos têm hoje") },
    {
      tela: "postos, mapa",
      url: "/postos/8944",
      esperar: async () => {
        await fireEvent.press(await screen.findByRole("tab", { name: "Mapa" }));
        return screen.findByText("O mais perto de você");
      },
    },
    { tela: "postos, nenhum tem", url: "/postos/MSE24551", esperar: () => screen.findByText(/^Nenhum posto tem Oseltamivir/) },
    {
      tela: "detalhe do posto",
      url: "/posto/0010626?produto=8944",
      esperar: () => screen.findByRole("button", { name: "Como chegar" }),
    },
    {
      tela: "Como chegar",
      url: "/posto/0010626?produto=8944",
      esperar: async () => {
        await fireEvent.press(await screen.findByRole("button", { name: "Como chegar" }));
        return screen.findByText("Abrir o caminho com qual app?");
      },
    },
    { tela: "Meus remédios, vazio", url: "/meus-remedios", esperar: () => screen.findByText("Guarde os remédios que você usa") },
    {
      tela: "Meus remédios, com remédio",
      url: "/meus-remedios",
      esperar: () => screen.findByText("Mais perto de você:"),
      preparar: guardarLosartana,
    },
    { tela: "Ajuda", url: "/ajuda", esperar: () => screen.findByText("Como usar") },
    { tela: "região", url: "/regiao", esperar: () => screen.findByText("Qual é a sua região?") },
  ])("$tela: ícones escondidos do leitor de tela e tudo que é tocável com 56 de altura", async ({ url, esperar, preparar }) => {
    preparar?.();
    await renderRouter(APP, { initialUrl: url });
    await esperar();
    conferirTela();
  });

  it("busca: o VoiceOver anuncia o que achou, sem a pessoa sair do campo", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("losartana");
    await anunciou("1 remédio encontrado");
    await buscarPor("xyzwq");
    await anunciou("Não achei “xyzwq”");
  });

  it("busca: depois de apagar, o foco volta para o campo", async () => {
    await renderRouter(APP, { initialUrl: "/" });
    await buscarPor("losartana");
    await fireEvent.press(await screen.findByRole("button", { name: "Apagar o que foi escrito" }));
    expect(screen.getByLabelText("Nome do remédio").props.value).toBe("");
    expect(TextInput.prototype.focus).toHaveBeenCalled();
  });

  it("postos: anuncia a contagem e a ordem quando a lista aparece depois da pergunta", async () => {
    mockGps.permissao = NUNCA_PERGUNTADO;
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    await fireEvent.press(await screen.findByRole("button", { name: "Usar minha localização" }));
    await anunciou("4 postos têm hoje. Do mais perto para o mais longe de você.");
  });

  it("postos: anuncia quando nenhum posto tem", async () => {
    await renderRouter(APP, { initialUrl: "/postos/MSE24551" });
    await anunciou("Nenhum posto tem Oseltamivir (fosfato) cápsula 75 mg hoje");
  });

  it("Mostrar mais postos: o leitor de tela vai para o primeiro posto novo", async () => {
    mockDados.snapshot = comMaisPostosDeLosartana(8);
    const focar = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
    /** Rótulos dos elementos que receberam o foco do leitor de tela (a navegação também move o foco). */
    const focados = () =>
      focar.mock.calls
        .filter(([, tipo]) => tipo === "focus")
        .map(([alvo]) => (alvo as { props?: { accessibilityLabel?: string } } | null)?.props?.accessibilityLabel);
    await renderRouter(APP, { initialUrl: "/postos/8944" });
    expect(await screen.findByText("12 postos têm hoje")).toBeOnTheScreen();
    await esperarPostos();
    expect(postosNaTela()).toHaveLength(10);
    const antes = focados().length;

    await fireEvent.press(screen.getByRole("button", { name: "Mostrar mais postos" }));
    const nomes = postosNaTela();
    expect(nomes).toHaveLength(12);
    expect(focados().slice(antes)).toEqual([expect.stringMatching(new RegExp(`^${nomes[10]}\\. `))]);
  });

  it("detalhe: o telefone é lido dígito por dígito", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });
    const ligar = await screen.findByRole("button", { name: "Ligar" });
    expect(ligar.props.accessibilityHint).toBe("Liga para 6 1, 3 5 6 3, 9 1 7 6");
    expect(screen.getByLabelText("6 1, 3 5 6 3, 9 1 7 6")).toBeOnTheScreen();
    // Na tela, o número formatado (embaixo do Ligar e no cartão do telefone).
    expect(screen.getAllByText("(61) 3563-9176")).toHaveLength(2);
  });

  it("detalhe: telefone que veio sem formato aparece formatado; com erro no cadastro, não vira Ligar", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010995?produto=8944" });
    expect(await screen.findByRole("button", { name: "Ligar" })).toBeOnTheScreen();
    expect(screen.getAllByText("(61) 2017-2074")).toHaveLength(2);

    // UBS 1 Asa Norte: veio "61334494826" do cadastro da SES-DF, um dígito a mais.
    await renderRouter(APP, { initialUrl: "/posto/0010707?produto=8944" });
    expect(await screen.findByText("O telefone que a SES-DF informou para este posto está com erro.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Ligar" })).toBeNull();
  });

  it("Como chegar: o gesto de voltar do VoiceOver fecha a folha", async () => {
    await renderRouter(APP, { initialUrl: "/posto/0010626?produto=8944" });
    await fireEvent.press(await screen.findByRole("button", { name: "Como chegar" }));
    expect(screen.getByText("Abrir o caminho com qual app?")).toBeOnTheScreen();
    await fireEvent(screen.getByTestId("folha-como-chegar"), "accessibilityEscape");
    expect(screen.queryByText("Abrir o caminho com qual app?")).toBeNull();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});

describe("Perfil", () => {
  const preferenciasSalvas = () => JSON.parse(mockArquivos.get("preferencias.json") ?? "null") as unknown;

  it("sem cadastro: nome, letra e cores ficam só no celular; o Início diz bom dia com o nome", async () => {
    const r = await renderRouter(APP, { initialUrl: "/perfil" });
    expect(await screen.findByText("Sem senha e sem cadastro.")).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText("Seu nome"), "  Lúcia ");
    await fireEvent(screen.getByLabelText("Seu nome"), "blur");
    await fireEvent.press(screen.getByRole("radio", { name: "Maior" }));
    await fireEvent.press(screen.getByRole("radio", { name: /^Escuro\./ }));
    expect(screen.getByRole("radio", { name: "Maior" }).props.accessibilityState).toEqual({ checked: true });
    expect(preferenciasSalvas()).toEqual({ nome: "Lúcia", letra: "maior", tema: "escuro", dicas: [] });
    expect(await screen.findByText("Lúcia")).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Início, buscar remédio" }));
    expect(r.getPathname()).toBe("/");
    expect(await screen.findByText(/^(Bom dia|Boa tarde|Boa noite), Lúcia$/)).toBeOnTheScreen();
    // Letra maior: o título cresce 30%.
    const titulo = StyleSheet.flatten(screen.getByText("Qual remédio você procura?").props.style);
    expect(titulo.fontSize).toBe(36);
  });

  it("arquivo estragado: volta ao padrão sem quebrar", async () => {
    mockArquivos.set("preferencias.json", JSON.stringify({ nome: 42, letra: "gigante", tema: "roxo" }));
    await carregarPreferencias();
    await renderRouter(APP, { initialUrl: "/perfil" });
    expect(await screen.findByRole("radio", { name: "Normal" })).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: "Normal" }).props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByRole("radio", { name: /^Do celular\./ }).props.accessibilityState).toEqual({ checked: true });
  });

  it("Ajuda: Reclamar ou elogiar liga para a Ouvidoria do GDF", async () => {
    await renderRouter(APP, { initialUrl: "/ajuda" });
    expect(await screen.findByText("Reclamar ou elogiar")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Ligar para a Ouvidoria (162)" }));
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:162");
  });

  it("a Ajuda abre pelo ? do Início e o Voltar volta para o Início", async () => {
    const r = await renderRouter(APP, { initialUrl: "/" });
    await fireEvent.press(await screen.findByRole("button", { name: "Ajuda" }));
    expect(r.getPathname()).toBe("/ajuda");
    expect(await screen.findByText("Como usar")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/");
  });
});

describe("Mapa", () => {
  it("mostra as farmácias de UBS e abre o detalhe pelo pino, na mesma aba", async () => {
    const r = await renderRouter(APP, { initialUrl: "/mapa" });
    expect(await screen.findByText(/^As 5 farmácias de UBS do DF/)).toBeOnTheScreen();
    // Com a localização: o cartão começa no posto mais perto.
    expect(await screen.findByText("O mais perto de você")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("pino-rede-0010626"));
    expect(screen.getByText("Posto escolhido")).toBeOnTheScreen();
    expect(screen.getByText("UBS 05 Taguatinga")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Ver posto" }));
    expect(r.getPathname()).toBe("/posto/0010626");
    await fireEvent.press(await screen.findByRole("button", { name: "Voltar" }));
    expect(r.getPathname()).toBe("/mapa");
  });

  it("ao tocar num pino, a tela rola até o cartão do posto (com letra grande, ele ficaria atrás do menu)", async () => {
    // No Jest, o `scrollToEnd` do ScrollView é um jest.fn() compartilhado (mock do react-native).
    const rolarAteOFim = jest.mocked(ScrollView.prototype.scrollToEnd);
    const medida = { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 240 } } };
    await renderRouter(APP, { initialUrl: "/mapa" });
    expect(await screen.findByText("O mais perto de você")).toBeOnTheScreen();
    rolarAteOFim.mockClear();
    // Na abertura, o cartão do posto mais perto não puxa a tela: quem abre a aba quer ver o mapa.
    expect(screen.getByTestId("cartao-posto-rede").props.onLayout).toBeUndefined();
    await fireEvent.press(screen.getByTestId("pino-rede-0010626"));
    await fireEvent(screen.getByTestId("cartao-posto-rede"), "layout", medida);
    expect(rolarAteOFim).toHaveBeenCalledTimes(1);
  });
});
