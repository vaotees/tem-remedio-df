import {
  documentosParaLevar,
  linkOficialPermitido,
  normalizarTelefone,
  type Produto,
  type Retirada,
  type Ubs,
} from "@tem-remedio/shared";
import { capitalizarNome } from "@/busca/remedios";

/**
 * "Ver a lista oficial": só abre o site da SES-DF. O schema já recusa snapshot com outro endereço;
 * esta é a segunda trava, logo antes do botão (o texto dele promete o site da Secretaria).
 */
export function linkOficial(produto: Produto): string | null {
  return produto.linkInfo && linkOficialPermitido(produto.linkInfo) ? produto.linkInfo : null;
}

/** Rota até o posto no Google Maps (abre o app, se instalado, ou o site). */
export function linkGoogleMaps(ubs: Ubs): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${ubs.lat},${ubs.lng}`;
}

/** Rota até o posto no Mapas da Apple (vem em todo iPhone). */
export function linkAppleMaps(ubs: Ubs): string {
  return `https://maps.apple.com/?daddr=${ubs.lat},${ubs.lng}&q=${encodeURIComponent(capitalizarNome(ubs.nome))}`;
}

/** Rota até o posto no Waze (abre o app, se instalado, ou o site). */
export function linkWaze(ubs: Ubs): string {
  return `https://waze.com/ul?ll=${ubs.lat},${ubs.lng}&navigate=yes`;
}

export interface AppDeMapa {
  nome: string;
  url: string;
}

/**
 * Apps oferecidos em "Como chegar": a pessoa escolhe o que costuma usar.
 * São links https: se o app não estiver instalado, abre o site (o Expo Go não deixa perguntar
 * ao iPhone quais apps estão instalados).
 */
export function appsDeMapa(ubs: Ubs, plataforma: string): AppDeMapa[] {
  return [
    ...(plataforma === "ios" ? [{ nome: "Mapas", url: linkAppleMaps(ubs) }] : []),
    { nome: "Google Maps", url: linkGoogleMaps(ubs) },
    { nome: "Waze", url: linkWaze(ubs) },
  ];
}

/**
 * "(61) 3563-9176" → "tel:+556135639176". Com o +55 a ligação funciona de qualquer celular,
 * sem código de operadora. Número sem DDD ganha o 61 do DF; número fora do formato, nenhum link.
 */
export function linkTelefone(telefone: string): string | null {
  const numero = normalizarTelefone(telefone);
  return numero ? `tel:${numero.discar}` : null;
}

/**
 * "(61) 3563-9176" → "6 1, 3 5 6 3, 9 1 7 6": o leitor de tela fala o telefone dígito por dígito, como a
 * gente dita um número, e não "três mil quinhentos e sessenta e três". Número sem separador
 * ("6134497490") é dividido em DDD, começo e fim.
 */
export function telefoneParaLeitor(telefone: string): string {
  return telefone
    .replace(/\d{10,11}/g, (n) => `${n.slice(0, 2)} ${n.slice(2, -4)} ${n.slice(-4)}`)
    .split(/[^A-Za-zÀ-ÿ\d]+/)
    .filter(Boolean)
    .map((parte) => (/^\d+$/.test(parte) ? parte.split("").join(" ") : parte.toLocaleLowerCase("pt-BR")))
    .join(", ");
}

/**
 * Ouvidoria-Geral do DF (Central 162): reclamação, elogio ou denúncia sobre o atendimento, inclusive
 * remédio em falta. Ligação gratuita de fixo e de celular. Não é canal de informação: não serve para
 * perguntar o telefone de um posto. Horário conferido em ouvidoria.df.gov.br/canal-atendimento-162 (03/12/2026).
 */
export const OUVIDORIA = {
  numero: "162",
  link: "tel:162",
  horario: "De segunda a sexta, das 7h às 21h. Sábados, domingos e feriados, das 8h às 18h.",
} as const;

/** "72155000" → "72155-000". */
export function formatarCep(cep: string): string {
  return cep.replace(/^(\d{5})(\d{3})$/, "$1-$2");
}

/** Abre o WhatsApp do celular direto na escolha do contato, já com a mensagem. */
export function linkWhatsAppApp(texto: string): string {
  return `whatsapp://send?text=${encodeURIComponent(texto)}`;
}

/** Na web: abre o WhatsApp Web (ou o app, no computador que tiver). */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

interface Compartilhar {
  ubs: Ubs;
  remedio: string | null;
  /** "hoje às 00h16" */
  atualizacao: string;
  /** Regra de retirada do remédio: o controlado leva a receita especial na lista do que levar. */
  retirada?: Retirada | null;
}

/**
 * Mensagem para mandar no WhatsApp: o filho manda para a mãe, ou a pessoa guarda para si.
 * Vai junto o que levar, um item por linha: quem chega sem a receita ou o cartão do SUS volta sem o remédio.
 * Só o telefone oficial: os números que a pessoa guardou ficam só no celular dela.
 */
export function textoCompartilhar({ ubs, remedio, atualizacao, retirada }: Compartilhar): string {
  const numero = normalizarTelefone(ubs.telefone);
  return [
    remedio && `${remedio}`,
    capitalizarNome(ubs.nome),
    ubs.endereco,
    numero && `Telefone: ${numero.exibir}`,
    ubs.horario && `Horário: ${ubs.horario}`,
    `Como chegar: ${linkGoogleMaps(ubs)}`,
    "O que levar:",
    ...documentosParaLevar(retirada).map((doc) => `• ${doc}`),
    remedio && `Estoque de ${atualizacao} (SES-DF). Ligue antes de ir.`,
  ]
    .filter(Boolean)
    .join("\n");
}
