import { createClient } from "../compat.ts";
import { applyCharge, getCharge, openpayContext, requestIdFromOrder } from "../shared/openpay.ts";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
export default (async(req:Request)=>{
 if(req.method!=="POST")return json({error:"Método no permitido"},405);
 const url=Deno.env.get("SUPABASE_URL")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const admin=createClient(url,service,{auth:{persistSession:false}});
 try{
  const event=await req.json();
  if(event.type==="verification"||event.verification_code){const code=event.verification_code||event.transaction?.verification_code;const {data:cfg}=await admin.from("platform_configuration").select("organization_id").eq("singleton",true).single();if(cfg&&code)await admin.from("app_settings").update({openpay_webhook_verification_code:String(code),openpay_webhook_verified_at:new Date().toISOString()}).eq("organization_id",cfg.organization_id);return new Response(String(code||"ok"),{status:200})}
  const ctx=await openpayContext(admin);if(!ctx)return json({error:"Credenciales Openpay no configuradas"},503);
  const transaction=event.transaction||{};const transactionId=String(transaction.id||event.transaction_id||"");if(!transactionId)return json({received:true,ignored:"Sin transacción"});
  // Nunca se confía en el contenido del aviso: el cargo se vuelve a consultar en Openpay.
  const charge=await getCharge(ctx,transactionId);
  const orderId=String(charge.order_id||"");let {data:request,error}=await admin.from("service_requests").select("*").eq("payment_reference",orderId).maybeSingle();
  // Pago hecho con una liga anterior de la misma solicitud (antes de un reintento).
  const fromOrder=requestIdFromOrder(orderId);if(!request&&!error&&fromOrder)({data:request,error}=await admin.from("service_requests").select("*").eq("id",fromOrder).maybeSingle());if(error||!request)return json({received:true,ignored:"Orden no localizada"});
  const outcome=await applyCharge(admin,request,charge,String(event.type||""));
  return json({received:true,outcome});
 }catch(error){console.error(error);return json({error:error instanceof Error?error.message:"Error inesperado"},500)}
});
