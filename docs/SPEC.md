# Tem Remédio DF — especificação do MVP

> "Em se tratando de medicamentos, a informação é o melhor remédio."

Nome provisório. Documento vivo: atualize quando uma decisão mudar.

## Objetivo

Em até 3 toques, quem retira remédio na farmácia da UBS (para si ou para alguém de quem cuida) descobre **qual posto de saúde perto tem o remédio hoje** e como chegar lá. Começa só no Distrito Federal, com dados oficiais da SES-DF.

### Para quem (27/11/2026)

O app é para toda a população que usa a farmácia da UBS: quem trata doença crônica (diabetes, pressão, tireoide, epilepsia, saúde mental), quem busca remédio para um filho, quem pega anticoncepcional ou insulina, o agente comunitário que orienta as famílias. O idoso é a régua do design, não o limite do público. Letra grande, contraste alto, alvos de toque de 56, texto que nunca é cortado e nada de login atendem também quem enxerga pouco, tem pouca prática com o celular, está com pressa ou no sol.

Por isso o app não se apresenta como "para idosos": muita gente mais velha evita produto com esse rótulo, e o filho que instala o app e mostra para o pai também é público. As escolhas de acessibilidade continuam as mesmas; muda só o texto de apresentação (README, guia de apresentação, descrição do repositório e, quando for escrita, a das lojas). Com mais gente usando, a privacidade pesa ainda mais (anticoncepcional, remédio psiquiátrico): a lista continua só no aparelho.

## Escopo

### MVP (v1)
- Busca por nome do remédio, tolerante a acento, erro de digitação e **nome comercial** (Glifage → metformina), via tradutor CMED/Anvisa.
- **Busca por voz** (reconhecimento de fala do próprio celular).
- Escolha da dose/apresentação quando houver mais de uma ("Losartana: qual destes?").
- Lista de UBSs com estoque, da mais perto para a mais longe, com **semáforo**.
- Mapa com os mesmos postos.
- Detalhe do posto: endereço, telefone, horário ("Aberto agora"), **Como chegar**, **Ligar**, **Enviar no WhatsApp**, documentos exigidos, regra de retirada do remédio.
- Localização por GPS ou escolhendo a Região Administrativa.
- **Meus remédios**: lista salva só no celular.
- Funciona offline com o último snapshot, sempre mostrando a data dos dados.
- Acessibilidade: tamanho de letra do sistema, alvos grandes, contraste AA, leitor de tela, cor nunca sozinha.

### Depois
- **v1.1**: aviso no próprio celular quando um remédio de "Meus remédios" voltar ao estoque; Farmácia Popular (selo + farmácias credenciadas); Farmácias de Alto Custo (com a farmácia do paciente, por RA).
- **v2**: leitura do **código de barras** da caixa (EAN da CMED) e/ou foto da caixa (OCR no aparelho); aviso por WhatsApp (Cloud API oficial, com servidor e consentimento LGPD).
- **Talvez**: foto da receita, sempre com confirmação.
- **Fora**: login, farmácias particulares, preços, qualquer dado de saúde do usuário em servidor.

## Telas
1. Início: busca grande, microfone, "Hoje para você" (os remédios guardados, com o posto mais perto), data dos dados.
2. Escolher a dose.
3. Postos com estoque (lista), com semáforo e distância.
4. Mapa.
5. Detalhe do posto.
6. Meus remédios.
- Abas fixas: Buscar, Meus remédios, Ajuda. Na primeira vez que a lista de postos abre, antes do pedido do celular: "Como achar os postos perto de você?" com "Usar minha localização" e "Escolher minha região" (M4).
- Tela vazia: "Nenhum posto tem X hoje" + "Guardar em Meus remédios" (M5). A lista já mostra todos os postos do DF, então não há "ver mais longe".

## Regras de negócio

### Semáforo (`packages/shared/src/estoque.ts`)
`dias = estoque / (consumo médio mensal da própria UBS / 30)`

| Dias | Texto |
|---|---|
| 30+ | Tem bastante |
| 7 a 29 | Tem pouco, ligue antes |
| < 7 | Quase acabando, ligue antes |
| sem consumo registrado | Tem |

Nunca prometer "seguro ir": o dado pode ter horas. Sempre ícone + texto, não só cor.

### Onde retirar (`packages/shared/src/retirada.ts`)
Vem do painel oficial "Como garantir seu medicamento", **remédio por remédio**:

| Retirada | Exemplo | O app |
|---|---|---|
| `qualquer_ubs` | anlodipino, losartana | Lista "mais perto com estoque" |
| `ubs_referencia` | oxibutinina | "Retire na UBS do seu bairro" |
| `controlado` | clonazepam | Só UBSs com `entregaControlados`; receita em 2 vias |
| `unidades_especificas` | fitoterápicos, oseltamivir | Link oficial |
| `grupo_acompanhamento` | tabagismo | Aviso |
| `sem_informacao` | — | "Confirme com a UBS" |

Remédios **aplicados no próprio posto** (injetáveis de uso na UBS) ficam fora do snapshot.

**Unidades prisionais** atendem só a população presa: o coletor tira do snapshot (`pipeline/src/transformar/montar.ts`). O cadastro da SES-DF marca as 9 com horário "OUTRO/PRISIONAL"; o nome da farmácia ("… PRISIONAL …") é a segunda pista. Em 17/10/2026, 3 tinham estoque: UBS DCCP, PFDF Gama e CPP SIA. O app continua filtrando (`ehUnidadePrisional` em `apps/mobile/src/postos/postos.ts`), como defesa.

Ressalva: "sem observação" = sem restrição publicada, não uma regra escrita de "qualquer UBS". Confirmar com a Ouvidoria da SES-DF.

