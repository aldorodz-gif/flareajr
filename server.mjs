// FLARE public-source transport. No arbitrary URL forwarding or customer records.
import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
const token=process.env.SOURCE_COLLECTOR_TOKEN;
if(!token||token.length<32)throw Error('Set SOURCE_COLLECTOR_TOKEN to a random secret of at least 32 characters');
const authorized=v=>{const a=Buffer.from(v||''),b=Buffer.from('Bearer '+token);return a.length===b.length&&timingSafeEqual(a,b)};
http.createServer(async(req,res)=>{
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(req.url==='/health'&&req.method==='GET')return reply(200,{ok:true});
 if(req.url!=='/awards'||req.method!=='POST')return reply(404,{error:'Not found'});
 if(!authorized(req.headers.authorization))return reply(401,{error:'Unauthorized'});
 try{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>12000)return reply(413,{error:'Request too large'});}
 const j=JSON.parse(raw);if(!/^[A-Z]{2}$/.test(j.state)||typeof j.city!=='string'||j.city.length>100||!/^\d{4}-\d{2}-\d{2}$/.test(j.dateFrom)||!/^\d{4}-\d{2}-\d{2}$/.test(j.dateTo)||!Number.isInteger(j.page)||j.page<1)return reply(400,{error:'Invalid query'});
 const payload={filters:{award_type_codes:['A','B','C','D'],place_of_performance_locations:[{country:'USA',state:j.state,...(j.city?{city:j.city}:{})}],time_period:[{start_date:j.dateFrom,end_date:j.dateTo,date_type:'last_modified_date'}]},fields:['Award ID','Recipient Name','Recipient UEI','Description','Start Date','End Date','Base Obligation Date','Last Modified Date','Primary Place of Performance','Recipient Location','NAICS','PSC'],sort:'Last Modified Date',order:'desc',limit:25,page:j.page,...(j.lastId&&j.lastSort?{last_record_unique_id:Number(j.lastId),last_record_sort_value:String(j.lastSort)}:{})};
 const upstream=await fetch('https://api.usaspending.gov/api/v2/search/spending_by_award/',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(25000)});
 if(!upstream.ok)return reply(502,{error:'Official source request failed',upstreamStatus:upstream.status});
 const body=await upstream.json();if(!Array.isArray(body.results)||typeof body.page_metadata?.hasNext!=='boolean')return reply(502,{error:'Unexpected source response'});
 reply(200,body);
 }catch{return reply(502,{error:'Source retrieval failed'});}
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
