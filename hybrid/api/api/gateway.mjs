import {initializeApp, cert, getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import pg from 'pg';
import {attendanceScope} from '../access.mjs';
const {DATABASE_URL,FIREBASE_PROJECT_ID,ALLOWED_ORIGIN,FIREBASE_SERVICE_ACCOUNT}=process.env;
let pool;
let readinessCache;
let readinessPending;
function setup(){
 if(!DATABASE_URL||!FIREBASE_PROJECT_ID||!ALLOWED_ORIGIN||!FIREBASE_SERVICE_ACCOUNT) throw Error('Missing configuration');
 const db=new URL(DATABASE_URL);
 if(db.username!=='pakkom_api_reader'||!db.hostname.includes('-pooler.')||!['require','verify-full','verify-ca'].includes(db.searchParams.get('sslmode')))throw Error('Invalid database configuration');
 const credentials=JSON.parse(FIREBASE_SERVICE_ACCOUNT);
 if(credentials.project_id!==FIREBASE_PROJECT_ID)throw Error('Project mismatch');
 if(!getApps().length) initializeApp({credential:cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT)),projectId:FIREBASE_PROJECT_ID});
 pool ||= new pg.Pool({connectionString:DATABASE_URL,max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
}
async function readiness(){
 if(readinessCache&&Date.now()<readinessCache.until)return readinessCache.ok;
 if(readinessPending)return readinessPending;
 readinessPending=(async()=>{
 let ok=false;
 try{
 setup();
 const {rows:[r]}=await pool.query(`SELECT current_user='pakkom_api_reader' AS role_ok, EXISTS(SELECT 1 FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS ssl_ok, has_column_privilege(current_user,'pakkom.accounts','firebase_uid','SELECT') AS account_ok, has_column_privilege(current_user,'pakkom.attendance','status','SELECT') AS attendance_ok, NOT has_column_privilege(current_user,'pakkom.attendance','payload','SELECT') AS payload_denied, NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema='pakkom' AND (has_table_privilege(current_user,format('%I.%I',table_schema,table_name),'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,format('%I.%I',table_schema,table_name),'INSERT,UPDATE'))) AS write_denied`);
 if(!Object.values(r).every(v=>v===true))throw Error('Database checks failed');
 // A random nonexistent UID checks live Firebase lookup permission without reading a real user.
 try{await getAuth().getUser('pakkom-readiness-'+crypto.randomUUID());}catch(e){if(e.code!=='auth/user-not-found')throw e;}
 ok=true;
 }catch{ok=false;}
 readinessCache={ok,until:Date.now()+(ok?60000:10000)};
 return ok;
 })();
 try{return await readinessPending;}finally{readinessPending=null;}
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
 if(url.pathname==='/api/ready'){const ok=await readiness();return reply(res,ok?200:503,{status:ok?'ready':'unavailable'});}
 if(!['/api/v1/me','/api/v1/attendance'].includes(url.pathname))return reply(res,404,{error:'Not found'});
 const token=/^Bearer ([^ ]+)$/.exec(req.headers.authorization||'')?.[1];
 if(!token||token.length>8192)return reply(res,401,{error:'Unauthorized'});
 try{setup()}catch{return reply(res,503,{error:'Service unavailable'});}
 let identity;
 try{identity=await getAuth().verifyIdToken(token,true)}catch{return reply(res,401,{error:'Unauthorized'});}
 try{
 const {rows:[account]}=await pool.query('SELECT firebase_uid,role,nis,name,kelas,active FROM pakkom.accounts WHERE firebase_uid=$1',[identity.uid]);
 if(!account?.active||!['admin','student'].includes(account.role))return reply(res,403,{error:'Forbidden'});
 if(url.pathname==='/api/v1/me')return reply(res,200,{account});
 if([...url.searchParams.keys()].some(k=>!['nis','from','to'].includes(k))||['nis','from','to'].some(k=>url.searchParams.getAll(k).length>1))return reply(res,400,{error:'Invalid parameters'});
 const requestedNis=url.searchParams.get('nis');
 if(requestedNis!==null&&!/^[A-Za-z0-9_-]{1,64}$/.test(requestedNis))return reply(res,400,{error:'Invalid NIS'});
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
