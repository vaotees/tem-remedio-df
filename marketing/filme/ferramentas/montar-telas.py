"""Monta as telas do filme (780 × 1688, o tamanho de um iPhone em 2x) a partir de capturas da versão web.

Uso (nesta pasta, com o Pillow instalado):
    python3 montar-telas.py --hora 13:00 captura-busca.jpg ../public/telas/app-busca-v5.webp [outra.jpg saida.webp ...]

As capturas são da versão web com a janela em 390 × 763 (844 do iPhone menos 47 da barra de status e 34 do gesto
de início). A web não tem essas duas áreas: a faixa em degradê continua para cima e a barra de abas ganha a margem
de baixo com o indicador de início. O relógio é desenhado com a SF Pro (do macOS); sinal e bateria vêm de
`icones-status.png`, recortados de uma captura do simulador.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

LARGURA, ALTURA, TOPO = 780, 1688, 94
AQUI = Path(__file__).resolve().parent
SF_PRO = "/System/Library/Fonts/SFNS.ttf"
# Onde o iOS desenha a hora e os ícones (medido numa captura do simulador em 780 de largura).
HORA_X, HORA_Y, HORA_ALTURA = 55, 36, 23
ICONES_XY = (560, 18)


def faixa_de_cima(tela: Image.Image) -> Image.Image:
    """Continua o degradê da faixa para cima: as primeiras linhas, borradas na horizontal, escurecendo de leve."""
    linha = tela.crop((0, 0, LARGURA, 3)).resize((LARGURA, 1), Image.BOX).filter(ImageFilter.BoxBlur(40)).load()
    faixa = Image.new("RGB", (LARGURA, TOPO))
    fp = faixa.load()
    for y in range(TOPO):
        fator = 1 - 0.05 * (TOPO - y) / TOPO
        for x in range(LARGURA):
            fp[x, y] = tuple(round(linha[x, 0][c] * fator) for c in range(3))
    return faixa


def fonte_da_hora() -> ImageFont.FreeTypeFont:
    """SF Pro semibold (como a hora do iOS), no tamanho em que os algarismos têm a altura medida."""
    for tamanho in range(28, 48):
        fonte = ImageFont.truetype(SF_PRO, tamanho)
        fonte.set_variation_by_axes([100, 17, 400, 590])  # largura, tamanho óptico, grade, peso
        caixa = fonte.getbbox("10:30")
        if caixa[3] - caixa[1] >= HORA_ALTURA:
            return fonte
    return fonte


def montar(captura: Path, saida: Path, hora: str) -> None:
    tela = Image.open(captura).convert("RGB")
    altura = round(tela.height * LARGURA / tela.width)
    tela = tela.resize((LARGURA, altura), Image.LANCZOS)
    cor_abas = tela.getpixel((LARGURA // 2, altura - 2))
    final = Image.new("RGB", (LARGURA, ALTURA), cor_abas)
    final.paste(faixa_de_cima(tela), (0, 0))
    final.paste(tela.crop((0, 0, LARGURA, min(altura, ALTURA - TOPO))), (0, TOPO))
    desenho = ImageDraw.Draw(final)
    desenho.rounded_rectangle((256, 1663, 524, 1673), radius=5, fill="#0E1B2B")  # indicador de início
    icones = Image.open(AQUI / "icones-status.png")
    final.paste(Image.new("RGB", icones.size, "white"), ICONES_XY, icones.getchannel("A"))
    fonte = fonte_da_hora()
    caixa = fonte.getbbox(hora)
    desenho.text((HORA_X - caixa[0], HORA_Y - caixa[1]), hora, font=fonte, fill="white")
    final.save(saida, "WEBP", quality=92, method=6)
    print("ok", saida)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--hora", default="13:00", help="hora na barra de status (a da captura)")
    args.add_argument("pares", nargs="+", help="captura saída [captura saída ...]")
    a = args.parse_args()
    if len(a.pares) % 2:
        raise SystemExit("Passe pares: captura e saída.")
    for i in range(0, len(a.pares), 2):
        montar(Path(a.pares[i]), Path(a.pares[i + 1]), a.hora)
