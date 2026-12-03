import { useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { linkTelefone, telefoneParaLeitor } from "@/postos/links";
import {
  LIGAR_PARA,
  MAXIMO_POR_POSTO,
  TITULO_ROTULO,
  useMeusNumeros,
  type NumeroGuardado,
  type RotuloNumero,
} from "@/postos/meus-numeros";
import { ALVO_MINIMO, espaco, familia, fonte, raio, useTema } from "@/tema";
import { useAnuncio } from "@/util/anuncio";
import { Botao } from "./Botao";
import { EscolhaUnica } from "./EscolhaUnica";
import { Texto } from "./Texto";

interface Props {
  cnes: string;
  /** O telefone oficial do posto, já formatado, ou null se a SES-DF não informou (ou veio com erro). */
  oficial: string | null;
}

/**
 * Os números que a pessoa guardou para o posto, cada um com o botão de ligar, e o botão para guardar outro.
 * Só ela vê: ficam neste celular.
 */
export function MeusNumeros({ cnes, oficial }: Props) {
  const { numeros, guardar, apagar } = useMeusNumeros(cnes);
  const [guardando, setGuardando] = useState(false);

  return (
    <>
      {numeros.map((n) => (
        <NumeroGuardadoLinha key={n.numero} guardado={n} aoApagar={() => void apagar(n.numero)} />
      ))}
      {!oficial && numeros.length === 0 ? (
        <Texto secundario>Se você conhece um número deste posto, guarde aqui para ligar depois.</Texto>
      ) : null}
      {numeros.length < MAXIMO_POR_POSTO ? (
        <Botao
          titulo={numeros.length > 0 ? "Guardar outro número" : "Guardar um número deste posto"}
          icone="add-circle-outline"
          variante="secundario"
          dica="Abre um campo para escrever o número. Só você vê"
          onPress={() => setGuardando(true)}
        />
      ) : null}
      <Texto variante="legenda" secundario>
        Os números que você guarda ficam só neste celular. Só você vê.
      </Texto>
      <FolhaGuardarNumero
        visivel={guardando}
        aoFechar={() => setGuardando(false)}
        aoGuardar={(rotulo, texto) => guardar(rotulo, texto, oficial)}
      />
    </>
  );
}

function NumeroGuardadoLinha({ guardado, aoApagar }: { guardado: NumeroGuardado; aoApagar: () => void }) {
  const { cores } = useTema();
  const link = linkTelefone(guardado.numero);
  const falado = telefoneParaLeitor(guardado.numero);
  return (
    <View style={[estilos.guardado, { borderColor: cores.divisoria }]}>
      <Texto variante="legenda" peso="negrito" secundario>
        {TITULO_ROTULO[guardado.rotulo]} · você guardou
      </Texto>
      <Texto variante="destaque" selectable accessibilityLabel={falado}>
        {guardado.numero}
      </Texto>
      {link ? (
        <Botao
          titulo={LIGAR_PARA[guardado.rotulo]}
          icone="call"
          variante="tonal"
          dica={`Liga para ${falado}`}
          onPress={() => void Linking.openURL(link)}
        />
      ) : null}
      <Botao
        titulo="Apagar este número"
        icone="trash-outline"
        variante="secundario"
        dica="Tira o número deste celular"
        onPress={aoApagar}
      />
    </View>
  );
}

interface PropsFolha {
  visivel: boolean;
  aoFechar: () => void;
  /** Devolve null se guardou, ou o motivo de não guardar. */
  aoGuardar: (rotulo: RotuloNumero, texto: string) => Promise<string | null>;
}

/** Folha que sobe de baixo: o número, de onde ele é, e Guardar. Mesmo jeito da folha do "Como chegar". */
function FolhaGuardarNumero({ visivel, aoFechar, aoGuardar }: PropsFolha) {
  const { cores, escalaLetra } = useTema();
  const { bottom } = useSafeAreaInsets();
  const [texto, setTexto] = useState("");
  const [rotulo, setRotulo] = useState<RotuloNumero>("farmacia");
  const [erro, setErro] = useState<string | null>(null);
  useAnuncio(erro, 0);

  const fechar = () => {
    setTexto("");
    setRotulo("farmacia");
    setErro(null);
    aoFechar();
  };

  const guardar = async () => {
    const motivo = await aoGuardar(rotulo, texto);
    if (motivo) setErro(motivo);
    else fechar();
  };

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={fechar}>
      <KeyboardAvoidingView
        style={[estilos.veu, { backgroundColor: cores.veu }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Tocar fora da folha fecha, como nas folhas do sistema. */}
        <Pressable style={estilos.fora} onPress={fechar} accessible={false} importantForAccessibility="no" />
        <View
          style={[estilos.folha, { backgroundColor: cores.fundo, paddingBottom: espaco.lg + bottom }]}
          accessibilityViewIsModal
          onAccessibilityEscape={fechar}
          testID="folha-guardar-numero"
        >
          <Texto variante="subtitulo">Guardar um número</Texto>
          <Texto secundario>Fica só neste celular. Só você vê.</Texto>
          <TextInput
            value={texto}
            onChangeText={(t) => {
              setTexto(t);
              setErro(null);
            }}
            onSubmitEditing={() => void guardar()}
            placeholder="(61) 3449-5849"
            placeholderTextColor={cores.textoSecundario}
            accessibilityLabel="Número de telefone"
            accessibilityHint="Com o DDD"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            maxLength={30}
            returnKeyType="done"
            style={[
              estilos.campo,
              {
                borderColor: erro ? cores.aviso.texto : cores.borda,
                color: cores.texto,
                backgroundColor: cores.superficie,
                fontFamily: familia.regular,
                fontSize: Math.round(fonte.destaque * escalaLetra),
              },
            ]}
          />
          {erro ? (
            <Texto cor={cores.aviso.texto} peso="medio" accessibilityLiveRegion="polite">
              {erro}
            </Texto>
          ) : null}
          <EscolhaUnica<RotuloNumero>
            rotulo="De onde é este número?"
            valor={rotulo}
            aoMudar={setRotulo}
            opcoes={[
              { valor: "farmacia", titulo: TITULO_ROTULO.farmacia, detalhe: "Para saber se o remédio chegou" },
              { valor: "recepcao", titulo: TITULO_ROTULO.recepcao },
              { valor: "equipe", titulo: TITULO_ROTULO.equipe, detalhe: "A equipe que acompanha você, como a Equipe Azul" },
              { valor: "outro", titulo: TITULO_ROTULO.outro },
            ]}
          />
          <Botao titulo="Guardar" icone="checkmark" onPress={() => void guardar()} />
          <Botao titulo="Cancelar" variante="secundario" onPress={fechar} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  guardado: { gap: espaco.sm, borderTopWidth: 1, paddingTop: espaco.md },
  veu: { flex: 1, justifyContent: "flex-end" },
  fora: { flex: 1 },
  folha: {
    borderTopLeftRadius: raio * 2,
    borderTopRightRadius: raio * 2,
    padding: espaco.lg,
    gap: espaco.sm,
  },
  campo: { minHeight: ALVO_MINIMO, borderWidth: 2, borderRadius: raio + 4, paddingHorizontal: espaco.md },
});