### Tradutor de marcas
- Fonte: tabela CMED (Anvisa), marca → substância → apresentação.
- Compara substâncias por palavras, sem sais ("cloridrato de metformina" = "metformina (cloridrato)").
- **Mesma substância ≠ mesmo remédio**: se a marca é de liberação prolongada (Glifage XR) e o produto do SUS não é, o app avisa e manda confirmar com médico ou farmacêutico.
- Lacuna conhecida: a CMED só tem remédios com preço regulado (ex.: falta Os-Cal D). Complemento previsto: cadastro de registros da Anvisa.

## Arquitetura

```
Painéis InfoSaúde (Power BI)  ─┐
API CNES (Ministério da Saúde) ─┼─► coletor (GitHub Actions, de hora em hora) ─► snapshot.json + meta.json (GitHub Pages) ─► app Expo (cache local, busca offline)
Tabela CMED (Anvisa)          ─┘
```

- **Sem servidor no MVP**: snapshot de ~465 KB (~120 KB com gzip); busca e distância no celular; custo zero; nenhum dado do usuário sai do aparelho.
- O coletor **valida antes de publicar** (schema, mínimos, queda > 25%, data no futuro, tetos de tamanho); se rejeitar, o snapshot anterior continua valendo. Se a SES-DF não atualizou, não republica. Um publicado com data no futuro é ignorado, para não travar as coletas seguintes.
- O app nunca consulta o Power BI direto.

### Stack
- Monorepo pnpm: `packages/shared` (schemas zod + regras), `pipeline` (coletor), `apps/mobile` (Expo).
- App: Expo SDK 58 (React Native 0.88, React 19.3) + TypeScript + Expo Router (abas em JS), TanStack Query, expo-file-system (snapshot, região e Meus remédios em arquivos JSON), Fuse.js (busca), expo-location, react-native-maps.
- **SDK 58:** o projeto começou no SDK 57 porque o SDK 58 saiu em 15/10/2026 sem o Expo Go dele nas lojas. O Expo Go 58.0.5 chegou à App Store em 22/10/2026 e só abre projetos do SDK 58; o app subiu para o 58 em 04/11/2026 (`pnpm exec expo install expo@~58.0.0` + `expo install --fix`, Jest 30 e Testing Library 14). O código do app não mudou: só os mocks de teste, para os tipos do React Native 0.88.
- Testes: Vitest (coletor e shared); Jest 30 + Testing Library 14 (app); Maestro (E2E, M6).

### Dados no app (M2)
- O app **abre com o snapshot embutido** (`apps/mobile/assets/dados/snapshot-inicial.json`): funciona na primeira abertura, sem internet.
- Depois usa o último snapshot baixado (cache), se for válido e mais novo que o embutido.
- Em segundo plano, baixa só o `meta.json`; o `snapshot.json` inteiro só vem se a SES-DF atualizou. Também procura ao voltar o app para a frente.
- Tudo que vem de fora passa pelo mesmo schema zod do coletor. Snapshot de outra `versaoSchema` é ignorado (app desatualizado).
- O link "Ver a lista oficial" só aceita `https` em `saude.df.gov.br` e subdomínios; o schema recusa snapshot com outro endereço.
- Snapshot com data mais de 1 dia no futuro é recusado (e o cache assim, descartado): senão nenhum dado novo passaria. "Agora" é o mais tarde entre o relógio do aparelho e o `Last-Modified` do `meta.json`, para um aparelho com o relógio atrasado continuar recebendo dados.
- Downloads com prazo de 20 s e teto de 5 MB (`LIMITES_SNAPSHOT`; o snapshot tem ~480 KB).
- Armazenamento: `expo-file-system` no celular, `localStorage` na web.
- Endereço dos dados: `EXPO_PUBLIC_SNAPSHOT_URL` (GitHub Pages). Sem ele, só o embutido.

### Tema acessível (M2)
- Cores só de `src/tema/cores.ts`, com teste de contraste: todo texto ≥ 4,5:1 (AA), bordas ≥ 3:1, nos temas claro e escuro.
- Fonte base 18 (títulos 28), respeitando o tamanho de letra do celular. Alvo de toque mínimo 56.
- Rótulos das abas quebram em 2 linhas; nunca cortam com "…".

