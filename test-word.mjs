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
 let result=await page.evaluate(async()=>{
  await script('doc/jszip.min.js')
  const word=await import('./word.mjs')
  const old=await import('./vendor/word/legacy.mjs')
  if(typeof old.toMarkdown!=='function')throw Error('Missing legacy converter')
  const canvas=document.createElement('canvas');canvas.width=500;canvas.height=320
  const g=canvas.getContext('2d');g.fillStyle='#e22';g.fillRect(0,0,500,320)
  let pdfLib=await import('./vendor/pdf/pdf.min.mjs')
  pdfLib.GlobalWorkerOptions.workerSrc=new URL('vendor/pdf/pdf.worker.min.mjs',location.href).href
  const progress=t=>console.log(t)
  const mockDoc={numPages:2}
  mockDoc.getPage=async i=>({getViewport:()=>({width:595,height:842,transform:[1,0,0,-1,0,842]}),getTextContent:()=>({styles:{},items:[{str:'中文测试 Page '+i+' & text',transform:[15,0,0,15,72,760],width:180}]}),cleanup(){}})
  const {blob}=await word.pdfToWord(mockDoc,pdfLib,'edit',progress)
  let z=await JSZip.loadAsync(blob),xml=await z.file('word/document.xml').async('string')
  let table='<w:tbl><w:tblPr><w:tblW w:w="4000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>TableCell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
  let pic='<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1800000" cy="1200000"/><wp:docPr id="1" name="red"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="red"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1800000" cy="1200000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  z.file('word/document.xml',xml.replace('<w:body>','<w:body>'+table+pic))
  z.file('word/media/page1.jpg',canvas.toDataURL('image/jpeg').split(',')[1],{base64:true})
  z.file('word/_rels/document.xml.rels',(await z.file('word/_rels/document.xml.rels').async('string')).replace('</Relationships>','<Relationship Id="img1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page1.jpg"/></Relationships>'))
  let file=new File([await z.generateAsync({type:'uint8array'})],'report.docx')
  async function run(file,mode){
   add([file]);let j=jobs.at(-1)
   if(mode){let select=j.more.querySelector('select');select.value=mode;select.onchange()}
   await convert(j);return j
  }
  const converted=await run(file)
  let pdf=await pdfLib.getDocument({data:await converted.blob.arrayBuffer(),isEvalSupported:false}).promise
  let texts=[],red=0,dark=0
  for(let i=1;i<=pdf.numPages;i++){
   let p=await pdf.getPage(i)
   texts.push((await p.getTextContent()).items.map(x=>x.str).join(''))
   let view=p.getViewport({scale:1});canvas.width=view.width;canvas.height=view.height
   await p.render({canvasContext:g,viewport:view}).promise
   let data=g.getImageData(0,0,canvas.width,canvas.height).data
   for(let k=0;k<data.length;k+=4){if(data[k]>180&&data[k+1]<100)red++;if(data[k]<100&&data[k+1]<100&&data[k+2]<100)dark++}
  }
  let pdfFile=new File([converted.blob],'test.pdf')
  const back=await run(pdfFile),book=await JSZip.loadAsync(back.blob)
  const content=await book.file('word/document.xml').async('string')
  let exact=await run(pdfFile,'layout'),pics=await JSZip.loadAsync(exact.blob)
  const mixed=await PDFLib.PDFDocument.load(await converted.blob.arrayBuffer())
  const scan=mixed.addPage([595,842])
  scan.drawImage(await mixed.embedJpg(await pics.file('word/media/page1.jpg').async('uint8array')),{x:0,y:0,width:595,height:842})
  const third=await run(new File([await mixed.save()],'mixed.pdf'))
  const mixedBook=await JSZip.loadAsync(third.blob)
  const mixedText=await mixedBook.file('word/document.xml').async('string')
  const fallback=mixedText.includes('中文测试')&&mixedText.includes('r:embed="img3"')&&!!mixedBook.file('word/media/page3.jpg')&&!mixedBook.file('word/media/page1.jpg')
  return {dark,fallback,target:converted.name,reverse:back.name,texts,red,editable:content.includes('中文测试')&&content.includes('TableCell'),images:Object.keys(pics.files).filter(x=>x.endsWith('.jpg')).length}
 })
 console.log('Word check:',JSON.stringify(result))
 assert.equal(result.target,'report.pdf');assert.equal(result.reverse,'test.docx')
 assert.equal(result.texts.length,2);assert(result.red>2000);assert(result.editable);assert.equal(result.images,2);assert(result.dark>100);assert(result.fallback)
}finally{if(browser)await browser.close();server.close()}
