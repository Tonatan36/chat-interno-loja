// Compressão de foto antes do upload (economiza bucket e 4G).
// Só JPG/PNG/WEBP: GIF fica como está (pode ser animado). Se algo falhar
// ou o resultado ficar maior que o original, devolve o arquivo original —
// comprimir nunca pode impedir o envio.
import { dimensoesComprimidas, extensaoArquivo } from './utils.js?v=9';

const TIPOS_COMPRESSIVEIS = ['image/jpeg', 'image/png', 'image/webp'];

export function ehImagemCompressivel(arquivo) {
  return TIPOS_COMPRESSIVEIS.includes(
    String(arquivo?.type || '').toLowerCase().split(';')[0].trim());
}

async function carregarBitmap(arquivo) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch { /* tenta pelo <img> abaixo */ }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  } finally {
    // A imagem já decodificou; revogar depois do desenho é seguro aqui
    // porque quem chama desenha antes de qualquer await longo.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function comprimirImagem(arquivo, maxLado = 1600, qualidade = 0.8) {
  if (!arquivo || !ehImagemCompressivel(arquivo)) return arquivo;
  try {
    const bitmap = await carregarBitmap(arquivo);
    const largura = bitmap.naturalWidth || bitmap.width;
    const altura = bitmap.naturalHeight || bitmap.height;
    if (!largura || !altura) return arquivo;
    const destino = dimensoesComprimidas(largura, altura, maxLado);
    // Já é pequena e leve: não mexe (evita perder qualidade à toa).
    if (!destino.reduziu && arquivo.size <= 500 * 1024) return arquivo;
    const canvas = document.createElement('canvas');
    canvas.width = destino.largura;
    canvas.height = destino.altura;
    const ctx = canvas.getContext('2d');
    if (!ctx) return arquivo;
    // JPG não tem transparência: fundo branco em vez de preto.
    if (arquivo.type === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const tipoSaida = arquivo.type === 'image/png' ? 'image/png' : arquivo.type;
    const blob = await new Promise(resolve =>
      canvas.toBlob(resolve, tipoSaida, qualidade));
    if (!blob || blob.size >= arquivo.size) return arquivo;
    const ext = tipoSaida === 'image/jpeg' ? 'jpg'
      : tipoSaida === 'image/png' ? 'png' : 'webp';
    const base = String(arquivo.name || 'foto')
      .replace(/\.[^.]*$/, '') || 'foto';
    const nome = extensaoArquivo(arquivo.name) === ext
      ? arquivo.name : `${base}.${ext}`;
    return new File([blob], nome, { type: tipoSaida });
  } catch {
    return arquivo;
  }
}