### Fluxo principal (M3)
- Navegação: pilha dentro da aba Buscar (`src/app/(abas)/(buscar)/`), para a barra de abas ficar sempre visível. Rotas: `/` busca → `/remedio/[codigo]` "Qual destes?" → `/postos/[codigo]` → `/posto/[cnes]?farmacia=…&produto=…`. As rotas usam o código SES-DF do produto e o CNES (+ farmácia, porque 3 UBSs têm duas farmácias), que não mudam quando o snapshot atualiza. Cada tela tem um "Voltar" grande, escrito.
- **Busca** (`src/busca/`): Fuse.js sobre `produtos[].busca` e `marcas[].nome`, com o texto passado por `normalizar()`. Cada palavra digitada precisa casar (tolerando erro de digitação), em qualquer parte do nome; resultados muito piores que o melhor são descartados ("puran" acha Puran T4, não alopurinol). Resultados agrupados por substância (sem sal entre parênteses e sem acento: "ACIDO FOLICO" = "ACIDO FÓLICO"). Marca que é só o nome genérico na CMED ("DIPIRONA SODICA") não aparece como nome comercial. O índice é montado logo depois que a tela abre (~100 ms).
- Uma forma e dose só: o resultado vai direto para os postos. Mais de uma: "Qual destes?", com quantos postos têm cada uma; doses repetidas mostram a descrição da SES-DF (ex.: prednisona comum × hanseníase).
- **Liberação prolongada**: buscou por marca de liberação prolongada e o produto do SUS não é → aviso em "Qual destes?" e na lista de postos.
- **Lista de postos** (`src/postos/`): distância em linha reta pela localização do aparelho (expo-location; a localização não sai do celular). Sem permissão, sem GPS ou fora do DF (posto mais perto a mais de 60 km): pela região escolhida ou, sem ela, por Região Administrativa (ver M4). 10 postos por vez ("Mostrar mais postos"). Cada posto: nome, RA, distância, semáforo e "Aberto agora / Fechado agora, abre …" quando o horário do cadastro dá para interpretar (não conhece feriados). Avisos de retirada conforme `retirada`; controlado mostra só UBSs com `entregaControlados`.
- Tela vazia: "Nenhum posto tem X hoje" + guardar em Meus remédios (ver M5).
- **Detalhe do posto**: estoque do remédio escolhido com "Estoque de hoje às HHhMM, ligue antes de ir", regra de retirada, Como chegar (pergunta qual app usar: Mapas, só no iPhone, Google Maps ou Waze; links https, que abrem no navegador se o app não estiver instalado, porque o Expo Go não deixa consultar os apps instalados), Ligar (`tel:+55…`), Enviar no WhatsApp (abre o WhatsApp direto com a mensagem pronta, `whatsapp://send`; sem WhatsApp, a folha de compartilhar do celular; na web, `wa.me`), endereço, horário, telefone e documentos.
- **Fachada (Street View) testada e retirada.** Um botão "Ver a fachada" abria o Street View do Google Maps por link, sem chave de API. No iPhone, o Google escolheu o panorama mais próximo da coordenada, que era uma foto enviada por usuário: uma imagem antiga, em preto e branco, do "SAMDU Posto de Taguatinga" (UBS 5 Taguatinga). Para um idoso, isso confunde mais do que ajuda, e o link não deixa escolher só a foto oficial e recente da rua. Caminho para depois, se valer a pena: o coletor consulta a metadata API do Street View (`source=outdoor`; as consultas não são cobradas, mas exigem chave de um projeto do Google Cloud, guardada só no segredo do GitHub Actions) e guarda no snapshot o id do panorama oficial e a data da foto. O app abre esse panorama já virado para o posto e mostra a data ("foto de maio de 2026"), sem chave no celular.
- **Busca por voz** ficou para depois: precisa de módulo nativo, que não roda no Expo Go (entra com o development build/APK do M6).

### Mapa e região (M4)
- Rota nova: `/regiao` ("Qual é a sua região?"), fora das abas, aberta pela lista de postos e pela aba Ajuda; ao escolher, volta para onde estava.
- **Lista | Mapa** na tela de postos (abas lado a lado; a escolhida fica preenchida e com ícone de marcado). O mapa (react-native-maps 1.29.11, a versão do SDK 58, que já vem no Expo Go: Mapas da Apple no iPhone, Google Maps no Android, sem chave) mostra os mesmos postos, na mesma ordem e com o mesmo filtro de retirada da lista. Abre enquadrando a pessoa (ou o centro da região escolhida) e os 5 primeiros postos.
- **Pinos**: bolinha com a cor e o ícone do semáforo, borda branca e área de toque de 56; o escolhido fica maior. Cores próprias (`cores.pino`), iguais nos dois temas porque o mapa do Android continua claro no tema escuro. O teste de contraste confere o ícone sobre o pino (4,5:1) e o pino sobre o chão do mapa claro e do escuro (3:1). Legenda com os níveis que aparecem no mapa.
- **Cartão embaixo do mapa**: começa no mais perto (ou no primeiro da lista, sem localização), com nome, região, distância, semáforo (cor + ícone + texto), horário, **Ver posto** e **Ver o próximo mais perto**, que anda pela lista sem precisar acertar o pino (mais fácil para quem treme a mão e para quem usa leitor de tela). O leitor de tela anuncia "Mapa com N postos que têm hoje" quando o mapa aparece, e o posto novo a cada "Ver o próximo".
- **Web**: o react-native-maps não funciona no navegador. `MapaPostos.web.tsx` faz o Metro nunca carregá-lo; a tela mostra só a lista, com um aviso discreto ("O mapa dos postos aparece no app do celular").
- **Regiões** (`src/postos/regioes.ts`): as 35 Regiões Administrativas, em ordem alfabética, uma por linha, com um ponto de referência no centro urbano de cada uma (não o centro geográfico, que nas regiões rurais cai no mato). Conferido com o cadastro: todo ponto fica a menos de 5 km de um posto da própria região. Cinco regiões não aparecem no cadastro da SES-DF (Sudoeste/Octogonal, Sol Nascente/Pôr do Sol, Arniqueira, Arapoanga e Água Quente): quem escolhe uma delas vê primeiro os postos mais perto dela.
- **Ordem pela região**: primeiro os postos dela, depois os outros pela distância do ponto de referência. A distância não aparece: não é a distância da pessoa.
- **Qual vale**: a região, se a pessoa a escolheu por último (vale mesmo com o GPS ligado, ex.: o filho procurando para a mãe); senão a localização; se o GPS falhar ou a pessoa estiver fora do DF, a região escolhida antes; sem nada, por Região Administrativa e nome. "Usar minha localização" volta para o GPS e guarda a região como reserva.
- **Primeira vez**: a lista não pede a localização sozinha. Mostra "Como achar os postos perto de você?" com **Usar minha localização** (aí o celular pergunta) e **Escolher minha região**. Se a pessoa negar, o aviso oferece "Escolher minha região" e "Permitir nos ajustes".
- A região fica só no aparelho (`regiao.json` com expo-file-system; `localStorage` na web) e pode ser trocada pela tela de postos e pela aba Ajuda ("Postos perto de você").

