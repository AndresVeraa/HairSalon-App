// Recorta al centro en cuadrado y reduce la foto antes de subirla (JPEG liviano).
export async function squareJpeg(file, size = 512, quality = 0.85) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Elige una foto (JPG o PNG).')
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bitmap) throw new Error('No pudimos abrir esa foto. Prueba con otra.')
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close?.()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  if (!blob) throw new Error('No pudimos preparar la foto. Prueba con otra.')
  return blob
}
