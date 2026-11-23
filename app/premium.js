'use client';
import Script from 'next/script';
import { useState } from 'react';

const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;

export function PaymentResult({status,preview=false,onRetry}) {
  const titles = {approved:'테스트 결제 성공', failed:'테스트 결제 실패', cancelled:'테스트 결제 취소', pending:'테스트 승인 확인 중…', unknown:'승인 결과를 확인하지 못했어요'};
  return <>{preview&&<p className="notice">개발용 미리보기 · 실제 결제나 승인 없이 보는 예시 화면입니다.</p>}<h1>{titles[status]}</h1>{status==='approved'&&<p>{preview?'990원 결제 승인 시 표시되는 화면이에요.':'990원 단건 테스트 결제가 승인됐어요.'}</p>}
    {['failed','cancelled'].includes(status)&&<>{status==='failed'?<p>결제를 완료하지 못했어요.</p>:<p>결제를 취소했어요.</p>}
    {onRetry?<button className="primary" onClick={onRetry}>구독제로 돌아가기</button>:<a className="primary action" href="/?view=premium">구독제로 돌아가기</a>}</>}
    {status==='unknown'&&<button onClick={()=>location.reload()}>승인 다시 확인</button>}
    <p><a href="/">메인으로</a></p></>;
}

export function Premium() {
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [preview,setPreview]=useState('');
  const [error,setError]=useState('');
  async function subscribe(){
    setBusy(true);
    try{
      const orderId='podoju-'+crypto.randomUUID();
      sessionStorage.setItem('podoju-test-order',orderId);
      const toss=window.TossPayments(clientKey);
      const payment=toss.payment({customerKey:window.TossPayments.ANONYMOUS});
      const callback=location.origin+'/payment/result';
      await payment.requestPayment({method:'CARD',amount:{currency:'KRW',value:990},orderId,
        orderName:'포도주 구독제', successUrl:callback+'?flow=confirm',failUrl:callback+'?flow=fail'});
    }catch(e){setStatus(e.code==='USER_CANCEL'||e.code==='PAY_PROCESS_CANCELED'?'cancelled':'failed')}
    finally{setBusy(false)}
  }
  if(status||preview)return <PaymentResult status={status||preview} preview={Boolean(preview)} onRetry={()=>{setStatus('');setPreview('')}}/>;
  const configured=clientKey?.startsWith('test_ck_');
  return <>{configured&&<Script src="https://js.tosspayments.com/v2/standard" onReady={()=>setReady(true)} onError={()=>setError('결제창을 불러오지 못했어요. 새로고침해 주세요.')}/>}
    <h1>구독제</h1><p>처음 3회 무료</p>
    <div className="hero"><h2>구독 시 무제한 사용</h2><div className="cost"><strong>990원</strong></div></div>
    <small>자동 갱신 없이 한 번만 진행하는 테스트 결제예요.</small>
    <button className="primary" disabled={!configured||!ready||busy} onClick={subscribe}>{busy?'결제창 여는 중…':'구독하기'}</button>
    <p role="status">{error||(!configured?'테스트 결제 키 설정 대기 중':!ready?'결제창 준비 중…':'')}</p>
    {process.env.NODE_ENV==='development'&&<details><summary>개발용 결제 결과 미리보기</summary><div className="presets">{Object.entries({approved:'성공',failed:'실패',cancelled:'취소'}).map(([key,label])=><button key={key} onClick={()=>setPreview(key)}>{label} 미리보기</button>)}</div></details>}</>;
}