### Meus remédios, tela vazia e Ajuda (M5)
- **Guardar**: botão "Guardar em Meus remédios" na lista de postos, logo abaixo do nome do remédio; na tela vazia, dentro do cartão "Nenhum posto tem X hoje", como ação principal. Guardado, o mesmo botão mostra o estado com ícone e texto (coração cheio + "Guardado em Meus remédios", e embaixo "Está na aba Meus remédios. Para tirar, toque no botão de novo.") e tira da lista com outro toque. O leitor de tela anuncia "Guardado em Meus remédios" / "Tirado de Meus remédios".
- O **detalhe do posto não tem o botão**: a tela é sobre o lugar, e a lista de postos, um "Voltar" atrás, já tem.
- **Onde fica**: `meus-remedios.json` no aparelho, pelo mesmo `armazenamento` da região (expo-file-system no celular, `localStorage` na web), com schema zod e React Query (`staleTime: Infinity`), em `src/meus-remedios/guardados.ts`. JSON em vez de expo-sqlite: a lista é curta, segue o padrão da região e não traz dependência nativa nova. Guarda o código SES-DF do produto (não muda entre snapshots), o nome e a forma/dose da hora (para mostrar mesmo se o remédio sumir dos dados), a marca que a pessoa buscou (para lembrar o aviso de liberação prolongada) e a data. Arquivo estragado vira lista vazia; um item estragado fica de fora sem levar os outros. Antes de gravar, o app lê o arquivo: nunca grava por cima de uma lista que ainda não leu.
- **Aba Meus remédios**: os remédios em ordem alfabética. Cada um mostra quantos postos têm hoje e o primeiro pela origem atual ("Mais perto de você", "Na sua região" ou "Mais perto da sua região"), com nome, região, distância (só com GPS) e semáforo (cor + ícone + texto). Usa a mesma lista da tela de postos (`postosComEstoque`): controlado só nas UBSs que entregam controlados, unidade prisional nunca. Avisos de retirada aparecem pelo título ("Retire na UBS do seu bairro", "Só nas UBSs que entregam controlados"…), e a marca de liberação prolongada ganha o lembrete "Glifage XR é de liberação prolongada; este não é. Confirme com seu médico ou farmacêutico." Um toque abre a lista de postos do remédio (com a marca, para o aviso aparecer lá também).
- **Localização na aba**: segue a regra "Primeira vez" do M4, a aba nunca pede a localização sozinha. Na primeira vez, a mesma pergunta "Como achar os postos perto de você?"; até a resposta, e enquanto o GPS não responde, só a contagem. Sem localização nem região não existe "mais perto": a aba mostra só quantos postos têm e o aviso para escolher a região, sem apresentar um posto qualquer como o melhor. Com origem, uma linha diz de onde conta ("O posto mais perto de você, em linha reta." ou "Pela sua região: X."); trocar a região fica na tela de postos e na Ajuda.
- **Código que sumiu do snapshot**: o item continua guardado, com "Não aparece nos dados de hoje", "Se ele voltar para a lista da SES-DF, aparece aqui de novo." e o botão "Tirar de Meus remédios". O app não apaga sozinho.
- **Navegação**: quatro abas fixas com rótulo (Início, Mapa, Meus remédios, Perfil); a Ajuda abre pelo "?" do Início e pelo Perfil. As telas de postos e do posto ficam em `(abas)/(buscar,meus,mapa)/` (rotas compartilhadas do Expo Router). Abertas pela aba Meus remédios ou Mapa, ficam nessa aba, e o "Voltar" volta para ela. Um link frio (`/postos/…`) abre na aba Início, a primeira do layout das abas.
- **Busca** (Telas, item 1): antes de digitar, "Seus remédios" com os 3 primeiros (só a contagem de postos, sem localização) e "Ver os N em Meus remédios" quando há mais.
- O app **não avisa sozinho** quando um remédio chega (isso é a v1.1): a tela vazia e a Ajuda dizem para abrir a aba e conferir, sem prometer aviso.
- **Ajuda**: "Como usar" (buscar, escolher a dose, ver os postos, tocar no posto), cartão "Meus remédios" (guardar, ver, tirar; não avisa sozinho; a lista fica só no celular), dados sem internet e "alguns remédios só são entregues em certas UBSs, como os controlados". Nada de telefone, endereço ou regra que não venha de fonte oficial.

### Marca, ícone e tela de abertura
- **Símbolo**: um visto feito de cápsula (o "tem" e o remédio numa forma só), escolhido em 16/11/2026 entre três conceitos (visto, casa, pino de mapa). Sem texto, sem cruz e sem brasão ou bandeira: o app não imita a marca do GDF, da SES-DF, do SUS nem do Farmácia Popular.
- **Cores**: azul `#0B5FA5` da paleta e uma cor nova só da marca, menta `#86E3BC` (verde `#1F8A5E` no fundo claro). O símbolo não aparece ao lado do semáforo, onde o verde seria lido como estoque.
- **Ícone**: fundo azul; Android com ícone adaptável (cor de fundo + frente na área segura de 66 dp) e versão de uma cor para o ícone temático do Android 13+.
- **Tela de abertura**: pelo plugin `expo-splash-screen` (o SDK 57 não tem mais a chave `splash`), símbolo com 160 dp sobre o fundo do app em cada tema (`#FFFFFF` / `#0F1115`). O Expo Go mostra o próprio ícone; o do app só aparece num build.
- **Abertura animada** (`src/componentes/Abertura.tsx`, 26/11/2026, refeita em 27/11 no redesenho v3): por cima do app, logo depois da do sistema e igual a ela; a cápsula dá o "clique" (como no filme), o fundo vira o degradê da marca e o nome aparece com o conjunto no meio da tela. Cerca de 3 s, um toque pula, sem som. Com leitor de tela, só some (150 ms); na web vale só o "Reduzir movimento" (o react-native-web não sabe do leitor de tela). Escondida do leitor; nos testes de tela fica de fora (`jest.setup.tsx`).
- Desenho, arquivos e regras de uso em `apps/mobile/assets/marca/README.md`; os SVGs e PNGs saem de `apps/mobile/scripts/gerar-marca.mjs`.

