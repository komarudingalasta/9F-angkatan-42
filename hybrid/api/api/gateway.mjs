import {initializeApp, cert, getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import pg from 'pg';
import {attendanceScope} from '../access.mjs';
const {DATABASE_URL,FIREBASE_PROJECT_ID,ALLOWED_ORIGIN,FIREBASE_SERVICE_ACCOUNT}=process.env;
let pool;
function setup(){
 if(!DATABASE_URL||!FIREBASE_PROJECT_ID||!ALLOWED_ORIGIN||!FIREBASE_SERVICE_ACCOUNT) throw Error('Missing configuration');
 if(!getApps().length) initializeApp({credential:cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT)),projectId:FIREBASE_PROJECT_ID});
 pool ||= new pg.Pool({connectionString:DATABASE_URL,max:2,connectionTimeoutMillis:5000,statement_timeout:5000});
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
export default async function handler(req,res){
 const origin=req.headers.origin;
 if(origin&&origin!==ALLOWED_ORIGIN)return reply(res,403,{error:'Forbidden'});
 if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization');res.writeHead(204);return res.end();}
 if(req.method!=='GET')return reply(res,405,{error:'Method not allowed'});
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/health')return reply(res,200,{status:'ok'});
 if(!['/api/v1/me','/api/v1/attendance'].includes(url.pathname))return reply(res,404,{error:'Not found'});
 const token=/^Bearer ([^ ]+)$/.exec(req.headers.authorization||'')?.[1];
 if(!token)return reply(res,401,{error:'Unauthorized'});
 try{setup()}catch{return reply(res,503,{error:'Service unavailable'});}
 let identity;
 try{identity=await getAuth().verifyIdToken(token,true)}catch{return reply(res,401,{error:'Unauthorized'});}
 try{
 const {rows:[account]}=await pool.query('SELECT firebase_uid,role,nis,name,kelas,active FROM pakkom.accounts WHERE firebase_uid=$1',[identity.uid]);
 if(!account?.active||!['admin','student'].includes(account.role))return reply(res,403,{error:'Forbidden'});
 if(url.pathname==='/api/v1/me')return reply(res,200,{account});
 const scope=attendanceScope(account,url.searchParams.get('nis'));
 if(!scope)return reply(res,403,{error:'Forbidden'});
 const from=url.searchParams.get('from'),to=url.searchParams.get('to');
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&!Number.isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(!valid(from)||!valid(to)||from>to||Date.parse(to)-Date.parse(from)>31*86400000)return reply(res,400,{error:'Invalid date range (max 32 days)'});
 const result=await pool.query('SELECT source_id,nis,kelas,day,status FROM pakkom.attendance WHERE ($1::text IS NULL OR nis=$1) AND day BETWEEN $2::date AND $3::date ORDER BY day,nis,source_id LIMIT 5001',[scope.nis,from,to]);
 if(result.rows.length>5000)return reply(res,400,{error:'Narrow date range'});
 return reply(res,200,{rows:result.rows});
 }catch{return reply(res,503,{error:'Service unavailable'});}
}
