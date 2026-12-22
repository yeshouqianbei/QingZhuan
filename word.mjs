// Browser-only PDF and Word conversion. Libraries are loaded from the current site.
const xml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const ns='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels=items=>head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.join('')+'</Relationships>'
const wordType='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
function textParagraphs(content,viewport,lib){
  const rows=[]
  for(const item of content.items){
    if(!item.str?.trim())continue
    const m=lib.Util.transform(viewport.transform,item.transform)
    const x=m[4],y=m[5],size=Math.hypot(m[2],m[3])||11
    const last=rows.at(-1)
    if(!last||Math.abs(last.y-y)>Math.max(2,size*.32))rows.push({y,parts:[]})
    rows.at(-1).parts.push({x,end:x+item.width,size,s:item.str,bold:/bold|black/i.test(content.styles[item.fontName]?.fontFamily||'')})
  }
  return rows.map(row=>{
    let prev,parts=[]
    for(const t of row.parts){
      const sz=Math.max(14,Math.min(64,Math.round(t.size*1.85)))
      const gap=prev?t.x-prev.end:0
      const separator=gap>t.size*1.6?'<w:tab/>':gap>t.size*.14?'<w:t xml:space="preserve"> </w:t>':''
      parts.push('<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="宋体"/>'+(t.bold?'<w:b/>':'')+'<w:sz w:val="'+sz+'"/></w:rPr>'+separator+'<w:t xml:space="preserve">'+xml(t.s)+'</w:t></w:r>')
      prev=t
    }
    return '<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>'+parts.join('')+'</w:p>'
  }).join('')
}
function picture(i,w,h){
 const size='cx="'+Math.round(w*12700)+'" cy="'+Math.round(h*12700)+'"'
 return '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent '+size+'/><wp:docPr id="'+i+'" name="Page '+i+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+i+'" name="page'+i+'.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img'+i+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+size+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
}
function jpeg(c){
 return new Promise((yes,no)=>c.toBlob(b=>b?yes(b):no(Error('页面过大，请拆分文件后重试')),'image/jpeg',.94))
}
export async function pdfToWord(doc,lib,mode,progress){
 const archive=new JSZip(),links=[],blocks=[]
 let total=0,imageCount=0
 archive.file('[Content_Types].xml',head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 archive.file('_rels/.rels',rels(['<Relationship Id="rId1" Type="'+ns+'/officeDocument" Target="word/document.xml"/>']))
 for(let i=1;i<=doc.numPages;i++){
   progress('正在转换第 '+i+' / '+doc.numPages+' 页')
   const p=await doc.getPage(i),base=p.getViewport({scale:1})
   let body=''
   if(mode!=='layout')body=textParagraphs(await p.getTextContent(),base,lib)
   const k=Math.min(1,1440/Math.max(base.width,base.height))
   const w=Math.max(144,base.width*k),h=Math.max(144,base.height*k),margin=body?24:5
   if(!body){
    imageCount++
    const vp=p.getViewport({scale:Math.min(2.2,3000/Math.max(base.width,base.height))})
    const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height)
    await p.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise
    const blob=await jpeg(cv);cv.width=cv.height=1
    if((total+=blob.size)>220*1024*1024)throw Error('Word 图片超过 220 MB，请分段转换')
    const path='media/page'+i+'.jpg'
    archive.file('word/'+path,await blob.arrayBuffer())
    links.push('<Relationship Id="img'+i+'" Type="'+ns+'/image" Target="'+path+'"/>')
    const factor=Math.min((w-2*margin-2)/base.width,(h-2*margin-25)/base.height)
    body=picture(i,base.width*factor,base.height*factor)
   }
   const m=margin*20
   const sect='<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="'+Math.round(w*20)+'" w:h="'+Math.round(h*20)+'" w:orient="'+(w>h?'landscape':'portrait')+'"/><w:pgMar w:top="'+m+'" w:right="'+m+'" w:bottom="'+m+'" w:left="'+m+'" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
   if(i<doc.numPages){const cut=body.lastIndexOf('</w:pPr>');body=body.slice(0,cut)+sect+body.slice(cut)}
   else body+=sect
   blocks.push(body);p.cleanup()
 }
 archive.file('word/document.xml',head+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="'+ns+'" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+blocks.join('')+'</w:body></w:document>')
 archive.file('word/_rels/document.xml.rels',rels(links))
 progress('正在生成 Word 文件…')
 return {blob:await archive.generateAsync({type:'blob',mimeType:wordType,compression:'DEFLATE',compressionOptions:{level:3}}),imageCount}
}