### Acabamento (M6)
Ordem combinada com o usuário (um PR por parte): acessibilidade → APK → busca por voz → testes E2E com Maestro → README com GIF. O usuário testa o APK e a voz num celular Android; o iPhone continua pelo Expo Go.

#### Acessibilidade
Revisão de VoiceOver/TalkBack, letra grande e alvos de toque. O que mudou:
- **Ícones escondidos do leitor de tela.** O ícone é uma letra de uma fonte especial: sem esconder, o VoiceOver parava nele e lia um caractere sem sentido (lupa da busca, avisos, linhas de Meus remédios, coração da tela vazia...). Agora todo ícone passa pelo `Icone` (`src/componentes/Icone.tsx`), que sempre esconde; o ESLint barra o import direto do `@expo/vector-icons`.
- **Letra grande sem texto vazando.** Num texto ao lado de um ícone (linha), o React Native não quebra a linha sozinho: com letra grande, o título do botão ("Guardado em Meus remédios"), o selo do semáforo e a legenda do mapa saíam da tela. Agora encolhem e quebram linha. O ESLint barra `numberOfLines`, `ellipsizeMode`, `adjustsFontSizeToFit` e `allowFontScaling`.
- **Barra de abas.** O rótulo não tem mais `numberOfLines` (cortava com "…" na letra máxima). Ele cresce com a letra do celular até 1,4× (mais que isso, "Meus remédios" não cabe em 2 linhas), e a barra cresce junto (`alturaBarraAbas`). No iPhone, segurar a aba mostra o rótulo em letra grande, como nas abas do sistema.
- **Anúncios no iPhone.** O `accessibilityLiveRegion` só existe no Android e na web. No iPhone, `useAnuncio` (`src/util/anuncio.ts`) anuncia, 0,8 s depois que a tela para de mudar: o resultado da busca ("3 remédios encontrados", "Não achei X"), a lista de postos quando aparece ou muda de ordem ("4 postos têm hoje. Do mais perto para o mais longe de você.") e "Nenhum posto tem X hoje".
- **Foco.** "Mostrar mais postos" leva o leitor de tela ao primeiro posto novo (antes, ele ficava no botão, lá embaixo). "Apagar o que foi escrito" some depois do toque: o foco volta para o campo da busca. O gesto de voltar do VoiceOver (Z com dois dedos) fecha a folha "Como chegar". A ordem de cada tela é a da leitura: Voltar, título, conteúdo.
- **Telefone dígito por dígito** no botão Ligar e no cartão do telefone ("6 1, 3 5 6 3, 9 1 7 6"), em vez de "três mil quinhentos e sessenta e três". Na tela, o número continua como veio da SES-DF.
- **Testes**: em 15 estados das telas (busca, Qual destes?, postos na lista, no mapa, na primeira vez, sem permissão e vazia, detalhe, Como chegar, Meus remédios vazia e com remédio, Ajuda, região), nenhum ícone aparece para o leitor e tudo que é tocável tem 56 de altura; mais os anúncios, o foco, o telefone e o gesto de voltar.
- Já estava certo e foi mantido: rótulo único em cada item da lista (o cartão inteiro é um botão), títulos como cabeçalho, semáforo com ícone + texto, alvos de 56, contraste testado, pinos do mapa com rótulo e "Ver o próximo" para não precisar acertar o pino.

### Como testar no celular
- **Expo Go** no celular (de preferência Android), lendo o QR code do `pnpm app`.
- **Web** para conferência rápida de layout.
- **EAS Build** (nuvem) quando entrar módulo nativo fora do Expo Go (busca por voz) e para o APK (M6). Xcode/Android SDK locais não são necessários.

## Marcos

| Marco | Status |
|---|---|
| M0. Teste de extração | Feito — ver `spike/RESULTADOS.md` |
| M1. Coletor diário | Feito — `pipeline/` |
| M2. Base do app | Feito — `apps/mobile/`: abas, tema acessível, snapshot embutido + cache + atualização |
| M3. Fluxo principal (busca → dose → lista → detalhe) | Feito — busca tolerante com marcas, "Qual destes?", postos por distância, detalhe com Como chegar/Ligar/WhatsApp. Busca por voz adiada (precisa de development build) |
| M4. Mapa e região manual | Feito — Lista \| Mapa com pinos do semáforo e cartão do mais perto (na web, só a lista); Região Administrativa escolhida à mão, salva no aparelho, trocável pela lista e pela Ajuda; pergunta antes do pedido de localização |
| M5. Meus remédios, tela vazia, Ajuda | Feito — guardar e tirar pela lista de postos (e pela tela vazia), lista no aparelho em JSON; aba com a situação de hoje de cada remédio (quantos postos e o primeiro pela localização ou região, com semáforo e avisos de retirada); "Seus remédios" na busca; Ajuda com "Como usar" e "Meus remédios" |
| M6. Acabamento (E2E, acessibilidade, APK, busca por voz, README com GIF) | Em andamento — acessibilidade revisada (ícones escondidos do leitor de tela, letra grande sem texto vazando, abas que crescem com a letra, anúncios no iPhone, foco, telefone dígito por dígito). Faltam APK, busca por voz, Maestro e README com GIF |

