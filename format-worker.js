self.onmessage=async({data:{id,input,b,q,bytes,scalePct=100}})=>{
try{
 let data,source
 if(id==='im'){
 const {initializeImageMagick,ImageMagick,MagickFormat,MagickGeometry}=await import('./vendor/im/index.js')
 const response=await fetch('./vendor/im/magick.wasm')
 if(!response.ok)throw Error('未找到图像运行库')
 await initializeImageMagick(new Uint8Array(await response.arrayBuffer()))
 const kind={jpg:'Jpeg',tif:'Tiff',webp:'WebP',jp2:'Jp2'}[b]||b
 let format=Object.entries(MagickFormat).find(([key])=>key.toLowerCase()===kind.toLowerCase())?.[1]
 if(!format)throw Error('此编码器不支持该输出')
 ImageMagick.read(new Uint8Array(bytes),im=>{
  im.autoOrient()
  source=[im.width,im.height]
  const k=scalePct/100*(b==='ico'?Math.min(1,256/Math.max(...source)):1)
  if(k<1){
   const size=new MagickGeometry(...source.map(n=>Math.max(1,Math.round(n*k))))
   size.ignoreAspectRatio=true
   im.resize(size)
  }
  im.quality=q;im.write(format,buf=>{data=buf.slice()})
 })
 }else{
 const {default:Seven}=await import('./vendor/seven/7zz.es6.js')
 let make=()=>Seven({locateFile:path=>new URL('./vendor/seven/'+path,self.location.href).href,noInitialRun:true,print:()=>{},printErr:()=>{}})
 const src=await make(),dst=await make()
 src.FS.writeFile('/'+input,new Uint8Array(bytes));src.FS.mkdir('/out')
 if(src.callMain(['x','/'+input,'-o/out','-y','-p-']))throw Error('无法打开压缩包')
 let n=0,size=0;dst.FS.mkdir('/work')
 function walk(path,depth){
 if(depth>40)throw Error('目录过深')
 for(let file of src.FS.readdir('/out'+path)){
 if(file==='.'||file==='..')continue
 if(/[\\/:]/.test(file))throw Error('路径无效')
 let sub=path+'/'+file,stat=src.FS.lstat('/out'+sub)
 if(src.FS.isDir(stat.mode)){dst.FS.mkdir('/work'+sub);walk(sub,depth+1)}
 else if(src.FS.isFile(stat.mode)){
 if(++n>500||(size+=stat.size)>536870912)throw Error('压缩包过大')
 dst.FS.writeFile('/work'+sub,src.FS.readFile('/out'+sub))
 }else throw Error('不支持链接文件')
 }}
 walk('',0);if(!n)throw Error('压缩包为空')
 dst.FS.chdir('/work')
 if(dst.callMain(['a','-t'+b,'/result.'+b,'.']))throw Error('重新打包失败')
 data=dst.FS.readFile('/result.'+b)
 }
 if(!data?.length)throw Error('未生成文件')
 self.postMessage({data,source},[data.buffer])
}catch(e){self.postMessage({error:e.message||String(e)})}
}