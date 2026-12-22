import {mkdir,writeFile,copyFile,readFile} from 'node:fs/promises'
import {dirname} from 'node:path'
import {Script} from 'node:vm'
async function bundle(deps,emit,log){
 const decoder=new TextDecoder(),encoder=new TextEncoder()
 async function get(url){
 let error
 for(let i=0;i<3;i++)try{
 let response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(180000)})
 if(!response.ok)throw Error('HTTP '+response.status)
 return response
 }catch(e){error=e;if(i<2)await new Promise(r=>setTimeout(r,900))}
 throw error
 }
 let notices=[]
 for(let [name,version,folder,paths] of deps){
 log('正在获取 '+name+'  ·  '+(notices.length+1)+' / '+deps.length)
 let prefix='vendor/'+folder+'/',url='https://registry.npmjs.org/'+name.replace("/","%2F")
 let meta
 try{meta=await (await get(url+'/'+version)).json()}catch{meta=(await (await get(url)).json()).versions[version]}
 if(meta.name!==name||meta.version!==version||!meta.dist.tarball.startsWith('https://registry.npmjs.org/'))throw Error(name+' 版本信息异常')
 let raw=await (await get(meta.dist.tarball)).arrayBuffer()
 let digest=await crypto.subtle.digest('SHA-512',raw)
 if('sha512-'+btoa(String.fromCharCode(...new Uint8Array(digest)))!==meta.dist.integrity)throw Error(name+' 下载校验失败')
 let unpack=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
 let tar=new Uint8Array(await new Response(unpack).arrayBuffer()),missing=new Set(Object.keys(paths))
 for(let i=0;i+512<=tar.length&&tar[i];){
 let str=(p,n)=>decoder.decode(tar.subarray(i+p,i+p+n)).split('\0')[0]
 let file=str(0,100).replace(/^package\//,''),len=parseInt(str(124,12),8)
 if(!Number.isSafeInteger(len)||len<0||i+512+len>tar.length)throw Error('包结构不完整：'+name)
 let dst=Object.hasOwn(paths,file)?paths[file]:/^(?:license|copying|notice|unrarlicense)(\.[a-z]+)?$/i.test(file)?file:null
 if(folder==='heic'&&file==='dist/heic2any.js'&&missing.size){dst='heic2any.min.js';missing.clear()}else if(folder==='heic'&&file==='dist/heic2any.min.js'&&!missing.size)dst=null
 if(folder==='pdf'&&/^standard_fonts\/[a-z0-9._-]+$/i.test(file))dst=file
 if(dst){
 let data=tar.subarray(i+512,i+512+len)
 if(!len&&Object.hasOwn(paths,file))throw Error('空文件 '+file)
 if(dst.endsWith('.wasm')&&new DataView(data.buffer,data.byteOffset).getUint32(0)!==0x0061736d)throw Error('无效 WASM')
 if(dst==='core.wasm'){
 let cut=Math.ceil(len/2);await emit(prefix+'core.1.bin',data.slice(0,cut));await emit(prefix+'core.2.bin',data.slice(cut))
 }else await emit(prefix+dst,data.slice())
 missing.delete(file)
 }
 i+=512+512*Math.ceil(len/512)
 }
 if(missing.size)throw Error(name+' 缺少 '+[...missing].join(','))
 notices.push([name+'@'+version,meta.license||'',meta.repository?.url||meta.homepage||'',meta.dist.tarball,meta.dist.integrity].join('\n'))
 }
 await emit('vendor/NOTICE.txt',encoder.encode(notices.join('\n\n')+'\n'))
}
const deps=[
  [
    "@ffmpeg/core",
    "0.12.10",
    "ff",
    {
      "dist/umd/ffmpeg-core.js": "core.js",
      "dist/umd/ffmpeg-core.wasm": "core.wasm"
    }
  ],
  [
    "@imagemagick/magick-wasm",
    "0.0.31",
    "im",
    {
      "dist/index.js": "index.js",
      "dist/magick.wasm": "magick.wasm"
    }
  ],
  [
    "7z-wasm",
    "1.2.0",
    "seven",
    {
      "7zz.es6.js": "7zz.es6.js",
      "7zz.wasm": "7zz.wasm"
    }
  ],
  [
    "pdfjs-dist",
    "4.10.38",
    "pdf",
    {
      "build/pdf.min.mjs": "pdf.min.mjs",
      "build/pdf.worker.min.mjs": "pdf.worker.min.mjs"
    }
  ],
  [
    "pdf-lib",
    "1.17.1",
    "writer",
    {
      "dist/pdf-lib.min.js": "pdf-lib.min.js"
    }
  ],
  [
    "jszip",
    "3.10.1",
    "doc",
    {
      "dist/jszip.min.js": "jszip.min.js"
    }
  ],
  [
    "exceljs",
    "4.4.0",
    "sheet",
    {
      "dist/exceljs.min.js": "exceljs.min.js"
    }
  ],
  [
    "heic2any",
    "0.0.4",
    "heic",
    {
      "dist/heic2any.min.js": "heic2any.min.js"
    }
  ]
]
await mkdir('dist',{recursive:true})
for(const file of ['index.html','media-worker.js','format-worker.js','README.md'])await copyFile(file,'dist/'+file)
await writeFile('dist/.nojekyll','')
await bundle(deps,async(path,data)=>{
 await mkdir(dirname('dist/'+path),{recursive:true})
 await writeFile('dist/'+path,data)
},console.log)
for(const f of ['index.html','media-worker.js','format-worker.js']){
 const s=await readFile('dist/'+f,'utf8')
 new Script(f==='index.html'?s.split('<script>')[1].split('</script>')[0]:s)
}
console.log('Static site ready: dist/')

import {readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const artId='3acec5ef0f94cfe8f337d4876e5eea6d36081646'
async function artwork(){
 const local=(await readdir('.')).find(x=>/^(wallpaper|background|3acec5ef0f94cfe8f337d4876e5eea6d36081646)(?:\s*\(\d+\))?\.(webp|jpg|jpeg|png)$/i.test(x))
 if(local){
 const ext=local.split('.').pop().toLowerCase()
 await copyFile(local,'dist/wallpaper.'+ext)
 return ext
 }
 // Only accept a content-addressed original matching the illustration ID.
 for(const folder of ['new_dyn','album','article','archive']){
 for(const ext of ['jpg','png','webp']){
 try{
 const r=await fetch('https://i0.hdslb.com/bfs/'+folder+'/'+artId+'.'+ext,{signal:AbortSignal.timeout(6000),redirect:'error'})
 if(!r.ok){console.log('Background',folder,ext,r.status);continue}
 const img=Buffer.from(await r.arrayBuffer())
 if(createHash('sha1').update(img).digest('hex')!==artId){console.log('Background checksum mismatch',folder,ext,img.length);continue}
 if(!(ext==='jpg'&&img[0]===255&&img[1]===216||ext==='png'&&img.toString('ascii',1,4)==='PNG'||ext==='webp'&&img.toString('ascii',8,12)==='WEBP'))continue
 console.log('Verified background',folder,ext,img.length)
 await writeFile('dist/wallpaper.'+ext,img)
 return ext
 }catch(e){console.log('Background',folder,ext,e.message)}
 }
 }
}
const ext=await artwork()
console.log('Wallpaper:',ext||'waiting for original')
const home=await readFile('dist/index.html','utf8')
await writeFile('dist/index.html',ext?home.replace('./wallpaper.webp','./wallpaper.'+ext):home.replace('url("./wallpaper.webp"),',''))
