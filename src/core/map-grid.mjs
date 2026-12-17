// Paints one region's grid on a 256px tile. `chunks` are the chunks the current
// brush selects; `marked` are a second layer: excluded chunks (coral hatch) or
// entrance detection chunks (gold ring), by `markTone`.
export function paintGrid(ctx,state){
 const {region,selected,existing,chunks,chunkMode,fine,marked=[],markTone='exclude'}=state;
 ctx.clearRect(0,0,256,256);const chosen=selected.includes(region),old=existing.includes(region);
 const restrictChunks=chunkMode||chunks.length>0||marked.length>0;
 if(chosen&&!chunks.length){ctx.fillStyle='#745adb20';ctx.fillRect(0,0,256,256);}
 const rx=region>>8,ry=region&255;
 if(restrictChunks||fine){for(let x=0;x<8;x++)for(let y=0;y<8;y++){
  const id=((rx*8+x)<<11)|(ry*8+y);const px=x*32,py=(7-y)*32;
  if(marked.includes(id)){
   if(markTone==='found'){ctx.strokeStyle='#9d732e';ctx.lineWidth=3;ctx.beginPath();ctx.arc(px+16,py+16,9,0,Math.PI*2);ctx.stroke();}
   else{ctx.fillStyle='#b7685840';ctx.fillRect(px,py,32,32);ctx.strokeStyle='#b76858';ctx.lineWidth=1.5;ctx.beginPath();for(let d=-32;d<32;d+=8){ctx.moveTo(px+Math.max(0,d),py+Math.max(0,-d));ctx.lineTo(px+Math.min(32,32+d),py+Math.min(32,32-d));}ctx.stroke();}
  }
  const selectedChunk=chunks.includes(id);
  if(selectedChunk&&chosen){ctx.fillStyle='#8560ff55';ctx.fillRect(px+1,py+1,30,30);}
  ctx.strokeStyle=selectedChunk?'#6452bb':'#70879e66';ctx.lineWidth=selectedChunk?2:.5;ctx.strokeRect(px,py,32,32);
 }}
 ctx.strokeStyle=chosen?'#6452bb':old?'#b95b4b':'#70879e';ctx.lineWidth=chosen?3:1;ctx.strokeRect(.5,.5,255,255);
 if(chunkMode)return;
 ctx.fillStyle=chosen?'#51419d':'#ffffffed';ctx.fillRect(99,116,58,23);ctx.fillStyle=chosen?'white':'#26314b';ctx.font='12px monospace';ctx.textAlign='center';ctx.fillText(String(region),128,132);
}