## Riscos
- O endpoint do Power BI não é API oficial. Mitigação: validação + pedido dos dados em formato aberto por LAI.
- Farmácias zeradas podem ser dispensação suspensa → mostrar "sem informação de estoque", não "não tem".
- Telefone falta em ~20% das UBSs (CNES + cadastro SES-DF), e alguns vêm fora do formato (ficam sem Ligar, com aviso no log do coletor). Mitigação: a pessoa pode guardar no posto um número que ela conhece ("Número só para mim", 03/12/2026).

### Redesenho visual (17/11/2026)
Pedido do usuário depois de ver o app no iPhone: o visual estava básico demais. Proposta aprovada na página privada https://claude.ai/artifact/HaW9K9Cn7VgrCvCcsBMUxn.
- **Marca no app**: faixa azul no Início com o símbolo e "Tem Remédio DF"; fonte Atkinson Hyperlegible Next (Braille Institute, feita para baixa visão) em todo o app; botões, selos e seletor em forma de cápsula, como o símbolo.
- **Cores**: fundo cinza-azulado (`#F2F5F9`) e cartões brancos com sombra suave; no escuro, cartões com borda. O semáforo continua separado da marca.
- **Gráficos**: anel (em quantos dos postos do DF tem hoje, no azul do app, não no verde do estoque), barra da rede (quantos postos têm bastante, pouco, quase nada) e medidor dos dias de estoque em cada posto ("cerca de 28 dias", "mais de 2 meses"; é estimativa: quantidade ÷ consumo médio do posto; sem consumo registrado, não aparece).
- **Início como painel**: saudação, busca, Seus remédios com anel e posto mais perto, atalhos (Mapa, Minha região, Como usar) e a rede em números.
- **Aba Mapa**: as farmácias de UBS (sem as prisionais) num mapa; o cartão mostra o posto, o horário e "Ver posto". Na web, lista. O mapa ocupa o espaço que sobra e a aba só rola quando não cabe tudo. Com letra grande, o cartão ficava atrás do menu, sem "Ver posto" (visto num celular em 04/12/2026); agora, ao tocar num pino, a tela rola até o cartão. Na abertura não rola.
- **Perfil sem cadastro**: nome opcional (só para a saudação), tamanho da letra (normal, grande, maior, por cima do ajuste do celular) e cores (do celular, claro, escuro). Fica só no aparelho. **Sem login**: a lista de remédios é dado de saúde (LGPD art. 11) e senha é barreira e porta de golpe para o público idoso.
- **Detalhe do posto**: mapa pequeno no alto (só no celular), horário com os dias da semana, uma ação principal (Como chegar) e Ligar/WhatsApp lado a lado com o número à vista.
- Ainda não: "Pessoas que eu cuido" (listas separadas por pessoa, muda o formato de `meus-remedios.json`), histórico de 30 dias ("costuma ter neste posto"), ilustrações.

### Redesenho v2: a resposta primeiro (26/11/2026)
Revisão de design sobre as telas do redesenho: a resposta ("onde eu pego hoje") ficava embaixo da dobra e o anel não dizia o que contava. Telas propostas aprovadas pelo usuário na conversa.
- **Postos**: o mais perto (ou o primeiro da região) logo depois do resumo, em destaque, com semáforo, horário, medidor e "Como chegar"; a região, os filtros e o resto da lista vêm depois. Sem localização nem região, nenhum destaque (não há "mais perto"). "Guardar" curto no alto, ao lado do Voltar; "Está na aba Meus remédios." aparece só logo depois do toque.
- **Filtros** "Aberto agora" (pelo horário do cadastro; horário que o app não entende não conta como aberto) e "Tem bastante": mudam a lista e o mapa, não a contagem do remédio. Sem nenhum posto, um botão mostra todos de novo.
- **Início, "Hoje para você"**: os remédios guardados um embaixo do outro (o carrossel escondia o segundo pela metade), cada um com a contagem, a barra do semáforo dos postos que têm, o mais perto com selo e horário, e "Como chegar" fora do botão do cartão.
- **Sem anel**: o anel (número dentro de um círculo) parecia porcentagem e não dizia "postos". No lugar, a barra do semáforo compacta, no Início e em Meus remédios; o leitor de tela lê a contagem de cada nível.
- **Letra**: números na Atkinson Hyperlegible Next (a Mono dava cara de sistema e saiu do app); selo de horário mais leve que o do estoque.
- **Mapa**: legenda em cápsulas numa linha, no lugar do cartão com título; a explicação de como mexer no mapa vira dica com "Entendi" (`Dica`), que some de vez e fica guardada com o Perfil (`preferencias.json`, campo `dicas`).
- **Telefone**: `normalizarTelefone` (`packages/shared/src/telefone.ts`) confere o formato brasileiro (DDD + fixo de 8 dígitos começando de 2 a 5, ou celular de 9 começando por 9; sem DDD, é o 61) e formata "(61) 3563-9176", com o ramal escrito. O coletor grava formatado e troca o fora do formato por `null`, com aviso no log; o app confere de novo e, se o número veio com erro, diz isso e não mostra Ligar. Caso real: "61334494826" (UBS 1 Asa Norte, um dígito a mais).

