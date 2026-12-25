// Image-only worker path. No extension document or player is needed.
async function jpeg(blob,width,height,dimensions) {
  const image=await createImageBitmap(blob)
  try {
    if (dimensions) {
      dimensions.width=image.width
      dimensions.height=image.height
    }
    const scale=Math.min(1,width/image.width,height/image.height)
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)))
    const ctx=canvas.getContext('2d',{alpha:false})
    ctx.fillStyle='#f2f4f8'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    return await canvas.convertToBlob({type:'image/jpeg',quality:width>240 ? .92 : .78})
  } finally { image.close() }
}

// A poster always leaves this worker as one still image. Never reinterpret
// a player URL or synthesize a poster from another file.
export const stillPoster=blob=>jpeg(blob,1920,1920)
export async function imageThumbnail(blob,dimensions) {
  const small=await jpeg(blob,240,300,dimensions)
  const bytes=new Uint8Array(await small.arrayBuffer())
  let binary=''
  for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return 'data:image/jpeg;base64,'+btoa(binary)
}
