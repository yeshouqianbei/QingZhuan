self.onmessage=async({data:{input,args,output,bytes}})=>{
 try{
 importScripts('./vendor/ff/core.js')
 let wasm=await Promise.all([1,2].map(async i=>{const r=await fetch('./vendor/ff/core.'+i+'.bin');if(!r.ok)throw Error('缺少视频运行库');return r.arrayBuffer()}))
 const binary=await new Blob(wasm).arrayBuffer()
 const core=await self.createFFmpegCore({wasmBinary:new Uint8Array(binary),mainScriptUrlOrBlob:new URL('vendor/ff/core.js',self.location.href).href+'#'+btoa(JSON.stringify({wasmURL:'core.wasm'}))})
 let last=''
 core.setLogger(({message})=>{if(message&&message.length<200)last=message})
 core.FS.writeFile(input,new Uint8Array(bytes))
 core.exec(...args)
 if(core.ret!==0)throw Error('编码失败，请更换目标格式。'+last)
 let data=core.FS.readFile(output);self.postMessage({data},[data.buffer])
 }catch(e){self.postMessage({error:e.message||String(e)})}
}