### Redesenho v3: identidade, painel e movimento (27/11/2026)
O usuário testou a v2 no iPhone e achou o app estático e "amador": sem animação, sem gráfico, sem painel, e a abertura rápida demais para ler e fora do centro. A v3 muda a camada visual inteira, sem mexer nos dados nem nas regras.
- **Faixa da marca em todas as telas** (`src/componentes/Faixa.tsx`, pelo `Tela`): degradê diagonal azul-noite → azul da marca → azul esverdeado, com brilho menta e o símbolo quase transparente, atrás do relógio do celular (barra de status sempre clara). Título e ações da tela ficam na faixa (Voltar, "Guardar", "Adicionar" e "?" em botões de vidro); o primeiro cartão pode subir por cima dela (`cartaoPorCima`). O texto da faixa passa de 4,5:1 em todas as paradas do degradê (teste de contraste).
- **Painel "A rede agora" no Início** (`src/postos/rede.ts`, tudo do snapshot do dia): anel dos postos abertos agora (pelo horário do cadastro; de madrugada, "Todos fechados agora" e quantos abrem e quando), a rosca do estoque de todos os remédios em todos os postos (bastante, pouco, quase acabando, sem estimativa, com a porcentagem escrita e "ligue antes de ir") e as barras dos abertos por Região de Saúde (fechados, os postos de cada região). O selo do alto só pulsa com dado de até 1 dia; dado velho vira aviso.
- **Gráficos** (`Graficos.tsx`): anel, rosca do semáforo, arco dos dias de estoque (detalhe do posto, com as marcas de 7 e 30 dias e o número no meio), barras deitadas e as barras que já existiam. Todos enchem quando aparecem; cor sempre com texto ao lado. O anel volta no Início e em Meus remédios, agora com "postos" escrito dentro (a v2 tirou o anel porque o número sozinho parecia porcentagem).
- **Movimento** (`Movimento.tsx`, `src/util/movimento.ts`): os blocos entram em sequência (sobem e aparecem), números contam até o valor, cartões e botões afundam ao toque e voltam com mola, a aba escolhida ganha a pílula com mola, e o ponto "ao vivo" pulsa. Com "Reduzir movimento" no celular, tudo aparece pronto, parado. Nos testes nada anima (`jest.setup.tsx`).
- **Postos**: na faixa, o remédio; por cima dela, o resumo com a rosca dos níveis e a legenda; o mais perto com etiqueta "Mais perto de você" e a distância em número grande; na lista, filete na cor do semáforo à esquerda de cada posto.
- **Detalhe do posto**: Como chegar, Ligar e WhatsApp em três botões redondos num cartão por cima da faixa; o estoque do remédio no arco; Horário, Endereço, Telefone e O que levar com ícone no título.
- **Abertura** (`Abertura.tsx`): começa igual à do sistema (símbolo parado no fundo branco), a cápsula dá o "clique", o fundo vira o degradê, o símbolo fica branco e sobe, e o nome e a frase aparecem embaixo; o conjunto (símbolo, nome e frase) fica no meio da tela, medido com a letra do celular. O nome fica parado 1,1 s; ao todo, cerca de 3 s, e um toque pula. Com "Reduzir movimento", aparece montada e parada e some depois de 1,1 s; com leitor de tela, some logo.

### Publicação: web, APK e lojas (24/11/2026)
- **Versão web** em `https://vaotees.github.io/tem-remedio-df/app/`, no mesmo site do GitHub Pages que publica os dados. É a forma principal de apresentar o projeto (abre num clique, inclusive no iPhone). Na web não há mapa (lista dos postos); no computador, o app fica numa coluna da largura de um celular (`MolduraWeb`). Saída `single` (SPA): o `404.html` do site é o `index.html` do app, para os links diretos (`/app/postos/8944`) abrirem a tela certa.
- O GitHub Pages publica o site inteiro de uma vez: o workflow `Coletor diário` exporta o app a cada dado novo e também a cada mudança no app na `main` (com os dados que já estão no ar). O `baseUrl` (`/tem-remedio-df/app`) só vale na exportação para o Pages (`TEM_REMEDIO_BASE_URL` no `app.config.ts`).
- **APK** pelo EAS Build (perfil `preview`), anexado às Releases do GitHub. Identificador `io.github.vaotees.temremediodf` (Android e iOS), versão 0.1.0; o EAS guarda a chave de assinatura e numera os builds (`appVersionSource: remote`).
- **APK 0.1.0 fechava ao abrir (03/12/2026)**: no Android, o app mostrava a tela com o símbolo e fechava. Reproduzido num emulador Android 15: `Failed to create an instance of class androidx.work.impl.WorkDatabase`, na partida do WorkManager (que vem com o `react-native-maps`), antes do JavaScript. Causa: o R8 do Android Gradle Plugin 9 (o do SDK 58) tira do build de produção o construtor que o Room chama por reflexão. Correção: R8 desligado no build de produção (`expo-build-properties`, `enableMinifyInReleaseBuilds: false`). O APK fica um pouco maior, e o código já é público. Para religar, só com regras de proguard para Room/WorkManager e teste no emulador.
- **Mapa no Android só com chave do Google Maps**: o mapa do Android é o do Google e, sem a chave, o app fecha ao mostrar um mapa (detalhe do posto, aba Mapa, mapa da lista). Sem a variável `GOOGLE_MAPS_ANDROID_API_KEY` no EAS, o APK mostra os postos em lista, como a web (`mapaNoAparelho` em `src/postos/mapa.ts`). Com ela, o `app.config.ts` põe a chave no app pelo plugin do `react-native-maps` e o mapa volta. No iPhone (Mapas da Apple) e no Expo Go, o mapa aparece sempre.
- **Chave do Google Maps criada (03/12/2026)**: fica no projeto `tem-remedio-df` do Google Cloud, ligado à conta de faturamento do dono (o Google exige uma mesmo para o Maps SDK for Android). A chave "Tem Remedio DF - app Android" vale só para o Maps SDK for Android e só para o app `io.github.vaotees.temremediodf` assinado com o keystore do EAS (SHA-1 `96:2E:3C:88:F7:C9:5A:98:B8:7D:9B:F2:93:9F:5D:B6:BA:B1:4F:B9`). O assistente do Google ligou outras APIs do Maps no projeto; elas ficam sem uso, porque nenhuma chave vale para elas. No EAS, a chave está em `GOOGLE_MAPS_ANDROID_API_KEY`, visibilidade "sensitive", nos ambientes `preview` e `production`. Se o keystore mudar, o SHA-1 novo tem que entrar na chave, senão o mapa abre em branco. Na Google Play é a mesma coisa: ela assina de novo com a chave dela, e o SHA-1 dessa chave também tem que entrar. O APK com mapa foi testado no emulador (aba Mapa com os 154 postos e mapa no detalhe do posto) e está na Release v0.1.0.
- **Lojas**: perfil `production` pronto (AAB para a Google Play, build de iOS). Falta a conta de desenvolvedor da Apple e a da Google Play, e os itens P0 da revisão de UX. iPad desligado (`supportsTablet: false`).

