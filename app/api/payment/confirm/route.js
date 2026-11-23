export async function POST(request){
  const input=await request.json().catch(()=>null);
  if(input?.amount!==990 || !/^podoju-[a-f0-9-]{36}$/.test(input.orderId) || typeof input.paymentKey!=='string'||!input.paymentKey)
    return Response.json({status:'failed'},{status:400});
  const secret=process.env.TOSS_SECRET_KEY;
  if(!secret?.startsWith('test_sk_'))return Response.json({status:'unknown'},{status:503});
  try{
    const response=await fetch('https://api.tosspayments.com/v1/payments/confirm',{
      method:'POST',headers:{Authorization:'Basic '+Buffer.from(secret+':').toString('base64'),
        'Content-Type':'application/json','Idempotency-Key':input.orderId},
      body:JSON.stringify({amount:990,paymentKey:input.paymentKey,orderId:input.orderId}),signal:AbortSignal.timeout(30000)
    });
    const data=await response.json();
    if(!response.ok)return Response.json({status:response.status>=500?'unknown':'failed'});
    const approved=data.status==='DONE'&&data.totalAmount===990&&data.orderId===input.orderId&&data.paymentKey===input.paymentKey;
    return Response.json({status:approved?'approved':'unknown'});
  }catch{return Response.json({status:'unknown'},{status:502})}
}
