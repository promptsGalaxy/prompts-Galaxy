// The original File is never modified. Only separate display copies are encoded.
// Skip animated/unknown formats rather than accidentally flattening them.
export async function createImageVariants(file){
  if(!["image/jpeg","image/png"].includes(file.type))return {};
  // APNG may contain animation. Check chunk headers before decoding.
  if(file.type==="image/png"){
    const data=new DataView(await file.arrayBuffer());
    for(let at=8;at+12<=data.byteLength;){
      const length=data.getUint32(at);
      if(length>data.byteLength-at-12)break;
      if(data.getUint32(at+4)===0x6163544c)return {};
      if(data.getUint32(at+4)===0x49444154)break;
      at+=length+12;
    }
  }
  const imageUrl=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=imageUrl;
    await img.decode();
    const w=img.naturalWidth,h=img.naturalHeight;
    if(!w||!h||w*h>32_000_000)return {};
    const canvas=document.createElement("canvas");
    const context=canvas.getContext("2d");
    if(!context)return {};
    const output={};
    let previousSize=0;
    try{
      for(const [name,max,quality] of [["low",320,.50],["medium",640,.72],["high",1280,.85]]){
        const scale=Math.min(1,max/Math.max(w,h));
        canvas.width=Math.max(1,Math.round(w*scale));
        canvas.height=Math.max(1,Math.round(h*scale));
        context.drawImage(img,0,0,canvas.width,canvas.height);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",quality));
        if(!blob||blob.type!=="image/webp"||blob.size>=file.size||blob.size<previousSize)continue;
        output[name]=new File([blob],name+".webp",{type:"image/webp"});
        previousSize=blob.size;
      }
      return output;
    }finally{canvas.width=canvas.height=1;}
  }finally{URL.revokeObjectURL(imageUrl);}
}
