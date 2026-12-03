import { Linking } from "react-native";
import { OUVIDORIA } from "@/postos/links";
import { Botao } from "./Botao";
import { Cartao } from "./Cartao";
import { Texto } from "./Texto";

/**
 * Para reclamar de remédio em falta ou do atendimento: a Ouvidoria do Governo do DF, pelo 162.
 * `dentroDeCartao`: só o texto e o botão, para entrar num cartão que já existe (ex.: "nenhum posto tem").
 */
export function Ouvidoria({ dentroDeCartao }: { dentroDeCartao?: boolean }) {
  const conteudo = (
    <>
      {dentroDeCartao ? null : <Texto variante="subtitulo">Reclamar ou elogiar</Texto>}
      <Texto>
        {dentroDeCartao ? "Falta há muito tempo? " : "Faltou remédio ou o atendimento não foi bom? "}
        Fale com a Ouvidoria do Governo do DF pelo telefone {OUVIDORIA.numero}. A ligação é gratuita.
      </Texto>
      <Texto secundario>{OUVIDORIA.horario}</Texto>
      <Botao
        titulo={`Ligar para a Ouvidoria (${OUVIDORIA.numero})`}
        icone="call"
        variante="secundario"
        dica="Liga para 1 6 2, a Ouvidoria do Governo do DF"
        onPress={() => void Linking.openURL(OUVIDORIA.link)}
      />
    </>
  );
  return dentroDeCartao ? conteudo : <Cartao>{conteudo}</Cartao>;
}
