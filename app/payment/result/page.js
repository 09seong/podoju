'use client';
import {useEffect,useState} from 'react';
import {PaymentResult} from '../../premium';

export default function Result(){
  const [status,setStatus]=useState('pending');
  useEffect(()=>{
    const p=new URLSearchParams(location.search);
    if(p.get('flow')==='fail'){
      setStatus(p.get('code')==='PAY_PROCESS_CANCELED'?'cancelled':'failed');return;
    }
    const orderId=p.get('orderId');
    if(!orderId||orderId!==sessionStorage.getItem('podoju-test-order')||p.get('amount')!=='990'||!p.get('paymentKey')){
      setStatus('failed');return;
    }
    let active=true;
    fetch('/api/payment/confirm',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({paymentKey:p.get('paymentKey'),orderId,amount:990})})
      .then(r=>r.json()).then(data=>{if(active)setStatus(data.status)})
      .catch(()=>{if(active)setStatus('unknown')});
    return ()=>{active=false};
  },[]);
  return <main><header>포도주</header><PaymentResult status={status}/></main>;
}
