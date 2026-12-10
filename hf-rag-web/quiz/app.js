import {gradeCode, chapterPassed} from './core.mjs';
import {h, labs, runLab, codeCards, initLabs} from './labs.mjs';

const app = document.querySelector('#app');
const dialog = document.querySelector('#source-dialog');
const figureDialog = document.querySelector('#figure-dialog');
let course, state, storageKey, storageOK = true, view = 'overview';
let feedback = {}, hints = {}, toastTimer;
const learningViews = ['lesson','capstone','conclusion'];
const N = () => course.bank.chapters.length, last = () => course.bank.chapters.at(-1).id;
const record = id => state.chapters[id] ||= {runs:{}, responses:{}, drafts:{}, sourceRead:false};
const passed = c => chapterPassed(c, state.chapters[c.id], labs[c.id].required);
const chapterQuizzes = c => c.concepts.flatMap(section=>section.quizzes);
const capstoneQuestions = () => course.bank.capstone.questions;
const capstonePassed = () => capstoneQuestions().filter(q=>state.capstone[q.id]?.passed);
function fresh() {
  return {version:course.version, learnerId:crypto.randomUUID(), active:'01', resumeView:null, slidePos:{}, chapters:{}, capstone:{}, savedAt:null};
}
function toast(message) {
  const t=document.querySelector('#toast');t.textContent=message;t.classList.add('visible');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('visible'),4000);
}
function save() {
  state.savedAt=new Date().toISOString();
  try {localStorage.setItem(storageKey,JSON.stringify(state));storageOK=true;}
  catch {storageOK=false;toast('브라우저 저장을 사용할 수 없습니다.');}
}
function validState(input, {importing=false}={}) {
  if(input.version!==course.version) throw Error('자료 버전이 다릅니다. 같은 버전의 결과 파일을 선택하세요.');
  if(typeof input.learnerId!=='string'||!input.chapters||typeof input.chapters!=='object') throw Error('실습 결과 파일 형식이 아닙니다.');
  const clean=fresh();clean.learnerId=input.learnerId.slice(0,100);
  for(const c of course.bank.chapters){
    const index=input.slidePos?.[c.id];
    if(Number.isSafeInteger(index)&&index>=0)clean.slidePos[c.id]=index;
    const old=input.chapters[c.id];if(!old)continue;
    const runs={};for(const key of labs[c.id].required)if(old.runs?.[key])runs[key]={config:key,at:String(old.runs[key].at||'')};
    const responses={};
    for(const q of c.questions){
      const r=old.responses?.[q.id];if(!r)continue;
      const value=String(r.value??'').slice(0,500);
      responses[q.id]={value,passed:q.type==='choice'?Number(value)===q.answer_index:gradeCode(value,q.answers),attempts:Math.max(1,Math.min(999,Number(r.attempts)||1)),assisted:Boolean(r.assisted),at:String(r.at||'')};
    }
    const drafts={};
    for(const q of c.questions){
      if(typeof old.drafts?.[q.id]==='string')drafts[q.id]=old.drafts[q.id].slice(0,500);
      if(['text','card'].includes(old.drafts?.[q.id+'-mode']))drafts[q.id+'-mode']=old.drafts[q.id+'-mode'];
      if(old.drafts?.[q.id+'-assisted'])drafts[q.id+'-assisted']=true;
    }
    const concepts={};
    for(const q of chapterQuizzes(c)){const v=old.concepts?.[q.id];if(v!=null&&Number.isInteger(Number(v.value)))concepts[q.id]={value:Number(v.value),passed:Number(v.value)===q.answer_index};}
    clean.chapters[c.id]={runs,responses,drafts,concepts,sourceRead:Boolean(old.sourceRead),current:labs[c.id].required.includes(old.current)?old.current:undefined};
  }
  if(importing){
    let gap=false;for(const c of course.bank.chapters){if(gap)delete clean.chapters[c.id];else if(!chapterPassed(c,clean.chapters[c.id],labs[c.id].required))gap=true;}
  }
  clean.active=course.bank.chapters.find(c=>!chapterPassed(c,clean.chapters[c.id],labs[c.id].required))?.id||last();
  const activeIndex=course.bank.chapters.findIndex(c=>c.id===input.active);
  if(activeIndex>=0)clean.active=input.active;
  if(typeof input.savedAt==='string'&&!Number.isNaN(Date.parse(input.savedAt)))clean.savedAt=input.savedAt;
  for(const q of capstoneQuestions()){
    const old=input.capstone?.[q.id];
    if(!old||typeof old!=='object')continue;
    const answer={};
    for(const field of ['chosen_route','source_refs','answer','failure_or_limit','reason_for_selection']){
      if(typeof old[field]==='string')answer[field]=old[field].slice(0,4000);
    }
    if(Number.isInteger(old.value)&&old.value>=0&&old.value<q.options.length){
      answer.value=old.value;
      answer.passed=old.value===q.answer_index;
    }
    if(Number.isInteger(old.draft)&&old.draft>=0&&old.draft<q.options.length)answer.draft=old.draft;
    if(Object.keys(answer).length)clean.capstone[q.id]=answer;
  }
  if(learningViews.includes(input.resumeView))clean.resumeView=input.resumeView;
  else if(Object.keys(clean.capstone).length)clean.resumeView='capstone';
  else if(clean.active!==course.bank.chapters[0].id||Object.keys(clean.chapters).length)clean.resumeView='lesson';
  return clean;
}
function sourceButtons(ids){return `<div class="source-links">${[...new Set(ids)].filter(id=>course.docs[id]).map(id=>`<button type="button" data-source="${h(id)}">↗ ${h(course.docs[id].title)} · 원문</button>`).join('')}</div>`;}
let lessonSlides={count:0,firstOf:{},positions:[],at:0};
function goSlide(i){
  if(!Number.isInteger(i))return;
  state.slidePos[state.active]=lessonSlides.positions[Math.max(0,Math.min(i,lessonSlides.count-1))];
  save();
  render();
  document.querySelector('#main')?.scrollTo?.(0,0);
  window.scrollTo(0,0);
}
function render(){
  const completed=course.bank.chapters.filter(passed).length;
  app.innerHTML=`<header class="topbar"><div class="brand"><div class="brand-icon">R.</div><div><strong>주택금융 RAG 실습</strong></div></div><div class="actions"><span class="pill">09–18시 · ${N()}단계</span><button data-action="summary">내 학습 기록</button><a class="course-pdf-link" href="./hf-rag-course-landscape.pdf" download>강의자료 PDF</a></div></header>
  <div class="shell"><aside class="sidebar" aria-label="강의 진행"><div class="progress-head"><strong>LEARNING PATH</strong><span>${completed} / ${N()} 완료</span></div><progress value="${completed}" max="${N()}" aria-label="회차 완료 진도"></progress><nav aria-label="회차 선택"><button class="nav-item ${view==='overview'?'active':''}" data-action="overview" ${view==='overview'?'aria-current="page"':''}><span class="nav-title">수업 안내</span></button>${course.bank.chapters.map(c=>{return `<button class="nav-item ${view==='lesson'&&state.active===c.id?'active':''}" data-chapter="${c.id}" ${state.active===c.id&&view==='lesson'?'aria-current="step"':''}><span class="nav-no">${passed(c)?'✓':c.id}</span><span class="nav-title">${h(c.title)}</span><span class="nav-state">${passed(c)?'완료':''}</span></button>`;}).join('')}<button class="nav-item ${view==='capstone'?'active':''}" data-action="capstone"><span class="nav-no">↗</span><span class="nav-title">최종 점검</span><span class="nav-state"></span></button><button class="nav-item ${view==='conclusion'?'active':''}" data-action="conclusion" ${view==='conclusion'?'aria-current="page"':''}><span class="nav-title">결론</span></button></nav><p class="side-note">어느 단계든 바로 열 수 있습니다.<br><br>진도는 이 브라우저에 저장됩니다.</p></aside><main id="main" class="main" tabindex="-1">${view==='summary'?summaryHTML():view==='overview'?overviewHTML():view==='capstone'?capstoneHTML():view==='conclusion'?conclusionHTML():lessonHTML()}</main></div>`;
}
function lessonHTML(){
  const c=course.bank.chapters.find(c=>c.id===state.active),lab=labs[c.id],r=record(c.id);
  const done=passed(c);
  const output=r.current&&r.runs[r.current]?runLab(c.id,r.current,course):null;
  const cs=c.concepts||[],n=cs.length;
  const slides=[];
  const practiceSteps=c.practice_steps||[];
  const practiceByConcept=new Map(practiceSteps.map(step=>[step.after,step]));
  const labConcept=c.lab.concept_id||cs.at(-1)?.id;
  slides.push({position:0,label:'표지 · 목차',html:`<section class="hero"><div><div class="eyebrow">STEP ${c.id} / ${N()}</div><div class="hero-meta"><span class="pill">${h(c.time)} · ${c.minutes}분</span><span class="pill">강의 ${n}개 · 확인 ${c.questions.length}문항</span><span class="pill">${done?'✓ 완료':'단계별 가이드 실습'}</span></div><h1>${h(c.title)}</h1><p class="muted">${h(c.goal)}</p></div><figure class="hero-figure"><img src="images/step${h(c.id)}_cover.png" alt="${h(course.figures?.[`images/step${c.id}_cover.png`]||c.title)}"></figure></section>
  ${practiceDocumentsHTML(c)}<section class="card"><div class="card-header"><h2>이 단계의 강의</h2><span class="pill">← → 키로 넘기기</span></div><ol class="toc">${cs.map((k,i)=>`<li><button type="button" data-goto="${i}">${h(k.title)}${practiceByConcept.has(k.id)?' · 코드 실습':''}</button>${k.id===labConcept?'<button type="button" class="small" data-goto="lab">웹에서 결과 비교</button>':''}</li>`).join('')}<li><button type="button" data-goto="check">확인하고 다음 단계로</button></li></ol></section>`});
  const firstOf={}, relocated=new Map();
  let nextPosition=1;
  cs.forEach((k,i)=>{
    const parts=splitSlides(k.body,k.slides,k.id);
    firstOf[i]=slides.length;
    const step=practiceByConcept.get(k.id);
    const sectionIndex=heading=>{
      const index=parts.findIndex(part=>part.headings.includes(heading));
      return index<0?parts.length-1:index;
    };
    const guideIndex=step?sectionIndex(step.lecture_section):-1;
    const labIndex=k.id===labConcept?sectionIndex(c.lab.lecture_section):-1;
    let guidePage;
    parts.forEach((part,j)=>{
      const compact=k.compact_slides?.[j];
      const fold=typeof compact==='string'?compact.split(' '):[];
      const guide=j===guideIndex?practiceGuideHTML(c,step):'';
      const results=j===labIndex?webResultsHTML(c,lab,r,output):'';
      if(guide)guidePage=slides.length;
      if(results)firstOf.lab=slides.length;
      const activity=guide||results
        ?`<div class="practice-block">${guide}${results?`<details class="web-results-detail"><summary>웹에서 결과 비교</summary>${results}</details>`:''}</div>`
        :'';
      const label=activity?`실습: ${k.title}`:`강의 ${i+1} · ${k.title}`;
      const practiceHeadings=new Set();
      if(guide)practiceHeadings.add(step.lecture_section);
      if(results)practiceHeadings.add(c.lab.lecture_section);
      const lines=part.lines.map(line=>{
        return line.startsWith('## ')&&practiceHeadings.delete(line.slice(3))
          ?'## 실습: '+line.slice(3)
          :line;
      });
      if(activity&&!lines.some(line=>line.startsWith('## 실습: '))){
        lines.unshift(`## 실습: ${k.title}`);
      }
      const lecture=`<section class="card concept-card slide-card lecture-card"><div class="card-header"><h2><span class="number-tag">${i+1}</span>${h(k.title)}</h2><span class="pill">${j+1} / ${parts.length}</span></div><div class="concept-body">${md(lines,true,fold)}${activity}</div></section>`;
      slides.push({position:nextPosition++,label,compact:Boolean(compact),html:lecture});
      // Keep saved positions from immediately before the adjacent slides were merged.
      if(k.merged_slide_after===j)relocated.set(nextPosition++,slides.length-1);
    });
    // Older records can point to the former standalone Colab guide.
    if(step)relocated.set(nextPosition++,guidePage);
    slides.push({position:nextPosition++,label:`강의 ${i+1} · 확인 퀴즈`,html:conceptQuizHTML(k,i+1,r)});
  });
  // Older records can also point to the former chapter-end comparison.
  relocated.set(nextPosition++,firstOf.lab);
  firstOf.check=slides.length;slides.push({position:nextPosition,label:'확인 문제',html:`<section class="card"><div class="card-header"><h2><span class="number-tag">${n+1}</span>확인하고 다음 단계로</h2><span class="pill">${c.questions.filter(q=>r.responses[q.id]?.passed).length} / ${c.questions.length} 통과</span></div>${c.questions.map(q=>quizHTML(q,c,r)).join('')}</section>
  <div class="next-bar"><p>${done?'✓ 실습과 확인 문제를 모두 완료했습니다.':''}</p><button class="primary" data-action="next">${c.id===last()?'최종 점검으로':'다음 단계로'} →</button></div><p class="footer-note">코드 빈칸은 학생 입력을 실행하지 않고 허용된 답과 비교합니다. 전체 코드는 실습 노트북 ${h(notebookPartTitle(c))}에서 직접 실행하세요.</p>`});
  const positions=slides.map(slide=>slide.position);
  const savedPosition=state.slidePos[c.id]||0;
  const at=relocated.get(savedPosition)??positions.findLastIndex(position=>position<=savedPosition);
  const cur=slides[at];
  lessonSlides={count:slides.length,firstOf,positions,at};
  // 진행 막대를 구간(표지·강의별·확인)으로 나눠 이름을 붙인다. 구간 너비 = 슬라이드 수
  firstOf.cover=0;
  const segs=[['표지','cover','표지 · 목차'],...cs.map((k,i)=>[`${i+1}`,i,`강의 ${i+1} · ${k.title}`]),['확인','check','확인 문제']].map(([short,key,full],i,a)=>({short,key,full,s:firstOf[key],e:i+1<a.length?firstOf[a[i+1][1]]:slides.length}));
  const bar=`<div class="seg-bar" role="navigation" aria-label="슬라이드 진행 구간">${segs.map(g=>{const st=at>=g.e?'done':at>=g.s?'current':'';const fill=st==='done'?100:st==='current'?Math.round((at-g.s+1)/(g.e-g.s)*100):0;return `<button type="button" class="seg ${st}" style="flex:${g.e-g.s}" data-goto="${g.key}" title="${h(g.full)} (${g.e-g.s}장)"><span class="seg-fill" style="width:${fill}%"></span><span class="seg-label">${h(st==='current'?g.full:g.short)}</span></button>`;}).join('')}</div>`;
  return `<div class="slide-top"><span class="eyebrow">STEP ${c.id} · ${h(c.title)}</span><span class="muted">${h(cur.label)}</span></div>${bar}<div class="slide${cur.compact?' compact-slide':''}">${cur.html}</div>
  <nav class="slide-nav" aria-label="슬라이드 이동"><button data-action="slide-prev" ${at===0?'disabled':''}>◀ 이전</button><span>${at+1} / ${slides.length}</span><button class="primary" data-action="${at===slides.length-1?'next':'slide-next'}">다음 ▶</button></nav>`;
}
// 같은 화면에 여러 소제목이 있어도 본문과 서로 붙여서 표시한다.
const SLIDE_BUDGET=560;
function splitSlides(lines,groups,id){
  const parts=[];
  let current;
  for(const line of lines){
    if(line.startsWith('## ')){
      current={name:line.slice(3),body:[]};
      parts.push(current);
    }else if(line==='[[이어서]]'&&current){
      current={name:current.name+' [[이어서]]',body:[]};
      parts.push(current);
    }else{
      if(!current){
        current={body:[]};
        parts.push(current);
      }
      current.body.push(line);
    }
  }
  let slideGroups;
  if(groups){
    const valid=Array.isArray(groups)&&groups.every(group=>Array.isArray(group)&&group.length);
    const groupHeadings=valid?groups.flat():[];
    if(valid&&groupHeadings.length===parts.length&&groupHeadings.every((name,i)=>name===parts[i].name)){
      let offset=0;
      slideGroups=groups.map(group=>parts.slice(offset,offset+=group.length));
    }else{
      console.warn(`[slides] ${id}: 구성 정보가 본문 소제목과 맞지 않아 자동 배치를 사용합니다.`);
    }
  }
  if(!slideGroups){
    slideGroups=[];
    let currentWeight=0;
    for(const part of parts){
      const weight=part.body.reduce((total,line)=>{
        if(line.startsWith('```'))return total;
        if(line.startsWith('[[그림'))return total+550;
        if(line.startsWith('[[표'))return total+300;
        if(line.startsWith('|'))return total+70;
        return total+Math.max(line.length,45);
      },0);
      if(!slideGroups.length||currentWeight+weight>SLIDE_BUDGET){
        slideGroups.push([]);
        currentWeight=0;
      }
      slideGroups.at(-1).push(part);
      currentWeight+=weight;
    }
  }
  return slideGroups.map(group=>{
    const headings=group.map(part=>part.name);
    let previousTitle;
    const lines=group.flatMap(part=>{
      const title=part.name?.replace(' [[이어서]]','');
      const show=title&&title!==previousTitle&&title!=='정리';
      previousTitle=title;
      return show?['## '+title,...part.body]:part.body;
    });
    return {headings,lines};
  });
}
// 강의 본문(줄 배열) → HTML. 지원: ## 소제목, - 목록, | 표 |, ``` 코드, > 인용, [[표 이름 rows=.. cols=..]](실측표), **굵게**, `코드`
const inline=s=>h(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>');
// 원문 팝업: Markdown 표(헤더 + |---| 구분 행 + 같은 열 수의 행)만 <table>로, 나머지는 원문 그대로 텍스트로 (innerHTML 미사용)
function renderSourceText(el,text){
  const cells=l=>l.trim().slice(1,-1).split('|').map(x=>x.trim()),isRow=l=>/^\s*\|.*\|\s*$/.test(l),isSep=l=>/^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(l);
  const lines=text.split('\n'),out=[];let buf=[];
  const flush=()=>{if(buf.length)out.push(document.createTextNode(buf.join('\n')));buf=[];};
  for(let i=0;i<lines.length;){
    const n=isRow(lines[i])&&isSep(lines[i+1]||'')?cells(lines[i]).length:0;
    if(!n||cells(lines[i+1]).length!==n){buf.push(lines[i++]);continue;}
    flush();const wrap=document.createElement('div'),table=document.createElement('table'),thead=table.createTHead(),tbody=table.createTBody();
    const row=(sec,cs,tag)=>{const tr=sec.insertRow();cs.forEach(c=>{const td=document.createElement(tag);td.textContent=c;tr.append(td);});};
    row(thead,cells(lines[i]),'th');i+=2;
    while(i<lines.length&&isRow(lines[i])&&cells(lines[i]).length===n)row(tbody,cells(lines[i++]),'td');
    wrap.className='source-table';wrap.append(table);out.push(wrap);
  }
  flush();el.replaceChildren(...out);
}
function tableHTML(head,rows){return `<div class="table-wrap"><table><thead><tr>${head.map(x=>`<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function measured(name,opts,headers){
  const t=course.tables[name],pick=k=>opts.match(new RegExp(k+'=([\\d,]+)'))?.[1].split(',').map(Number);
  const rows=pick('rows'),cols=pick('cols'),sel=r=>cols?cols.map(i=>r[i]):r;
  const body=(rows?rows.map(i=>t.rows[i]):t.rows).map(r=>sel(r).map((x,i)=>i===0?String(x).replace(/^\d+\.\s*/,''):x===''?'—':x));
  return `<div class="measured">${tableHTML(headers||sel(t.headers),body)}${t.note?`<p class="muted">${h(t.note)}</p>`:''}</div>`;
}
// figsLast: 강의 슬라이드에서는 그림을 원래 순서대로 모아 본문(설명·목록·표·코드) 아래에 둔다
function lectureDetails(label,content){
  return `<details class="lecture-details"><summary>${inline(label)}</summary>${content}</details>`;
}
function md(lines,figsLast,fold=[]){
  let out='',figs='',i=0;
  const takeFigures=()=>{
    const content=figs;
    figs='';
    return content;
  };
  while(i<lines.length){
    const l=lines[i];
    if(l.startsWith('## ')||l.startsWith('[[구분선 '))out+=takeFigures();
    // ```제목 → 코드 위 작은 제목, ```quote 제목 → 프롬프트·문서·출력용 연한 인용 영역(줄바꿈 보존)
    if(l.startsWith('```')){
      const info=l.slice(3).trim(),quote=/^quote\b/.test(info),title=quote?info.slice(5).trim():info,code=[];
      i++;
      while(i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i++]);
      i++;
      const pre=`<pre class="${quote?'code-quote':'code'}">${h(code.join('\n'))}</pre>`;
      out+=fold.includes('code')
        ? lectureDetails(title||(quote?'문서 예시 열기':'예시 코드 열기'),pre)
        : (title?`<p class="code-title">${inline(title)}</p>`:'')+pre;
      continue;
    }
    // [[나란히]] A [[다음]] B [[/나란히]] → 넓은 화면은 좌우, 좁은 화면은 위아래 / '^ ' 줄 → 코드에서 옮긴 보조 설명
    if(l==='[[나란히]]'){const a=[],b=[];let cur=a;i++;while(i<lines.length&&lines[i]!=='[[/나란히]]'){if(lines[i]==='[[다음]]')cur=b;else cur.push(lines[i]);i++;}i++;
      const pair=`<div class="code-pair"><div>${md(a,false,fold)}</div><div>${md(b,false,fold)}</div></div>`;
      out+=fold.includes('pair')?lectureDetails('코드로 입력 비교하기',pair):pair;
      continue;
    }
    if(l.startsWith('^ ')){out+=`<p class="code-note">${inline(l.slice(2))}</p>`;i++;continue;}
    // [[구분선 소제목]] → 같은 장 안에서 도입과 결과·예시를 나누는 얇은 선 + 소제목
    const sr=l.match(/^\[\[구분선 (.+)\]\]$/);if(sr){out+=`<hr class="sub-rule"><h3>${inline(sr[1])}</h3>`;i++;continue;}
    if(l.startsWith('|')){const rows=[];while(i<lines.length&&lines[i].startsWith('|'))rows.push(lines[i++].slice(1,-1).split('|').map(x=>x.trim()));const body=rows.slice(1).filter(r=>!r.every(x=>/^-+$/.test(x)));out+=tableHTML(rows[0],body);continue;}
    if(l.startsWith('- ')){out+='<ul>';while(i<lines.length&&lines[i].startsWith('- '))out+=`<li>${inline(lines[i++].slice(2))}</li>`;out+='</ul>';continue;}
    if(/^\d+\. /.test(l)){out+='<ol>';while(i<lines.length&&/^\d+\. /.test(lines[i]))out+=`<li>${inline(lines[i++].replace(/^\d+\. /,''))}</li>`;out+='</ol>';continue;}
    if(l.startsWith('> ')){out+='<blockquote>';while(i<lines.length&&lines[i].startsWith('> '))out+=`<p>${inline(lines[i++].slice(2))}</p>`;out+='</blockquote>';continue;}
    const f=l.match(/^\[\[그림 ([\w./-]+)(?: (\d+))?(?: min(\d+))?(?: fit(\d+))?(?: (vh))?(?: \+(\d+))?(?: w(\d+))?\]\]$/);
    if(f){
      const caption=course.figures?.[f[1]]||'';
      const src=f[1].includes('/')?f[1]:`img/${f[1]}.svg`;
      const asset=src.split('/').at(-1).replace(/\.[^.]+$/,'');
      const canZoom=course.zoom_figures?.includes(asset);
      const dimensions=f[2]?` style="--fig-max:${f[2]}px${f[3]?`;--fig-min:${f[3]}px`:''}${f[4]?`;--fig-fit:${f[4]}px`:''}${f[7]?`;--fig-w:${f[7]}px`:''}"`:'';
      const image=`<img src="${h(src)}" alt="${h(caption)}" loading="lazy"${f[5]?' class="fig-vh"':''}${dimensions}>`;
      const graphic=canZoom
        ?`<button type="button" class="figure-zoom" data-figure-zoom="${h(src)}" aria-label="그림 확대${caption?' '+h(caption):''}">${image}</button>`
        : image;
      const fig=`<figure class="lecture-fig"${f[6]?` style="margin-top:${12+Number(f[6])}px"`:''}>${graphic}<figcaption>${h(caption)}</figcaption></figure>`;
      if(figsLast)figs+=fig;
      else out+=fig;
      i++;
      continue;
    }
    const m=l.match(/^\[\[표 (\w+)([^\]]*)\]\]$/);
    if(m){
      const table=measured(m[1],m[2]);
      out+=fold.includes('table')?lectureDetails('혼동 행렬 보기',table):table;
    }else{
      out+=l.startsWith('## ')?`<h3>${inline(l.slice(3))}</h3>`:`<p>${inline(l)}</p>`;
    }
    i++;
  }
  return out+takeFigures();
}
function choiceQuizHTML(q,r){
  const saved=r.concepts?.[q.id],message=feedback[q.id];
  const selected=saved?.draft??saved?.value;
  return `<div class="quiz ${q.required?'required':''}" id="quiz-${q.id}"><p class="quiz-tag">${q.title?`<strong>${h(q.title)}</strong>`:''}${q.required?'<span class="badge-req">★ 필수</span>':''}${saved?.passed?'<span class="ok-tag">✓ 정답</span>':''}</p><fieldset><legend>${h(q.prompt)}</legend>${q.options.map((o,i)=>`<label class="option"><input type="radio" name="${q.id}" value="${i}" ${selected===i?'checked':''}><span>${q.title?String.fromCharCode(65+i)+'. ':''}${h(o)}</span></label>`).join('')}</fieldset><div class="quiz-actions"><button class="primary" data-concept="${q.id}">답 확인</button></div>${message?`<p class="feedback ${message.ok?'success':''}" role="status">${h(message.text)}</p>`:saved?.passed?`<p class="feedback success">✓ 정답 · ${h(q.explanation)}</p>`:''}</div>`;
}
function conceptQuizHTML(k,no,r){
  return `<section class="card concept-card slide-card"><div class="card-header"><h2><span class="number-tag">${no}</span>확인 퀴즈 · ${h(k.title)}</h2><span class="pill">${k.quizzes.length}문항 · ★ 표시는 수업 중 필수</span></div>${k.quizzes.map(q=>choiceQuizHTML(q,r)).join('')}</section>`;
}