### Direitos do código (27/11/2026)
- O repositório continua **público** (é a vitrine do portfólio, e o GitHub Pages e os minutos do Actions do plano gratuito dependem disso), mas **não é de código aberto**: todos os direitos reservados (`LICENSE`, seção "Direitos" do README, `"license": "UNLICENSED"` nos `package.json`). Ver e fazer fork no GitHub pode (Termos do GitHub); copiar, reaproveitar ou publicar o app depende de autorização.
- Os dados (SES-DF, CNES, CMED) são públicos e ficam fora do aviso; fontes e bibliotecas seguem as próprias licenças.
- Começar fechado deixa as opções abertas: dá para trocar depois por uma licença não comercial ou aberta, mas não dá para fechar de volta o que alguém já copiou sob licença aberta.
- O que protege contra um app igual é a marca, não o código: registrar "Tem Remédio DF" (nome e símbolo) no INPI antes das lojas ou de um piloto com a SES-DF. O registro do programa no INPI é opcional (prova de autoria e data).

### Posto: o que levar, números só para mim e Ouvidoria (03/12/2026)
Sugestões do usuário: um pop-up com o que levar ao escolher o remédio e o posto, e um jeito de achar os números da UBS (farmácia, equipe, recepção, ouvidoria). Ficou assim:
- **O que levar, sem pop-up**: o cartão sobe para logo depois do remédio no detalhe do posto (antes de Horário, Endereço e Telefone). Pop-up interrompe, o "não mostrar de novo" esconde de vez o que a pessoa esquece, e o leitor de tela lida mal com ele. A lista vem de `documentosParaLevar` (`packages/shared/src/retirada.ts`): receita, documento oficial com foto e Cartão do SUS ou número SES-DF; remédio controlado acrescenta a receita de controle especial em 2 vias. A mesma lista vai na mensagem do WhatsApp, um item por linha, porque quem chega sem a receita ou o cartão volta sem o remédio.
- **Pesquisa dos telefones**: o Busca Saúde UBS da SES-DF tem os mesmos telefones do CNES (não preenche os que faltam), e nenhuma fonte oficial publica o número da farmácia ou da equipe. Os ~20% sem telefone continuam sem; o pedido dos números das farmácias pela LAI ficou escrito para o usuário enviar.
- **Número só para mim** (`src/postos/meus-numeros.ts`, `src/componentes/MeusNumeros.tsx`): no cartão Telefone, "Guardar um número deste posto" abre uma folha com o número e "De onde é este número?" (Farmácia, Recepção, Equipe de Saúde da Família, Outro). Fica em `meus-numeros.json`, só no aparelho, e não vai na mensagem do WhatsApp. Até 3 por posto; o número passa por `normalizarTelefone` ao guardar e a cada leitura; o oficial e o repetido são recusados com o motivo escrito embaixo do campo. Cada número tem Ligar ("Ligar para a farmácia", "…para a sua equipe") e Apagar. Sem telefone oficial, o Ligar do alto usa o primeiro número guardado, e a dica diz que é o número que a pessoa guardou. **Não é número enviado por usuários e mostrado a todos**: isso seria porta de golpe ("ligue para liberar seu remédio"), e o número de uma equipe costuma ser o celular de um servidor.
- **Ouvidoria 162** (`Ouvidoria`, `OUVIDORIA` em `src/postos/links.ts`): Ouvidoria-Geral do DF, ligação gratuita, de segunda a sexta das 7h às 21h e nos fins de semana e feriados das 8h às 18h (ouvidoria.df.gov.br, conferido em 03/12/2026). Aparece na Ajuda ("Reclamar ou elogiar") e na tela "nenhum posto tem" ("Falta há muito tempo?"). É canal de reclamação, não de informação: o app não manda a pessoa ligar no 162 para saber o telefone de um posto.
- **Ajuda**: cartão "Telefone do posto" (de onde vem o número e como guardar o seu) e o da Ouvidoria.
- **"Sua equipe de Saúde da Família" (avaliado, fica para depois)**: o GeoServer da SES-DF (infomapas.saude.df.gov.br, camada `dgie:esf_sesdf_area`) tem a área de 658 equipes, todas com o CNES da UBS; cada farmácia do app cai dentro de exatamente uma área (88% numa equipe da própria UBS). Daria para dizer a equipe pelo endereço, no aparelho (ponto no polígono), sem mandar a localização para fora. Não entrou agora porque: (1) a equipe é a do endereço de casa, não a de onde a pessoa está, e o GPS na rua daria a equipe errada (precisa de "marque no mapa onde você mora" ou de "estou em casa agora"); (2) só 314 dos 658 nomes trazem a cor que a pessoa conhece ("Equipe Azul"); os outros são "0203/01" ou "ESF 08 - UBS 03 GUARA"; (3) a camada não traz telefone, então não resolve o pedido original; (4) são ~1,8 MB de polígonos, que precisam ser simplificados e publicados à parte do snapshot. Se entrar: texto prudente ("Pela área do mapa da SES-DF. Confirme na recepção."), sem prometer atendimento.
