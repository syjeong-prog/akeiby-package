// Dieline PDF -> geometry (mm, top-left origin) + panel detection. Works in browser and node.
(function(root){
const PT=25.4/72;
async function readDieline(pdfjsLib,data){
  const doc=await pdfjsLib.getDocument({data,disableFontFace:true,useSystemFonts:false}).promise;
  const page=await doc.getPage(1);
  const vp=page.getViewport({scale:1});
  const ops=await page.getOperatorList();
  const O=pdfjsLib.OPS;
  let ctm=vp.transform.slice();   // pdf -> viewport(top-left, pt)
  const stack=[];let col='#000000',dash=false,fcol='#000000';const fills=[];
  const segs=[];let cur=[];
  const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
  const ap=(x,y)=>[(ctm[0]*x+ctm[2]*y+ctm[4])*PT,(ctm[1]*x+ctm[3]*y+ctm[5])*PT];
  const hex=a=>{ if(typeof a[0]==='string') return a[0]; const h=v=>('0'+Math.round(v).toString(16)).slice(-2); return '#'+h(a[0])+h(a[1])+h(a[2]); };
  for(let i=0;i<ops.fnArray.length;i++){
    const fn=ops.fnArray[i],a=ops.argsArray[i];
    if(fn===O.save) stack.push([ctm.slice(),col,dash,fcol]);
    else if(fn===O.restore){const s=stack.pop(); if(s){ctm=s[0];col=s[1];dash=s[2];fcol=s[3];}}
    else if(fn===O.setDash) dash=!!(a[0]&&a[0].length&&a[0].some(v=>v>0));
    else if(fn===O.transform) ctm=mul(ctm,a);
    else if(fn===O.setStrokeRGBColor) col=hex(a);
    else if(fn===O.setFillRGBColor) fcol=hex(a);
    else if(fn===O.constructPath){
      const sub=a[0],ar=a[1];let k=0;let p0=null,st=null;
      for(const s of sub){
        if(s===O.moveTo){p0=ap(ar[k],ar[k+1]);st=p0;k+=2;}
        else if(s===O.lineTo){const p=ap(ar[k],ar[k+1]);cur.push({t:'L',p:[p0,p]});p0=p;k+=2;}
        else if(s===O.curveTo){const c1=ap(ar[k],ar[k+1]),c2=ap(ar[k+2],ar[k+3]),p=ap(ar[k+4],ar[k+5]);cur.push({t:'C',p:[p0,c1,c2,p]});p0=p;k+=6;}
        else if(s===O.curveTo2){const c2=ap(ar[k],ar[k+1]),p=ap(ar[k+2],ar[k+3]);cur.push({t:'C',p:[p0,p0,c2,p]});p0=p;k+=4;}
        else if(s===O.curveTo3){const c1=ap(ar[k],ar[k+1]),p=ap(ar[k+2],ar[k+3]);cur.push({t:'C',p:[p0,c1,p,p]});p0=p;k+=4;}
        else if(s===O.closePath){if(p0&&st)cur.push({t:'L',p:[p0,st]});p0=st;}
        else if(s===O.rectangle){const x=ar[k],y=ar[k+1],w=ar[k+2],h=ar[k+3];const q=[ap(x,y),ap(x+w,y),ap(x+w,y+h),ap(x,y+h)];for(let j=0;j<4;j++)cur.push({t:'L',p:[q[j],q[(j+1)%4]]});k+=4;}
      }
    }
    else if(fn===O.stroke||fn===O.closeStroke||fn===O.fillStroke||fn===O.eoFillStroke||fn===O.closeFillStroke||fn===O.closeEOFillStroke){ for(const s of cur){s.col=col;s.dash=dash;segs.push(s);} cur=[]; }
    else if(fn===O.fill||fn===O.eoFill){ if(cur.length) fills.push({segs:cur,col:fcol}); cur=[]; }
    else if(fn===O.endPath){cur=[];}
  }
  // 일러스트레이터에서 '선 윤곽선 만들기'를 한 칼선: 선이 아니라 가는 면(fill)으로 들어옴 → 다시 선으로 바꿈
  if(segs.length<8&&fills.length>=8) for(const f of fills){
    const pts=f.segs.flatMap(s=>s.p);
    const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),w=x1-x0,h=y1-y0;
    if(Math.max(w,h)>1.2&&Math.min(w,h)<0.8){   // 가는 막대 하나 = 직선 하나 (가운데 선)
      const p=w>h?[[x0,(y0+y1)/2],[x1,(y0+y1)/2]]:[[(x0+x1)/2,y0],[(x0+x1)/2,y1]];
      segs.push({t:'L',p,col:f.col,dash:false,outl:true});
    } else {   // 윤곽선 테두리: 같은 선의 양쪽 테두리(가로·세로 직선 쌍)는 가운데 선 하나로, 짧은 끝마무리 조각은 버림
      const ss=f.segs.filter(s=>Math.hypot(s.p[s.p.length-1][0]-s.p[0][0],s.p[s.p.length-1][1]-s.p[0][1])>0.6);
      const ax=s=>s.t!=='L'?null:Math.abs(s.p[0][0]-s.p[1][0])<0.05?'v':Math.abs(s.p[0][1]-s.p[1][1])<0.05?'h':null;
      const used=new Set();
      for(let i=0;i<ss.length;i++){ if(used.has(i)) continue; const s=ss[i],k=ax(s);
        if(k){ const c=k==='v'?0:1,o=1-c, lo=Math.min(s.p[0][o],s.p[1][o]),hi=Math.max(s.p[0][o],s.p[1][o]);
          let best=-1;
          for(let j=i+1;j<ss.length;j++){ if(used.has(j)||ax(ss[j])!==k) continue; const t=ss[j],off=Math.abs(t.p[0][c]-s.p[0][c]),l2=Math.min(t.p[0][o],t.p[1][o]),h2=Math.max(t.p[0][o],t.p[1][o]);
            if(off>0.02&&off<0.8&&Math.min(hi,h2)-Math.max(lo,l2)>Math.min(hi-lo,h2-l2)*0.6){best=j;break;} }
          if(best>=0){ const t=ss[best]; used.add(best); const m=(s.p[0][c]+t.p[0][c])/2, l2=Math.min(lo,t.p[0][o],t.p[1][o]), h2=Math.max(hi,t.p[0][o],t.p[1][o]);
            const P=(u,v)=>c===0?[u,v]:[v,u]; segs.push({t:'L',p:[P(m,l2),P(m,h2)],col:f.col,dash:false,outl:true}); continue; }
        }
        segs.push({...s,col:f.col,dash:false,outl:true});
      }
    }
  }
  return {pageW:vp.width*PT,pageH:vp.height*PT,segs};
}
function isMag(h){const r=parseInt(h.substr(1,2),16),g=parseInt(h.substr(3,2),16),b=parseInt(h.substr(5,2),16);return r>170&&g<90&&b>80&&b<220;}
function isRed(h){const r=parseInt(h.substr(1,2),16),g=parseInt(h.substr(3,2),16),b=parseInt(h.substr(5,2),16);return r>150&&g<110&&b<110;}
function analyze(g0,hint){
  let g=g0;
  // dieline drawn in M100 (magenta): use only those lines; dashed = crease, solid = cut
  const mag=g.segs.filter(s=>isMag(s.col));
  const magMode=mag.length>=8;
  g={...g,segs:(magMode?mag:g.segs).map(s=>({...s,crease:magMode?!!s.dash:isRed(s.col)}))};
  const tol=0.4;
  const L=g.segs.filter(s=>s.t==='L').map(s=>({x1:s.p[0][0],y1:s.p[0][1],x2:s.p[1][0],y2:s.p[1][1],col:s.col,crease:s.crease}));
  const V=L.filter(s=>Math.abs(s.x1-s.x2)<tol).map(s=>({x:(s.x1+s.x2)/2,y0:Math.min(s.y1,s.y2),y1:Math.max(s.y1,s.y2),col:s.col,crease:s.crease}));
  const Hs=L.filter(s=>Math.abs(s.y1-s.y2)<tol).map(s=>({y:(s.y1+s.y2)/2,x0:Math.min(s.x1,s.x2),x1:Math.max(s.x1,s.x2),col:s.col,crease:s.crease}));
  // merge collinear vertical pieces
  const merge=(arr,key,a,b)=>{const m=[];arr.sort((p,q)=>(Math.abs(p[key]-q[key])<tol?0:p[key]-q[key])||(p.crease-q.crease)||p[a]-q[a]);for(const s of arr){const l=m[m.length-1];if(l&&Math.abs(l[key]-s[key])<tol&&l.red===!!s.crease&&(s[a]<l[b]-0.05||(s[a]>l[b]+0.05&&s[a]<=l[b]+6))){l[b]=Math.max(l[b],s[b]);}else m.push({...s,red:!!s.crease});}return m;};
  let VM=merge(V,'x','y0','y1'),HM=merge(Hs,'y','x0','x1');
  // drop a frame drawn around the whole sheet (page border / title block)
  // 진짜 테두리는 끝에서 끝까지 이어짐. 길쭉한 상자의 풀칠 날개·바깥 옆면 선(전체의 88~91%)은 테두리가 아님
  const allX=L.flatMap(s=>[s.x1,s.x2]),allY=L.flatMap(s=>[s.y1,s.y2]);
  const fx0=Math.min(...allX),fx1=Math.max(...allX),fy0=Math.min(...allY),fy1=Math.max(...allY);
  const isFrameV=v=>(Math.abs(v.x-fx0)<1||Math.abs(v.x-fx1)<1)&&v.y1-v.y0>(fy1-fy0)*0.97;
  const isFrameH=h=>(Math.abs(h.y-fy0)<1||Math.abs(h.y-fy1)<1)&&h.x1-h.x0>(fx1-fx0)*0.97;
  const frame=VM.filter(isFrameV).length>=2||HM.filter(isFrameH).length>=2;
  if(frame){VM=VM.filter(v=>!isFrameV(v));HM=HM.filter(h=>!isFrameH(h));}
  const inFrame=p=>!frame||(p[0]>fx0+1&&p[0]<fx1-1&&p[1]>fy0+1&&p[1]<fy1-1);
  g={...g,segs:g.segs.filter(s=>s.p.every(inFrame)||!s.p.every(p=>Math.abs(p[0]-fx0)<1||Math.abs(p[0]-fx1)<1||Math.abs(p[1]-fy0)<1||Math.abs(p[1]-fy1)<1))};
  // panel edges: prefer the long crease (red) verticals, which only the body has
  const reds=VM.filter(v=>v.red&&v.y1-v.y0>30);
  let body,H,T0=null;
  if(reds.length){
    H=median(reds.map(v=>v.y1-v.y0).filter(l=>l>Math.max(...reds.map(r=>r.y1-r.y0))*0.9));
    const t0=median(reds.filter(v=>Math.abs((v.y1-v.y0)-H)<3).map(v=>v.y0));
    body=VM.filter(v=>v.y0<=t0+3&&v.y1>=t0+H-3&&v.y1-v.y0<H*1.6);T0=t0;
  } else {
    const maxL=Math.max(...VM.map(v=>v.y1-v.y0));
    body=VM.filter(v=>v.y1-v.y0>maxL*0.8);
    H=median(body.map(v=>v.y1-v.y0));
    body=body.filter(v=>Math.abs((v.y1-v.y0)-H)<3||v.y1-v.y0>H);
  }
  // 접는 선이 점선으로 구분되지 않은 칼선: 가장 긴 선(뚜껑·꽂음 날개 옆선)만 골라 면을 하나만 찾는 일이 생김
  // → 여러 세로선이 함께 걸치는 높이(본체)를 찾음: 그 구간을 덮는 세로선이 가장 많은 것
  if(!reds.length){
    const nx=new Set(body.map(v=>Math.round(v.x))).size;
    if(nx<4){
      const longs=VM.filter(v=>v.y1-v.y0>15);let best=null;
      for(const c of longs){
        const Lc=c.y1-c.y0,t=c.y0;
        const cov=new Set(longs.filter(v=>v.y0<=t+1.5&&v.y1>=t+Lc-1.5).map(v=>Math.round(v.x))).size;
        // 본체 위아래 끝에는 가로선(접는 선)이 여러 면에 걸쳐 있음: 그 길이를 점수에 크게 반영 (풀칠 날개 끝선 같은 건 가로선이 없음)
        const hl=y=>HM.filter(h=>Math.abs(h.y-y)<1.5).reduce((s,h)=>s+h.x1-h.x0,0);
        const sc=cov*10+hl(t)+hl(t+Lc);
        if(!best||sc>best.sc||(sc===best.sc&&Lc>best.L))best={sc,L:Lc,t,cov};
      }
      if(best&&best.cov>=4){H=best.L;T0=best.t;body=VM.filter(v=>v.y0<=T0+1.5&&v.y1>=T0+H-1.5);}
    }
  }
  const top=T0!=null?T0:median(body.map(v=>v.y0)),bot=top+H;
  let xs=[...new Set(body.map(v=>Math.round(v.x*10)/10))].sort((a,b)=>a-b);
  // collapse near-duplicates (<1.5mm)
  const X=[];for(const x of xs){if(!X.length||x-X[X.length-1]>1.5)X.push(x);}
  const cols=[];for(let i=0;i<X.length-1;i++)cols.push({x0:X[i],x1:X[i+1],w:X[i+1]-X[i]});
  // glue flap: the outermost columns narrower than 30mm not fitting W/D pattern -> detect slanted glue flap (left of first x)
  const segX=g.segs.flatMap(s=>s.p.map(p=>p[0])),segY=g.segs.flatMap(s=>s.p.map(p=>p[1]));
  const bbox={x0:Math.min(...segX),x1:Math.max(...segX),y0:Math.min(...segY),y1:Math.max(...segY)};
  // classify widths
  const ws=cols.map(c=>c.w).sort((a,b)=>b-a);
  const Wd=ws[0];
  let Dd=(cols.map(c=>c.w).filter(w=>w<Wd*0.9).sort((a,b)=>b-a)[0]||Wd);
  const warn=[];if(hint){for(const [k,v] of [['W',Wd],['D',Dd],['H',H]]){if(Math.abs(hint[k]-v)>2)warn.push(`파일명 ${k}=${hint[k]}mm, 칼선 실측 ${v.toFixed(1)}mm`);}}
    if(hint){ const rs=[hint.W/Wd,hint.D/Dd,hint.H/H], r=rs.reduce((p,q)=>p+q)/3;
    if(Math.abs(r-1)>0.08&&rs.every(x=>Math.abs(x/r-1)<0.05)){ warn.length=0; warn.push(`칼선이 실제 크기의 ${Math.round(100/r)}%로 줄어서 저장돼 있어요 (파일명 ${hint.W}×${hint.D}×${hint.H}mm, 칼선 ${Wd.toFixed(1)}×${Dd.toFixed(1)}×${H.toFixed(1)}mm). 일러스트에서 대지를 키워 100% 크기로 다시 저장해 넣어 주세요. 이대로 내보내면 인쇄 파일도 줄어든 크기로 나와요`); warn.scaled=r; }}
  for(const c of cols){c.kind=Math.abs(c.w-Wd)<3?'W':Math.abs(c.w-Dd)<3?'D':'other';}
  // flaps above/below: geometry in column x-range beyond body
  for(const c of cols){
    const inCol=g.segs.filter(s=>{const xs=s.p.map(p=>p[0]),m=(Math.min(...xs)+Math.max(...xs))/2;return m>c.x0+0.5&&m<c.x1-0.5;});
    const ys=inCol.flatMap(s=>s.p.map(p=>p[1]));
    c.above=Math.max(0,top-Math.min(top,...ys));c.below=Math.max(0,Math.max(bot,...ys)-bot);
  }
  // roles: wide panels alternating; the wide panel with the larger 'above' gets the lid
  let wide=cols.filter(c=>c.kind==='W'),narrow=cols.filter(c=>c.kind==='D');
  let front=null,back=null;
  if(cols.length===4){
    // 면 4개: 뒷면·옆면·앞면·옆면 순서로 번갈아 있음. 정육면체처럼 가로=깊이여도 순서로 정함
    const pa=cols[0].w+cols[2].w>=cols[1].w+cols[3].w-0.5?[0,2]:[1,3];
    back=cols[pa[0]];front=cols[pa[1]];
    for(const c of cols)c.kind=(c===back||c===front)?'W':'D';
    wide=[back,front];narrow=cols.filter(c=>c.kind==='D');
    // 옆면 폭이 앞뒤 폭과 비슷한 상자(예: 28×26): 깊이는 옆면 폭으로
    if(narrow.length&&Dd===Wd)Dd=narrow.reduce((s,c)=>s+c.w,0)/narrow.length;
  } else if(wide.length>=2){
    // front = wide panel whose top flap is a lid (above ~ D + tongue); tuck lid usually on back in reverse tuck. Default: second wide panel = front
    front=wide[1];back=wide[0];
  } else if(wide.length===1){front=wide[0];}
  // 뚜껑(윗면 판)이 붙어 있는 넓은 면 = 앞면
  if(front&&back&&back.above>Math.max(front.above+1,Dd*0.8)){const t=front;front=back;back=t;}
  if(front)front.role='front';if(back)back.role='back';
  if(front){const i=cols.indexOf(front);const r=cols[i+1],l=cols[i-1];if(r&&r.kind==='D')r.role='right';if(l&&l.kind==='D')l.role='left';}
  for(const c of narrow){if(!c.role)c.role=cols.some(x=>x.role==='left')&&!cols.some(x=>x.role==='right')?'right':cols.some(x=>x.role==='right')&&!cols.some(x=>x.role==='left')?'left':c.x0<(front?front.x0:0)?'left':'right';}
  for(const c of cols){if(!c.role)c.role='glue';}
  // lid / bottom panels (W x D) attached to the wide panel that has flaps above/below
  const lidOn=wide.slice().sort((a,b)=>b.above-a.above)[0];
  const botOn=wide.slice().sort((a,b)=>b.below-a.below)[0];
  const lid=lidOn&&lidOn.above>Dd*0.8?{x0:lidOn.x0,x1:lidOn.x1,y0:top-Dd,y1:top,on:lidOn.role}:null;
  const bottom=botOn&&botOn.below>Dd*0.8?{x0:botOn.x0,x1:botOn.x1,y0:bot,y1:bot+Dd,on:botOn.role}:null;
  return {segs:g.segs,magMode,warn,W:Wd,D:Dd,H,top,bot,cols,lid,bottom,bbox,pageW:g.pageW,pageH:g.pageH};
}
// 눕혀 그린 칼선(접는 선이 가로): 시계 방향으로 90° 세운 도형
function rotateGeom(g){return {pageW:g.pageH,pageH:g.pageW,segs:g.segs.map(s=>({...s,p:s.p.map(([x,y])=>[g.pageH-y,x])}))};}
// 넓은 면·옆면이 번갈아 4개 (풀칠 날개 칸이 하나 더 있어도 됨)
function isWrap(a){const w=a.cols.map(c=>c.w);if(w.length<4||w.length>5)return false;for(let i=0;i+3<w.length;i++)if(Math.abs(w[i]-w[i+2])<3&&Math.abs(w[i+1]-w[i+3])<3)return true;return false;}
// 그대로는 면 4개가 안 나오고 세웠을 때만 나오면 누운 칼선
function isLying(g){try{if(isWrap(analyze(g)))return false;}catch(e){}try{return isWrap(analyze(rotateGeom(g)));}catch(e){return false;}}
// 파일명 치수 순서가 달라도(예: 355×25×10) 같은 세 숫자면 실측 순서로 맞춤
function matchHint(h,a){if(!h)return h;const k=['W','D','H'],s=o=>k.map(x=>o[x]).sort((p,q)=>p-q),x=s(h),y=s(a);return x.every((v,i)=>Math.abs(v-y[i])<=2)?{W:a.W,D:a.D,H:a.H}:h;}
// 가로 배치: 누운 칼선을 돌리지 않고 읽음. 세워서 분석한 결과를 누운 좌표로 옮김 (면 = 위에서 아래로 쌓인 가로 띠)
// 면마다 y0·y1이 따로 있고, above/below는 왼쪽/오른쪽 끝 날개, lid/bottom은 왼쪽/오른쪽 끝 판
function analyzeLying(g,hint){
  const u=analyze(rotateGeom(g)),P=g.pageH,box=z=>z&&({...z,x0:z.y0,x1:z.y1,y0:P-z.x1,y1:P-z.x0});
  const h=matchHint(hint,u),up=h===hint&&hint?analyze(rotateGeom(g),hint):u;
  const cols=up.cols.map(c=>({...c,x0:up.top,x1:up.bot,y0:P-c.x1,y1:P-c.x0})).reverse();
  return {...up,lay:true,P,segs:up.segs.map(s=>({...s,p:s.p.map(([x,y])=>[y,P-x])})),cols,lid:box(up.lid),bottom:box(up.bottom),
    bbox:{x0:up.bbox.y0,x1:up.bbox.y1,y0:P-up.bbox.x1,y1:P-up.bbox.x0},W:up.H,H:up.W,top:Math.min(...cols.map(c=>c.y0)),bot:Math.max(...cols.map(c=>c.y1)),pageW:g.pageW,pageH:g.pageH};
}
// PDF 첫 쪽 내용을 시계 방향으로 90° 돌려 다시 저장 (인쇄 파일에 들어가는 칼선도 같이 서야 함)
async function rotatePdf(PDFLib,bytes,turn=90){
  const doc=await PDFLib.PDFDocument.load(bytes),pg=doc.getPage(0),b=pg.getCropBox();
  const r=(((pg.getRotation().angle+turn)%360)+360)%360,{x,y,width:w,height:h}=b;
  const m=r===90?[0,-1,1,0,-y,x+w]:r===180?[-1,0,0,-1,x+w,y+h]:r===270?[0,1,-1,0,y+h,-x]:[1,0,0,1,-x,-y];
  const W=r%180?h:w,H=r%180?w:h,cx=doc.context;
  const st=cx.register(cx.contentStream([PDFLib.pushGraphicsState(),PDFLib.concatTransformationMatrix(...m)])),en=cx.register(cx.contentStream([PDFLib.popGraphicsState()]));
  pg.node.normalize();pg.node.wrapContentStreams(st,en);
  pg.setRotation(PDFLib.degrees(0));
  pg.setMediaBox(0,0,W,H);pg.setCropBox(0,0,W,H);pg.setBleedBox(0,0,W,H);pg.setTrimBox(0,0,W,H);pg.setArtBox(0,0,W,H);
  return doc.save();
}
function median(a){const s=a.slice().sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:0;}
function dimsFromName(n){const m=/(\d+(?:\.\d+)?)\s*[x×*_\-]\s*(\d+(?:\.\d+)?)\s*[x×*_\-]\s*(\d+(?:\.\d+)?)\s*mm/i.exec(n||'');return m?{W:+m[1],D:+m[2],H:+m[3]}:null;}
const api={readDieline,analyze,analyzeLying,isLying,matchHint,rotatePdf,dimsFromName,isRed,isMag};
if(typeof module!=='undefined')module.exports=api;else root.Dieline=api;
})(this);
