'use client';
import { useEffect, useState } from 'react';
import { menuRequest, requestMenus } from '../lib/recommend';
import { Premium } from './premium';

const won = n => n == null || !Number.isFinite(n) ? '가격 확인 필요' : n.toLocaleString('ko-KR') + '원';
const paths = {
  search:['먹고 싶은 음식 검색','먹고 싶은 메뉴의 재료와 장보기 비용을 확인해요.','재료·비용 확인하기','⌕'],
  ai:['조건별 AI 추천','예산과 식단에 맞는 메뉴 3개를 비교해요.','메뉴 3개 추천받기','✦'],
  fridge:['냉장고 재료 활용','집에 있는 재료를 쓰고, 부족한 재료만 장봐요.','이 재료로 메뉴 찾기','❄']
};
const initial = {food:'', servings:2, budget:10000, diet:'고단백',time:20,exclude:'',pantry:''};
function Brand() {
  return <header><svg width="31" height="36" viewBox="0 0 31 36" aria-hidden="true">
    <path d="M15 9Q15 2 24 2Q23 9 15 9" fill="#88ac55"/>
    {[[9,13],[21,13],[6,21],[16,21],[24,21],[11,28],[20,28],[15,33]].map(([x,y])=><circle key={x+','+y} cx={x} cy={y} r="4.4" fill="#6435C9"/>)}
  </svg>포도주</header>;
}


function PriceSummary({items, field, label}) {
  const known = items.filter(item => Number.isFinite(item[field]));
  const missing = items.length - known.length;
  const subtotal = known.reduce((sum, item) => sum + item[field], 0);
  return <>{label}{missing > 0 && known.length > 0 ? ' 소계' : ''}<b>{missing && !known.length ? '—' : won(subtotal)}</b>{missing > 0 && <small>{missing}개 가격 미확인</small>}</>;
}