function quizHTML(q,c,r){
  const response=r.responses[q.id], draft=r.drafts[q.id]??response?.value??'',message=feedback[q.id];
  let body;
  if(q.type==='choice')body=`<fieldset><legend>${h(q.prompt)}</legend>${q.options.map((o,i)=>`<label class="option"><input type="radio" name="${q.id}" value="${i}" ${String(draft)===String(i)?'checked':''}><span>${h(o)}</span></label>`).join('')}</fieldset>`;
  else {const mode=r.drafts[q.id+'-mode']||'text';body=`<p>${h(q.prompt)}</p><pre class="code">${h(q.template)}</pre><div class="code-modes"><span>답변 방식</span><label><input type="radio" name="${q.id}-mode" value="text" ${mode==='text'?'checked':''}> 직접 입력</label><label><input type="radio" name="${q.id}-mode" value="card" ${mode==='card'?'checked':''}> 코드 카드 선택</label></div>${mode==='text'?`<label class="field"><span class="muted">____에 들어갈 코드</span><input class="code-input" type="text" name="${q.id}" value="${h(draft)}" placeholder="한 단어 또는 한 식" autocomplete="off" spellcheck="false"></label>`:`<fieldset><legend>빈칸에 들어갈 코드를 선택하세요</legend>${codeCards[c.id].map(o=>`<label class="option"><input type="radio" name="${q.id}" value="${h(o)}" ${draft===o?'checked':''}><code>${h(o)}</code></label>`).join('')}</fieldset>`}`;}
  return `<div class="quiz" id="quiz-${q.id}"><p class="eyebrow">${q.type==='choice'?'관찰 결과 해석':'핵심 코드 완성'} ${response?.passed?'· ✓ 통과':''}</p>${body}<div class="quiz-actions"><button data-check="${q.id}" class="primary">답 확인</button><button data-hint="${q.id}">힌트 보기</button></div>${hints[q.id]?`<p class="hint">${h(q.hint)}</p>`:''}${message?`<p class="feedback ${message.ok?'success':''}" role="status">${h(message.text)}</p>`:response?.passed?`<p class="feedback success">✓ 통과 · ${h(q.explanation)}</p>`:''}</div>`;
}
function summaryHTML(){
  const count=course.bank.chapters.filter(passed).length,capCount=capstonePassed().length;
  return `<div class="eyebrow">MY LEARNING RECORD</div><h1>내 학습 기록</h1><p class="muted">이 브라우저에 저장된 기록입니다.</p><div class="summary-grid"><div class="summary-stat"><small>회차 완료</small><strong>${count} / ${N()}</strong></div><div class="summary-stat"><small>최종 점검 정답</small><strong>${capCount} / ${capstoneQuestions().length}</strong></div></div><section class="card"><p class="muted">학습자 ID: ${h(state.learnerId)}<br>자료 버전: ${h(course.version)} · 저장: ${state.savedAt?h(new Date(state.savedAt).toLocaleString('ko-KR')):'아직 없음'}</p><div class="table-wrap"><table><thead><tr><th>회차</th><th>실습 실행</th><th>문항</th><th>힌트</th><th>상태</th></tr></thead><tbody>${course.bank.chapters.map(c=>{const r=state.chapters[c.id];return `<tr><td>${c.id} ${h(c.title)}</td><td>${labs[c.id].required.filter(k=>r?.runs?.[k]).length}/${labs[c.id].required.length}</td><td>${c.questions.filter(q=>r?.responses?.[q.id]?.passed).length}/2</td><td>${c.questions.some(q=>r?.responses?.[q.id]?.assisted)?'사용':'—'}</td><td>${passed(c)?'완료':'미완료'}</td></tr>`;}).join('')}</tbody></table></div><div class="quiz-actions"><button data-action="import">이전에 저장한 결과 가져오기</button></div><input type="file" id="import-file" accept=".json,application/json" hidden><p class="notice" style="margin-top:18px">${storageOK?'진도는 이 브라우저에 저장됩니다.':'브라우저 저장을 사용할 수 없습니다.'} 중앙 서버에 제출되지는 않습니다. 파일 가져오기는 현재 기록을 대체합니다.</p><button data-action="reset">이 브라우저의 실습 기록 초기화</button></section>`;
}
function colabSetupHTML(){
  const id=course.bank.colab.notebook_id;
  if(!id)return '';
  const url=`https://colab.research.google.com/drive/${encodeURIComponent(id)}`;
  return `<h3>Colab 실습 준비</h3>
    <p>수업 중에는 노트북을 한 번만 열어 두세요. 실습 안내가 나오면 열린 Colab 탭의 왼쪽 목차에서 안내된 Part와 소제목을 찾아 해당 셀을 실행하면 됩니다.</p>
    <p class="notebook-links"><a class="colab-link" href="${h(url)}" target="_blank" rel="noopener">Colab 열기</a></p>`;
}
function notebookPartTitle(c){return `Part ${Number(c.id)}. ${c.title}`;}
function practiceDocumentsHTML(c){
  const docs=c.practice_documents;
  if(!docs)return '';
  return `<section class="card"><h2>실습에 쓰는 원문</h2><p>${h(docs.description)}</p>${sourceButtons(docs.ids)}</section>`;
}
function webResultsHTML(c,lab,r,output){
  return `<section id="web-results" class="card" tabindex="-1"><h3>${h(lab.title)}</h3><div class="concept">${h(lab.concept)}</div><ol class="instructions">${c.activity.steps.map(s=>`<li>${h(s)}</li>`).join('')}</ol><div class="lab-controls"><div class="field"><label for="lab-config">비교할 설정</label><select id="lab-config">${lab.options.map(([key,label])=>`<option value="${key}" ${r.current===key?'selected':''}>${h(label)}</option>`).join('')}</select></div><button class="primary" data-action="run">결과 보기 →</button></div><p class="muted lab-hint">설정을 바꿔 결과를 비교하고, ‘원문’에서 근거를 확인하세요.</p><div class="run-checks">${lab.options.map(([key,label])=>`<span class="${r.runs[key]?'done':''}">${r.runs[key]?'✓':'○'} ${h(label)}</span>`).join('')}<span class="${r.sourceRead?'done':''}">${r.sourceRead?'✓':'○'} 근거 원문 확인</span></div>${output?`<div class="lab-result" aria-label="실습 결과"><p class="muted">선택한 설정 · ${h(lab.options.find(o=>o[0]===r.current)[1])}</p>${output.html}${sourceButtons(output.sources)}</div>`:''}</section>`;
}
function practiceGuideHTML(c,step){
  return `<section class="practice-guide">
    <h3>Colab Part ${Number(c.id)}에서 실행</h3>
    <ul>${step.sections.map(title=>`<li>${h(title)}</li>`).join('')}</ul>
    <p>${h(step.run)}</p>
    <p><strong>확인할 결과</strong> ${h(step.observe)}</p>
    ${step.sources?.length?sourceButtons(step.sources):''}
  </section>`;
}
function overviewHTML(){return `<div class="eyebrow">HF RAG · ${h(course.bank.schedule)}</div><h1>기법을 하나씩 더하며,<br>숫자로 확인하는 RAG.</h1><p>한국주택금융공사 업무를 본뜬 가상 문서 44개로 RAG의 근거부터 임베딩 · 하이브리드 검색 · 리랭킹 · 쿼리 변환 · 평가 · 지식 그래프 · 경로 선택까지 단계별로 확인합니다.</p><section class="card concept-body"><div class="eyebrow">오리엔테이션 · 09:00–09:15</div>${colabSetupHTML()}${md(course.bank.intro)}</section><div class="next-bar"><p class="muted"><strong>라이선스</strong> · 저작권자의 사전 허락 없이 이 강의 자료를 복제·전재·배포할 수 없습니다.</p><button class="primary" data-action="resume">${state.resumeView?'이어서 보기':'시작'}</button></div>`;}
function capstoneHTML(){
  const questions=capstoneQuestions();
  return `<h1>최종 점검</h1><p>핵심 내용을 세 문항으로 확인합니다. 답을 고른 뒤 <strong>답 확인</strong>을 누르면 됩니다.</p>
    <p class="muted" role="status">${capstonePassed().length} / ${questions.length} 정답</p>
    ${questions.map((q,i)=>{
      const example=course.questions[q.qid];
      const quiz={...q,title:`문항 ${i+1}`,prompt:q.prompt??example?.question};
      return `<section class="card">${choiceQuizHTML(quiz,{concepts:state.capstone})}${example?sourceButtons(example.relevant_documents):''}</section>`;
    }).join('')}
    <div class="next-bar"><button class="primary" data-action="conclusion">결론 보기</button></div>`;
}
function conclusionHTML(){
  return `<article class="course-conclusion">
    <header class="conclusion-hero">
      <div class="conclusion-hero-copy">
        <p class="eyebrow">결론</p>
        <h1>사내 문서로 답하고<br>출처까지 보여주기</h1>
        <p>규정이나 상품안내를 찾아 답하고, 사용자가 근거를 직접 확인할 수 있는 사내 지식검색을 만들 수 있습니다.</p>
      </div>
      <img src="images/conclusion-evidence.webp" width="1536" height="1024" alt="여러 문서 가운데 필요한 상품안내를 펼쳐 근거 문장에 표시한 모습">
    </header>
    <section aria-labelledby="conclusion-case">
      <h2 id="conclusion-case">같은 질문에 어떤 답이 나왔을까요?</h2>
      <p class="conclusion-question">“보금자리론의 대출한도는 최대 얼마인가요?”</p>
      <div class="conclusion-comparison">
        <div>
          <h3>문서 없이 물었을 때</h3>
          <p class="conclusion-answer">최대 50억 원</p>
          <p>모델이 제시한 금액입니다. 대조할 원문이 없었습니다.</p>
        </div>
        <div class="conclusion-grounded">
          <h3>상품안내를 찾아 넣었을 때</h3>
          <p class="conclusion-answer">최대 3억 6천만 원</p>
          <p>강의용 상품안내의 ‘대출 조건’에서 이 금액을 확인할 수 있습니다.</p>
          ${sourceButtons(['MTG-001'])}
        </div>
      </div>
    </section>
    <section class="conclusion-workflow" aria-labelledby="conclusion-workflow">
      <h2 id="conclusion-workflow">내 업무 문서에 적용하는 순서</h2>
      <ol class="conclusion-topics">
        <li><div>
          <h3>검색할 문서를 정리합니다</h3>
          <p>규정과 상품안내를 문단 단위로 나눠 벡터 DB에 넣습니다. 상품명과 문서 버전을 기록해 현행 문서만 골라 찾을 수 있게 합니다.</p>
        </div></li>
        <li><div>
          <h3>질문에 맞게 근거를 찾습니다</h3>
          <p>조문 번호는 키워드와 의미 검색을 함께 쓰고, 찾은 후보는 다시 정렬합니다. 여러 항목을 묻는 질문은 나누어 검색합니다. 규정 개정이 어느 상품에 영향을 주는지는 그래프로 관계를 찾아봅니다.</p>
        </div></li>
        <li><div>
          <h3>답변에서 원문으로 연결합니다</h3>
          <p>근거 문장을 바탕으로 답하고 출처를 붙입니다. 검색한 문서에 답이 없으면 추가 확인이 필요하다고 안내합니다.</p>
        </div></li>
        <li><div>
          <h3>틀린 답을 살펴보고 고칩니다</h3>
          <p>필요한 문서를 놓쳤다면 검색부터, 문서를 찾고도 틀렸다면 답변에 쓴 근거부터 봅니다. 수정 전후를 같은 질문으로 비교해 품질과 걸린 시간을 확인합니다.</p>
        </div></li>
      </ol>
    </section>
    <div class="next-bar">
      <button data-action="capstone">최종 점검으로 돌아가기</button>
    </div>
  </article>`;
}
function setView(next){
  view=next;
  if(learningViews.includes(next)){
    state.resumeView=next;
    save();
  }
  feedback={};render();document.querySelector('#main').focus();window.scrollTo({top:0,behavior:'instant'});
}
app.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button||button.disabled)return;
  if(button.dataset.chapter){state.active=button.dataset.chapter;setView('lesson');return;}
  if(button.dataset.figureZoom){
    const preview=button.querySelector('img');
    const enlarged=figureDialog.querySelector('img');
    enlarged.src=preview.currentSrc||preview.src;
    enlarged.alt=preview.alt;
    figureDialog.querySelector('.figure-caption').textContent=preview.alt;
    figureDialog.showModal();
    return;
  }
  if(button.dataset.source){const doc=course.docs[button.dataset.source];if(!doc)return;document.querySelector('#source-title').textContent=doc.title;document.querySelector('#source-path').textContent=doc.source;renderSourceText(document.querySelector('#source-text'),doc.text);
    if(view==='lesson'){
      const comparisonOpen=button.closest('.web-results-detail')?.open;
      record(state.active).sourceRead=true;save();render();
      if(comparisonOpen)document.querySelector('.web-results-detail')?.setAttribute('open','');
    }
    dialog.showModal();return;}
  if(button.dataset.hint){const id=button.dataset.hint;hints[id]=true;const r=record(state.active);r.drafts[id+'-assisted']=true;if(r.responses[id])r.responses[id].assisted=true;save();render();return;}
  if(button.dataset.check){
    const c=course.bank.chapters.find(c=>c.id===state.active),q=c.questions.find(q=>q.id===button.dataset.check),r=record(c.id);
    const element=app.querySelector(`input[name="${q.id}"]:checked`)||app.querySelector(`input[type="text"][name="${q.id}"]`);
    const value=element?.value?.trim()||'';if(!value){toast('답을 선택하거나 입력하세요.');return;}
    const ok=q.type==='choice'?Number(value)===q.answer_index:gradeCode(value,q.answers);
    const previous=r.responses[q.id];r.responses[q.id]={value,passed:ok||Boolean(previous?.passed),attempts:(previous?.attempts||0)+1,assisted:Boolean(previous?.assisted||r.drafts[q.id+'-assisted']),at:new Date().toISOString()};
    // 통과 이후 복습 오답은 통과 기록을 덮어쓰지 않는다.
    if(!ok&&previous?.passed)r.responses[q.id].value=previous.value;
    feedback[q.id]={ok,text:ok?'✓ 통과 · '+q.explanation:'아직 맞지 않습니다. '+q.hint+' 수정한 뒤 다시 확인하세요.'};save();render();document.querySelector('#quiz-'+q.id)?.scrollIntoView({block:'nearest'});return;
  }
  if(button.dataset.goto!=null){
    goSlide(lessonSlides.firstOf[button.dataset.goto]);
    if(button.dataset.goto==='lab'){
      const results=document.querySelector('#web-results');
      const details=results?.closest('details');
      if(details)details.open=true;
      results?.focus();
    }
    return;
  }
  if(button.dataset.action==='slide-prev'){goSlide(lessonSlides.at-1);return;}
  if(button.dataset.action==='slide-next'){goSlide(lessonSlides.at+1);return;}
  if(button.dataset.concept){
    const c=course.bank.chapters.find(c=>c.id===state.active);
    const questions=view==='capstone'?capstoneQuestions():chapterQuizzes(c);
    const k=questions.find(q=>q.id===button.dataset.concept);
    if(!k)return;
    const answers=view==='capstone'?state.capstone:(record(c.id).concepts||={});
    const el=app.querySelector(`input[name="${k.id}"]:checked`);if(!el){toast('답을 선택하세요.');return;}
    const value=Number(el.value),ok=value===k.answer_index;
    if(ok||!answers[k.id]?.passed)answers[k.id]={...answers[k.id],value,passed:ok};
    feedback[k.id]={ok,text:ok?'✓ 정답 · '+k.explanation:'아직 아닙니다. 선택지를 다시 살펴보고 골라 보세요.'};save();render();document.querySelector('#quiz-'+k.id)?.scrollIntoView({block:'nearest'});return;
  }
  const action=button.dataset.action;
  if(action==='run'){const r=record(state.active),key=document.querySelector('#lab-config').value;runLab(state.active,key,course);r.runs[key]={config:key,at:new Date().toISOString()};r.current=key;save();render();
    const result=document.querySelector('.lab-result');
    result?.closest('.web-results-detail')?.setAttribute('open','');
    result?.scrollIntoView({block:'nearest'});
  }
  if(action==='next'){const i=course.bank.chapters.findIndex(c=>c.id===state.active);if(i===N()-1)setView('capstone');else{state.active=course.bank.chapters[i+1].id;setView('lesson');}}
  if(['summary','overview','capstone','conclusion'].includes(action))setView(action);
  if(action==='resume')setView(state.resumeView||'lesson');
  if(action==='import')document.querySelector('#import-file').click();
  if(action==='reset'&&confirm('이 브라우저의 실습 기록을 초기화할까요?')){state=fresh();save();hints={};setView('overview');}
});
app.addEventListener('input',event=>{
  const el=event.target;
  if(view==='capstone'&&el.type==='radio'&&capstoneQuestions().some(q=>q.id===el.name)){
    const answer=state.capstone[el.name]||={};
    answer.draft=Number(el.value);
    save();
  }
  if(view==='lesson'&&el.name&&!el.name.endsWith('-mode')){record(state.active).drafts[el.name]=el.value;save();}
});
app.addEventListener('change',async event=>{
  const el=event.target;
  if(el.name?.endsWith('-mode')){record(state.active).drafts[el.name]=el.value;save();render();}
  if(el.id==='import-file'&&el.files[0]){
    try{if(el.files[0].size>2000000)throw Error('2MB 이하의 결과 파일을 선택하세요.');const imported=validState(JSON.parse(await el.files[0].text()),{importing:true});if(!confirm('가져온 파일로 현재 브라우저의 기록을 대체할까요?'))return;state=imported;save();setView('summary');toast('기록을 가져왔습니다.');}
    catch(error){toast('가져오기 실패: '+error.message);el.value='';}
  }
});
document.addEventListener('keydown',e=>{if(view!=='lesson'||e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();goSlide(lessonSlides.at+1);}if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();goSlide(lessonSlides.at-1);}});
document.querySelector('#close-source').addEventListener('click',()=>dialog.close());
document.querySelector('#close-figure').addEventListener('click',()=>figureDialog.close());
figureDialog.addEventListener('click',event=>{if(event.target===figureDialog)figureDialog.close();});
try {
  const response=await fetch('./course.json');if(!response.ok)throw Error('강의 자료 응답 오류');course=await response.json();storageKey='hf-rag-quiz:'+course.version;initLabs(course);
  let saved;try{saved=localStorage.getItem(storageKey);}catch{storageOK=false;}
  try{state=saved?validState(JSON.parse(saved)):fresh();}catch{state=fresh();toast('저장 기록을 읽지 못했습니다. 결과 파일이 있다면 가져오세요.');}
  view=state.resumeView||'overview';
  render();
} catch(error) {app.innerHTML=`<main class="main"><h1>실습 자료를 열 수 없습니다</h1><p>${h(error.message)}</p><p>인터넷 연결 또는 로컬 서버 실행 상태를 확인하고 새로고침하세요.</p></main>`;}
