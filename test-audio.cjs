// Exercise the built media worker with a short synthetic tone and local assets.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const root = path.resolve(__dirname,'dist')
global.self = globalThis
self.location = pathToFileURL(path.join(root,'media-worker.js'))
global.importScripts = file => { self.createFFmpegCore = require(path.resolve(root,file)) }
global.fetch = async file => new Response(fs.readFileSync(path.resolve(root,file)))
require('./dist/media-worker.js')
async function convert(data,from,to){
  const input='in.'+from,output='out.'+to
  const args=['-i',input,...(to==='mp3'?['-vn','-b:a','160k']:[]),output]
  let result
  self.postMessage = value => { result=value }
  await self.onmessage({data:{input,output,args,bytes:data}})
  assert(!result.error,result.error)
  assert(result.data.length>100)
  console.log(from+' -> '+to+': '+result.data.length+' bytes')
  return result.data
}
async function check(){
  const wav=Buffer.alloc(44+44100)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(44100,24); wav.writeUInt32LE(88200,28)
  wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34)
  wav.write('data',36); wav.writeUInt32LE(wav.length-44,40)
  for(let i=0;i<22050;i++)wav.writeInt16LE(Math.round(8000*Math.sin(i*2*Math.PI*440/44100)),44+2*i)
  for(const type of ['flac','ogg']){
    const encoded=await convert(wav,'wav',type)
    const mp3=await convert(encoded,type,'mp3')
    const back=await convert(mp3,'mp3','wav')
    assert.equal(Buffer.from(back.subarray(0,4)).toString(),'RIFF')
    assert(back.length>40000)
  }
}
check().catch(err=>{console.error(err);process.exitCode=1})
