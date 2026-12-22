import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const server=createServer(async(req,res)=>{
 try{
 const name=new URL(req.url,'http://localhost').pathname
 if(!/^\/[a-z0-9./_-]*$/i.test(name)||name.includes('..'))throw Error()
 if(name==='/favicon.ico'){res.writeHead(204);res.end();return}
 const data=await readFile('dist'+(name==='/'?'/index.html':name))
 res.setHeader('Content-Type',name==='/'?'text/html; charset=utf-8':name.endsWith('.js')||name.endsWith('.mjs')?'application/javascript':'application/octet-stream')
 res.end(data)
 }catch{res.writeHead(404);res.end()}
})
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
let browser
try{
 browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 const page=await browser.newPage()
 page.on('pageerror',e=>console.log(e.message))
 page.on('console',m=>{console.log('Browser:',m.text().slice(0,275))})
 await page.goto('http://127.0.0.1:'+server.address().port)
 await page.setViewportSize({width:375,height:760})
 const sizes=await page.evaluate(async()=>{
  function check(ok,msg){if(!ok)throw Error(msg)}
  const cv=document.createElement('canvas');cv.width=641;cv.height=359
  const ctx=cv.getContext('2d');ctx.fillStyle='teal';ctx.fillRect(0,0,641,359)
  async function sample(type){
   const blob=await new Promise(ok=>cv.toBlob(ok,'image/'+type))
   return new File([blob],'demo.'+type,{type:blob.type})
  }
  add([await sample('png'),await sample('webp')])
  const [first,second]=jobs
  await Promise.all(jobs.map(j=>j.probe))
  const slider=j=>j.more.querySelector('[aria-label="分辨率"]')
  function select(el,v){el.value=v;el.dispatchEvent(new Event('change'))}
  function scale(j,n){const range=slider(j);range.value=n;range.dispatchEvent(new Event('input'))}
  const sizes=[]
  async function verify(j,expected){
   check(j.more.querySelector('.pixels').textContent===expected.join(' × ')+' px','Preview mismatch')
   await convert(j)
   const image=await createImageBitmap(j.blob)
   const actual=[image.width,image.height];image.close()
   check(String(actual)===String(expected),j.id+' '+j.b+' '+actual+' expected '+expected)
   sizes.push([j.id,j.b,...actual])
  }
  check(first.b==='jpg'&&first.q===92&&slider(first).value==='100','Default controls')
  await verify(first,[641,359])
  scale(first,50);check(!first.blob&&!first.link&&first.q===92,'Clear stale export')
  check(second.scalePct===100,'Independent batch settings')
  await verify(first,[321,180])
  select(first.to,'png')
  check(slider(first).value==='50','Retain scale')
  await verify(first,[321,180])
  select(first.engine,'im')
  await verify(first,[321,180])
  scale(second,25)
  await verify(second,[160,90])
  select(second.engine,'ff')
  await verify(second,[160,90])
  select(second.to,'ico')
  scale(second,50)
  await verify(second,[128,72])
  select(second.to,'zip')
  check(!slider(second),'No scale for archives')
  check(document.documentElement.scrollWidth<=innerWidth,'Mobile overflow')
  return sizes
 })
 console.log('Image check:',JSON.stringify(sizes))
 assert.deepEqual(sizes,[
  ['browser','jpg',641,359],
  ['browser','jpg',321,180],
  ['browser','png',321,180],
  ['im','png',321,180],
  ['browser','png',160,90],
  ['ff','png',160,90],
  ['browser','ico',128,72]
 ])
}finally{if(browser)await browser.close();server.close()}
