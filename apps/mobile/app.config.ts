import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * A configuração fica no `app.json`. Aqui só entra o que depende do build:
 * - o caminho do site na exportação da versão web para o GitHub Pages (`TEM_REMEDIO_BASE_URL=/tem-remedio-df/app`,
 *   no workflow que publica o site). No celular, no build do EAS e no servidor de desenvolvimento, o app fica na raiz;
 * - a chave do Google Maps para Android (`GOOGLE_MAPS_ANDROID_API_KEY`, variável do EAS). O mapa do Android é o do
 *   Google e, sem a chave, o app fecha ao mostrar um mapa: sem ela, o APK mostra os postos em lista, como a web
 *   (`mapaNoAparelho` em `src/postos/mapa.ts`). O iPhone usa o Mapas da Apple e não precisa de chave.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = process.env.TEM_REMEDIO_BASE_URL;
  const chaveMapsAndroid = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  return {
    ...config,
    ...(baseUrl ? { experiments: { ...config.experiments, baseUrl } } : {}),
    ...(chaveMapsAndroid
      ? {
          plugins: [...(config.plugins ?? []), ["react-native-maps", { androidGoogleMapsApiKey: chaveMapsAndroid }]],
          extra: { ...config.extra, mapaAndroid: true },
        }
      : {}),
  } as ExpoConfig;
};
