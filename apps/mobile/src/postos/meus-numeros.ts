import { normalizarTelefone } from "@tem-remedio/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { armazenamento } from "@/dados/armazenamento";

/**
 * "Número só para mim": a pessoa guarda no posto um número que ela conhece (a farmácia, a recepção, a
 * equipe que a acompanha). Fica só neste celular e só ela vê. Número enviado por qualquer pessoa e
 * mostrado para todos seria porta de golpe ("ligue para liberar seu remédio"), e o de uma equipe costuma
 * ser o celular de um servidor.
 */

/** De onde é o número: escolhido numa lista curta, sem digitar. */
export const ROTULOS_NUMERO = ["farmacia", "recepcao", "equipe", "outro"] as const;
export type RotuloNumero = (typeof ROTULOS_NUMERO)[number];

export const TITULO_ROTULO: Record<RotuloNumero, string> = {
  farmacia: "Farmácia",
  recepcao: "Recepção",
  equipe: "Equipe de Saúde da Família",
  outro: "Outro",
};

/** O botão de cada número diz para onde liga. */
export const LIGAR_PARA: Record<RotuloNumero, string> = {
  farmacia: "Ligar para a farmácia",
  recepcao: "Ligar para a recepção",
  equipe: "Ligar para a sua equipe",
  outro: "Ligar para este número",
};

const numeroSchema = z.object({
  cnes: z.string().min(1).max(10),
  rotulo: z.enum(ROTULOS_NUMERO),
  /** Como aparece na tela: "(61) 99123-4567". Conferido de novo a cada leitura. */
  numero: z.string().min(8).max(40),
  guardadoEm: z.string(),
});

export type NumeroGuardado = z.infer<typeof numeroSchema>;

/** Uma agenda pequena, não uma lista telefônica. */
export const MAXIMO_POR_POSTO = 3;
const MAXIMO_TOTAL = 60;

/** Fica só neste aparelho: não vai para a internet nem aparece para outras pessoas. */
export const ARQUIVO_MEUS_NUMEROS = "meus-numeros.json";
const CHAVE = ["meus-numeros"];

/** Os itens são conferidos um a um: um item estragado não leva os outros junto. */
const arquivoSchema = z.object({ numeros: z.array(z.unknown()) });

/** Lê os números do aparelho. Sem arquivo, ou com ele estragado, começa vazio. */
export async function lerMeusNumeros(): Promise<NumeroGuardado[]> {
  try {
    const texto = await armazenamento.ler(ARQUIVO_MEUS_NUMEROS);
    if (!texto) return [];
    const arquivo = arquivoSchema.safeParse(JSON.parse(texto));
    if (!arquivo.success) return [];
    const lista: NumeroGuardado[] = [];
    for (const item of arquivo.data.numeros) {
      const lido = numeroSchema.safeParse(item);
      // Número fora do formato brasileiro não vira botão de ligar, mesmo que tenha sido guardado antes.
      if (lido.success && normalizarTelefone(lido.data.numero)) lista.push(lido.data);
    }
    return lista.slice(0, MAXIMO_TOTAL);
  } catch {
    return [];
  }
}

interface Conferencia {
  /** Os números já guardados neste posto. */
  doPosto: NumeroGuardado[];
  /** O telefone oficial do posto, já formatado, se houver. */
  oficial: string | null;
}

/**
 * Confere o número antes de guardar. Devolve o número formatado ou, em palavras simples, o motivo de
 * não guardar, para aparecer embaixo do campo.
 */
export function conferirNumero(texto: string, { doPosto, oficial }: Conferencia): { numero: string } | { erro: string } {
  if (!texto.trim()) return { erro: "Escreva o número com o DDD. Por exemplo: (61) 3449-5849." };
  const telefone = normalizarTelefone(texto);
  if (!telefone) return { erro: "Esse número não parece um telefone do Brasil. Confira os dígitos e o DDD." };
  const mesmo = (outro: string) => normalizarTelefone(outro)?.discar === telefone.discar;
  if (oficial && mesmo(oficial)) return { erro: "Esse é o telefone oficial do posto, que já aparece aqui." };
  if (doPosto.some((n) => mesmo(n.numero))) return { erro: "Você já guardou esse número neste posto." };
  if (doPosto.length >= MAXIMO_POR_POSTO)
    return { erro: `Você já guardou ${MAXIMO_POR_POSTO} números neste posto. Apague um para guardar outro.` };
  return { numero: telefone.exibir };
}

/** Os números que a pessoa guardou para um posto, lidos do aparelho uma vez e mantidos em memória. */
export function useMeusNumeros(cnes: string) {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: CHAVE, queryFn: lerMeusNumeros, staleTime: Infinity });
  const numeros = useMemo(() => (consulta.data ?? []).filter((n) => n.cnes === cnes), [consulta.data, cnes]);

  const mudar = async (mudanca: (lista: NumeroGuardado[]) => NumeroGuardado[]) => {
    // Lê o arquivo antes, se ainda não leu: gravar sobre uma lista não lida apagaria os outros números.
    await queryClient.ensureQueryData({ queryKey: CHAVE, queryFn: lerMeusNumeros });
    const nova = mudanca(queryClient.getQueryData<NumeroGuardado[]>(CHAVE) ?? []);
    queryClient.setQueryData(CHAVE, nova);
    try {
      await armazenamento.gravar(ARQUIVO_MEUS_NUMEROS, JSON.stringify({ numeros: nova }));
    } catch {
      // Sem espaço no aparelho: o número vale até fechar o app.
    }
  };

  return {
    numeros,
    /** Guarda o número e devolve null, ou devolve o motivo de não guardar. */
    guardar: async (rotulo: RotuloNumero, texto: string, oficial: string | null, agora: Date = new Date()) => {
      const todos = await queryClient.ensureQueryData({ queryKey: CHAVE, queryFn: lerMeusNumeros });
      const conferido = conferirNumero(texto, { doPosto: todos.filter((n) => n.cnes === cnes), oficial });
      if ("erro" in conferido) return conferido.erro;
      if (todos.length >= MAXIMO_TOTAL) return "O celular já tem muitos números guardados. Apague algum para guardar este.";
      await mudar((lista) => [...lista, { cnes, rotulo, numero: conferido.numero, guardadoEm: agora.toISOString() }]);
      return null;
    },
    apagar: (numero: string) => mudar((lista) => lista.filter((n) => !(n.cnes === cnes && n.numero === numero))),
  };
}