function Detail({menu}) {
  const [tab,setTab]=useState('재료·장보기');
  return <><div className="hero"><small>참가격·KAMIS 조사 기준 · 예상 금액</small><h1>{menu.name}</h1><p>{menu.servings}인분 · {menu.minutes}분</p>
    <div className="prices"><div><PriceSummary items={menu.ingredients} field="cost" label="재료 사용 원가" /></div><div><PriceSummary items={menu.shopping} field="price" label="예상 장보기 금액" /></div></div></div>
    <div className="presets">{['재료·장보기','조리 순서'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div hidden={tab!=='재료·장보기'}><section><h2>레시피 재료</h2><p>{menu.ingredients.map(i=>i.name+' '+i.amount).join(' · ')}</p></section>
    
<section>
  <h2>보유 재료</h2>
  {menu.owned.length === 0 ? (
    <p>입력한 보유 재료가 없어요.</p>
  ) : (
    menu.owned.map((i) => (
      <p key={i.name}>
        {i.name} ({i.amount})
        {i.cost != null && (
          <small> · 사용 원가: {won(i.cost)}</small>
        )}
        {i.priceNote && <small> · {i.priceNote}</small>}
        <small> · 추가 구매 0원</small>
      </p>
    ))
  )}
</section>

    <section><h2>장보기 체크리스트</h2>{menu.shopping.length===0&&<p>추가로 살 재료가 없어요.</p>}

{menu.shopping.map(i => (
  <label key={i.name} className="shopping">
    <input type="checkbox" />
    <span>
      {i.name}
      <small>{i.purchase}</small>
      {i.priceNote && <small>{i.priceNote}</small>}
      {i.surveyDate && <small>참가격 · {i.surveyDate} 조사</small>}
      {i.cost != null && (
        <small>사용 원가: {won(i.cost)}</small>
      )}
    </span>
    <b>{i.price == null ? '—' : won(i.price)}</b>
  </label>
))}
    <div className="sum"><PriceSummary items={menu.shopping} field="price" label="예상 구매액" /></div></section></div>
    {tab==='조리 순서'&&<ol>{menu.steps.map(step=><li key={step}>{step}</li>)}</ol>}</>;
}

export default function Home(){
  const [screen,go]=useState('home');
  const [mode,setMode]=useState('search');
  const [form,setForm]=useState(initial);
  const [menus,setMenus]=useState([]);
  const [menu,select]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [simulateError,setSimulateError]=useState(false);
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('view')==='premium')go('premium')},[]);
  useEffect(()=>{window.scrollTo(0,0)},[screen]);
  const update=(key,value)=>setForm(f=>({...f,[key]:value}));
  const field=(key,label,props={})=><label>{label}<input {...props} value={form[key]} onChange={e=>update(key,e.target.value)}/></label>;
  function openMode(key){setMode(key);setForm(initial);setError('');setSimulateError(false);go('form')}
  function detail(item){select(item);go('detail')}
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{
      const found=await requestMenus(mode,menuRequest(mode,form),{simulateError});setMenus(found);
      setSimulateError(false);
      if(mode==='search'){
        if(found.length)detail(found[0]);
        else go('empty');
      }else go('results');
    }catch{setSimulateError(false);setError('메뉴를 불러오지 못했어요. 입력한 조건으로 다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  return <main><Brand/>{screen!=='home'&&<button className="back" disabled={busy} onClick={()=>go('home')}>메인으로</button>}
    {screen==='home'&&<><h1>오늘은 어떤 메뉴를<br/> 찾고 있어요?</h1><div className="cards">{Object.entries(paths).map(([key,[title,desc,,icon]])=><button className="entry" key={key} onClick={()=>openMode(key)}><i aria-hidden="true">{icon}</i><span><strong>{title}</strong><small>{desc}</small></span></button>)}</div>
    <button className="premiumLink" onClick={()=>go('premium')}>구독제 · 990원</button><small>처음 3회 무료 이용 가능</small></>}
    {screen==='form'&&<><h1>{paths[mode][0]}</h1><form onSubmit={submit}><fieldset disabled={busy} className="fields">
    {mode==='search'&&field('food','음식 이름',{required:true,placeholder:'예: 제육볶음'})}
    {mode==='fridge'&&<>{field('pantry','보유 재료',{required:true,placeholder:'예: 계란, 두부, 양파'})}<small>쉼표로 나눠 입력해 주세요. 보유 재료는 필요한 양이 충분한 것으로 계산해요.</small></>}
    {mode==='ai'&&<>{field('budget','전체 인원의 장보기 예산 (원)',{type:'number',min:0,required:true})}<div className="presets">{[5000,10000,20000].map(n=><button key={n} type="button" aria-pressed={Number(form.budget)===n} onClick={()=>update('budget',n)}>{won(n)}</button>)}</div></>}
    <div className="people"><b>인원수</b><div className="stepper"><button type="button" disabled={form.servings<=1} aria-label="인원 줄이기" onClick={()=>update('servings',form.servings-1)}>−</button><b>{form.servings}명</b><button type="button" aria-label="인원 늘리기" onClick={()=>update('servings',form.servings+1)}>+</button></div></div>
    {mode==='ai'&&<><label>식단 유형<select value={form.diet} onChange={e=>update('diet',e.target.value)}><option value="">제한 없음</option>{['고단백','저탄수','저칼로리'].map(d=><option key={d}>{d}</option>)}</select></label>
    {field('time','조리 가능 시간 (분)',{type:'number',min:1,required:true})}{field('exclude','제외할 재료',{placeholder:'예: 계란, 양파'})}</>}
    <details><summary>예시 데이터 테스트</summary><label className="shopping"><input type="checkbox" checked={simulateError} onChange={e=>setSimulateError(e.target.checked)}/>다음 요청에서 오류 한 번 보기</label></details>
    {error&&<p role="alert">{error}</p>}<button className="primary" aria-live="polite">{busy?'메뉴 찾는 중…':error?'다시 시도':paths[mode][2]}</button></fieldset></form></>}
    {screen==='empty'&&<><h1>검색 결과가 없어요</h1><p>‘{form.food}’에 해당하는 예시 메뉴를 찾지 못했어요. 제육볶음으로 검색해 보세요.</p><button className="primary" onClick={()=>go('form')}>검색 조건 수정</button></>}
    {screen==='results'&&<><small>AI 추천 · 식재료별 가격 조회</small><h1>추천 메뉴</h1>
    <p className="summary">{form.servings}인 · {mode==='ai'?[won(Number(form.budget))+' 이하',form.diet,form.time+'분 이내',form.exclude&&form.exclude+' 제외'].filter(Boolean).join(' · '):form.pantry+' 보유'}</p>
    <div className="cards">{menus.map(m=><button className="menuCard" key={m.name} onClick={()=>detail(m)}><strong>{m.name}</strong>{mode==='fridge'&&<small>활용 재료 · {m.owned.map(i=>i.name).join(', ')}</small>}<span><PriceSummary items={m.shopping} field="price" label="예상 장보기 금액" /></span><small>{m.minutes}분</small></button>)}</div>
    {!menus.length&&<p>조건에 맞는 예시 메뉴가 없어요. 입력 조건을 바꿔 보세요.</p>}<button className="primary" onClick={()=>go('form')}>조건 수정</button></>}
    {screen==='detail'&&<><Detail menu={menu}/><button className="primary" onClick={()=>go(mode==='search'?'form':'results')}>{mode==='search'?'검색 조건 수정':'비교 목록으로'}</button></>}
    {screen==='premium'&&<Premium/>}</main>;
}