// Add a searchable, invisible Unicode layer over each rendered page.
function textLayer(pdf){
 const {PDFName, PDFString}=PDFLib,ctx=pdf.context
 const descriptor=ctx.register(ctx.obj({Type:'FontDescriptor',FontName:'STSong-Light',Flags:4,FontBBox:[-250,-250,1100,1100],Ascent:880,Descent:-120,CapHeight:700,ItalicAngle:0,StemV:80}))
 const descendant=ctx.register(ctx.obj({Type:'Font',Subtype:'CIDFontType0',BaseFont:'STSong-Light',CIDSystemInfo:{Registry:PDFString.of('Adobe'),Ordering:PDFString.of('Identity'),Supplement:0},FontDescriptor:descriptor,DW:1000}))
 const cmap=ctx.register(ctx.flateStream('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /TextUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n2 beginbfrange\n<0000> <D7FF> <0000>\n<E000> <FFFF> <E000>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend end'))
 const font=ctx.register(ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:'STSong-Light',Encoding:'Identity-H',DescendantFonts:[descendant],ToUnicode:cmap}))
 return (page,lines,top,bottom,sx,sy,ph,offset)=>{
  page.node.setFontDictionary(PDFName.of('SearchText'),font)
  let ops='q\nBT\n3 Tr\n'
  for(let l of lines){
   const mid=l.y+l.h/2
   if(mid<top||mid>=bottom)continue
   let value=l.value.replace(/[\x00-\x1f\ud800-\udfff]/g,' ')
   if(!value.trim())continue
   let hex='';for(let i=0;i<value.length;i++)hex+=value.charCodeAt(i).toString(16).padStart(4,'0')
   const size=Math.max(1,l.h*sy*.8),stretch=Math.max(.001,l.w*sx/value.length/size)
   ops+='/SearchText '+size.toFixed(3)+' Tf '+stretch.toFixed(4)+' 0 0 1 '+(l.x*sx).toFixed(2)+' '+(ph-offset-(l.y-top+.82*l.h)*sy).toFixed(2)+' Tm <'+hex+'> Tj\n'
  }
  page.node.addContentStream(ctx.register(ctx.flateStream(ops+'ET\nQ\n')))
 }
}
function readLines(section){
 const doc=section.ownerDocument,root=section.getBoundingClientRect(),tw=doc.createTreeWalker(section,4)
 let lines=[],node
 while((node=tw.nextNode())){
   const value=node.nodeValue
   if(!value.trim()||node.parentElement.closest('style,script,svg'))continue
   const range=doc.createRange();range.selectNodeContents(node)
   const rects=[...range.getClientRects()].filter(r=>r.height&&r.width)
   if(!rects.length)continue
   let start=0
   for(let i=0;i<rects.length&&start<value.length;i++){
     let end=value.length,rect=rects[i]
     if(i<rects.length-1){
       let lo=start+1,hi=end
       while(lo<hi){let m=Math.ceil((lo+hi)/2);range.setStart(node,start);range.setEnd(node,m)
        if(range.getBoundingClientRect().bottom<=rect.bottom+1)lo=m;else hi=m-1}
       end=lo
     }
     lines.push({x:rect.left-root.left,y:rect.top-root.top,h:rect.height,w:rect.width,value:value.slice(start,end)})
     start=end
   }
 }
 return lines
}
export async function wordToPDF(file,progress){
 const frame=document.createElement('iframe')
 frame.setAttribute('sandbox','allow-same-origin')
 frame.setAttribute('aria-hidden','true')
 frame.style.cssText='position:fixed;left:-15000px;top:0;width:1500px;height:1200px;border:0;pointer-events:none'
 const ready=new Promise(resolve=>frame.onload=resolve)
 frame.srcdoc='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';img-src data: blob:;font-src data: blob:;frame-src \'self\' about:"><body style="margin:0"><div id="pages"></div></body>'
 document.body.appendChild(frame)
 try{
  await ready
  const inner=frame.contentDocument,root=inner.getElementById('pages')
  progress('正在排版 Word 文档…')
  await docx.renderAsync(await file.arrayBuffer(),root,inner.head,{inWrapper:true,breakPages:true,ignoreLastRenderedPageBreak:false,renderAltChunks:false,useBase64URL:true,renderHeaders:true,renderFooters:true,ignoreFonts:false})
  await inner.fonts.ready
  await Promise.all([...inner.images].map(im=>im.decode().catch(()=>{})))
  // Some Word section breaks produce consecutive article elements inside a single page.
  for(const section of root.querySelectorAll('section.docx')){
    const articles=[...section.querySelectorAll(':scope > article')]
    if(articles.length>1){
      for(const article of articles){
        const copy=section.cloneNode(false)
        for(const node of section.children)if(node===article||node.tagName!=='ARTICLE')copy.append(node.cloneNode(true))
        section.before(copy)
      }
      section.remove()
    }
  }
  // Normalize embedded images to same-origin raster data for the canvas renderer.
  for(const img of [...root.querySelectorAll('img')]){
    try{
      await img.decode()
      let w=img.naturalWidth,h=img.naturalHeight
      const k=Math.min(1,3200/Math.max(w,h)),pic=inner.createElement('canvas')
      pic.width=Math.max(1,Math.round(w*k));pic.height=Math.max(1,Math.round(h*k))
      pic.getContext('2d').drawImage(img,0,0,pic.width,pic.height)
      const marker=inner.createElement('span'),bounds=img.getBoundingClientRect()
      marker.style.cssText=img.style.cssText
      marker.style.display='inline-block'
      marker.style.width=(bounds.width||w)+'px';marker.style.height=(bounds.height||h)+'px'
      marker.style.background='url("'+pic.toDataURL('image/png')+'") center/100% 100% no-repeat'
      marker.className='rendered-figure'
      img.replaceWith(marker);pic.width=pic.height=1
    }catch{throw Error('文档图片无法解码，请将图片转为 PNG 或 JPG 后重试')}
  }
  const sections=[...root.querySelectorAll('section.docx')]
  if(!sections.length)throw Error('无法识别 Word 页面，请确认是有效的 DOCX 文件')
  const pdf=await PDFLib.PDFDocument.create(),overlay=textLayer(pdf)
  let total=0
  for(const [i,section] of sections.entries()){
   section.style.cssText+=';box-shadow:none!important;background-color:white;overflow:visible'
   const style=inner.defaultView.getComputedStyle(section)
   const width=section.getBoundingClientRect().width,ph=parseFloat(style.minHeight)||width*1.414
   const height=Math.max(section.scrollHeight,section.getBoundingClientRect().height)
   const lines=readLines(section),bounds=section.getBoundingClientRect()
   console.log('Render:',width,height,ph,JSON.stringify(lines.slice(0,6)));const obstacles=lines.map(l=>[l.y,l.y+l.h])
   for(let el of section.querySelectorAll('.rendered-figure,tr,svg')){
     const r=el.getBoundingClientRect();obstacles.push([r.top-bounds.top,r.bottom-bounds.top])
   }
   const scale=Math.min(2,2800/width,3600/ph)
   let y=0,part=0
   while(y<height-1){
    progress('生成 PDF · 第 '+(pdf.getPageCount()+1)+' 页')
    const offset=part?Math.min(42,ph*.06):0
    let stop=Math.min(y+ph-offset,height)
    if(height-stop>2){
     stop-=Math.min(32,ph*.05)
     for(let step=0;step<10;step++){
       let next=stop
       for(let [a,b] of obstacles)if(a<stop&&b>stop&&a>y+ph*.38)next=Math.min(next,a)
       if(next===stop)break
       stop=next
     }
    }else stop=height
    if(stop<=y||!Number.isFinite(stop)||pdf.getPageCount()>400)throw Error('文档页面过长，请拆分后转换')
    const cv=await html2canvas(section,{x:0,y,width,height:stop-y,scale,windowWidth:1500,windowHeight:1200,logging:false,backgroundColor:'#fff',useCORS:false,allowTaint:false,imageTimeout:8000})
    const blob=await jpeg(cv)
    if((total+=blob.size)>200*1024*1024)throw Error('文档过大，请拆分后转换')
    const img=await pdf.embedJpg(await blob.arrayBuffer()),page=pdf.addPage([width*.75,ph*.75])
    page.drawImage(img,{x:0,y:(ph-offset-(stop-y))*.75,width:width*.75,height:(stop-y)*.75})
    overlay(page,lines,y,stop,.75,.75,ph*.75,offset*.75)
    cv.width=cv.height=1;y=stop;part++
   }
  }
  progress('正在保存 PDF…')
  return new Blob([await pdf.save()],{type:'application/pdf'})
 }finally{frame.remove()}
}
