import { conferirNumero, lerMeusNumeros, type NumeroGuardado } from "@/postos/meus-numeros";

const mockArquivos = new Map<string, string>();
jest.mock("@/dados/armazenamento", () => ({
  armazenamento: {
    ler: async (nome: string) => mockArquivos.get(nome) ?? null,
    gravar: async (nome: string, conteudo: string) => void mockArquivos.set(nome, conteudo),
  },
}));

beforeEach(() => mockArquivos.clear());

const guardado = (numero: string): NumeroGuardado => ({
  cnes: "0010634",
  rotulo: "farmacia",
  numero,
  guardadoEm: "2026-12-03T10:00:00.000Z",
});

describe("conferirNumero", () => {
  const vazio = { doPosto: [], oficial: null };

  it("formata o número do jeito brasileiro; sem DDD, vale o 61 do DF", () => {
    expect(conferirNumero("61991234567", vazio)).toEqual({ numero: "(61) 99123-4567" });
    expect(conferirNumero("3449-5849", vazio)).toEqual({ numero: "(61) 3449-5849" });
  });

  it("explica, em palavras simples, por que não guarda", () => {
    expect(conferirNumero("  ", vazio)).toEqual({ erro: "Escreva o número com o DDD. Por exemplo: (61) 3449-5849." });
    expect(conferirNumero("12345", vazio)).toEqual({
      erro: "Esse número não parece um telefone do Brasil. Confira os dígitos e o DDD.",
    });
    expect(conferirNumero("(61) 3449-5849", { doPosto: [], oficial: "(61) 3449-5849" })).toEqual({
      erro: "Esse é o telefone oficial do posto, que já aparece aqui.",
    });
    expect(conferirNumero("6134495849", { doPosto: [guardado("(61) 3449-5849")], oficial: null })).toEqual({
      erro: "Você já guardou esse número neste posto.",
    });
    const tres = ["(61) 3449-0001", "(61) 3449-0002", "(61) 3449-0003"].map(guardado);
    expect(conferirNumero("(61) 3449-0004", { doPosto: tres, oficial: null })).toEqual({
      erro: "Você já guardou 3 números neste posto. Apague um para guardar outro.",
    });
  });
});

describe("lerMeusNumeros", () => {
  it("sem arquivo ou com o arquivo estragado, começa vazio", async () => {
    expect(await lerMeusNumeros()).toEqual([]);
    mockArquivos.set("meus-numeros.json", "{nao é json");
    expect(await lerMeusNumeros()).toEqual([]);
  });

  it("um item estragado ou com número fora do formato fica de fora; os outros continuam", async () => {
    mockArquivos.set(
      "meus-numeros.json",
      JSON.stringify({
        numeros: [guardado("(61) 3449-5849"), { cnes: 42 }, guardado("RAMAL 2241"), { ...guardado("(61) 3449-5850"), rotulo: "x" }],
      }),
    );
    expect(await lerMeusNumeros()).toEqual([guardado("(61) 3449-5849")]);
  });
});
