'use client';
import Script from 'next/script';
import { useState } from 'react';

const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;

export function PaymentResult({status}) {
  const titles = {approved:'테스트 결제 성공', failed:'테스트 결제 실패', cancelled:'테스트 결제 취소', pending:'테스트 승인 확인 중…', unknown:'승인 결과를 확인하지 못했어요'};
  return <><h1>{titles[status]}</h1>{status==='approved'&&<p>990원 단건 테스트 결제가 승인됐어요.</p>}
    {status==='unknown'&&<button onClick={()=>location.reload()}>승인 다시 확인</button>}
    <p><a href="/">메인으로</a></p></>;
}

export function Premium() {
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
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
  if(status)return <PaymentResult status={status}/>;
  const configured=clientKey?.startsWith('test_ck_');
  return <>{configured&&<Script src="https://js.tosspayments.com/v2/standard" onReady={()=>setReady(true)} onError={()=>setError('결제창을 불러오지 못했어요. 새로고침해 주세요.')}/>}
    <h1>구독제</h1><p>처음 3회 무료 이용 가능</p>
    <div className="hero"><h2>무제한 사용</h2><p>구독 시 현재 사용량 무제한 이용 가능</p><div className="cost"><strong>990원</strong></div></div>
    <small>자동 갱신 없이 한 번만 진행하는 테스트 결제예요.</small>
    <button className="primary" disabled={!configured||!ready||busy} onClick={subscribe}>{busy?'결제창 여는 중…':'구독하기'}</button>
    <p role="status">{error||(!configured?'테스트 결제 키 설정 대기 중':!ready?'결제창 준비 중…':'')}</p></>;
}
